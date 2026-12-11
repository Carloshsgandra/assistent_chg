import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { GoalApi } from '../../core/data/api.services';
import { GOAL_CATEGORIES, categoryLabel } from '../../core/data/labels';
import { Goal } from '../../core/data/models';
import { todayIn } from '../../core/ui/dates';
import { AuthImageComponent } from '../../shared/auth-image.component';
import { GoalFormComponent } from './goal-form.component';

/** Vision Board: objetivos do ano agrupados por categoria, com imagem e progresso. */
@Component({
  selector: 'app-goals',
  imports: [RouterLink, AuthImageComponent, GoalFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './goals.component.html',
  styleUrl: './goals.component.scss',
  host: { class: 'page wide' },
})
export class GoalsComponent {
  private readonly api = inject(GoalApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly categoryLabel = categoryLabel;
  protected readonly currentYear = computed(() => Number(todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo').slice(0, 4)));
  protected readonly year = signal(this.currentYear());
  protected readonly goals = signal<Goal[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly formOpen = signal(false);

  protected readonly groups = computed(() => {
    const list = this.goals() ?? [];
    return GOAL_CATEGORIES.map((c) => ({ ...c, goals: list.filter((g) => g.category === c.value) })).filter((g) => g.goals.length);
  });
  protected readonly summary = computed(() => {
    const list = this.goals() ?? [];
    return {
      total: list.length,
      achieved: list.filter((g) => g.status === 'ACHIEVED').length,
      withoutPlan: list.filter((g) => g.status === 'ACTIVE' && !g.hasPlan).length,
    };
  });

  constructor() {
    effect(() => this.load(this.year()));
  }

  protected load(year = this.year()): void {
    this.error.set(null);
    this.api.list(year).subscribe({
      next: (g) => this.goals.set(g),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected onCreated(goal: Goal): void {
    this.formOpen.set(false);
    void this.router.navigate(['/metas', goal.id]);
  }
}
