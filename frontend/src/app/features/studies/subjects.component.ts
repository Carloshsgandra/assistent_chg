import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { optionLabel } from '../../core/data/labels';
import { LEVELS, Material, StudiesApi, Subject, SubjectInput, SUBJECT_KINDS, SubjectKind } from '../../core/data/studies';
import { formatMinutes } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-subjects',
  imports: [ReactiveFormsModule, FormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <p>{{ visible().length }} disciplina(s)/área(s)</p>
      <label class="small"><input type="checkbox" [checked]="showArchived()" (change)="showArchived.set(!showArchived())" /> Arquivadas</label>
      <button type="button" class="btn ghost" (click)="programmingAreas()" [disabled]="busy()">Adicionar áreas de programação</button>
      <button type="button" class="btn primary" (click)="openNew()">Nova disciplina</button>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (subjects() === null) {
      <div class="skeleton"></div>
    } @else if (visible().length === 0) {
      <div class="empty">
        <strong>Nada cadastrado ainda.</strong>
        <p>Cadastre as disciplinas do semestre ou adicione as áreas de programação (Java, Spring Boot, Angular, SQL…) e avalie seu nível em cada uma.</p>
      </div>
    } @else {
      <div class="card-grid">
        @for (s of visible(); track s.id) {
          <article class="panel card" [style.opacity]="s.archived ? 0.6 : 1">
            <header>
              <div>
                <span class="eyebrow">{{ kindLabel(s.kind) }}@if (s.term) { · {{ s.term }} }</span>
                <h3>{{ s.name }}</h3>
              </div>
              <button type="button" class="btn ghost sm" (click)="openEdit(s)" [attr.aria-label]="'Editar ' + s.name">Editar</button>
            </header>
            @if (s.teacher) { <p class="small">Professor(a): {{ s.teacher }}</p> }
            @if (s.level !== null && s.level !== undefined) {
              <p class="small">
                <span class="level-dots" [attr.aria-label]="'Nível ' + s.level + ' de 5'">
                  @for (i of [1, 2, 3, 4, 5]; track i) { <span [class.on]="i <= s.level!" [class.target]="i === s.targetLevel"></span> }
                </span>
                {{ levels[s.level!] }}@if (s.targetLevel && s.targetLevel > s.level!) { → meta {{ levels[s.targetLevel] }} }
              </p>
            }
            @if (s.weeklyGoalMinutes) { <p class="small">Meta: {{ fmt(s.weeklyGoalMinutes) }}/semana</p> }
            <ul class="rows">
              @for (m of materialsOf(s.id); track m.id) {
                <li>
                  <span class="grow">@if (m.url) { <a [href]="m.url" target="_blank" rel="noopener noreferrer">{{ m.title }}</a> } @else { {{ m.title }} }</span>
                  <button type="button" class="btn ghost sm" (click)="deleteMaterial(m)" [attr.aria-label]="'Excluir material ' + m.title">×</button>
                </li>
              }
            </ul>
            <div class="actions">
              <button type="button" class="btn ghost sm" (click)="openMaterial(s)">+ Material</button>
            </div>
          </article>
        }
      </div>
    }

    <app-dialog [heading]="editing() ? 'Editar disciplina' : 'Nova disciplina'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="sb-name">Nome</label><input id="sb-name" formControlName="name" maxlength="120" /></div>
          <div class="field">
            <label for="sb-kind">Tipo</label>
            <select id="sb-kind" formControlName="kind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select>
          </div>
          <div class="field"><label for="sb-term">Período</label><input id="sb-term" formControlName="term" maxlength="40" placeholder="Ex.: 2027.1" /></div>
          <div class="field"><label for="sb-teacher">Professor(a)</label><input id="sb-teacher" formControlName="teacher" maxlength="120" /></div>
          <div class="field"><label for="sb-goal">Meta semanal (min)</label><input id="sb-goal" type="number" min="1" max="10080" step="15" formControlName="weeklyGoalMinutes" /></div>
          <div class="field">
            <label for="sb-level">Nível atual</label>
            <select id="sb-level" formControlName="level">
              <option [ngValue]="null">—</option>
              @for (l of levels; track $index) { <option [ngValue]="$index">{{ $index }} · {{ l }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="sb-target">Nível desejado</label>
            <select id="sb-target" formControlName="targetLevel">
              <option [ngValue]="null">—</option>
              @for (l of levels; track $index) { <option [ngValue]="$index">{{ $index }} · {{ l }}</option> }
            </select>
          </div>
          <div class="field full"><label for="sb-notes">Notas</label><textarea id="sb-notes" formControlName="notes" maxlength="5000"></textarea></div>
          @if (editing()) { <label class="small full"><input type="checkbox" formControlName="archived" /> Arquivada (semestre encerrado)</label> }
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

    <app-dialog [heading]="'Material — ' + (materialFor()?.name ?? '')" [open]="materialOpen()" (closed)="materialOpen.set(false)">
      <form (ngSubmit)="saveMaterial()" novalidate>
        @if (materialError()) { <p class="form-alert" role="alert">{{ materialError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="mt-title">Título</label><input id="mt-title" name="title" [(ngModel)]="mTitle" maxlength="160" /></div>
          <div class="field full"><label for="mt-url">Link (opcional)</label><input id="mt-url" name="url" type="url" [(ngModel)]="mUrl" maxlength="500" placeholder="https://" /></div>
        </div>
        <div class="dialog-actions"><div class="right">
          <button type="button" class="btn ghost" (click)="materialOpen.set(false)">Cancelar</button>
          <button type="submit" class="btn primary" [disabled]="busy()">Adicionar</button>
        </div></div>
      </form>
    </app-dialog>
  `,
})
export class SubjectsComponent {
  private readonly api = inject(StudiesApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly kinds = SUBJECT_KINDS;
  protected readonly levels = LEVELS;
  protected readonly fmt = formatMinutes;

  protected readonly subjects = signal<Subject[] | null>(null);
  protected readonly materials = signal<Material[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly showArchived = signal(false);
  protected readonly visible = computed(() => (this.subjects() ?? []).filter((s) => this.showArchived() || !s.archived));

  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Subject | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    kind: ['COLLEGE' as SubjectKind, Validators.required],
    term: [''],
    teacher: [''],
    weeklyGoalMinutes: [null as number | null, [Validators.min(1), Validators.max(10080)]],
    level: [null as number | null],
    targetLevel: [null as number | null],
    archived: [false],
    notes: [''],
  });

  protected readonly materialOpen = signal(false);
  protected readonly materialFor = signal<Subject | null>(null);
  protected readonly materialError = signal<string | null>(null);
  protected mTitle = '';
  protected mUrl = '';

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    forkJoin({ s: this.api.subjects(), m: this.api.materials() }).subscribe({
      next: ({ s, m }) => {
        this.subjects.set(s);
        this.materials.set(m);
      },
      error: (e: unknown) => this.error.set(toApiError(e).message),
    });
  }

  protected kindLabel(k: SubjectKind): string {
    return optionLabel(SUBJECT_KINDS, k);
  }

  protected materialsOf(id: string): Material[] {
    return this.materials().filter((m) => m.subjectId === id);
  }

  protected programmingAreas(): void {
    this.busy.set(true);
    this.api.createProgrammingAreas().subscribe({
      next: (s) => {
        this.busy.set(false);
        this.subjects.set(s);
        this.toast.success('Áreas adicionadas. Edite cada uma para registrar seu nível.');
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ name: '', kind: 'COLLEGE', term: '', teacher: '', weeklyGoalMinutes: null, level: null, targetLevel: null, archived: false, notes: '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(s: Subject): void {
    this.editing.set(s);
    this.form.reset({
      name: s.name, kind: s.kind, term: s.term ?? '', teacher: s.teacher ?? '', weeklyGoalMinutes: s.weeklyGoalMinutes ?? null,
      level: s.level ?? null, targetLevel: s.targetLevel ?? null, archived: s.archived, notes: s.notes ?? '',
    });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Informe o nome; a meta semanal vai de 1 a 10080 minutos.');
      return;
    }
    if (v.level !== null && v.targetLevel !== null && v.targetLevel < v.level) {
      this.formError.set('O nível desejado deve ser igual ou maior que o atual.');
      return;
    }
    const input: SubjectInput = {
      ...v,
      name: v.name.trim(),
      weeklyGoalMinutes: v.weeklyGoalMinutes ? Number(v.weeklyGoalMinutes) : null,
      term: v.term || null,
      teacher: v.teacher || null,
      notes: v.notes || null,
    };
    const s = this.editing();
    this.busy.set(true);
    (s ? this.api.updateSubject(s.id, input) : this.api.createSubject(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Disciplina salva.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(e).message);
      },
    });
  }

  protected remove(): void {
    const s = this.editing();
    if (!s || !confirm(`Excluir “${s.name}”? Avaliações, sessões, revisões e materiais dela também serão excluídos. Para só esconder, use “Arquivada”.`)) return;
    this.api.deleteSubject(s.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.toast.success('Disciplina excluída.');
        this.load();
      },
      error: (e: unknown) => this.formError.set(toApiError(e).message),
    });
  }

  protected openMaterial(s: Subject): void {
    this.materialFor.set(s);
    this.mTitle = '';
    this.mUrl = '';
    this.materialError.set(null);
    this.materialOpen.set(true);
  }

  protected saveMaterial(): void {
    const s = this.materialFor();
    const title = this.mTitle.trim();
    const url = this.mUrl.trim();
    if (!s || !title) {
      this.materialError.set('Informe o título.');
      return;
    }
    if (url && !/^https?:\/\/\S+$/.test(url)) {
      this.materialError.set('Use um link que comece com http:// ou https://.');
      return;
    }
    this.busy.set(true);
    this.api.createMaterial({ subjectId: s.id, title, url: url || null, notes: null }).subscribe({
      next: (m) => {
        this.busy.set(false);
        this.materials.update((l) => [...l, m]);
        this.materialOpen.set(false);
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.materialError.set(toApiError(e).message);
      },
    });
  }

  protected deleteMaterial(m: Material): void {
    if (!confirm(`Excluir o material “${m.title}”?`)) return;
    this.api.deleteMaterial(m.id).subscribe({
      next: () => this.materials.update((l) => l.filter((x) => x.id !== m.id)),
      error: (e: unknown) => this.toast.error(toApiError(e).message),
    });
  }
}
