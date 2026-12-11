import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { CareerApi, SKILL_LEVELS, Skill, SkillKind } from '../../core/data/career';
import { formatDate } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-skills',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <p>Autoavaliação de 1 (iniciante) a 5 (referência). Mudar o nível guarda o histórico.</p>
      <button type="button" class="btn primary" (click)="openNew()">Nova competência</button>
    </div>
    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (skills() === null) {
      <div class="skeleton"></div>
    } @else if (skills()!.length === 0) {
      <div class="empty"><strong>Nenhuma competência mapeada.</strong><p>Liste habilidades técnicas (Java, SQL, testes…) e comportamentais (comunicação, organização…) com o nível atual e o desejado.</p></div>
    } @else {
      <div class="two-col">
        @for (group of groups; track group.kind) {
          <section class="panel" [attr.aria-labelledby]="'sk-' + group.kind">
            <h2 [id]="'sk-' + group.kind">{{ group.label }}</h2>
            <ul class="rows">
              @for (s of of(group.kind); track s.id) {
                <li>
                  <div class="grow">
                    <div>{{ s.name }}</div>
                    <div class="meta">
                      <span class="level-dots" [attr.aria-label]="'Nível ' + s.level + ', meta ' + s.targetLevel">
                        @for (i of [1, 2, 3, 4, 5]; track i) { <span [class.on]="i <= s.level" [class.target]="i === s.targetLevel"></span> }
                      </span>
                      {{ levels[s.level] }}@if (s.targetLevel > s.level) { → {{ levels[s.targetLevel] }} } @else { · meta atingida }
                      · avaliado em {{ date(s.assessedOn) }}
                      @if (s.history.length > 1) { · antes: {{ previous(s) }} }
                    </div>
                  </div>
                  <button type="button" class="btn ghost sm" (click)="openEdit(s)" [attr.aria-label]="'Editar ' + s.name">Editar</button>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    }

    <app-dialog [heading]="editing() ? 'Editar competência' : 'Nova competência'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="sk-name">Competência</label><input id="sk-name" formControlName="name" maxlength="80" /></div>
          <div class="field">
            <label for="sk-kind">Tipo</label>
            <select id="sk-kind" formControlName="kind"><option value="TECHNICAL">Técnica</option><option value="BEHAVIORAL">Comportamental</option></select>
          </div>
          <div class="field">
            <label for="sk-level">Nível atual</label>
            <select id="sk-level" formControlName="level">@for (i of [1, 2, 3, 4, 5]; track i) { <option [ngValue]="i">{{ i }} · {{ levels[i] }}</option> }</select>
          </div>
          <div class="field">
            <label for="sk-target">Nível desejado</label>
            <select id="sk-target" formControlName="targetLevel">@for (i of [1, 2, 3, 4, 5]; track i) { <option [ngValue]="i">{{ i }} · {{ levels[i] }}</option> }</select>
          </div>
          <div class="field full"><label for="sk-notes">Como evoluir / evidências</label><textarea id="sk-notes" formControlName="notes" maxlength="5000"></textarea></div>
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
})
export class SkillsComponent {
  private readonly api = inject(CareerApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly levels = SKILL_LEVELS;
  protected readonly date = formatDate;
  protected readonly groups: { kind: SkillKind; label: string }[] = [
    { kind: 'TECHNICAL', label: 'Técnicas' },
    { kind: 'BEHAVIORAL', label: 'Comportamentais' },
  ];
  protected readonly skills = signal<Skill[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Skill | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    kind: ['TECHNICAL' as SkillKind],
    level: [1],
    targetLevel: [3],
    notes: [''],
  });
  private readonly byKind = computed(() => {
    const map: Record<SkillKind, Skill[]> = { TECHNICAL: [], BEHAVIORAL: [] };
    for (const s of this.skills() ?? []) map[s.kind].push(s);
    return map;
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.skills().subscribe({ next: (s) => this.skills.set(s), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected of(kind: SkillKind): Skill[] {
    return this.byKind()[kind];
  }

  protected previous(s: Skill): string {
    const h = s.history[s.history.length - 2];
    return `${h.level} em ${formatDate(h.date)}`;
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ name: '', kind: 'TECHNICAL', level: 1, targetLevel: 3, notes: '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(s: Skill): void {
    this.editing.set(s);
    this.form.reset({ name: s.name, kind: s.kind, level: s.level, targetLevel: s.targetLevel, notes: s.notes ?? '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Informe o nome da competência.');
      return;
    }
    const v = this.form.getRawValue();
    const input = { ...v, name: v.name.trim(), level: Number(v.level), targetLevel: Number(v.targetLevel), notes: v.notes || null };
    const s = this.editing();
    this.busy.set(true);
    (s ? this.api.updateSkill(s.id, input) : this.api.createSkill(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Competência salva.');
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
    if (!s || !confirm(`Excluir “${s.name}” e o histórico de níveis?`)) return;
    this.api.deleteSkill(s.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.load();
      },
      error: (e: unknown) => this.formError.set(toApiError(e).message),
    });
  }
}
