import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { PartmanApiService } from '../../partman-api.service';
import { HealthStatus, OverviewSummary, formatBytes } from '../../partman.types';

@Component({
  selector: 'app-partman-overview',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatCheckboxModule,
    MatSnackBarModule,
  ],
  templateUrl: './overview.component.html',
})
export class OverviewComponent implements OnInit {
  private readonly api = inject(PartmanApiService);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly loading = signal(true);
  protected readonly runningMaintenance = signal(false);
  protected readonly analyzeOnRun = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly health = signal<HealthStatus | null>(null);
  protected readonly summary = signal<OverviewSummary | null>(null);

  protected readonly formatBytes = formatBytes;

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.error.set(null);

    this.api.getHealth().subscribe({
      next: (health) => {
        this.health.set(health);
        if (!health.connected || !health.partConfigExists) {
          this.loading.set(false);
          return;
        }
        this.api.getOverview().subscribe({
          next: (summary) => {
            this.summary.set(summary);
            this.loading.set(false);
          },
          error: (err) => {
            this.error.set(err?.error?.error ?? err?.message ?? 'Failed to load pg_partman overview');
            this.loading.set(false);
          },
        });
      },
      error: (err) => {
        this.health.set(err?.error ?? null);
        this.error.set(err?.error?.error ?? 'Cannot reach PostgreSQL backend');
        this.loading.set(false);
      },
    });
  }

  runGlobalMaintenance(): void {
    this.runningMaintenance.set(true);
    this.api.runMaintenance({ analyze: this.analyzeOnRun(), jobmon: true }).subscribe({
      next: () => {
        this.runningMaintenance.set(false);
        this.snackBar.open('Global pg_partman maintenance completed', 'Close', { duration: 4000 });
        this.refresh();
      },
      error: (err) => {
        this.runningMaintenance.set(false);
        this.snackBar.open(
          err?.error?.error ?? 'Maintenance failed',
          'Close',
          { duration: 6000 }
        );
      },
    });
  }
}
