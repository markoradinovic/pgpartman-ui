export class InvalidIdentifierError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidIdentifierError';
  }
}

export type PartConfigRow = {
  parentTable: string;
  control: string;
  partitionInterval: string;
  partitionType: string;
  premake: number;
  automaticMaintenance: string;
  templateTable: string | null;
  retention: string | null;
  retentionSchema: string | null;
  retentionKeepTable: boolean;
  retentionKeepIndex: boolean;
  infiniteTimePartitions: boolean;
  datetimeString: string | null;
  jobmon: boolean;
  subPartitionSetFull: boolean;
  undoInProgress: boolean;
  inheritPrivileges: boolean;
  constraintCols: string[] | null;
  optimizeConstraint: number | null;
  epoch: string | null;
  maintenanceOrder: number | null;
  maintenanceRole: string | null;
  dateTruncInterval: string | null;
  ignoreDefaultData: boolean;
  childCount?: number;
  totalSizeBytes?: number;
  defaultTableRows?: number;
  defaultTableSizeBytes?: number;
}

export type PartConfigSubRow = {
  subParent: string;
  subControl: string;
  subPartitionInterval: string;
  subPartitionType: string;
  subPremake: number;
  subAutomaticMaintenance: string;
  subTemplateTable: string | null;
  subRetention: string | null;
  subRetentionKeepTable: boolean;
  subRetentionKeepIndex: boolean;
  subInfiniteTimePartitions: boolean;
  subOptimizeConstraint: number | null;
  subJobmon: boolean;
  subInheritPrivileges: boolean;
}

export type PartitionChildRow = {
  partitionSchema: string;
  partitionTable: string;
  fullName: string;
  boundSpec: string | null;
  totalSizeBytes: number;
  tableSizeBytes: number;
  estimatedRows: number;
  isDefault: boolean;
}

export type OverviewSummary = {
  totalParents: number;
  totalPartitions: number;
  totalSizeBytes: number;
  defaultPartitionAlerts: number;
  subPartitionedCount: number;
  alertTables: {
    parentTable: string;
    defaultTableRows: number;
    defaultTableSizeBytes: number;
    automaticMaintenance: string;
  }[];
}

export type CreateParentInput = {
  parentTable: string;
  control: string;
  interval: string;
  type: 'range' | 'list';
  premake?: number;
  startPartition?: string | null;
  defaultTable?: boolean;
  templateTable?: string | null;
  jobmon?: boolean;
  dateTruncInterval?: string | null;
}

export type UpdateConfigInput = {
  premake?: number;
  partitionInterval?: string;
  retention?: string | null;
  retentionSchema?: string | null;
  retentionKeepTable?: boolean;
  retentionKeepIndex?: boolean;
  infiniteTimePartitions?: boolean;
  automaticMaintenance?: 'on' | 'off';
  optimizeConstraint?: number | null;
  maintenanceRole?: string | null;
  jobmon?: boolean;
  inheritPrivileges?: boolean;
  ignoreDefaultData?: boolean;
}

export type MaintenanceInput = {
  parentTable?: string | null;
  analyze?: boolean;
  jobmon?: boolean;
  useProc?: boolean;
}

export type PartitionDataInput = {
  loopCount?: number;
  interval?: string | null;
  lockWait?: number;
  order?: 'ASC' | 'DESC';
}

export type UndoPartitionInput = {
  targetTable?: string | null;
  loopCount?: number;
  interval?: string | null;
  keepTable?: boolean;
  lockWait?: number;
  confirm?: boolean;
  confirmTable?: string;
}

export type SqlQuery = {
  text: string;
  values: unknown[];
}

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export function validateIdentifier(name: string): string {
  if (typeof name !== 'string' || !IDENTIFIER_REGEX.test(name)) {
    throw new InvalidIdentifierError(`Invalid PostgreSQL identifier: "${name}"`);
  }
  return name;
}

export function parseQualifiedTable(qualified: string): { schema: string; table: string } {
  if (typeof qualified !== 'string') {
    throw new InvalidIdentifierError('Table name must be a string');
  }
  const parts = qualified.split('.');
  if (parts.length !== 2) {
    throw new InvalidIdentifierError(
      `Expected schema-qualified table name (schema.table), got "${qualified}"`
    );
  }
  return {
    schema: validateIdentifier(parts[0]),
    table: validateIdentifier(parts[1]),
  };
}

