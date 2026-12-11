import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { TaskApi } from '../../core/data/api.services';
import { AREAS, LifeArea, RECURRENCES } from '../../core/data/labels';
import { Goal, Recurrence, Task, TaskInput } from '../../core/data/models';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

/** Criação e edição completa de uma tarefa. */
@Component({
  selector: 'app-task-editor',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog [heading]="task() ? 'Editar tarefa' : 'Nova tarefa'" [open]="open()" (closed)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (error()) { <p class="form-alert" role="alert">{{ error() }}</p> }
        <div class="form-grid">
          <div class="field full">
            <label for="t-title">Tarefa</label>
            <input id="t-title" formControlName="title" maxlength="200" [attr.aria-invalid]="invalid('title')" />
            @if (invalid('title')) { <span class="error">Descreva a tarefa.</span> }
          </div>

          <div class="field full">
            <span class="label-like">Prioridade</span>
            <div class="toggle-row">
              <label><input type="checkbox" formControlName="important" /> Importante</label>
              <label><input type="checkbox" formControlName="urgent" /> Urgente</label>
            </div>
            <span class="hint">Importante = aproxima você dos seus objetivos. Urgente = tem prazo próximo.</span>
          </div>

          <div class="field">
            <label for="t-planned">Quando vou fazer</label>
            <input id="t-planned" type="date" formControlName="plannedDate" />
          </div>
          <div class="field">
            <label for="t-due">Prazo</label>
            <input id="t-due" type="date" formControlName="dueDate" />
          </div>

          <div class="field">
            <label for="t-area">Área</label>
            <select id="t-area" formControlName="area">
              <option value="">—</option>
              @for (a of areas; track a.value) { <option [value]="a.value">{{ a.label }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="t-est">Estimativa (min)</label>
            <input id="t-est" type="number" min="1" max="1440" step="5" formControlName="estimateMinutes"
              [attr.aria-invalid]="invalid('estimateMinutes')" />
            @if (invalid('estimateMinutes')) { <span class="error">Entre 1 e 1440 minutos.</span> }
          </div>

          <div class="field">
            <label for="t-rec">Repetição</label>
            <select id="t-rec" formControlName="recurrence">
              @for (r of recurrences; track r.value) { <option [value]="r.value">{{ r.label }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="t-goal">Objetivo</label>
            <select id="t-goal" formControlName="goalId">
              <option value="">Nenhum</option>
              @for (g of goals(); track g.id) { <option [value]="g.id">{{ g.title }}</option> }
            </select>
          </div>

          <div class="field full">
            <label for="t-notes">Notas</label>
            <textarea id="t-notes" formControlName="notes" maxlength="5000"></textarea>
          </div>
        </div>

        <div class="dialog-actions">
          @if (task()) {
            <button type="button" class="btn ghost danger-text" (click)="remove()" [disabled]="busy()">Excluir</button>
          }
          <div class="right">
            <button type="button" class="btn ghost" (click)="closed.emit()">Cancelar</button>
            <button type="submit" class="btn primary" [disabled]="busy()">
              @if (busy()) { <span class="spinner" aria-hidden="true"></span> }
              Salvar
            </button>
          </div>
        </div>
      </form>
    </app-dialog>
  `,
  styles: `
    .label-like { font-size: 13px; font-weight: 500; color: var(--text-2); }
    .danger-text { color: var(--danger); }
  `,
})
export class TaskEditorComponent {
  readonly open = input(false);
  readonly task = input<Task | null>(null);
  readonly defaults = input<Partial<TaskInput>>({});
  readonly goals = input<Goal[]>([]);
  readonly closed = output<void>();
  readonly saved = output<Task>();
  readonly deleted = output<string>();

  private readonly api = inject(TaskApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly areas = AREAS;
  protected readonly recurrences = RECURRENCES;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    important: [false],
    urgent: [false],
    plannedDate: [''],
    dueDate: [''],
    area: [''],
    estimateMinutes: [null as number | null, [Validators.min(1), Validators.max(1440)]],
    recurrence: ['NONE'],
    goalId: [''],
    notes: [''],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const t = this.task();
      const d = this.defaults();
      this.error.set(null);
      this.form.reset({
        title: t?.title ?? d.title ?? '',
        important: t?.important ?? d.important ?? false,
        urgent: t?.urgent ?? d.urgent ?? false,
        plannedDate: t?.plannedDate ?? d.plannedDate ?? '',
        dueDate: t?.dueDate ?? d.dueDate ?? '',
        area: t?.area ?? d.area ?? '',
        estimateMinutes: t?.estimateMinutes ?? d.estimateMinutes ?? null,
        recurrence: t?.recurrence ?? 'NONE',
        goalId: t?.goalId ?? d.goalId ?? '',
        notes: t?.notes ?? '',
      });
    });
  }

  protected invalid(name: 'title' | 'estimateMinutes'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const input: TaskInput = {
      title: v.title.trim(),
      notes: v.notes || null,
      important: v.important,
      urgent: v.urgent,
      area: (v.area || null) as LifeArea | null,
      plannedDate: v.plannedDate || null,
      dueDate: v.dueDate || null,
      estimateMinutes: v.estimateMinutes || null,
      recurrence: v.recurrence as Recurrence,
      goalId: v.goalId || null,
    };
    this.busy.set(true);
    this.error.set(null);
    const t = this.task();
    (t ? this.api.update(t.id, input) : this.api.create(input)).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.toast.success(t ? 'Tarefa atualizada.' : 'Tarefa criada.');
        this.saved.emit(saved);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(err).message);
      },
    });
  }

  protected remove(): void {
    const t = this.task();
    if (!t || !confirm(`Excluir “${t.title}”? Isso não pode ser desfeito.`)) return;
    this.busy.set(true);
    this.api.delete(t.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Tarefa excluída.');
        this.deleted.emit(t.id);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(err).message);
      },
    });
  }
}
