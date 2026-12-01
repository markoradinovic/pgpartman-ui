import { Routes } from '@angular/router';
import { AdminLayout } from './layout/layout';

const routes: Routes = [
  {
    path: '',
    component: AdminLayout,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      {
        path: '',
        loadChildren: () => import('./modules/partman/routes'),
      },
      {
        path: '404',
        pathMatch: 'full',
        loadComponent: () => import('./modules/extras/error/features/error-404'),
      },
      { path: '**', redirectTo: '404' },
    ],
  },
];

export default routes;
