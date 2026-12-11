import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { optionLabel } from '../../core/data/labels';
import { AuthService } from '../../core/auth/auth.service';
import { SESSION_KINDS, SessionKind, StudiesApi, StudySession, Subject } from '../../core/data/studies';
import { addDays, formatMinutes, relativeDay, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-study-sessions',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <p>Últimos 30 dias: <strong>{{ fmt(total()) }}</strong> em {{ sessions()?.length ?? 0 }} sessão(ões)</p>
      <button type="button" class="btn primary" (click)="open()" [disabled]="!active().length">Registrar estudo</button>
    </div>
    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (sessions() === null) {
      <div class="skeleton"></div>
    } @else if (!active().length) {
      <div class="empty"><strong>Cadastre uma disciplina primeiro.</strong><p>As sessões de estudo ficam ligadas a uma disciplina ou área.</p></div>
    } @else if (sessions()!.length === 0) {
      <div class="empty"><strong>Nenhum estudo registrado nos últimos 30 dias.</strong><p>Registre o tempo e o conteúdo: isso alimenta a meta semanal e as revisões.</p></div>
    } @else {
      <div class="panel list">
        <ul class="rows">
          @for (s of sessions(); track s.id) {
            <li>
              <div class="grow">
                <div>{{ s.content }}</div>
                <div class="meta">{{ relative(s.date) }} · {{ s.subjectName }} · {{ kindLabel(s.kind) }}@if (s.pendingReviews) { · {{ s.pendingReviews }} revisão(ões) agendada(s) }</div>
              </div>
              <strong>{{ fmt(s.minutes) }}</strong>
              <button type="button" class="btn ghost sm" (click)="remove(s)" [attr.aria-label]="'Excluir sessão ' + s.content">×</button>
            </li>
          }
        </ul>
      </div>
    }

    <app-dialog heading="Registrar estudo" [open]="dialogOpen()" (closed)="dialogOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full">
            <label for="ss-subject">Disciplina</label>
            <select id="ss-subject" formControlName="subjectId">@for (s of active(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }</select>
          </div>
          <div class="field full"><label for="ss-content">O que estudou</label><input id="ss-content" formControlName="content" maxlength="300" placeholder="Ex.: Streams e coletores" /></div>
          <div class="field"><label for="ss-min">Minutos</label><input id="ss-min" type="number" min="1" max="1440" step="5" formControlName="minutes" /></div>
          <div class="field"><label for="ss-date">Data</label><input id="ss-date" type="date" formControlName="date" [max]="today()" /></div>
          <div class="field">
            <label for="ss-kind">Tipo</label>
            <select id="ss-kind" formControlName="kind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select>
          </div>
          <div class="field full"><label for="ss-notes">Anotações</label><textarea id="ss-notes" formControlName="notes" maxlength="5000"></textarea></div>
          <label class="small full"><input type="checkbox" formControlName="scheduleReviews" /> Agendar revisões em 1, 7 e 30 dias</label>
        </div>
        <div class="dialog-actions"><div class="right">
          <button type="button" class="btn ghost" (click)="dialogOpen.set(false)">Cancelar</button>
          <button type="submit" class="btn primary" [disabled]="busy()">Salvar</button>
        </div></div>
      </form>
    </app-dialog>
  `,
  styles: `.list { padding: var(--space-2) var(--space-5); }`,
})
export class StudySessionsComponent {
  private readonly api = inject(StudiesApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly kinds = SESSION_KINDS;
  protected readonly fmt = (m: number) => (m ? formatMinutes(m) : '0 min');
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  protected readonly sessions = signal<StudySession[] | null>(null);
  protected readonly subjects = signal<Subject[]>([]);
  protected readonly active = computed(() => this.subjects().filter((s) => !s.archived));
  protected readonly total = computed(() => (this.sessions() ?? []).reduce((t, s) => t + s.minutes, 0));
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly dialogOpen = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    subjectId: ['', Validators.required],
    content: ['', [Validators.required, Validators.maxLength(300)]],
    minutes: [50, [Validators.required, Validators.min(1), Validators.max(1440)]],
    date: [''],
    kind: ['STUDY' as SessionKind],
    notes: [''],
    scheduleReviews: [true],
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    const to = this.today();
    forkJoin({ s: this.api.sessions(addDays(to, -29), to), subjects: this.api.subjects() }).subscribe({
      next: ({ s, subjects }) => {
        this.sessions.set(s);
        this.subjects.set(subjects);
      },
      error: (e: unknown) => this.error.set(toApiError(e).message),
    });
  }

  protected kindLabel(k: SessionKind): string {
    return optionLabel(SESSION_KINDS, k);
  }
  protected relative(iso: string): string {
    return relativeDay(iso, this.today());
  }

  protected open(): void {
    const last = this.form.getRawValue().subjectId;
    this.form.reset({
      subjectId: this.active().some((s) => s.id === last) ? last : this.active()[0]?.id ?? '',
      content: '', minutes: 50, date: this.today(), kind: 'STUDY', notes: '', scheduleReviews: true,
    });
    this.formError.set(null);
    this.dialogOpen.set(true);
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Informe a disciplina, o conteúdo e de 1 a 1440 minutos.');
      return;
    }
    if (v.date && v.date > this.today()) {
      this.formError.set('Registre só o que já foi estudado.');
      return;
    }
    this.busy.set(true);
    this.api
      .createSession({ ...v, content: v.content.trim(), minutes: Number(v.minutes), date: v.date || null, notes: v.notes || null })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.dialogOpen.set(false);
          this.toast.success('Estudo registrado.');
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.formError.set(toApiError(e).message);
        },
      });
  }

  protected remove(s: StudySession): void {
    if (!confirm(`Excluir a sessão “${s.content}”? As revisões agendadas dela também saem.`)) return;
    this.api.deleteSession(s.id).subscribe({
      next: () => this.load(),
      error: (e: unknown) => this.toast.error(toApiError(e).message),
    });
  }
}
