import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/auth/auth.guards';

export const routes: Routes = [
  {
    path: 'entrar',
    canActivate: [guestGuard],
    title: 'Entrar · Assistente CG',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'criar-conta',
    canActivate: [guestGuard],
    title: 'Criar conta · Assistente CG',
    loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Painel · Assistente CG',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'tarefas',
        title: 'Tarefas · Assistente CG',
        loadComponent: () => import('./features/tasks/tasks.component').then((m) => m.TasksComponent),
      },
      {
        path: 'agenda',
        title: 'Agenda · Assistente CG',
        loadComponent: () => import('./features/agenda/agenda.component').then((m) => m.AgendaComponent),
      },
      {
        path: 'habitos',
        title: 'Hábitos · Assistente CG',
        loadComponent: () => import('./features/habits/habits.component').then((m) => m.HabitsComponent),
      },
      {
        path: 'metas',
        title: 'Objetivos · Assistente CG',
        loadComponent: () => import('./features/goals/goals.component').then((m) => m.GoalsComponent),
      },
      {
        path: 'metas/:id',
        title: 'Objetivo · Assistente CG',
        loadComponent: () => import('./features/goals/goal-detail.component').then((m) => m.GoalDetailComponent),
      },
      {
        path: 'financas/importar',
        title: 'Importar extrato · Assistente CG',
        loadComponent: () => import('./features/finance/import.component').then((m) => m.FinanceImportComponent),
      },
      {
        path: 'relatorios',
        title: 'Relatórios · Assistente CG',
        loadComponent: () => import('./features/reports/reports.component').then((m) => m.ReportsComponent),
      },
      {
        path: 'financas',
        title: 'Finanças · Assistente CG',
        loadComponent: () => import('./features/finance/finance.component').then((m) => m.FinanceComponent),
      },
      {
        path: 'estudos',
        title: 'Estudos · Assistente CG',
        loadComponent: () => import('./features/studies/studies.component').then((m) => m.StudiesComponent),
      },
      {
        path: 'carreira',
        title: 'Carreira · Assistente CG',
        loadComponent: () => import('./features/career/career.component').then((m) => m.CareerComponent),
      },
      {
        path: 'foco',
        title: 'Foco · Assistente CG',
        loadComponent: () => import('./features/focus/focus.component').then((m) => m.FocusComponent),
      },
      {
        path: 'saude',
        title: 'Saúde · Assistente CG',
        loadComponent: () => import('./features/health/health.component').then((m) => m.HealthComponent),
      },
      {
        path: 'diario',
        title: 'Diário · Assistente CG',
        loadComponent: () => import('./features/journal/journal.component').then((m) => m.JournalComponent),
      },
      {
        path: 'decisoes',
        title: 'Decisões · Assistente CG',
        loadComponent: () => import('./features/decisions/decisions.component').then((m) => m.DecisionsComponent),
      },
      {
        path: 'assistente',
        title: 'Assistente · Assistente CG',
        loadComponent: () => import('./features/assistant/assistant.component').then((m) => m.AssistantComponent),
      },
      {
        path: 'revisao',
        title: 'Revisão · Assistente CG',
        loadComponent: () => import('./features/reviews/review.component').then((m) => m.ReviewComponent),
      },
      {
        path: 'configuracoes',
        title: 'Configurações · Assistente CG',
        loadComponent: () =>
          import('./features/settings/settings.component').then((m) => m.SettingsComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
