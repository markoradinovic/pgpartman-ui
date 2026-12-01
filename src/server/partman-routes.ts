import type { Pool } from 'pg';
import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  buildPartmanSystemPrompt,
  callCopilotProvider,
  getAvailableProviders,
  resolveProvider,
  type CopilotHistoryMessage,
} from './copilot';
import { checkHealth } from './db';
import {
  InvalidIdentifierError,
  buildCreateParentQuery,
  buildPartitionDataQuery,
  buildRunMaintenanceQuery,
  buildShowPartitionsQuery,
  buildUndoPartitionQuery,
  buildUpdateConfigQuery,
  mapPartConfigRow,
  parseQualifiedTable,
  validateIdentifier,
  type CreateParentInput,
  type MaintenanceInput,
  type OverviewSummary,
  type PartitionChildRow,
  type PartitionDataInput,
  type UndoPartitionInput,
  type UpdateConfigInput,
} from './partman-sql';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createPartmanRouter(
  getPoolFn: () => Pool,
  getSchemaFn: () => string
): Router {
  const router = Router();

  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const schema = getSchemaFn();
      const health = await checkHealth(getPoolFn(), schema);
      res.status(health.connected ? 200 : 503).json(health);
    })
  );

  router.get(
    '/partman/overview',
    asyncHandler(async (_req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());

      const configsRes = await pool.query<Record<string, unknown>>(`
        SELECT
          pc.parent_table,
          pc.automatic_maintenance,
          pc.sub_partition_set_full,
          (
            SELECT count(*)::int
            FROM "${schema}".show_partitions(pc.parent_table, p_include_default := false)
          ) AS child_count,
          COALESCE((
            SELECT sum(pg_total_relation_size(c.oid))::bigint
            FROM "${schema}".show_partitions(pc.parent_table, p_include_default := true) sp
            JOIN pg_namespace n ON n.nspname = sp.partition_schemaname
            JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = sp.partition_tablename
          ), 0)::bigint AS total_size_bytes,
          COALESCE((
            SELECT sum(st.n_live_tup)::bigint
            FROM "${schema}".show_partitions(pc.parent_table, p_include_default := true) sp
            JOIN pg_namespace n ON n.nspname = sp.partition_schemaname
            JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = sp.partition_tablename
            JOIN pg_stat_user_tables st ON st.relid = c.oid
            WHERE pg_get_expr(c.relpartbound, c.oid) = 'DEFAULT'
          ), 0)::bigint AS default_table_rows,
          COALESCE((
            SELECT sum(pg_total_relation_size(c.oid))::bigint
            FROM "${schema}".show_partitions(pc.parent_table, p_include_default := true) sp
            JOIN pg_namespace n ON n.nspname = sp.partition_schemaname
            JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = sp.partition_tablename
            WHERE pg_get_expr(c.relpartbound, c.oid) = 'DEFAULT'
          ), 0)::bigint AS default_table_size_bytes
        FROM "${schema}".part_config pc
        ORDER BY pc.parent_table ASC
      `);

      const rows = configsRes.rows;
      const alertTables = rows
        .filter((r) => Number(r['default_table_rows'] ?? 0) > 0 || r['automatic_maintenance'] === 'off')
        .map((r) => ({
          parentTable: String(r['parent_table']),
          defaultTableRows: Number(r['default_table_rows'] ?? 0),
          defaultTableSizeBytes: Number(r['default_table_size_bytes'] ?? 0),
          automaticMaintenance: String(r['automatic_maintenance'] ?? 'on'),
        }));

      const summary: OverviewSummary = {
        totalParents: rows.length,
        totalPartitions: rows.reduce((sum, r) => sum + Number(r['child_count'] ?? 0), 0),
        totalSizeBytes: rows.reduce((sum, r) => sum + Number(r['total_size_bytes'] ?? 0), 0),
        defaultPartitionAlerts: alertTables.filter((t) => t.defaultTableRows > 0).length,
        subPartitionedCount: rows.filter((r) => Boolean(r['sub_partition_set_full'])).length,
        alertTables,
      };

      res.json(summary);
    })
  );

  router.get(
    '/partman/tables/candidates',
    asyncHandler(async (_req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());

      const result = await pool.query<{
        parent_table: string;
        strategy: string;
        columns: string[];
      }>(`
        SELECT
          (n.nspname || '.' || c.relname) AS parent_table,
          CASE pt.partstrat
            WHEN 'r' THEN 'range'
            WHEN 'l' THEN 'list'
            WHEN 'h' THEN 'hash'
            ELSE pt.partstrat::text
          END AS strategy,
          ARRAY(
            SELECT a.attname
            FROM pg_attribute a
            WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
            ORDER BY a.attnum
          ) AS columns
        FROM pg_partitioned_table pt
        JOIN pg_class c ON c.oid = pt.partrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND (n.nspname || '.' || c.relname) NOT IN (
            SELECT parent_table FROM "${schema}".part_config
          )
        ORDER BY parent_table ASC
      `);

      res.json(
        result.rows.map((r) => ({
          parentTable: r.parent_table,
          strategy: r.strategy,
          columns: r.columns,
        }))
      );
    })
  );

  router.get(
    '/partman/configs',
    asyncHandler(async (_req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());

      const result = await pool.query<Record<string, unknown>>(`
        SELECT
          pc.*,
          (
            SELECT count(*)::int
            FROM "${schema}".show_partitions(pc.parent_table, p_include_default := false)
          ) AS child_count,
          COALESCE((
            SELECT sum(pg_total_relation_size(c.oid))::bigint
            FROM "${schema}".show_partitions(pc.parent_table, p_include_default := true) sp
            JOIN pg_namespace n ON n.nspname = sp.partition_schemaname
            JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = sp.partition_tablename
          ), 0)::bigint AS total_size_bytes
        FROM "${schema}".part_config pc
        ORDER BY pc.parent_table ASC
      `);

      res.json(result.rows.map(mapPartConfigRow));
    })
  );

  router.post(
    '/partman/configs',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const body = (req.body ?? {}) as CreateParentInput;
      const query = buildCreateParentQuery(schema, body);
      const result = await pool.query<{ created: boolean }>(query.text, query.values);
      res.status(201).json({
        created: Boolean(result.rows[0]?.created ?? true),
        parentTable: body.parentTable,
      });
    })
  );

  router.get(
    '/partman/configs/:parentTable',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const parentTable = String(req.params['parentTable'] ?? '');
      parseQualifiedTable(parentTable);

      const configRes = await pool.query<Record<string, unknown>>(
        `SELECT * FROM "${schema}".part_config WHERE parent_table = $1`,
        [parentTable]
      );
      if (configRes.rows.length === 0) {
        res.status(404).json({ error: `Partition config not found for "${parentTable}"` });
        return;
      }

      const subRes = await pool.query<Record<string, unknown>>(
        `SELECT * FROM "${schema}".part_config_sub WHERE sub_parent = $1`,
        [parentTable]
      );

      res.json({
        config: mapPartConfigRow(configRes.rows[0]),
        subConfig: subRes.rows[0] ?? null,
      });
    })
  );

  router.patch(
    '/partman/configs/:parentTable',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const parentTable = String(req.params['parentTable'] ?? '');
      const body = (req.body ?? {}) as UpdateConfigInput;

      const colsRes = await pool.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'part_config'`,
        [schema]
      );
      const availableColumns =
        colsRes.rows.length > 0
          ? new Set(colsRes.rows.map((r) => r.column_name))
          : undefined;

      const query = buildUpdateConfigQuery(schema, parentTable, body, availableColumns);
      const result = await pool.query<Record<string, unknown>>(query.text, query.values);

      if (result.rows.length === 0) {
        res.status(404).json({ error: `Partition config not found for "${parentTable}"` });
        return;
      }

      res.json(mapPartConfigRow(result.rows[0]));
    })
  );

  router.get(
    '/partman/configs/:parentTable/partitions',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const parentTable = String(req.params['parentTable'] ?? '');
      const query = buildShowPartitionsQuery(schema, parentTable);
      const result = await pool.query<Record<string, unknown>>(query.text, query.values);

      const partitions: PartitionChildRow[] = result.rows.map((r) => ({
        partitionSchema: String(r['partition_schema'] ?? ''),
        partitionTable: String(r['partition_table'] ?? ''),
        fullName: String(r['full_name'] ?? ''),
        boundSpec: (r['bound_spec'] as string | null) ?? null,
        totalSizeBytes: Number(r['total_size_bytes'] ?? 0),
        tableSizeBytes: Number(r['table_size_bytes'] ?? 0),
        estimatedRows: Number(r['estimated_rows'] ?? 0),
        isDefault: Boolean(r['is_default'] ?? false),
      }));

      res.json(partitions);
    })
  );

  router.post(
    '/partman/maintenance',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const body = (req.body ?? {}) as MaintenanceInput;
      const query = buildRunMaintenanceQuery(schema, body);
      await pool.query(query.text, query.values);
      res.json({
        ok: true,
        parentTable: body.parentTable ?? null,
        useProc: Boolean(body.useProc),
      });
    })
  );

  router.post(
    '/partman/configs/:parentTable/partition-data',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const parentTable = String(req.params['parentTable'] ?? '');
      const body = (req.body ?? {}) as PartitionDataInput;
      const query = buildPartitionDataQuery(schema, parentTable, body);
      await pool.query(query.text, query.values);
      res.json({
        ok: true,
        parentTable,
        loopCount: body.loopCount ?? 1,
      });
    })
  );

  router.post(
    '/partman/configs/:parentTable/undo',
    asyncHandler(async (req, res) => {
      const pool = getPoolFn();
      const schema = validateIdentifier(getSchemaFn());
      const parentTable = String(req.params['parentTable'] ?? '');
      const body = (req.body ?? {}) as UndoPartitionInput;

      if (body.confirm !== true || body.confirmTable !== parentTable) {
        res.status(400).json({
          error: 'Explicit confirmation required: pass confirm: true and confirmTable matching parentTable',
        });
        return;
      }

      const query = buildUndoPartitionQuery(schema, parentTable, body);
      await pool.query(query.text, query.values);
      res.json({
        ok: true,
        parentTable,
        loopCount: body.loopCount ?? 1,
      });
    })
  );

  router.get('/copilot/status', (_req, res) => {
    const availableProviders = getAvailableProviders();
    res.json({
      configured: availableProviders.length > 0,
      defaultProvider: resolveProvider(undefined),
      availableProviders,
    });
  });

  router.post(
    '/copilot',
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as {
        message?: string;
        provider?: string;
        activeTable?: string | null;
        history?: CopilotHistoryMessage[];
      };

      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Copilot message is required' });
        return;
      }

      const provider = resolveProvider(body.provider);
      if (!provider) {
        res.status(503).json({
          error:
            'No LLM API key configured. Set GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in .env.',
        });
        return;
      }

      const systemPrompt = await buildPartmanSystemPrompt(
        getPoolFn(),
        getSchemaFn(),
        body.activeTable
      );

      const history = Array.isArray(body.history)
        ? body.history.filter(
            (m): m is CopilotHistoryMessage =>
              (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string'
          )
        : [];

      const response = await callCopilotProvider(provider, {
        message,
        systemPrompt,
        history,
      });

      res.json(response);
    })
  );

  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof InvalidIdentifierError) {
      res.status(400).json({ error: err.message });
      return;
    }
    const pgErr = err as { message?: string; detail?: string; code?: string };
    res.status(500).json({
      error: pgErr.message ?? 'Internal server error',
      detail: pgErr.detail ?? null,
      code: pgErr.code ?? null,
    });
  });

  return router;
}
