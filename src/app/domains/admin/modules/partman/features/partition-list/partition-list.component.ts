import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { PartmanApiService } from '../../partman-api.service';
import { PartConfigRow, formatBytes } from '../../partman.types';

@Component({
  selector: 'app-partman-partition-list',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSnackBarModule,
    MatTableModule,
  ],
  templateUrl: './partition-list.component.html',
})
export class PartitionListComponent implements OnInit {
  private readonly api = inject(PartmanApiService);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly configs = signal<PartConfigRow[]>([]);
  protected readonly searchTerm = signal('');
  protected readonly typeFilter = signal<'all' | 'range' | 'list'>('all');
  protected readonly maintenanceFilter = signal<'all' | 'on' | 'off'>('all');
  protected readonly runningTable = signal<string | null>(null);

  protected readonly displayedColumns = [
    'parentTable',
    'control',
    'partitionType',
    'partitionInterval',
    'premake',
    'retention',
    'childCount',
    'totalSizeBytes',
    'automaticMaintenance',
    'actions',
  ];

  protected readonly filteredConfigs = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const typeF = this.typeFilter();
    const maintF = this.maintenanceFilter();

    return this.configs().filter((row) => {
      if (typeF !== 'all' && row.partitionType !== typeF) return false;
      if (maintF !== 'all' && row.automaticMaintenance !== maintF) return false;
      if (!term) return true;
      return (
        row.parentTable.toLowerCase().includes(term) ||
        row.control.toLowerCase().includes(term)
      );
    });
  });

  protected readonly formatBytes = formatBytes;

  ngOnInit(): void {
    this.loadConfigs();
  }

  loadConfigs(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getConfigs().subscribe({
      next: (rows) => {
        this.configs.set(rows);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.error ?? 'Failed to load partition configurations');
        this.loading.set(false);
      },
    });
  }

  runScopedMaintenance(parentTable: string): void {
    this.runningTable.set(parentTable);
    this.api.runMaintenance({ parentTable, analyze: false, jobmon: true }).subscribe({
      next: () => {
        this.runningTable.set(null);
        this.snackBar.open(`Maintenance completed for ${parentTable}`, 'Close', { duration: 4000 });
        this.loadConfigs();
      },
      error: (err) => {
        this.runningTable.set(null);
        this.snackBar.open(err?.error?.error ?? 'Maintenance failed', 'Close', { duration: 6000 });
      },
    });
  }
}