export function mapPartConfigRow(raw: Record<string, unknown>): PartConfigRow {
  return {
    parentTable: String(raw['parent_table'] ?? ''),
    control: String(raw['control'] ?? ''),
    partitionInterval: String(raw['partition_interval'] ?? ''),
    partitionType: String(raw['partition_type'] ?? 'range'),
    premake: Number(raw['premake'] ?? 4),
    automaticMaintenance: String(raw['automatic_maintenance'] ?? 'on'),
    templateTable: (raw['template_table'] as string | null) ?? null,
    retention: (raw['retention'] as string | null) ?? null,
    retentionSchema: (raw['retention_schema'] as string | null) ?? null,
    retentionKeepTable: raw['retention_keep_table'] !== undefined ? Boolean(raw['retention_keep_table']) : true,
    retentionKeepIndex: raw['retention_keep_index'] !== undefined ? Boolean(raw['retention_keep_index']) : true,
    infiniteTimePartitions: Boolean(raw['infinite_time_partitions'] ?? false),
    datetimeString: (raw['datetime_string'] as string | null) ?? null,
    jobmon: raw['jobmon'] !== undefined ? Boolean(raw['jobmon']) : true,
    subPartitionSetFull: Boolean(raw['sub_partition_set_full'] ?? false),
    undoInProgress: Boolean(raw['undo_in_progress'] ?? false),
    inheritPrivileges: Boolean(raw['inherit_privileges'] ?? false),
    constraintCols: (raw['constraint_cols'] as string[] | null) ?? null,
    optimizeConstraint: raw['optimize_constraint'] != null ? Number(raw['optimize_constraint']) : null,
    epoch: (raw['epoch'] as string | null) ?? null,
    maintenanceOrder: raw['maintenance_order'] != null ? Number(raw['maintenance_order']) : null,
    maintenanceRole: (raw['maintenance_role'] as string | null) ?? null,
    dateTruncInterval: (raw['date_trunc_interval'] as string | null) ?? null,
    ignoreDefaultData: Boolean(raw['ignore_default_data'] ?? false),
    childCount: raw['child_count'] != null ? Number(raw['child_count']) : undefined,
    totalSizeBytes: raw['total_size_bytes'] != null ? Number(raw['total_size_bytes']) : undefined,
    defaultTableRows: raw['default_table_rows'] != null ? Number(raw['default_table_rows']) : undefined,
    defaultTableSizeBytes:
      raw['default_table_size_bytes'] != null ? Number(raw['default_table_size_bytes']) : undefined,
  };
}

export function buildCreateParentQuery(schema: string, input: CreateParentInput): SqlQuery {
  const safeSchema = validateIdentifier(schema);
  parseQualifiedTable(input.parentTable);
  validateIdentifier(input.control);

  if (input.type !== 'range' && input.type !== 'list') {
    throw new InvalidIdentifierError(`Invalid p_type "${String(input.type)}"; expected "range" or "list"`);
  }
  if (!input.interval || typeof input.interval !== 'string') {
    throw new InvalidIdentifierError('Partition interval is required');
  }

  return {
    text: `SELECT "${safeSchema}".create_parent(
      p_parent_table := $1,
      p_control := $2,
      p_interval := $3,
      p_type := $4,
      p_premake := $5,
      p_start_partition := $6,
      p_default_table := $7
    ) AS created`,
    values: [
      input.parentTable,
      input.control,
      input.interval,
      input.type,
      input.premake ?? 4,
      input.startPartition ?? null,
      input.defaultTable ?? true,
    ],
  };
}

const EDITABLE_CONFIG_COLUMNS: Record<keyof UpdateConfigInput, string> = {
  premake: 'premake',
  partitionInterval: 'partition_interval',
  retention: 'retention',
  retentionSchema: 'retention_schema',
  retentionKeepTable: 'retention_keep_table',
  retentionKeepIndex: 'retention_keep_index',
  infiniteTimePartitions: 'infinite_time_partitions',
  automaticMaintenance: 'automatic_maintenance',
  optimizeConstraint: 'optimize_constraint',
  maintenanceRole: 'maintenance_role',
  jobmon: 'jobmon',
  inheritPrivileges: 'inherit_privileges',
  ignoreDefaultData: 'ignore_default_data',
};

