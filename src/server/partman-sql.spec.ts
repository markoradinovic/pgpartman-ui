import { describe, expect, it } from 'vitest';
import {
  InvalidIdentifierError,
  buildCreateParentQuery,
  buildUndoPartitionQuery,
  buildUpdateConfigQuery,
  mapPartConfigRow,
  parseQualifiedTable,
  validateIdentifier,
} from './partman-sql';

describe('validateIdentifier', () => {
  it('accepts valid PostgreSQL identifiers', () => {
    expect(validateIdentifier('partman')).toBe('partman');
    expect(validateIdentifier('my_schema_2')).toBe('my_schema_2');
    expect(validateIdentifier('_internal')).toBe('_internal');
  });

  it('rejects SQL injection or invalid identifiers', () => {
    expect(() => validateIdentifier('partman; DROP TABLE x')).toThrow(InvalidIdentifierError);
    expect(() => validateIdentifier('1bad')).toThrow(InvalidIdentifierError);
    expect(() => validateIdentifier('')).toThrow(InvalidIdentifierError);
    expect(() => validateIdentifier('public.events')).toThrow(InvalidIdentifierError);
  });
});

describe('parseQualifiedTable', () => {
  it('parses schema.table into validated parts', () => {
    expect(parseQualifiedTable('public.events')).toEqual({
      schema: 'public',
      table: 'events',
    });
  });

  it('rejects unqualified or multi-dot names', () => {
    expect(() => parseQualifiedTable('events')).toThrow(InvalidIdentifierError);
    expect(() => parseQualifiedTable('a.b.c')).toThrow(InvalidIdentifierError);
    expect(() => parseQualifiedTable('public.events; --')).toThrow(InvalidIdentifierError);
  });
});

describe('buildCreateParentQuery', () => {
  it('builds a parameterized create_parent call for pg_partman v5', () => {
    const query = buildCreateParentQuery('partman', {
      parentTable: 'public.events',
      control: 'created_at',
      interval: '1 day',
      type: 'range',
      premake: 4,
      startPartition: '2026-01-01',
      defaultTable: true,
    });

    expect(query.text).toContain('"partman".create_parent');
    expect(query.text).toContain('$1');
    expect(query.values).toEqual([
      'public.events',
      'created_at',
      '1 day',
      'range',
      4,
      '2026-01-01',
      true,
    ]);
  });

  it('rejects invalid p_type values', () => {
    expect(() =>
      buildCreateParentQuery('partman', {
        parentTable: 'public.events',
        control: 'created_at',
        interval: '1 day',
        type: 'native' as 'range',
      })
    ).toThrow(InvalidIdentifierError);
  });
});

describe('buildUpdateConfigQuery', () => {
  it('updates only whitelisted editable columns with bound parameters', () => {
    const query = buildUpdateConfigQuery('partman', 'public.events', {
      premake: 7,
      retention: '30 days',
      retentionKeepTable: false,
      automaticMaintenance: 'on',
    });

    expect(query.text).toContain('UPDATE "partman".part_config SET');
    expect(query.text).toContain('premake = $1');
    expect(query.text).toContain('retention = $2');
    expect(query.text).toContain('WHERE parent_table = $5');
    expect(query.values).toEqual([7, '30 days', false, 'on', 'public.events']);
  });
});

describe('mapPartConfigRow', () => {
  it('safely maps rows when optional pg_partman 5.x columns are absent', () => {
    const mapped = mapPartConfigRow({
      parent_table: 'public.events',
      control: 'created_at',
      partition_interval: '1 day',
      partition_type: 'range',
      premake: 4,
      automatic_maintenance: 'on',
    });

    expect(mapped.parentTable).toBe('public.events');
    expect(mapped.maintenanceRole).toBeNull();
    expect(mapped.dateTruncInterval).toBeNull();
    expect(mapped.ignoreDefaultData).toBe(false);
    expect(mapped.retentionKeepTable).toBe(true);
  });
});

describe('buildUndoPartitionQuery', () => {
  it('calls undo_partition_proc with pg_partman v5 parameters (p_target_table, p_loop_count, no p_batch_count)', () => {
    const query = buildUndoPartitionQuery('partman', 'public.events', {
      targetTable: 'public.events_archive',
      loopCount: 2,
      interval: '1 day',
      keepTable: true,
      lockWait: 5,
    });

    expect(query.text).toContain('"partman".undo_partition_proc');
    expect(query.text).not.toContain('p_batch_count');
    expect(query.text).toContain('p_target_table := $2');
    expect(query.values).toEqual([
      'public.events',
      'public.events_archive',
      2,
      '1 day',
      true,
      5,
    ]);
  });
});

describe('buildUpdateConfigQuery with availableColumns', () => {
  it('skips optional columns not present in part_config (e.g. pg_partman 5.0-5.4)', () => {
    const available = new Set(['premake', 'retention']);
    const query = buildUpdateConfigQuery(
      'partman',
      'public.events',
      {
        premake: 6,
        maintenanceRole: 'partman_role',
        ignoreDefaultData: true,
      },
      available
    );

    expect(query.text).toContain('premake = $1');
    expect(query.text).not.toContain('maintenance_role');
    expect(query.text).not.toContain('ignore_default_data');
    expect(query.values).toEqual([6, 'public.events']);
  });
});
