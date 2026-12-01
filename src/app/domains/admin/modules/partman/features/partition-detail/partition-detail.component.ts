import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { PartmanApiService } from '../../partman-api.service';
import { PartConfigRow, PartitionChildRow, formatBytes } from '../../partman.types';
import { UndoConfirmDialogComponent } from './undo-confirm-dialog.component';

@Component({
  selector: 'app-partman-partition-detail',
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSnackBarModule,
    MatTableModule,
    MatTabsModule,
  ],
  templateUrl: './partition-detail.component.html',
})
export class PartitionDetailComponent implements OnInit {
  private readonly api = inject(PartmanApiService);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly parentTable = input.required<string>();

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly config = signal<PartConfigRow | null>(null);
  protected readonly subConfig = signal<Record<string, unknown> | null>(null);
  protected readonly partitions = signal<PartitionChildRow[]>([]);
  protected readonly savingConfig = signal(false);
  protected readonly runningOp = signal<string | null>(null);
  protected readonly selectedTabIndex = signal(0);

  // Operations state
  protected readonly maintAnalyze = signal(false);
  protected readonly dataLoopCount = signal(1);
  protected readonly dataInterval = signal('');
  protected readonly dataOrder = signal<'ASC' | 'DESC'>('ASC');
  protected readonly undoTargetTable = signal('');
  protected readonly undoLoopCount = signal(1);
  protected readonly undoKeepTable = signal(true);

  protected readonly partitionColumns = [
    'fullName',
    'boundSpec',
    'estimatedRows',
    'totalSizeBytes',
    'tableSizeBytes',
  ];

  protected readonly defaultPartition = computed(() =>
    this.partitions().find((p) => p.isDefault && p.estimatedRows > 0)
  );

  protected readonly configForm = this.fb.nonNullable.group({
    premake: [4, [Validators.required, Validators.min(1)]],
    partitionInterval: ['', Validators.required],
    retention: [''],
    retentionSchema: [''],
    retentionKeepTable: [true],
    retentionKeepIndex: [true],
    infiniteTimePartitions: [false],
    automaticMaintenance: ['on' as 'on' | 'off'],
    optimizeConstraint: [30],
    maintenanceRole: [''],
    jobmon: [true],
    inheritPrivileges: [false],
    ignoreDefaultData: [false],
  });

  protected readonly formatBytes = formatBytes;

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    const table = this.parentTable();
    this.loading.set(true);
    this.error.set(null);

    this.api.getConfig(table).subscribe({
      next: (res) => {
        this.config.set(res.config);
        this.subConfig.set(res.subConfig);
        this.configForm.patchValue({
          premake: res.config.premake,
          partitionInterval: res.config.partitionInterval,
          retention: res.config.retention ?? '',
          retentionSchema: res.config.retentionSchema ?? '',
          retentionKeepTable: res.config.retentionKeepTable,
          retentionKeepIndex: res.config.retentionKeepIndex,
          infiniteTimePartitions: res.config.infiniteTimePartitions,
          automaticMaintenance: res.config.automaticMaintenance === 'off' ? 'off' : 'on',
          optimizeConstraint: res.config.optimizeConstraint ?? 30,
          maintenanceRole: res.config.maintenanceRole ?? '',
          jobmon: res.config.jobmon,
          inheritPrivileges: res.config.inheritPrivileges,
          ignoreDefaultData: res.config.ignoreDefaultData,
        });

        this.api.getPartitions(table).subscribe({
          next: (parts) => {
            this.partitions.set(parts);
            this.loading.set(false);
          },
          error: (err) => {
            this.error.set(err?.error?.error ?? 'Failed to load child partitions');
            this.loading.set(false);
          },
        });
      },
      error: (err) => {
        this.error.set(err?.error?.error ?? `Failed to load config for ${table}`);
        this.loading.set(false);
      },
    });
  }

  saveConfig(): void {
    if (this.configForm.invalid) return;
    this.savingConfig.set(true);
    const val = this.configForm.getRawValue();

    this.api
      .updateConfig(this.parentTable(), {
        premake: val.premake,
        partitionInterval: val.partitionInterval,
        retention: val.retention.trim() || null,
        retentionSchema: val.retentionSchema.trim() || null,
        retentionKeepTable: val.retentionKeepTable,
        retentionKeepIndex: val.retentionKeepIndex,
        infiniteTimePartitions: val.infiniteTimePartitions,
        automaticMaintenance: val.automaticMaintenance,
        optimizeConstraint: val.optimizeConstraint,
        maintenanceRole: val.maintenanceRole.trim() || null,
        jobmon: val.jobmon,
        inheritPrivileges: val.inheritPrivileges,
        ignoreDefaultData: val.ignoreDefaultData,
      })
      .subscribe({
        next: (updated) => {
          this.config.set(updated);
          this.savingConfig.set(false);
          this.snackBar.open('Configuration saved', 'Close', { duration: 3500 });
        },
        error: (err) => {
          this.savingConfig.set(false);
          this.snackBar.open(err?.error?.error ?? 'Failed to update config', 'Close', {
            duration: 6000,
          });
        },
      });
  }

  runScopedMaintenance(): void {
    this.runningOp.set('maintenance');
    this.api
      .runMaintenance({
        parentTable: this.parentTable(),
        analyze: this.maintAnalyze(),
        jobmon: true,
      })
      .subscribe({
        next: () => {
          this.runningOp.set(null);
          this.snackBar.open(`Maintenance completed for ${this.parentTable()}`, 'Close', {
            duration: 4000,
          });
          this.loadAll();
        },
        error: (err) => {
          this.runningOp.set(null);
          this.snackBar.open(err?.error?.error ?? 'Maintenance failed', 'Close', {
            duration: 6000,
          });
        },
      });
  }

  runPartitionDataBatch(): void {
    this.runningOp.set('partition-data');
    this.api
      .runPartitionData(this.parentTable(), {
        loopCount: this.dataLoopCount(),
        interval: this.dataInterval().trim() || null,
        order: this.dataOrder(),
      })
      .subscribe({
        next: () => {
          this.runningOp.set(null);
          this.snackBar.open(
            `partition_data_proc batch (${this.dataLoopCount()} loop(s)) completed`,
            'Close',
            { duration: 4000 }
          );
          this.loadAll();
        },
        error: (err) => {
          this.runningOp.set(null);
          this.snackBar.open(err?.error?.error ?? 'partition_data_proc failed', 'Close', {
            duration: 6000,
          });
        },
      });
  }

  confirmUndoPartition(): void {
    const dialogRef = this.dialog.open(UndoConfirmDialogComponent, {
      width: '480px',
      data: {
        parentTable: this.parentTable(),
        targetTable: this.undoTargetTable().trim(),
        loopCount: this.undoLoopCount(),
        keepTable: this.undoKeepTable(),
      },
    });

    dialogRef.afterClosed().subscribe((confirmed) => {
      if (!confirmed) return;
      this.runningOp.set('undo');
      this.api
        .undoPartition(this.parentTable(), {
          targetTable: this.undoTargetTable().trim() || null,
          loopCount: this.undoLoopCount(),
          keepTable: this.undoKeepTable(),
          confirm: true,
          confirmTable: this.parentTable(),
        })
        .subscribe({
          next: () => {
            this.runningOp.set(null);
            this.snackBar.open('undo_partition_proc batch completed', 'Close', { duration: 4000 });
            this.loadAll();
          },
          error: (err) => {
            this.runningOp.set(null);
            this.snackBar.open(err?.error?.error ?? 'undo_partition_proc failed', 'Close', {
              duration: 6000,
            });
          },
        });
    });
  }
}
