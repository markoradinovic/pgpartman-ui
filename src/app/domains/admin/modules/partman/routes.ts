import { Routes } from '@angular/router';

const routes: Routes = [
  {
    path: 'overview',
    loadComponent: () =>
      import('./features/overview/overview.component').then((m) => m.OverviewComponent),
  },
  {
    path: 'partitions',
    loadComponent: () =>
      import('./features/partition-list/partition-list.component').then(
        (m) => m.PartitionListComponent
      ),
  },
  {
    path: 'partitions/:parentTable',
    loadComponent: () =>
      import('./features/partition-detail/partition-detail.component').then(
        (m) => m.PartitionDetailComponent
      ),
  },
  {
    path: 'create',
    loadComponent: () =>
      import('./features/create-parent/create-parent.component').then(
        (m) => m.CreateParentComponent
      ),
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./features/settings/settings.component').then((m) => m.SettingsComponent),
  },
];

export default routes;
