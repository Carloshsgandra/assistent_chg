import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { GoalApi } from '../../core/data/api.services';
import { GOAL_CATEGORIES, GoalCategory } from '../../core/data/labels';
import { Goal, GoalInput, GoalStatus } from '../../core/data/models';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-goal-form',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog [heading]="goal() ? 'Editar objetivo' : 'Novo objetivo'" [open]="open()" (closed)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (error()) { <p class="form-alert" role="alert">{{ error() }}</p> }
        <div class="form-grid">
          <div class="field full">
            <label for="g-title">Objetivo</label>
            <input id="g-title" formControlName="title" maxlength="160" placeholder="Ex.: Correr uma meia maratona"
              [attr.aria-invalid]="invalid('title')" />
            @if (invalid('title')) { <span class="error">Descreva o objetivo.</span> }
          </div>
          <div class="field">
            <label for="g-cat">Categoria</label>
            <select id="g-cat" formControlName="category">
              @for (c of categories; track c.value) { <option [value]="c.value">{{ c.label }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="g-status">Situação</label>
            <select id="g-status" formControlName="status">
              <option value="ACTIVE">Em andamento</option>
              <option value="ACHIEVED">Conquistado</option>
              <option value="ABANDONED">Abandonado</option>
            </select>
          </div>
          <div class="field">
            <label for="g-year">Ano</label>
            <input id="g-year" type="number" min="2020" max="2100" formControlName="targetYear" [attr.aria-invalid]="invalid('targetYear')" />
          </div>
          <div class="field">
            <label for="g-q">Trimestre</label>
            <select id="g-q" formControlName="targetQuarter">
              <option value="">Ano todo</option>
              <option value="1">1º trimestre</option><option value="2">2º trimestre</option>
              <option value="3">3º trimestre</option><option value="4">4º trimestre</option>
            </select>
          </div>
          <div class="field full">
            <label for="g-deadline">Prazo (opcional)</label>
            <input id="g-deadline" type="date" formControlName="deadline" />
          </div>
          <div class="field full">
            <label for="g-why">Por que isso importa</label>
            <textarea id="g-why" formControlName="motivation" maxlength="2000" placeholder="O motivo é o que sustenta nos dias difíceis."></textarea>
          </div>
          <fieldset class="full metric">
            <legend>Métrica (opcional)</legend>
            <p class="hint">Para objetivos mensuráveis: reserva, peso, livros… O progresso passa a ser calculado por ela.</p>
            <div class="form-grid">
              <div class="field"><label for="g-unit">Unidade</label><input id="g-unit" formControlName="metricUnit" maxlength="40" placeholder="R$, kg, livros" /></div>
              <div class="field"><label for="g-start">Valor inicial</label><input id="g-start" type="number" step="0.01" formControlName="metricStart" /></div>
              <div class="field"><label for="g-cur">Valor atual</label><input id="g-cur" type="number" step="0.01" formControlName="metricCurrent" /></div>
              <div class="field"><label for="g-target">Meta</label><input id="g-target" type="number" step="0.01" formControlName="metricTarget" /></div>
            </div>
          </fieldset>
          <div class="field full">
            <label for="g-desc">Descrição</label>
            <textarea id="g-desc" formControlName="description" maxlength="5000"></textarea>
          </div>
        </div>
        <div class="dialog-actions">
          <div class="right">
            <button type="button" class="btn ghost" (click)="closed.emit()">Cancelar</button>
            <button type="submit" class="btn primary" [disabled]="busy()">Salvar</button>
          </div>
        </div>
      </form>
    </app-dialog>
  `,
  styles: `
    .metric { border: 1px solid var(--border); border-radius: var(--radius); padding: var(--space-3) var(--space-4) var(--space-4); margin: 0;
      legend { font-size: 13px; font-weight: 500; color: var(--text-2); padding: 0 4px; }
      .hint { margin-bottom: var(--space-3); } }
  `,
})
export class GoalFormComponent {
  readonly open = input(false);
  readonly goal = input<Goal | null>(null);
  readonly defaultYear = input.required<number>();
  readonly closed = output<void>();
  readonly saved = output<Goal>();

  private readonly api = inject(GoalApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly categories = GOAL_CATEGORIES;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    category: ['PERSONAL_GROWTH'],
    status: ['ACTIVE'],
    targetYear: [2026, [Validators.required, Validators.min(2020), Validators.max(2100)]],
    targetQuarter: [''],
    deadline: [''],
    motivation: [''],
    description: [''],
    metricUnit: [''],
    metricStart: [null as number | null],
    metricCurrent: [null as number | null],
    metricTarget: [null as number | null],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const g = this.goal();
      this.error.set(null);
      this.form.reset({
        title: g?.title ?? '',
        category: g?.category ?? 'PERSONAL_GROWTH',
        status: g?.status ?? 'ACTIVE',
        targetYear: g?.targetYear ?? this.defaultYear(),
        targetQuarter: g?.targetQuarter ? String(g.targetQuarter) : '',
        deadline: g?.deadline ?? '',
        motivation: g?.motivation ?? '',
        description: g?.description ?? '',
        metricUnit: g?.metricUnit ?? '',
        metricStart: g?.metricStart ?? null,
        metricCurrent: g?.metricCurrent ?? null,
        metricTarget: g?.metricTarget ?? null,
      });
    });
  }

  protected invalid(name: 'title' | 'targetYear'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const hasMetric = v.metricStart !== null || v.metricCurrent !== null || v.metricTarget !== null;
    if (hasMetric && v.metricTarget === null) {
      this.error.set('Informe a meta da métrica, ou deixe os valores em branco.');
      return;
    }
    const input: GoalInput = {
      title: v.title.trim(),
      category: v.category as GoalCategory,
      status: v.status as GoalStatus,
      targetYear: Number(v.targetYear),
      targetQuarter: v.targetQuarter ? Number(v.targetQuarter) : null,
      deadline: v.deadline || null,
      motivation: v.motivation || null,
      description: v.description || null,
      metricUnit: v.metricUnit || null,
      metricStart: v.metricStart,
      metricCurrent: v.metricCurrent,
      metricTarget: v.metricTarget,
    };
    this.busy.set(true);
    this.error.set(null);
    const g = this.goal();
    (g ? this.api.update(g.id, input) : this.api.create(input)).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.toast.success(g ? 'Objetivo atualizado.' : 'Objetivo criado.');
        this.saved.emit(saved);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(err).message);
      },
    });
  }
}
