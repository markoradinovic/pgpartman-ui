import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callCopilotProvider,
  getAvailableProviders,
  parseCopilotResponse,
  resolveProvider,
} from './copilot';

describe('copilot provider resolution', () => {
  it('detects available providers from env keys', () => {
    const providers = getAvailableProviders({
      GEMINI_API_KEY: 'g-key',
      ANTHROPIC_API_KEY: 'a-key',
    });
    expect(providers).toEqual(['gemini', 'anthropic']);
  });

  it('prefers explicit request provider, then COPILOT_PROVIDER, then first available', () => {
    const env = {
      COPILOT_PROVIDER: 'openai',
      GEMINI_API_KEY: 'g-key',
      OPENAI_API_KEY: 'o-key',
      ANTHROPIC_API_KEY: 'a-key',
    };
    expect(resolveProvider('anthropic', env)).toBe('anthropic');
    expect(resolveProvider(undefined, env)).toBe('openai');
    expect(resolveProvider(undefined, { GEMINI_API_KEY: 'g-key' })).toBe('gemini');
    expect(resolveProvider(undefined, {})).toBeNull();
  });
});

describe('parseCopilotResponse', () => {
  it('parses fenced JSON with reply and valid suggestedActions', () => {
    const raw = [
      '```json',
      JSON.stringify({
        reply: 'Run maintenance on public.events.',
        suggestedActions: [
          {
            type: 'run_maintenance',
            label: 'Run Maintenance on public.events',
            parentTable: 'public.events',
            analyze: true,
          },
          { type: 'invalid_action', label: 'Ignore me' },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseCopilotResponse(raw);
    expect(parsed.reply).toBe('Run maintenance on public.events.');
    expect(parsed.suggestedActions).toEqual([
      {
        type: 'run_maintenance',
        label: 'Run Maintenance on public.events',
        parentTable: 'public.events',
        analyze: true,
      },
    ]);
  });

  it('falls back to plain text when response is not JSON', () => {
    const parsed = parseCopilotResponse('Check your retention interval.');
    expect(parsed.reply).toBe('Check your retention interval.');
    expect(parsed.suggestedActions).toEqual([]);
  });
});

describe('callCopilotProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls Gemini generateContent API and parses response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    reply: 'Gemini advice',
                    suggestedActions: [{ type: 'navigate', label: 'Open Overview', route: '/admin/overview' }],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const result = await callCopilotProvider(
      'gemini',
      { message: 'Help', systemPrompt: 'Sys', history: [] },
      { GEMINI_API_KEY: 'test-g-key' },
      fetchMock as unknown as typeof fetch
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('generativelanguage.googleapis.com');
    expect(url).toContain('key=test-g-key');
    expect(result.reply).toBe('Gemini advice');
    expect(result.suggestedActions).toHaveLength(1);
  });

  it('calls OpenAI chat completions API and parses response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"reply":"OpenAI advice","suggestedActions":[]}' } }],
      }),
    });

    const result = await callCopilotProvider(
      'openai',
      { message: 'Help', systemPrompt: 'Sys', history: [] },
      { OPENAI_API_KEY: 'test-o-key' },
      fetchMock as unknown as typeof fetch
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer test-o-key');
    expect(result.reply).toBe('OpenAI advice');
  });

  it('calls Anthropic messages API and parses response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        content: [{ type: 'text', text: '{"reply":"Claude advice","suggestedActions":[]}' }],
      }),
    });

    const result = await callCopilotProvider(
      'anthropic',
      { message: 'Help', systemPrompt: 'Sys', history: [] },
      { ANTHROPIC_API_KEY: 'test-a-key' },
      fetchMock as unknown as typeof fetch
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('test-a-key');
    expect(result.reply).toBe('Claude advice');
  });
});
