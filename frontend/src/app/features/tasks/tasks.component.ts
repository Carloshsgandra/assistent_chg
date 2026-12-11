import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { GoalApi, TaskApi } from '../../core/data/api.services';
import { Goal, Task, TaskInput, TaskView } from '../../core/data/models';
import { todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { TaskEditorComponent } from './task-editor.component';
import { TaskRowComponent } from './task-row.component';

const VIEWS: { value: TaskView; label: string; empty: string }[] = [
  { value: 'TODAY', label: 'Hoje', empty: 'Nada planejado para hoje. Adicione o que precisa sair do papel.' },
  { value: 'UPCOMING', label: 'Próximas', empty: 'Nenhuma tarefa com data futura.' },
  { value: 'OVERDUE', label: 'Atrasadas', empty: 'Nenhuma tarefa atrasada.' },
  { value: 'NO_DATE', label: 'Sem data', empty: 'Nenhuma tarefa sem data. Tarefas sem data tendem a nunca acontecer.' },
  { value: 'OPEN', label: 'Todas', empty: 'Nenhuma tarefa em aberto.' },
  { value: 'DONE', label: 'Concluídas', empty: 'Nada concluído ainda.' },
];

@Component({
  selector: 'app-tasks',
  imports: [FormsModule, TaskRowComponent, TaskEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.scss',
  host: { class: 'page' },
})
export class TasksComponent {
  private readonly taskApi = inject(TaskApi);
  private readonly goalApi = inject(GoalApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  /** Query param ?visao= */
  readonly visao = input<string>();

  protected readonly views = VIEWS;
  protected readonly view = computed<TaskView>(() => {
    const v = this.visao() as TaskView;
    return VIEWS.some((x) => x.value === v) ? v : 'TODAY';
  });
  protected readonly emptyText = computed(() => VIEWS.find((v) => v.value === this.view())!.empty);
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  protected readonly tasks = signal<Task[] | null>(null);
  protected readonly priorities = signal<Task[]>([]);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly priorityIds = computed(() => new Set(this.priorities().map((p) => p.id)));

  protected quickTitle = '';
  protected readonly adding = signal(false);

  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Task | null>(null);
  protected readonly editorDefaults = signal<Partial<TaskInput>>({});

  constructor() {
    effect(() => this.load(this.view()));
    this.goalApi.list(undefined, 'ACTIVE').subscribe({ next: (g) => this.goals.set(g), error: () => this.goals.set([]) });
  }

  protected setView(view: TaskView): void {
    void this.router.navigate([], { queryParams: { visao: view }, replaceUrl: true });
  }

  protected load(view: TaskView = this.view()): void {
    this.loadError.set(null);
    forkJoin({ list: this.taskApi.list(view), priorities: this.taskApi.priorities() }).subscribe({
      next: ({ list, priorities }) => {
        this.tasks.set(list);
        this.priorities.set(priorities);
      },
      error: (err: unknown) => this.loadError.set(toApiError(err).message),
    });
  }

  protected quickAdd(): void {
    const title = this.quickTitle.trim();
    if (!title) return;
    this.adding.set(true);
    const plannedDate = this.view() === 'TODAY' ? this.today() : null;
    this.taskApi.create({ title, important: false, urgent: false, recurrence: 'NONE', plannedDate }).subscribe({
      next: () => {
        this.quickTitle = '';
        this.adding.set(false);
        this.load();
      },
      error: (err: unknown) => {
        this.adding.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected openNew(): void {
    this.editing.set(null);
    this.editorDefaults.set(this.view() === 'TODAY' ? { plannedDate: this.today() } : {});
    this.editorOpen.set(true);
  }

  protected openEdit(task: Task): void {
    this.editing.set(task);
    this.editorOpen.set(true);
  }

  protected onSaved(): void {
    this.editorOpen.set(false);
    this.load();
  }

  protected toggle(task: Task): void {
    if (task.status === 'DONE') {
      this.taskApi.reopen(task.id).subscribe({
        next: () => this.load(),
        error: (err: unknown) => this.toast.error(toApiError(err).message),
      });
      return;
    }
    this.taskApi.complete(task.id).subscribe({
      next: (res) => {
        this.toast.success(res.next ? 'Concluída. Próxima ocorrência criada.' : 'Tarefa concluída.');
        this.load();
      },
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected togglePriority(task: Task): void {
    const ids = this.priorities().map((p) => p.id);
    const next = this.priorityIds().has(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id];
    if (next.length > 3) {
      this.toast.error('Máximo de três prioridades por dia. Remova uma antes de escolher outra.');
      return;
    }
    this.taskApi.setPriorities(next).subscribe({
      next: (list) => this.priorities.set(list),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }
}