export function buildUpdateConfigQuery(
  schema: string,
  parentTable: string,
  input: UpdateConfigInput,
  availableColumns?: Set<string>
): SqlQuery {
  const safeSchema = validateIdentifier(schema);
  parseQualifiedTable(parentTable);

  const setClauses: string[] = [];
  const values: unknown[] = [];

  for (const [key, column] of Object.entries(EDITABLE_CONFIG_COLUMNS) as [keyof UpdateConfigInput, string][]) {
    if (availableColumns && !availableColumns.has(column)) {
      continue;
    }
    if (input[key] !== undefined) {
      values.push(input[key]);
      setClauses.push(`${column} = $${values.length}`);
    }
  }

  if (setClauses.length === 0) {
    throw new InvalidIdentifierError('No valid configuration fields provided to update');
  }

  values.push(parentTable);
  return {
    text: `UPDATE "${safeSchema}".part_config SET ${setClauses.join(', ')} WHERE parent_table = $${values.length} RETURNING *`,
    values,
  };
}

export function buildShowPartitionsQuery(schema: string, parentTable: string): SqlQuery {
  const safeSchema = validateIdentifier(schema);
  parseQualifiedTable(parentTable);

  return {
    text: `SELECT
      sp.partition_schemaname AS partition_schema,
      sp.partition_tablename AS partition_table,
      (sp.partition_schemaname || '.' || sp.partition_tablename) AS full_name,
      pg_get_expr(c.relpartbound, c.oid) AS bound_spec,
      c.relispartition,
      pg_total_relation_size(c.oid)::bigint AS total_size_bytes,
      pg_relation_size(c.oid)::bigint AS table_size_bytes,
      COALESCE(st.n_live_tup, 0)::bigint AS estimated_rows,
      (pg_get_expr(c.relpartbound, c.oid) = 'DEFAULT') AS is_default
    FROM "${safeSchema}".show_partitions($1, p_include_default := true) sp
    LEFT JOIN pg_namespace n ON n.nspname = sp.partition_schemaname
    LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = sp.partition_tablename
    LEFT JOIN pg_stat_user_tables st ON st.relid = c.oid
    ORDER BY is_default ASC, sp.partition_tablename DESC`,
    values: [parentTable],
  };
}

export function buildRunMaintenanceQuery(schema: string, input: MaintenanceInput): SqlQuery {
  const safeSchema = validateIdentifier(schema);
  if (input.parentTable) {
    parseQualifiedTable(input.parentTable);
  }

  if (input.useProc) {
    return {
      text: `CALL "${safeSchema}".run_maintenance_proc(p_analyze := $1, p_jobmon := $2)`,
      values: [input.analyze ?? false, input.jobmon ?? true],
    };
  }

  return {
    text: `SELECT "${safeSchema}".run_maintenance(
      p_parent_table := $1,
      p_analyze := $2,
      p_jobmon := $3
    )`,
    values: [input.parentTable ?? null, input.analyze ?? false, input.jobmon ?? true],
  };
}

export function buildPartitionDataQuery(
  schema: string,
  parentTable: string,
  input: PartitionDataInput
): SqlQuery {
  const safeSchema = validateIdentifier(schema);
  parseQualifiedTable(parentTable);
  const order = input.order === 'DESC' ? 'DESC' : 'ASC';

  return {
    text: `CALL "${safeSchema}".partition_data_proc(
      p_parent_table := $1,
      p_interval := $2,
      p_loop_count := $3,
      p_lock_wait := $4,
      p_order := $5
    )`,
    values: [
      parentTable,
      input.interval ?? null,
      input.loopCount ?? 1,
      input.lockWait ?? 0,
      order,
    ],
  };
}

export function buildUndoPartitionQuery(
  schema: string,
  parentTable: string,
  input: UndoPartitionInput
): SqlQuery {
  const safeSchema = validateIdentifier(schema);
  parseQualifiedTable(parentTable);
  const targetTable = input.targetTable?.trim() || null;
  if (targetTable) {
    parseQualifiedTable(targetTable);
  }

  return {
    text: `CALL "${safeSchema}".undo_partition_proc(
      p_parent_table := $1,
      p_target_table := $2,
      p_loop_count := $3,
      p_interval := $4,
      p_keep_table := $5,
      p_lock_wait := $6
    )`,
    values: [
      parentTable,
      targetTable,
      input.loopCount ?? 1,
      input.interval?.trim() || null,
      input.keepTable ?? true,
      input.lockWait ?? 0,
    ],
  };
}
