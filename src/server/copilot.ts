import type { Pool } from 'pg';
import { checkHealth } from './db';
import { mapPartConfigRow, validateIdentifier } from './partman-sql';

export type CopilotProvider = 'gemini' | 'openai' | 'anthropic';

export type CopilotAction =
  | {
      type: 'run_maintenance';
      label: string;
      parentTable?: string | null;
      analyze?: boolean;
    }
  | {
      type: 'partition_data';
      label: string;
      parentTable: string;
      loopCount?: number;
    }
  | {
      type: 'navigate';
      label: string;
      route: string;
    };

export type CopilotHistoryMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export type CopilotResponse = {
  reply: string;
  provider: CopilotProvider;
  model: string;
  suggestedActions: CopilotAction[];
};

const PROVIDERS: CopilotProvider[] = ['gemini', 'openai', 'anthropic'];

export function getAvailableProviders(
  env: Record<string, string | undefined> = process.env
): CopilotProvider[] {
  const available: CopilotProvider[] = [];
  if (env['GEMINI_API_KEY']?.trim()) available.push('gemini');
  if (env['OPENAI_API_KEY']?.trim()) available.push('openai');
  if (env['ANTHROPIC_API_KEY']?.trim()) available.push('anthropic');
  return available;
}

export function resolveProvider(
  requested?: string | null,
  env: Record<string, string | undefined> = process.env
): CopilotProvider | null {
  const available = getAvailableProviders(env);
  if (available.length === 0) return null;

  if (requested && PROVIDERS.includes(requested as CopilotProvider)) {
    const reqProvider = requested as CopilotProvider;
    if (available.includes(reqProvider)) return reqProvider;
  }

  const envDefault = env['COPILOT_PROVIDER']?.trim().toLowerCase();
  if (envDefault && PROVIDERS.includes(envDefault as CopilotProvider)) {
    const defProvider = envDefault as CopilotProvider;
    if (available.includes(defProvider)) return defProvider;
  }

  return available[0];
}

function isValidAction(item: unknown): item is CopilotAction {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;
  if (typeof obj['label'] !== 'string' || !obj['label'].trim()) return false;

  if (obj['type'] === 'run_maintenance') {
    return true;
  }
  if (obj['type'] === 'partition_data') {
    return typeof obj['parentTable'] === 'string' && obj['parentTable'].includes('.');
  }
  if (obj['type'] === 'navigate') {
    return typeof obj['route'] === 'string' && obj['route'].startsWith('/admin');
  }
  return false;
}

export function parseCopilotResponse(rawText: string): {
  reply: string;
  suggestedActions: CopilotAction[];
} {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate) as Record<string, unknown>;
    if (typeof parsed['reply'] === 'string') {
      const actions = Array.isArray(parsed['suggestedActions'])
        ? parsed['suggestedActions'].filter(isValidAction)
        : [];
      return {
        reply: parsed['reply'],
        suggestedActions: actions,
      };
    }
  } catch {
    // Fall back to plain text response when model does not return JSON.
  }

  return {
    reply: trimmed,
    suggestedActions: [],
  };
}

export async function buildPartmanSystemPrompt(
  pool: Pool,
  schema: string,
  activeTable?: string | null
): Promise<string> {
  let dbContext: string;
  try {
    const safeSchema = validateIdentifier(schema);
    const health = await checkHealth(pool, safeSchema);
    if (health.connected && health.partConfigExists) {
      const configsRes = await pool.query<Record<string, unknown>>(
        `SELECT parent_table, control, partition_interval, partition_type, premake, retention, automatic_maintenance
         FROM "${safeSchema}".part_config
         ORDER BY parent_table ASC
         LIMIT 50`
      );
      const configs = configsRes.rows.map((r) => {
        const mapped = mapPartConfigRow(r);
        return {
          parentTable: mapped.parentTable,
          control: mapped.control,
          type: mapped.partitionType,
          interval: mapped.partitionInterval,
          premake: mapped.premake,
          retention: mapped.retention,
          automaticMaintenance: mapped.automaticMaintenance,
        };
      });
      dbContext = JSON.stringify({
        postgresVersion: health.postgresVersion,
        partmanVersion: health.partmanVersion,
        partmanSchema: safeSchema,
        bgwActive: health.bgwActive,
        pgCronInstalled: health.pgCronInstalled,
        activeTable: activeTable ?? null,
        managedTables: configs,
      });
    } else {
      dbContext = JSON.stringify({ health });
    }
  } catch (err) {
    dbContext = `Database context error: ${err instanceof Error ? err.message : String(err)}`;
  }

  return [
    'You are an expert PostgreSQL & pg_partman v5.x DBA Copilot embedded in the pg_partman Admin UI.',
    'Answer concisely, accurately, and practically (match the user language when possible).',
    'Always respond with valid JSON matching this exact schema:',
    '{"reply":"<markdown-free or concise text answer>","suggestedActions":[...]}',
    'Allowed suggestedActions items (include only when directly helpful, otherwise []):',
    '- {"type":"run_maintenance","label":"...","parentTable":"schema.table or null","analyze":false}',
    '- {"type":"partition_data","label":"...","parentTable":"schema.table","loopCount":1}',
    '- {"type":"navigate","label":"...","route":"/admin/overview | /admin/partitions | /admin/partitions/schema.table | /admin/create | /admin/settings"}',
    'Never invent tables not present in the live context below unless showing an example.',
    `Live PostgreSQL & pg_partman context: ${dbContext}`,
  ].join('\n');
}

export async function callCopilotProvider(
  provider: CopilotProvider,
  params: {
    message: string;
    systemPrompt: string;
    history: CopilotHistoryMessage[];
  },
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<CopilotResponse> {
  if (provider === 'gemini') {
    const apiKey = env['GEMINI_API_KEY']?.trim();
    const model = env['GEMINI_MODEL']?.trim() || 'gemini-2.5-flash';
    if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

    const contents = [
      ...params.history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.message }] },
    ];

    const res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents,
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = parseCopilotResponse(rawText);
    return { ...parsed, provider, model };
  }

  if (provider === 'openai') {
    const apiKey = env['OPENAI_API_KEY']?.trim();
    const model = env['OPENAI_MODEL']?.trim() || 'gpt-4o-mini';
    if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');

    const messages = [
      { role: 'system', content: params.systemPrompt },
      ...params.history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: params.message },
    ];

    const res = await fetchFn('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const rawText = data.choices?.[0]?.message?.content ?? '';
    const parsed = parseCopilotResponse(rawText);
    return { ...parsed, provider, model };
  }

  const apiKey = env['ANTHROPIC_API_KEY']?.trim();
  const model = env['ANTHROPIC_MODEL']?.trim() || 'claude-3-5-sonnet-latest';
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not configured');

  const messages = [
    ...params.history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: params.message },
  ];

  const res = await fetchFn('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system: params.systemPrompt,
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Anthropic API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    content?: { type?: string; text?: string }[];
  };
  const rawText = data.content?.find((c) => c.type === 'text')?.text ?? '';
  const parsed = parseCopilotResponse(rawText);
  return { ...parsed, provider, model };
}
