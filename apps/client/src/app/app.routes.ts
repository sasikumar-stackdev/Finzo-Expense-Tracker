import { Routes } from '@angular/router';
import { TabsLayoutComponent } from './features/shell/tabs-layout.component';

export const appRoutes: Routes = [
  {
    path: 'tabs',
    component: TabsLayoutComponent,
    children: [
      {
        path: 'records',
        loadComponent: () => import('./features/records/records.page').then((m) => m.RecordsPage)
      },
      {
        path: 'analysis',
        loadComponent: () => import('./features/analysis/analysis.page').then((m) => m.AnalysisPage)
      },
      {
        path: 'budgets',
        loadComponent: () => import('./features/budgets/budgets.page').then((m) => m.BudgetsPage)
      },
      {
        path: 'accounts',
        loadComponent: () => import('./features/accounts/accounts.page').then((m) => m.AccountsPage)
      },
      {
        path: 'categories',
        loadComponent: () => import('./features/categories/categories.page').then((m) => m.CategoriesPage)
      },
      {
        path: 'splits',
        loadComponent: () => import('./features/splits/splits.page').then((m) => m.SplitsPage)
      },
      {
        path: 'settings',
        loadComponent: () => import('./features/settings/settings.page').then((m) => m.SettingsPage)
      },
      {
        path: '',
        redirectTo: 'records',
        pathMatch: 'full'
      }
    ]
  },
  {
    path: '',
    redirectTo: '/tabs/records',
    pathMatch: 'full'
  },
  {
    path: '**',
    redirectTo: '/tabs/records'
  }
];
