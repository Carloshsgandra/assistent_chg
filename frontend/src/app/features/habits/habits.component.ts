import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { HabitApi } from '../../core/data/api.services';
import { Habit, HabitInput } from '../../core/data/models';
import { IsoDate, WEEKDAYS, Weekday, addDays, daysBetween, formatDay, startOfWeek, todayIn, weekdayOf } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-habits',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './habits.component.html',
  styleUrl: './habits.component.scss',
  host: { class: 'page' },
})
export class HabitsComponent {
  private readonly api = inject(HabitApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly weekdays = WEEKDAYS;
  protected readonly formatDay = formatDay;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly weekStart = signal<IsoDate>(startOfWeek(this.today()));
  protected readonly days = computed(() => daysBetween(this.weekStart(), addDays(this.weekStart(), 6)));
  protected readonly isCurrentWeek = computed(() => this.weekStart() === startOfWeek(this.today()));
  protected readonly showArchived = signal(false);

  protected readonly habits = signal<Habit[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal<string | null>(null);

  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Habit | null>(null);
  protected readonly selectedDays = signal<Weekday[]>([]);
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    description: [''],
    archived: [false],
  });

  constructor() {
    effect(() => this.load(this.weekStart(), this.showArchived()));
  }

  protected load(from = this.weekStart(), archived = this.showArchived()): void {
    this.error.set(null);
    this.api.list(from, addDays(from, 6), archived).subscribe({
      next: (list) => this.habits.set(list),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected moveWeek(step: number): void {
    this.weekStart.update((w) => addDays(w, 7 * step));
  }

  protected scheduled(h: Habit, day: IsoDate): boolean {
    return h.days.includes(weekdayOf(day));
  }

  protected checked(h: Habit, day: IsoDate): boolean {
    return h.checks.includes(day);
  }

  protected toggle(h: Habit, day: IsoDate): void {
    if (day > this.today()) return;
    const key = h.id + day;
    this.pending.set(key);
    const req = this.checked(h, day) ? this.api.uncheck(h.id, day) : this.api.check(h.id, day);
    req.subscribe({
      next: (updated) => {
        this.pending.set(null);
        // A resposta traz as marcações da semana atual; mantém o intervalo exibido recarregando quando for outra semana.
        if (this.isCurrentWeek()) {
          this.habits.update((list) => list?.map((x) => (x.id === updated.id ? updated : x)) ?? null);
        } else {
          this.load();
        }
      },
      error: (err: unknown) => {
        this.pending.set(null);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected openNew(): void {
    this.editing.set(null);
    this.selectedDays.set(WEEKDAYS.map((d) => d.value));
    this.form.reset({ name: '', description: '', archived: false });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(h: Habit): void {
    this.editing.set(h);
    this.selectedDays.set([...h.days]);
    this.form.reset({ name: h.name, description: h.description ?? '', archived: h.archived });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected toggleDay(day: Weekday): void {
    this.selectedDays.update((d) => (d.includes(day) ? d.filter((x) => x !== day) : [...d, day]));
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.selectedDays().length === 0) {
      this.formError.set('Escolha ao menos um dia da semana.');
      return;
    }
    const v = this.form.getRawValue();
    const input: HabitInput = { name: v.name.trim(), description: v.description || null, days: this.selectedDays(), archived: v.archived };
    const h = this.editing();
    this.busy.set(true);
    (h ? this.api.update(h.id, input) : this.api.create(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success(h ? 'Hábito atualizado.' : 'Hábito criado.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(err).message);
      },
    });
  }

  protected remove(): void {
    const h = this.editing();
    if (!h || !confirm(`Excluir “${h.name}” e todo o histórico de marcações? Para só pausar, arquive.`)) return;
    this.busy.set(true);
    this.api.delete(h.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Hábito excluído.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(err).message);
      },
    });
  }

  protected daysLabel(h: Habit): string {
    if (h.days.length === 7) return 'Todos os dias';
    return WEEKDAYS.filter((d) => h.days.includes(d.value)).map((d) => d.short).join(', ');
  }
}
