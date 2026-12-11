import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { EventApi } from '../../core/data/api.services';
import { AREAS, EVENT_KINDS, LifeArea } from '../../core/data/labels';
import { CalendarEvent, EventInput, EventKind, Task } from '../../core/data/models';
import { IsoDate, WEEKDAYS, Weekday, formatDay, hhmm } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-event-editor',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog [heading]="eventId() ? 'Editar compromisso' : 'Novo compromisso'" [open]="open()" (closed)="closed.emit()">
      @if (loading()) {
        <div class="skeleton"></div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()" novalidate>
          @if (error()) { <p class="form-alert" role="alert">{{ error() }}</p> }
          <div class="form-grid">
            <div class="field full">
              <label for="e-title">Título</label>
              <input id="e-title" formControlName="title" maxlength="160" [attr.aria-invalid]="invalid('title')" />
              @if (invalid('title')) { <span class="error">Informe o título.</span> }
            </div>
            <div class="field">
              <label for="e-kind">Tipo</label>
              <select id="e-kind" formControlName="kind">
                @for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="e-cat">Área</label>
              <select id="e-cat" formControlName="category">
                @for (a of areas; track a.value) { <option [value]="a.value">{{ a.label }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="e-date">{{ repeatDays().length ? 'A partir de' : 'Data' }}</label>
              <input id="e-date" type="date" formControlName="date" [attr.aria-invalid]="invalid('date')" />
            </div>
            <div class="field">
              <span class="label-like">Horário</span>
              <label class="inline"><input type="checkbox" formControlName="allDay" /> Dia inteiro</label>
            </div>
            @if (!form.controls.allDay.value) {
              <div class="field">
                <label for="e-start">Início</label>
                <input id="e-start" type="time" formControlName="startTime" />
              </div>
              <div class="field">
                <label for="e-end">Fim</label>
                <input id="e-end" type="time" formControlName="endTime" />
              </div>
            }
            <div class="field full">
              <span class="label-like">Repetir toda semana em</span>
              <div class="toggle-row" role="group" aria-label="Dias da semana">
                @for (d of weekdays; track d.value) {
                  <label><input type="checkbox" [checked]="repeatDays().includes(d.value)" (change)="toggleDay(d.value)" /> {{ d.short }}</label>
                }
              </div>
              <span class="hint">Use para a rotina fixa: trabalho, aulas, treino.</span>
            </div>
            @if (repeatDays().length) {
              <div class="field">
                <label for="e-until">Repetir até (opcional)</label>
                <input id="e-until" type="date" formControlName="repeatUntil" />
              </div>
            }
            @if (form.controls.kind.value === 'TIME_BLOCK') {
              <div class="field" [class.full]="!repeatDays().length">
                <label for="e-task">Tarefa do bloco</label>
                <select id="e-task" formControlName="taskId">
                  <option value="">Nenhuma</option>
                  @for (t of tasks(); track t.id) { <option [value]="t.id">{{ t.title }}</option> }
                </select>
              </div>
            }
            <div class="field full">
              <label for="e-loc">Local</label>
              <input id="e-loc" formControlName="location" maxlength="200" />
            </div>
            <div class="field full">
              <label for="e-notes">Notas</label>
              <textarea id="e-notes" formControlName="notes" maxlength="5000"></textarea>
            </div>
          </div>

          <div class="dialog-actions">
            @if (eventId()) {
              <div class="del">
                @if (current()?.repeatDays?.length && occurrenceDate()) {
                  <button type="button" class="btn ghost danger-text" (click)="skip()" [disabled]="busy()">Cancelar só {{ occurrenceLabel() }}</button>
                }
                <button type="button" class="btn ghost danger-text" (click)="remove()" [disabled]="busy()">
                  {{ current()?.repeatDays?.length ? 'Excluir série' : 'Excluir' }}
                </button>
              </div>
            }
            <div class="right">
              <button type="button" class="btn ghost" (click)="closed.emit()">Cancelar</button>
              <button type="submit" class="btn primary" [disabled]="busy()">Salvar</button>
            </div>
          </div>
        </form>
      }
    </app-dialog>
  `,
  styles: `
    .label-like { font-size: 13px; font-weight: 500; color: var(--text-2); }
    .inline { display: inline-flex; align-items: center; gap: 8px; height: 40px; font-size: 14px; color: var(--text); font-weight: 400; }
    .danger-text { color: var(--danger); }
    .del { display: flex; flex-wrap: wrap; gap: 4px; }
  `,
})
export class EventEditorComponent {
  readonly open = input(false);
  readonly eventId = input<string | null>(null);
  readonly occurrenceDate = input<IsoDate | null>(null);
  readonly defaultDate = input.required<IsoDate>();
  readonly tasks = input<Task[]>([]);
  readonly closed = output<void>();
  readonly changed = output<void>();

  private readonly api = inject(EventApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly areas = AREAS;
  protected readonly kinds = EVENT_KINDS;
  protected readonly weekdays = WEEKDAYS;
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly current = signal<CalendarEvent | null>(null);
  protected readonly repeatDays = signal<Weekday[]>([]);

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    kind: ['FIXED'],
    category: ['WORK'],
    date: ['', Validators.required],
    allDay: [false],
    startTime: ['09:00'],
    endTime: ['10:00'],
    repeatUntil: [''],
    taskId: [''],
    location: [''],
    notes: [''],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.error.set(null);
      const id = this.eventId();
      if (!id) {
        this.current.set(null);
        this.repeatDays.set([]);
        this.form.reset({ title: '', kind: 'FIXED', category: 'WORK', date: this.defaultDate(), allDay: false,
          startTime: '09:00', endTime: '10:00', repeatUntil: '', taskId: '', location: '', notes: '' });
        return;
      }
      this.loading.set(true);
      this.api.get(id).subscribe({
        next: (e) => {
          this.current.set(e);
          this.repeatDays.set([...e.repeatDays]);
          this.form.reset({
            title: e.title, kind: e.kind, category: e.category, date: e.date, allDay: !e.startTime,
            startTime: hhmm(e.startTime) || '09:00', endTime: hhmm(e.endTime) || '10:00',
            repeatUntil: e.repeatUntil ?? '', taskId: e.taskId ?? '', location: e.location ?? '', notes: e.notes ?? '',
          });
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.error.set(toApiError(err).message);
        },
      });
    });
  }

  protected occurrenceLabel(): string {
    const d = this.occurrenceDate();
    return d ? formatDay(d) : '';
  }

  protected invalid(name: 'title' | 'date'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected toggleDay(day: Weekday): void {
    this.repeatDays.update((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    if (!v.allDay && (!v.startTime || !v.endTime || v.endTime <= v.startTime)) {
      this.error.set('O horário de fim deve ser depois do início.');
      return;
    }
    const input: EventInput = {
      title: v.title.trim(),
      kind: v.kind as EventKind,
      category: v.category as LifeArea,
      date: v.date,
      startTime: v.allDay ? null : v.startTime,
      endTime: v.allDay ? null : v.endTime,
      repeatDays: this.repeatDays(),
      repeatUntil: this.repeatDays().length && v.repeatUntil ? v.repeatUntil : null,
      taskId: v.kind === 'TIME_BLOCK' && v.taskId ? v.taskId : null,
      location: v.location || null,
      notes: v.notes || null,
    };
    this.busy.set(true);
    this.error.set(null);
    const id = this.eventId();
    (id ? this.api.update(id, input) : this.api.create(input)).subscribe({
      next: () => this.done(id ? 'Compromisso atualizado.' : 'Compromisso criado.'),
      error: (err: unknown) => this.fail(err),
    });
  }

  protected skip(): void {
    const id = this.eventId();
    const date = this.occurrenceDate();
    if (!id || !date) return;
    this.busy.set(true);
    this.api.skip(id, date).subscribe({ next: () => this.done('Ocorrência cancelada.'), error: (e: unknown) => this.fail(e) });
  }

  protected remove(): void {
    const id = this.eventId();
    const e = this.current();
    if (!id || !e) return;
    const msg = e.repeatDays.length ? `Excluir todas as ocorrências de “${e.title}”?` : `Excluir “${e.title}”?`;
    if (!confirm(msg)) return;
    this.busy.set(true);
    this.api.delete(id).subscribe({ next: () => this.done('Compromisso excluído.'), error: (er: unknown) => this.fail(er) });
  }

  private done(message: string): void {
    this.busy.set(false);
    this.toast.success(message);
    this.changed.emit();
  }

  private fail(err: unknown): void {
    this.busy.set(false);
    this.error.set(toApiError(err).message);
  }
}
