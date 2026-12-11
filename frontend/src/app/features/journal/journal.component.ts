import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { optionLabel } from '../../core/data/labels';
import { JOURNAL_KINDS, JournalApi, JournalEntry, JournalInsights, JournalKind, MOODS } from '../../core/data/life';
import { formatDay, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-journal',
  imports: [ReactiveFormsModule, FormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Diário</p>
        <h1 class="display">Diário pessoal</h1>
        <p class="lead">Registros, reflexões, aprendizados e ideias. Só você vê.</p>
      </div>
      <button type="button" class="btn primary" (click)="openNew()">Escrever</button>
    </header>

    @if (insights(); as i) {
      @if (i.entries30) {
        <p class="small insight">Últimos 30 dias: {{ i.entries30 }} registro(s)@if (i.avgMood30) { · humor médio {{ i.avgMood30 }}/5 }@if (i.avgEnergy30) { · energia média {{ i.avgEnergy30 }}/5 }</p>
      }
    }

    <div class="toolbar">
      <label class="visually-hidden" for="jr-q">Buscar no diário</label>
      <input id="jr-q" class="search" type="search" placeholder="Buscar no diário" [(ngModel)]="q" (keyup.enter)="load()" />
      <label class="visually-hidden" for="jr-k">Tipo</label>
      <select id="jr-k" [(ngModel)]="kind" (ngModelChange)="load()">
        <option value="">Todos os tipos</option>
        @for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }
      </select>
      <button type="button" class="btn ghost sm" (click)="load()">Buscar</button>
      <p></p>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (entries() === null) {
      <div class="skeleton"></div>
    } @else if (entries()!.length === 0) {
      <div class="empty"><strong>{{ q || kind ? 'Nada encontrado nos últimos 90 dias.' : 'Nenhum registro ainda.' }}</strong><p>Escreva como foi o dia, o que aprendeu ou uma ideia. Humor e energia são opcionais.</p></div>
    } @else {
      <div class="entries">
        @for (e of entries(); track e.id) {
          <article class="panel entry">
            <header>
              <span class="eyebrow">{{ day(e.date) }} · {{ kindLabel(e.kind) }}@if (e.mood) { · humor: {{ moods[e.mood] }} }@if (e.energy) { · energia {{ e.energy }}/5 }</span>
              <button type="button" class="btn ghost sm" (click)="openEdit(e)" [attr.aria-label]="'Editar registro de ' + day(e.date)">Editar</button>
            </header>
            @if (e.title) { <h3>{{ e.title }}</h3> }
            <p class="content">{{ e.content }}</p>
          </article>
        }
      </div>
    }

    <app-dialog [heading]="editing() ? 'Editar registro' : 'Novo registro'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field"><label for="je-kind">Tipo</label>
            <select id="je-kind" formControlName="kind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></div>
          <div class="field"><label for="je-date">Data</label><input id="je-date" type="date" [max]="today()" formControlName="date" /></div>
          <div class="field full"><label for="je-title">Título (opcional)</label><input id="je-title" formControlName="title" maxlength="160" /></div>
          <div class="field full"><label for="je-content">Texto</label><textarea id="je-content" rows="8" formControlName="content" maxlength="20000"></textarea></div>
          <div class="field"><label for="je-mood">Humor</label>
            <select id="je-mood" formControlName="mood"><option [ngValue]="null">—</option>@for (i of [1, 2, 3, 4, 5]; track i) { <option [ngValue]="i">{{ i }} · {{ moods[i] }}</option> }</select></div>
          <div class="field"><label for="je-energy">Energia</label>
            <select id="je-energy" formControlName="energy"><option [ngValue]="null">—</option>@for (i of [1, 2, 3, 4, 5]; track i) { <option [ngValue]="i">{{ i }}</option> }</select></div>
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
    .insight { margin-bottom: var(--space-3); }
    .search { flex: 1; min-width: 180px; }
    .toolbar input, .toolbar select { height: 36px; padding: 0 var(--space-3); border-radius: var(--radius-sm); border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); font: inherit; font-size: 14px; }
    .toolbar > p { flex: 0; min-width: 0; }
    .entries { display: flex; flex-direction: column; gap: var(--space-3); }
    .entry { padding: var(--space-4) var(--space-5); header { display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); }
      h3 { font-size: 16px; font-weight: 600; margin-top: 4px; } .content { white-space: pre-line; margin-top: var(--space-2); line-height: 1.6; } }
  `,
})
export class JournalComponent {
  private readonly api = inject(JournalApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly kinds = JOURNAL_KINDS;
  protected readonly moods = MOODS;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly entries = signal<JournalEntry[] | null>(null);
  protected readonly insights = signal<JournalInsights | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected q = '';
  protected kind = '';
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<JournalEntry | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    kind: ['DAILY' as JournalKind],
    date: [''],
    title: [''],
    content: ['', [Validators.required, Validators.maxLength(20000)]],
    mood: [null as number | null],
    energy: [null as number | null],
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.list({ kind: this.kind, q: this.q.trim() }).subscribe({
      next: (e) => this.entries.set(e),
      error: (e: unknown) => this.error.set(toApiError(e).message),
    });
    this.api.insights().subscribe({ next: (i) => this.insights.set(i), error: () => this.insights.set(null) });
  }

  protected kindLabel(k: JournalKind): string {
    return optionLabel(JOURNAL_KINDS, k);
  }
  protected day(iso: string): string {
    return formatDay(iso, 'long');
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ kind: 'DAILY', date: this.today(), title: '', content: '', mood: null, energy: null });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(e: JournalEntry): void {
    this.editing.set(e);
    this.form.reset({ kind: e.kind, date: e.date, title: e.title ?? '', content: e.content, mood: e.mood ?? null, energy: e.energy ?? null });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid || !v.content.trim()) {
      this.formError.set('Escreva algo antes de salvar.');
      return;
    }
    if (v.date && v.date > this.today()) {
      this.formError.set('O diário registra o que já aconteceu.');
      return;
    }
    const input = { ...v, date: v.date || this.today(), title: v.title.trim() || null, content: v.content };
    const e = this.editing();
    this.busy.set(true);
    (e ? this.api.update(e.id, input) : this.api.create(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Registro salvo.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(err).message);
      },
    });
  }

  protected remove(): void {
    const e = this.editing();
    if (!e || !confirm('Excluir este registro do diário? Não dá para desfazer.')) return;
    this.api.delete(e.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.load();
      },
      error: (err: unknown) => this.formError.set(toApiError(err).message),
    });
  }
}
