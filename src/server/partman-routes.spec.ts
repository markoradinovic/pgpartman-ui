import type { Pool } from 'pg';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPartmanRouter } from './partman-routes';

type TestResponse = {
  status: number;
  body: Record<string, unknown>;
}

async function invokeApp(
  mockPool: { query: ReturnType<typeof vi.fn> },
  method: string,
  url: string,
  payload?: unknown
): Promise<TestResponse> {
  const app = express();
  app.use(express.json());
  app.use('/api', createPartmanRouter(() => mockPool as unknown as Pool, () => 'partman'));

  const rawBody = payload !== undefined ? JSON.stringify(payload) : '';
  const req = Readable.from(rawBody ? [Buffer.from(rawBody)] : []) as Readable & {
    method: string;
    url: string;
    headers: Record<string, string>;
    socket: Record<string, unknown>;
  };
  req.method = method;
  req.url = url;
  req.headers = {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(rawBody)),
  };
  req.socket = {};

  return await new Promise<TestResponse>((resolve, reject) => {
    const res = new EventEmitter() as EventEmitter & {
      statusCode: number;
      headers: Record<string, string | string[]>;
      locals: Record<string, unknown>;
      setHeader: (k: string, v: string | string[]) => void;
      getHeader: (k: string) => string | string[] | undefined;
      removeHeader: (k: string) => void;
      writeHead: (status: number, headers?: Record<string, string | string[]>) => void;
      write: (chunk: unknown) => boolean;
      end: (chunk?: unknown) => void;
    };

    const chunks: Buffer[] = [];
    res.statusCode = 200;
    res.headers = {};
    res.locals = {};
    res.setHeader = (k, v) => {
      res.headers[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => res.headers[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete res.headers[k.toLowerCase()];
    };
    res.writeHead = (status, headers) => {
      res.statusCode = status;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) {
          res.setHeader(k, v);
        }
      }
    };
    res.write = (chunk) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return true;
    };
    res.end = (chunk) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        resolve({
          status: res.statusCode,
          body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
        });
      } catch (e) {
        reject(e);
      }
    };

    app(req as never, res as never, (err?: unknown) => {
      if (err) reject(err);
    });
  });
}

describe('partman-routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/health returns 200 when PostgreSQL and pg_partman respond', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ version: 'PostgreSQL 17.2' }] })
      .mockResolvedValueOnce({ rows: [{ extname: 'pg_partman', extversion: '5.2.4' }] })
      .mockResolvedValueOnce({ rows: [{ reg: 'partman.part_config' }] })
      .mockResolvedValueOnce({ rows: [{ cnt: '1' }] });

    const res = await invokeApp({ query }, 'GET', '/api/health');
    expect(res.status).toBe(200);
    expect(res.body['connected']).toBe(true);
    expect(res.body['partmanVersion']).toBe('5.2.4');
    expect(res.body['bgwActive']).toBe(true);
  });

  it('GET /api/health returns 503 JSON when database connection fails', async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const res = await invokeApp({ query }, 'GET', '/api/health');
    expect(res.status).toBe(503);
    expect(res.body['connected']).toBe(false);
    expect(res.body['error']).toContain('ECONNREFUSED');
  });

  it('GET /api/partman/configs/:parentTable returns 400 on invalid identifier and 404 when missing', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });

    const badRes = await invokeApp({ query }, 'GET', '/api/partman/configs/bad;sql');
    expect(badRes.status).toBe(400);

    const missingRes = await invokeApp({ query }, 'GET', '/api/partman/configs/public.missing_table');
    expect(missingRes.status).toBe(404);
  });

  it('POST /api/partman/configs/:parentTable/undo requires explicit confirm and confirmTable', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });

    const unconfirmed = await invokeApp(
      { query },
      'POST',
      '/api/partman/configs/public.events/undo',
      { batchCount: 1, confirm: false }
    );
    expect(unconfirmed.status).toBe(400);
    expect(query).not.toHaveBeenCalled();

    const confirmed = await invokeApp(
      { query },
      'POST',
      '/api/partman/configs/public.events/undo',
      {
        loopCount: 1,
        keepTable: true,
        confirm: true,
        confirmTable: 'public.events',
      }
    );
    expect(confirmed.status).toBe(200);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('POST /api/partman/configs returns 400 when request body is empty', async () => {
    const query = vi.fn();
    const res = await invokeApp({ query }, 'POST', '/api/partman/configs');
    expect(res.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it('PATCH /api/partman/configs/:parentTable filters out columns missing from information_schema', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ column_name: 'premake' }, { column_name: 'retention' }],
      })
      .mockResolvedValueOnce({
        rows: [{ parent_table: 'public.events', premake: 8 }],
      });

    const res = await invokeApp(
      { query },
      'PATCH',
      '/api/partman/configs/public.events',
      { premake: 8, maintenanceRole: 'role_x' }
    );
    expect(res.status).toBe(200);
    const updateSql = String(query.mock.calls[1]?.[0] ?? '');
    expect(updateSql).toContain('premake = $1');
    expect(updateSql).not.toContain('maintenance_role');
  });

  it('POST /api/partman/configs creates a parent partition set with create_parent', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ created: true }] });

    const res = await invokeApp({ query }, 'POST', '/api/partman/configs', {
      parentTable: 'public.events',
      control: 'created_at',
      interval: '1 day',
      type: 'range',
      premake: 4,
    });
    expect(res.status).toBe(201);
    expect(res.body['created']).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
