import { Pool } from 'pg';
import { validateIdentifier } from './partman-sql';

export type HealthStatus = {
  connected: boolean;
  postgresVersion: string | null;
  partmanVersion: string | null;
  partmanSchema: string;
  partConfigExists: boolean;
  bgwActive: boolean;
  pgCronInstalled: boolean;
  error?: string;
}

let poolInstance: Pool | null = null;

export function getPartmanSchema(): string {
  const raw = process.env['PARTMAN_SCHEMA'] || 'partman';
  return validateIdentifier(raw);
}

export function getPool(): Pool {
  if (poolInstance) {
    return poolInstance;
  }

  const connectionString = process.env['DATABASE_URL'];
  const sslMode = process.env['PGSSLMODE'];

  poolInstance = new Pool({
    connectionString: connectionString || undefined,
    ssl: sslMode === 'require' ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  poolInstance.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err);
  });

  return poolInstance;
}

export async function checkHealth(pool: Pool, schema: string): Promise<HealthStatus> {
  const safeSchema = validateIdentifier(schema);
  try {
    const versionRes = await pool.query<{ version: string }>('SELECT version() AS version');
    const extRes = await pool.query<{ extname: string; extversion: string }>(
      `SELECT extname, extversion FROM pg_extension WHERE extname IN ('pg_partman', 'pg_cron')`
    );
    const configRes = await pool.query<{ reg: string | null }>(
      `SELECT to_regclass($1)::text AS reg`,
      [`${safeSchema}.part_config`]
    );
    const bgwRes = await pool.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM pg_stat_activity WHERE backend_type ILIKE '%pg_partman%'`
    );

    const partmanExt = extRes.rows.find((r) => r.extname === 'pg_partman');
    const cronExt = extRes.rows.find((r) => r.extname === 'pg_cron');

    return {
      connected: true,
      postgresVersion: versionRes.rows[0]?.version ?? null,
      partmanVersion: partmanExt?.extversion ?? null,
      partmanSchema: safeSchema,
      partConfigExists: Boolean(configRes.rows[0]?.reg),
      bgwActive: Number(bgwRes.rows[0]?.cnt ?? 0) > 0,
      pgCronInstalled: Boolean(cronExt),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      connected: false,
      postgresVersion: null,
      partmanVersion: null,
      partmanSchema: safeSchema,
      partConfigExists: false,
      bgwActive: false,
      pgCronInstalled: false,
      error: message,
    };
  }
}
