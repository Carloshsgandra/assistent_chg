import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { optionLabel } from '../../core/data/labels';
import { AuthService } from '../../core/auth/auth.service';
import { ASSESSMENT_KINDS, Assessment, AssessmentInput, AssessmentKind, StudiesApi, Subject } from '../../core/data/studies';
import { formatDate, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-assessments',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <div class="tabs" role="tablist" aria-label="Filtro">
        <button type="button" role="tab" [attr.aria-selected]="filter() === 'open'" (click)="filter.set('open')">Pendentes</button>
        <button type="button" role="tab" [attr.aria-selected]="filter() === 'done'" (click)="filter.set('done')">Concluídas</button>
      </div>
      <p></p>
      <button type="button" class="btn primary" (click)="openNew()" [disabled]="!active().length">Nova avaliação</button>
    </div>
    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (items() === null) {
      <div class="skeleton"></div>
    } @else if (visible().length === 0) {
      <div class="empty"><strong>{{ filter() === 'open' ? 'Nenhuma prova ou trabalho pendente.' : 'Nenhuma avaliação concluída.' }}</strong>
        @if (!active().length) { <p>Cadastre uma disciplina primeiro.</p> }</div>
    } @else {
      <div class="panel list">
        <ul class="rows">
          @for (a of visible(); track a.id) {
            <li>
              <div class="grow">
                <div>{{ a.title }}</div>
                <div class="meta">{{ a.subjectName }} · {{ kindLabel(a.kind) }} · <span [class.danger-text]="a.overdue">{{ date(a.dueDate) }}@if (a.overdue) { (prazo vencido) }</span>@if (a.weight) { · peso {{ a.weight }} }</div>
              </div>
              @if (a.grade !== null && a.grade !== undefined) { <strong>{{ a.grade }}/{{ a.maxGrade }}</strong> }
              <button type="button" class="btn ghost sm" (click)="openEdit(a)" [attr.aria-label]="'Editar ' + a.title">Editar</button>
            </li>
          }
        </ul>
      </div>
    }

    <app-dialog [heading]="editing() ? 'Editar avaliação' : 'Nova avaliação'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="as-title">Título</label><input id="as-title" formControlName="title" maxlength="160" placeholder="Ex.: P1, Lista 3" /></div>
          <div class="field">
            <label for="as-subject">Disciplina</label>
            <select id="as-subject" formControlName="subjectId">@for (s of subjects(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }</select>
          </div>
          <div class="field">
            <label for="as-kind">Tipo</label>
            <select id="as-kind" formControlName="kind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select>
          </div>
          <div class="field"><label for="as-date">Data / prazo</label><input id="as-date" type="date" formControlName="dueDate" /></div>
          <div class="field"><label for="as-weight">Peso</label><input id="as-weight" type="number" min="0.01" step="0.5" formControlName="weight" /></div>
          <div class="field"><label for="as-grade">Nota obtida</label><input id="as-grade" type="number" min="0" step="0.1" formControlName="grade" /></div>
          <div class="field"><label for="as-max">Nota máxima</label><input id="as-max" type="number" min="0.01" step="0.5" formControlName="maxGrade" /></div>
          <label class="small full"><input type="checkbox" formControlName="done" /> Entregue / realizada (com nota, conta automaticamente)</label>
          <div class="field full"><label for="as-notes">Conteúdo / notas</label><textarea id="as-notes" formControlName="notes" maxlength="5000"></textarea></div>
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
  styles: `.list { padding: var(--space-2) var(--space-5); } .toolbar .tabs { margin: 0; }`,
})
export class AssessmentsComponent {
  private readonly api = inject(StudiesApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly kinds = ASSESSMENT_KINDS;
  protected readonly date = formatDate;
  private readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  protected readonly items = signal<Assessment[] | null>(null);
  protected readonly subjects = signal<Subject[]>([]);
  protected readonly active = computed(() => this.subjects().filter((s) => !s.archived));
  protected readonly filter = signal<'open' | 'done'>('open');
  protected readonly visible = computed(() => {
    const list = (this.items() ?? []).filter((a) => (this.filter() === 'open' ? !a.done : a.done));
    return this.filter() === 'done' ? [...list].reverse() : list;
  });
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Assessment | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    subjectId: ['', Validators.required],
    kind: ['EXAM' as AssessmentKind],
    dueDate: ['', Validators.required],
    weight: [null as number | null, Validators.min(0.01)],
    grade: [null as number | null, Validators.min(0)],
    maxGrade: [10 as number | null, Validators.min(0.01)],
    done: [false],
    notes: [''],
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    forkJoin({ a: this.api.assessments(), s: this.api.subjects() }).subscribe({
      next: ({ a, s }) => {
        this.items.set(a);
        this.subjects.set(s);
      },
      error: (e: unknown) => this.error.set(toApiError(e).message),
    });
  }

  protected kindLabel(k: AssessmentKind): string {
    return optionLabel(ASSESSMENT_KINDS, k);
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ title: '', subjectId: this.active()[0]?.id ?? '', kind: 'EXAM', dueDate: this.today(), weight: null, grade: null, maxGrade: 10, done: false, notes: '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(a: Assessment): void {
    this.editing.set(a);
    this.form.reset({
      title: a.title, subjectId: a.subjectId, kind: a.kind, dueDate: a.dueDate, weight: a.weight ?? null,
      grade: a.grade ?? null, maxGrade: a.maxGrade ?? null, done: a.done, notes: a.notes ?? '',
    });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Informe título, disciplina e data. Peso e notas não podem ser negativos.');
      return;
    }
    const n = (x: number | null) => (x === null || (x as unknown) === '' ? null : Number(x));
    const input: AssessmentInput = { ...v, title: v.title.trim(), weight: n(v.weight), grade: n(v.grade), maxGrade: n(v.maxGrade), notes: v.notes || null };
    const grade = input.grade ?? null;
    const max = input.maxGrade ?? null;
    if (grade !== null && max === null) {
      this.formError.set('Informe a nota máxima para registrar a nota.');
      return;
    }
    if (grade !== null && max !== null && grade > max) {
      this.formError.set('A nota não pode ser maior que a nota máxima.');
      return;
    }
    const a = this.editing();
    this.busy.set(true);
    (a ? this.api.updateAssessment(a.id, input) : this.api.createAssessment(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Avaliação salva.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(e).message);
      },
    });
  }

  protected remove(): void {
    const a = this.editing();
    if (!a || !confirm(`Excluir “${a.title}”?`)) return;
    this.api.deleteAssessment(a.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.load();
      },
      error: (e: unknown) => this.formError.set(toApiError(e).message),
    });
  }
}
