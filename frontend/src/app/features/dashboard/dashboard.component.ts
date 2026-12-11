import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { firstName, greeting, longDate, shortDateTime } from '../../core/ui/time';

interface Stage {
  phase: string;
  title: string;
  description: string;
}

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly auth = inject(AuthService);

  protected readonly user = this.auth.user;
  protected readonly heading = computed(() => {
    const u = this.user();
    return u ? `${greeting(u.timezone)}, ${firstName(u.name)}.` : '';
  });
  protected readonly today = computed(() => {
    const u = this.user();
    return u ? longDate(u.timezone) : '';
  });
  protected readonly memberSince = computed(() => {
    const u = this.user();
    return u ? shortDateTime(u.createdAt, u.timezone) : '';
  });

  /** Roteiro de módulos — texto informativo, sem ações simuladas. */
  protected readonly roadmap: Stage[] = [
    { phase: 'Fase 2', title: 'Organização pessoal', description: 'Tarefas, rotina, calendário, hábitos, metas e Vision Board 2027.' },
    { phase: 'Fase 3', title: 'Desenvolvimento pessoal', description: 'Finanças, faculdade e estudos, carreira, treino, diário e decisões.' },
    { phase: 'Fase 4', title: 'Assistente de IA', description: 'Análise crítica com memória estruturada e ferramentas internas.' },
    { phase: 'Fase 5', title: 'Telegram', description: 'Conversa, registros rápidos e notificações com os mesmos dados.' },
  ];
}
