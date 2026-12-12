import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { GoalApi, TaskApi } from '../../core/data/api.services';
import { categoryLabel } from '../../core/data/labels';
import { Goal, Milestone, Task } from '../../core/data/models';
import { formatDay, todayIn } from '../../core/ui/dates';
import { shrinkImage } from '../../core/ui/image';
import { ToastService } from '../../core/ui/toast.service';
import { AuthImageComponent } from '../../shared/auth-image.component';
import { TaskEditorComponent } from '../tasks/task-editor.component';
import { TaskRowComponent } from '../tasks/task-row.component';
import { GoalFormComponent } from './goal-form.component';

/** Limite antes de reduzir no navegador; o que vai ao servidor é um JPEG de até 1600 px. */
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

@Component({
  selector: 'app-goal-detail',
  imports: [FormsModule, RouterLink, AuthImageComponent, GoalFormComponent, TaskRowComponent, TaskEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './goal-detail.component.html',
  styleUrl: './goal-detail.component.scss',
  host: { class: 'page' },
})
export class GoalDetailComponent {
  /** Parâmetro de rota :id */
  readonly id = input.required<string>();

  private readonly api = inject(GoalApi);
  private readonly taskApi = inject(TaskApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly categoryLabel = categoryLabel;
  protected readonly formatDay = formatDay;
  protected num(v: number | null | undefined): string {
    return v === null || v === undefined ? '' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v);
  }
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  protected readonly goal = signal<Goal | null>(null);
  protected readonly tasks = signal<Task[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly taskEditorOpen = signal(false);
  protected readonly editingTask = signal<Task | null>(null);

  protected readonly taskDefaults = computed(() => ({ goalId: this.goal()?.id, important: true }));
  protected readonly goalList = computed(() => { const g = this.goal(); return g ? [g] : []; });

  protected newMilestone = '';
  protected newMilestoneDate = '';

  constructor() {
    effect(() => this.load(this.id()));
  }

  protected load(id = this.id()): void {
    this.error.set(null);
    this.api.get(id).subscribe({
      next: (g) => this.goal.set(g),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
    this.loadTasks(id);
  }

  private loadTasks(id = this.id()): void {
    this.taskApi.list('OPEN', id).subscribe({ next: (t) => this.tasks.set(t), error: () => this.tasks.set([]) });
  }

  protected onSaved(goal: Goal): void {
    this.formOpen.set(false);
    this.goal.set(goal);
  }

  protected remove(): void {
    const g = this.goal();
    if (!g || !confirm(`Excluir o objetivo “${g.title}”? Marcos e imagem serão apagados; tarefas vinculadas continuam, sem vínculo.`)) return;
    this.busy.set(true);
    this.api.delete(g.id).subscribe({
      next: () => {
        this.toast.success('Objetivo excluído.');
        void this.router.navigate(['/metas']);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected onFile(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    const g = this.goal();
    if (!file || !g) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      this.toast.error('Use uma imagem JPEG, PNG ou WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      this.toast.error('A imagem deve ter no máximo 20 MB.');
      return;
    }
    this.busy.set(true);
    shrinkImage(file).then(
      (small) => this.upload(g.id, new File([small], 'objetivo.jpg', { type: 'image/jpeg' })),
      () => {
        this.busy.set(false);
        this.toast.error('Não consegui ler esta imagem. Tente JPEG ou PNG.');
      },
    );
  }

  private upload(goalId: string, file: File): void {
    this.api.setImage(goalId, file).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.goal.set(updated);
        this.toast.success('Imagem atualizada.');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected removeImage(): void {
    const g = this.goal();
    if (!g || !confirm('Remover a imagem deste objetivo?')) return;
    this.api.removeImage(g.id).subscribe({
      next: (updated) => this.goal.set(updated),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected addMilestone(): void {
    const g = this.goal();
    const title = this.newMilestone.trim();
    if (!g || !title) return;
    this.api.addMilestone(g.id, title, this.newMilestoneDate || null).subscribe({
      next: (updated) => {
        this.goal.set(updated);
        this.newMilestone = '';
        this.newMilestoneDate = '';
      },
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected toggleMilestone(m: Milestone): void {
    const g = this.goal();
    if (!g) return;
    this.api.updateMilestone(g.id, m.id, { title: m.title, dueDate: m.dueDate ?? null, done: !m.done }).subscribe({
      next: (updated) => this.goal.set(updated),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected deleteMilestone(m: Milestone): void {
    const g = this.goal();
    if (!g || !confirm(`Excluir o marco “${m.title}”?`)) return;
    this.api.deleteMilestone(g.id, m.id).subscribe({
      next: (updated) => this.goal.set(updated),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected newTask(): void {
    this.editingTask.set(null);
    this.taskEditorOpen.set(true);
  }

  protected editTask(task: Task): void {
    this.editingTask.set(task);
    this.taskEditorOpen.set(true);
  }

  protected completeTask(task: Task): void {
    this.taskApi.complete(task.id).subscribe({
      next: () => this.refreshAfterTaskChange(),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected refreshAfterTaskChange(): void {
    this.taskEditorOpen.set(false);
    this.load();
  }
}
