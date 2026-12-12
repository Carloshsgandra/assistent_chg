import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { DashboardApi, HabitApi, TaskApi } from '../../core/data/api.services';
import { categoryLabel } from '../../core/data/labels';
import { Dashboard, Task } from '../../core/data/models';
import { formatMinutes, hhmm } from '../../core/ui/dates';
import { firstName, greeting, longDate } from '../../core/ui/time';
import { ToastService } from '../../core/ui/toast.service';
import { AuthImageComponent } from '../../shared/auth-image.component';
import { TaskRowComponent } from '../tasks/task-row.component';

/** Painel do dia: tudo vem de /api/dashboard; nada é estimado no cliente. */
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, TaskRowComponent, AuthImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly auth = inject(AuthService);
  private readonly api = inject(DashboardApi);
  private readonly taskApi = inject(TaskApi);
  private readonly habitApi = inject(HabitApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly hhmm = hhmm;
  protected readonly formatMinutes = formatMinutes;
  protected readonly categoryLabel = categoryLabel;

  protected readonly user = this.auth.user;
  protected readonly heading = computed(() => {
    const u = this.user();
    return u ? `${greeting(u.timezone)}, ${firstName(u.name)}.` : '';
  });
  protected readonly todayLabel = computed(() => {
    const u = this.user();
    return u ? longDate(u.timezone) : '';
  });

  protected readonly data = signal<Dashboard | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly priorityIds = computed(() => new Set(this.data()?.priorities.map((p) => p.id) ?? []));
  protected readonly loadMinutes = computed(() => {
    const l = this.data()?.load;
    return l ? l.eventMinutes + (l.travelMinutes ?? 0) + l.taskMinutes : 0;
  });
  protected readonly isEmpty = computed(() => {
    const d = this.data();
    return !!d && !d.events.length && !d.todayTasks.length && !d.overdueTasks.length && !d.habits.length && !d.goals.length
      && !d.priorities.length;
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.today().subscribe({
      next: (d) => this.data.set(d),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected toggleTask(task: Task): void {
    const req: Observable<unknown> = task.status === 'DONE' ? this.taskApi.reopen(task.id) : this.taskApi.complete(task.id);
    req.subscribe({ next: () => this.load(), error: (err: unknown) => this.toast.error(toApiError(err).message) });
  }

  protected editTask(): void {
    void this.router.navigate(['/tarefas'], { queryParams: { visao: 'TODAY' } });
  }

  protected togglePriority(task: Task): void {
    const ids = [...this.priorityIds()];
    const next = this.priorityIds().has(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id];
    if (next.length > 3) {
      this.toast.error('Máximo de três prioridades por dia.');
      return;
    }
    this.taskApi.setPriorities(next).subscribe({
      next: () => this.load(),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected toggleHabit(h: { id: string; done: boolean }): void {
    const d = this.data();
    if (!d) return;
    const req = h.done ? this.habitApi.uncheck(h.id, d.date) : this.habitApi.check(h.id, d.date);
    req.subscribe({ next: () => this.load(), error: (err: unknown) => this.toast.error(toApiError(err).message) });
  }
}
