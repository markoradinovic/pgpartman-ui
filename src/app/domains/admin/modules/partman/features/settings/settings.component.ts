import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PartmanApiService } from '../../partman-api.service';
import { HealthStatus } from '../../partman.types';

@Component({
  selector: 'app-partman-settings',
  imports: [CommonModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './settings.component.html',
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(PartmanApiService);

  protected readonly loading = signal(true);
  protected readonly health = signal<HealthStatus | null>(null);

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.api.getHealth().subscribe({
      next: (res) => {
        this.health.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.health.set(
          err?.error ?? {
            connected: false,
            postgresVersion: null,
            partmanVersion: null,
            partmanSchema: 'partman',
            partConfigExists: false,
            bgwActive: false,
            pgCronInstalled: false,
            error: err?.message ?? 'Connection failed',
          }
        );
        this.loading.set(false);
      },
    });
  }
}
