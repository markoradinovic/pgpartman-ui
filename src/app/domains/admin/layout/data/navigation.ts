import { IsActiveMatchOptions } from '@angular/router';

export type NavigationItem = {
  id: string;
  label: string;
  description?: string;
  route?: string;
  icon?: string;
  badge?: string;
  children?: NavigationItem[];
  disabled?: boolean;
  expanded?: boolean;
  activeOptions?: { exact: boolean } | IsActiveMatchOptions;
};

export const NAVIGATION: NavigationItem[] = [
  {
    id: 'partman',
    label: 'pg_partman',
    description: 'PostgreSQL Partition Manager',
    children: [
      {
        id: 'partman/overview',
        label: 'Overview',
        icon: 'layout-dashboard',
        route: '/admin/overview',
      },
      {
        id: 'partman/partitions',
        label: 'Partition Sets',
        icon: 'layers',
        route: '/admin/partitions',
        activeOptions: { exact: false },
      },
      {
        id: 'partman/create',
        label: 'Create Partition Set',
        icon: 'circle-plus',
        route: '/admin/create',
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    description: 'Database & extension status',
    children: [
      {
        id: 'system/settings',
        label: 'Connection Info',
        icon: 'database',
        route: '/admin/settings',
      },
    ],
  },
];
