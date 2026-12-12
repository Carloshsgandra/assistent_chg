import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

import { AuthService } from '../core/auth/auth.service';
import { ThemeService } from '../core/theme/theme.service';
import { firstName } from '../core/ui/time';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  exact: boolean;
  /** Título do grupo, exibido antes do primeiro item do grupo. */
  section?: string;
}

import { LogoComponent } from '../shared/logo.component';
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  host: { '(document:keydown.escape)': 'menuOpen.set(false)' },
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected readonly menuOpen = signal(false);
  protected readonly loggingOut = signal(false);
  protected readonly firstName = firstName;

  /** Apenas módulos já implementados aparecem na navegação. */
  protected readonly nav: NavItem[] = [
    { path: '/', label: 'Painel', icon: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10', exact: true },
    { path: '/assistente', label: 'Assistente', icon: 'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2zM8 9h8M8 13h5', exact: false },
    { path: '/revisao', label: 'Revisão', icon: 'M3 3v18h18M7 15l4-4 3 3 5-6', exact: false },
    { path: '/relatorios', label: 'Relatórios', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2', exact: false },
    { section: 'Organização', path: '/tarefas', label: 'Tarefas', icon: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2h9', exact: false },
    { path: '/agenda', label: 'Agenda', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', exact: false },
    { path: '/foco', label: 'Foco', icon: 'M12 22a9 9 0 100-18 9 9 0 000 18zM12 9v4l2 2M9 2h6', exact: false },
    { path: '/habitos', label: 'Hábitos', icon: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 100 8 4 4 0 000-8z', exact: false },
    { path: '/metas', label: 'Objetivos', icon: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 18a6 6 0 100-12 6 6 0 000 12zM12 14a2 2 0 100-4 2 2 0 000 4z', exact: false },
    { section: 'Desenvolvimento', path: '/financas', label: 'Finanças', icon: 'M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6', exact: false },
    { path: '/estudos', label: 'Estudos', icon: 'M2 6l10-4 10 4-10 4L2 6zM6 8v6c0 1.7 2.7 3 6 3s6-1.3 6-3V8M22 6v6', exact: false },
    { path: '/carreira', label: 'Carreira', icon: 'M4 7h16a1 1 0 011 1v11a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1zM9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18', exact: false },
    { path: '/saude', label: 'Saúde', icon: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z', exact: false },
    { path: '/diario', label: 'Diário', icon: 'M4 4h12a4 4 0 014 4v12H8a4 4 0 01-4-4V4zM8 9h8M8 13h6', exact: false },
    { path: '/decisoes', label: 'Decisões', icon: 'M12 3v18M5 8l7-5 7 5M5 8l-2 6h4L5 8zM19 8l-2 6h4l-2-6z', exact: false },
    {
      section: 'Conta',
      path: '/configuracoes',
      label: 'Configurações',
      icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
      exact: false,
    },
  ];

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));
  }

  protected logout(): void {
    this.loggingOut.set(true);
    this.auth.logout().subscribe();
  }
}
