import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDivider } from '@angular/material/list';
import {
  MatSidenav,
  MatSidenavContainer,
  MatSidenavContent,
} from '@angular/material/sidenav';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterOutlet } from '@angular/router';
import { Media } from '@/app/core/media';
import { Assistant } from '@/app/domains/admin/layout/ui/assistant';
import { SchemeSwitcher } from '@/app/domains/admin/layout/ui/scheme-switcher';
import { AdminSidebar } from '@/app/domains/admin/layout/ui/sidebar';

@Component({
  selector: 'admin-layout',
  imports: [
    MatIconModule,
    MatButtonModule,
    MatTooltip,
    RouterOutlet,
    MatSidenavContainer,
    MatSidenav,
    MatSidenavContent,
    AdminSidebar,
    SchemeSwitcher,
    Assistant,
    MatDivider,
  ],
  template: `
    <mat-sidenav-container>
      <mat-sidenav
        class="w-70 border-r border-neutral-200 scheme-dark dark:border-neutral-800 dark:bg-neutral-900 print:hidden"
        [mode]="isMobile() ? 'over' : 'side'"
        [opened]="!isMobile()"
        [disableClose]="!isMobile()"
        fixedInViewport
        #sidenav="matSidenav"
      >
        <admin-sidebar />
      </mat-sidenav>

      <mat-sidenav
        class="w-96 max-w-full border-l border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900 print:hidden"
        position="end"
        [mode]="isMobile() ? 'over' : 'side'"
        fixedInViewport
        #copilotSidenav="matSidenav"
      >
        <assistant
          [opened]="copilotSidenav.opened"
          (closeRequested)="copilotSidenav.close()"
        />
      </mat-sidenav>

      <mat-sidenav-content
        class="flex flex-col lg:h-dvh lg:overflow-hidden print:ml-0! print:h-auto print:overflow-visible"
      >
        <!-- Toolbar -->
        <div class="flex items-center border-b px-4 py-2.5 print:hidden">
          <button
            matIconButton
            (click)="sidenav.toggle()"
          >
            <mat-icon svgIcon="panel-left" />
          </button>

          <!-- Spacer -->
          <div class="flex-auto"></div>

          <div class="flex items-center gap-x-2">
            <scheme-switcher />
            <mat-divider
              vertical
              class="mx-1 h-5"
            />
            <button
              matIconButton
              [matTooltip]="'pg_partman Copilot'"
              (click)="copilotSidenav.toggle()"
            >
              <mat-icon
                class="text-primary-600"
                svgIcon="sparkles"
              />
            </button>
          </div>
        </div>

        <!-- Content -->
        <div
          class="flex flex-col lg:min-h-0 lg:flex-auto lg:overflow-auto print:overflow-visible"
        >
          <router-outlet />
        </div>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
})
export class AdminLayout {
  // Dependencies
  private media = inject(Media);

  // State
  protected isMobile = computed(() =>
    this.media.match(`(max-width: 1023px)`)()
  );
}
