import { Component } from '@angular/core';
import { Navigation } from '@/app/domains/admin/layout/ui/navigation';

@Component({
  selector: 'admin-sidebar',
  imports: [Navigation],
  host: {
    class: 'flex w-full flex-auto flex-col',
  },
  template: `
    <!-- Header -->
    <div class="relative flex items-center gap-x-2.5 pt-5 pr-4 pb-0 pl-6">
      <!-- Logo -->
      <img
        src="/images/logo/logo.svg"
        class="size-8"
        alt="pg_partman Admin logo"
      />

      <div class="flex flex-col">
        <div
          class="text-on-surface text-lg leading-none font-bold tracking-wider"
        >
          pg_partman
        </div>
        <div class="font-mono text-2xs leading-3 font-medium tracking-tighter">
          Admin UI
        </div>
      </div>
    </div>

    <!-- Navigation -->
    <navigation class="mt-8 mb-4 flex-auto" />
  `,
})
export class AdminSidebar {}
