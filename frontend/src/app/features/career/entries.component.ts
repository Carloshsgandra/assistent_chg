import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { optionLabel } from '../../core/data/labels';
import { CareerApi, CareerEntry, ENTRY_KINDS, ENTRY_STATUS, EntryInput, EntryKind, EntryStatus } from '../../core/data/career';
import { formatDate } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-career-entries',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <label class="field-inline small">Tipo
        <select [value]="kind()" (change)="kind.set($any($event.target).value)" aria-label="Filtrar por tipo">
          <option value="">Todos</option>
          @for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }
        </select>
      </label>
      <label class="small"><input type="checkbox" [checked]="onlyPortfolio()" (change)="onlyPortfolio.set(!onlyPortfolio())" /> Só portfólio</label>
      <p></p>
      <button type="button" class="btn primary" (click)="openNew()">Novo registro</button>
    </div>
    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (items() === null) {
      <div class="skeleton"></div>
    } @else if (visible().length === 0) {
      <div class="empty"><strong>Nada registrado{{ kind() || onlyPortfolio() ? ' com esse filtro' : '' }}.</strong>
        <p>Registre projetos, certificações, cursos, experiências e conquistas. Marque “portfólio” no que quer mostrar.</p></div>
    } @else {
      <div class="card-grid">
        @for (e of visible(); track e.id) {
          <article class="panel card">
            <header>
              <div>
                <span class="eyebrow">{{ kindLabel(e.kind) }} · {{ statusLabel(e.status) }}</span>
                <h3>{{ e.title }}</h3>
              </div>
              <button type="button" class="btn ghost sm" (click)="openEdit(e)" [attr.aria-label]="'Editar ' + e.title">Editar</button>
            </header>
            @if (e.organization) { <p class="small">{{ e.organization }}</p> }
            @if (e.startDate) { <p class="small">{{ date(e.startDate) }}@if (e.endDate) { – {{ date(e.endDate) }} }</p> }
            @if (e.description) { <p class="small desc">{{ e.description }}</p> }
            <div class="actions">
              @if (e.portfolio) { <span class="chip accent">Portfólio</span> }
              @if (e.url) { <a class="btn ghost sm" [href]="e.url" target="_blank" rel="noopener noreferrer">Abrir link</a> }
            </div>
          </article>
        }
      </div>
    }

    <app-dialog [heading]="editing() ? 'Editar registro' : 'Novo registro'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="en-title">Título</label><input id="en-title" formControlName="title" maxlength="160" /></div>
          <div class="field">
            <label for="en-kind">Tipo</label>
            <select id="en-kind" formControlName="kind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select>
          </div>
          <div class="field">
            <label for="en-status">Situação</label>
            <select id="en-status" formControlName="status">@for (k of statuses; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select>
          </div>
          <div class="field full"><label for="en-org">Empresa / instituição</label><input id="en-org" formControlName="organization" maxlength="120" /></div>
          <div class="field"><label for="en-start">Início</label><input id="en-start" type="date" formControlName="startDate" /></div>
          <div class="field"><label for="en-end">Fim</label><input id="en-end" type="date" formControlName="endDate" /></div>
          <div class="field full"><label for="en-url">Link (repositório, certificado…)</label><input id="en-url" type="url" formControlName="url" maxlength="500" placeholder="https://" /></div>
          <div class="field full"><label for="en-desc">Descrição / o que aprendeu</label><textarea id="en-desc" formControlName="description" maxlength="10000"></textarea></div>
          <label class="small full"><input type="checkbox" formControlName="portfolio" /> Mostrar no portfólio</label>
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
    .field-inline { display: inline-flex; align-items: center; gap: 8px; select { height: 32px; } }
    .desc { white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
  `,
})
export class CareerEntriesComponent {
  private readonly api = inject(CareerApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly kinds = ENTRY_KINDS;
  protected readonly statuses = ENTRY_STATUS;
  protected readonly date = formatDate;
  protected readonly items = signal<CareerEntry[] | null>(null);
  protected readonly kind = signal<EntryKind | ''>('');
  protected readonly onlyPortfolio = signal(false);
  protected readonly visible = computed(() =>
    (this.items() ?? []).filter((e) => (!this.kind() || e.kind === this.kind()) && (!this.onlyPortfolio() || e.portfolio)),
  );
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<CareerEntry | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    kind: ['PROJECT' as EntryKind],
    status: ['IN_PROGRESS' as EntryStatus],
    organization: [''],
    startDate: [''],
    endDate: [''],
    url: ['', Validators.pattern(/^(https?:\/\/\S+)?$/)],
    description: [''],
    portfolio: [false],
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.entries().subscribe({ next: (e) => this.items.set(e), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected kindLabel(k: EntryKind): string {
    return optionLabel(ENTRY_KINDS, k);
  }
  protected statusLabel(s: EntryStatus): string {
    return optionLabel(ENTRY_STATUS, s);
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ title: '', kind: this.kind() || 'PROJECT', status: 'IN_PROGRESS', organization: '', startDate: '', endDate: '', url: '', description: '', portfolio: false });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(e: CareerEntry): void {
    this.editing.set(e);
    this.form.reset({
      title: e.title, kind: e.kind, status: e.status, organization: e.organization ?? '', startDate: e.startDate ?? '',
      endDate: e.endDate ?? '', url: e.url ?? '', description: e.description ?? '', portfolio: e.portfolio,
    });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set(this.form.controls.url.invalid ? 'Use um link que comece com http:// ou https://.' : 'Informe o título.');
      return;
    }
    if (v.startDate && v.endDate && v.endDate < v.startDate) {
      this.formError.set('A data final deve ser igual ou posterior à inicial.');
      return;
    }
    const input: EntryInput = {
      ...v, title: v.title.trim(), organization: v.organization || null, startDate: v.startDate || null,
      endDate: v.endDate || null, url: v.url.trim() || null, description: v.description || null,
    };
    const e = this.editing();
    this.busy.set(true);
    (e ? this.api.updateEntry(e.id, input) : this.api.createEntry(input)).subscribe({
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
    if (!e || !confirm(`Excluir “${e.title}”?`)) return;
    this.api.deleteEntry(e.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.load();
      },
      error: (err: unknown) => this.formError.set(toApiError(err).message),
    });
  }
}
