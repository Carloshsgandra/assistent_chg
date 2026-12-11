import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { GoalApi } from '../../core/data/api.services';
import { AuthService } from '../../core/auth/auth.service';
import { optionLabel } from '../../core/data/labels';
import { DECISION_STATUS, Decision, DecisionApi, DecisionInput, DecisionStatus } from '../../core/data/life';
import { Goal } from '../../core/data/models';
import { formatDate, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-decisions',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Decisões</p>
        <h1 class="display">Registro de decisões</h1>
        <p class="lead">Contexto, alternativas e justificativa na hora; depois, o que aconteceu (fatos) separado do que você conclui (interpretação).</p>
      </div>
      <button type="button" class="btn primary" (click)="openNew()">Nova decisão</button>
    </header>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (items() === null) {
      <div class="skeleton"></div>
    } @else if (items()!.length === 0) {
      <div class="empty"><strong>Nenhuma decisão registrada.</strong><p>Use para escolhas importantes: emprego, curso, compra grande, mudança. Defina uma data para revisar se deu certo.</p></div>
    } @else {
      <div class="list">
        @for (d of items(); track d.id) {
          <article class="panel item" [class.due]="d.reviewDue">
            <header>
              <div>
                <span class="eyebrow">{{ statusLabel(d.status) }}@if (d.decidedOn) { · decidida em {{ date(d.decidedOn) }} }@if (d.reviewDate && d.status !== 'REVIEWED') { · revisar em {{ date(d.reviewDate) }} }</span>
                <h3>{{ d.title }}</h3>
              </div>
              <button type="button" class="btn ghost sm" (click)="openEdit(d)" [attr.aria-label]="'Abrir ' + d.title">{{ d.reviewDue ? 'Revisar' : 'Abrir' }}</button>
            </header>
            @if (d.reviewDue) { <p class="small due-text">Chegou a data de revisão. Registre o que aconteceu.</p> }
            @if (d.decision) { <p class="small"><strong>Decisão:</strong> {{ d.decision }}</p> }
            @if (d.outcome) { <p class="small"><strong>Fatos:</strong> {{ d.outcome }}</p> }
            @if (d.lessons) { <p class="small"><strong>Aprendizado:</strong> {{ d.lessons }}</p> }
          </article>
        }
      </div>
    }

    <app-dialog [heading]="editing() ? 'Decisão' : 'Nova decisão'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="dc-title">O que precisa ser decidido</label><input id="dc-title" formControlName="title" maxlength="160" /></div>
          <div class="field full"><label for="dc-context">Contexto</label><textarea id="dc-context" formControlName="context" maxlength="10000"></textarea></div>
          <div class="field full"><label for="dc-problem">Problema / o que está em jogo</label><textarea id="dc-problem" formControlName="problem" maxlength="10000"></textarea></div>
          <div class="field full"><label for="dc-alt">Alternativas consideradas</label><textarea id="dc-alt" formControlName="alternatives" maxlength="10000"></textarea></div>
          <div class="field">
            <label for="dc-status">Situação</label>
            <select id="dc-status" formControlName="status">@for (s of statuses; track s.value) { <option [value]="s.value">{{ s.label }}</option> }</select>
          </div>
          <div class="field">
            <label for="dc-goal">Objetivo relacionado</label>
            <select id="dc-goal" formControlName="goalId"><option value="">Nenhum</option>@for (g of goals(); track g.id) { <option [value]="g.id">{{ g.title }}</option> }</select>
          </div>
          @if (form.controls.status.value !== 'OPEN') {
            <div class="field full"><label for="dc-dec">Decisão tomada</label><textarea id="dc-dec" formControlName="decision" maxlength="10000"></textarea></div>
            <div class="field full"><label for="dc-just">Justificativa</label><textarea id="dc-just" formControlName="justification" maxlength="10000"></textarea></div>
            <div class="field"><label for="dc-on">Decidida em</label><input id="dc-on" type="date" [max]="today()" formControlName="decidedOn" /></div>
            <div class="field"><label for="dc-rev">Revisar em</label><input id="dc-rev" type="date" formControlName="reviewDate" /></div>
            <div class="field full"><label for="dc-out">O que aconteceu (fatos)</label><textarea id="dc-out" formControlName="outcome" maxlength="10000" placeholder="Só o observável: números, eventos, consequências."></textarea></div>
            <div class="field full"><label for="dc-les">O que você conclui (interpretação)</label><textarea id="dc-les" formControlName="lessons" maxlength="10000"></textarea></div>
          }
        </div>
        <div class="dialog-actions">
          @if (editing()) { <button type="button" class="btn ghost danger-text" (click)="remove()" [disabled]="busy()">Excluir</button> }
          <div class="right">
            <button type="button" class="btn ghost" (click)="editorOpen.set(false)">Cancelar</button>
            <button type="submit" class="btn primary" [disabled]="busy()">Salvar</button>
          </div>
        </div>
      </form>
    </app-dialog>
  `,
  styles: `
    .list { display: flex; flex-direction: column; gap: var(--space-3); }
    .item { padding: var(--space-4) var(--space-5); display: flex; flex-direction: column; gap: var(--space-2);
      header { display: flex; justify-content: space-between; align-items: flex-start; h3 { font-size: 16px; font-weight: 600; margin-top: 2px; } }
      &.due { border-color: var(--accent); } }
    .due-text { color: var(--accent-text); }
  `,
})
export class DecisionsComponent {
  private readonly api = inject(DecisionApi);
  private readonly goalApi = inject(GoalApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly statuses = DECISION_STATUS;
  protected readonly date = formatDate;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly items = signal<Decision[] | null>(null);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Decision | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    context: [''],
    problem: [''],
    alternatives: [''],
    status: ['OPEN' as DecisionStatus],
    goalId: [''],
    decision: [''],
    justification: [''],
    decidedOn: [''],
    reviewDate: [''],
    outcome: [''],
    lessons: [''],
  });

  constructor() {
    this.load();
    this.goalApi.list(undefined, 'ACTIVE').subscribe({ next: (g) => this.goals.set(g), error: () => this.goals.set([]) });
  }

  protected load(): void {
    this.error.set(null);
    this.api.list().subscribe({ next: (d) => this.items.set(d), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected statusLabel(s: DecisionStatus): string {
    return optionLabel(DECISION_STATUS, s);
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ title: '', context: '', problem: '', alternatives: '', status: 'OPEN', goalId: '', decision: '', justification: '', decidedOn: '', reviewDate: '', outcome: '', lessons: '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(d: Decision): void {
    this.editing.set(d);
    this.form.reset({
      title: d.title, context: d.context ?? '', problem: d.problem ?? '', alternatives: d.alternatives ?? '',
      // Ao abrir uma revisão vencida, já sugere passar para "Revisada".
      status: d.reviewDue ? 'REVIEWED' : d.status, goalId: d.goalId ?? '', decision: d.decision ?? '',
      justification: d.justification ?? '', decidedOn: d.decidedOn ?? '', reviewDate: d.reviewDate ?? '',
      outcome: d.outcome ?? '', lessons: d.lessons ?? '',
    });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid) return this.formError.set('Informe o que precisa ser decidido.');
    const open = v.status === 'OPEN';
    if (!open && !v.decision.trim()) return this.formError.set('Descreva o que foi decidido.');
    if (v.status === 'REVIEWED' && !v.outcome.trim()) return this.formError.set('Para revisar, registre o que aconteceu de fato.');
    if (v.decidedOn && v.decidedOn > this.today()) return this.formError.set('A data da decisão não pode ser futura.');
    if (v.decidedOn && v.reviewDate && v.reviewDate < v.decidedOn) return this.formError.set('A revisão deve ser depois da decisão.');
    const t = (s: string) => s.trim() || null;
    const input: DecisionInput = {
      title: v.title.trim(), context: t(v.context), problem: t(v.problem), alternatives: t(v.alternatives), status: v.status,
      goalId: v.goalId || null,
      decision: open ? null : t(v.decision), justification: open ? null : t(v.justification),
      decidedOn: open ? null : v.decidedOn || null, reviewDate: open ? null : v.reviewDate || null,
      outcome: open ? null : t(v.outcome), lessons: open ? null : t(v.lessons),
    };
    const d = this.editing();
    this.busy.set(true);
    (d ? this.api.update(d.id, input) : this.api.create(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Decisão salva.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(e).message);
      },
    });
  }

  protected remove(): void {
    const d = this.editing();
    if (!d || !confirm(`Excluir “${d.title}”?`)) return;
    this.api.delete(d.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.load();
      },
      error: (e: unknown) => this.formError.set(toApiError(e).message),
    });
  }
}
