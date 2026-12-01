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
}

export type PartConfigDetailResponse = {
  config: PartConfigRow;
  subConfig: Record<string, unknown> | null;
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

export type CandidateTable = {
  parentTable: string;
  strategy: string;
  columns: string[];
}

export type CreateParentInput = {
  parentTable: string;
  control: string;
  interval: string;
  type: 'range' | 'list';
  premake?: number;
  startPartition?: string | null;
  defaultTable?: boolean;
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
  confirm: boolean;
  confirmTable: string;
}

export function formatBytes(bytes: number | undefined | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}
