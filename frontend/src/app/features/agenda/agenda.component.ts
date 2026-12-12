import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { EventApi, TaskApi } from '../../core/data/api.services';
import { areaLabel } from '../../core/data/labels';
import { Occurrence, Task } from '../../core/data/models';
import {
  IsoDate, WEEKDAYS, addDays, addMonths, daysBetween, endOfMonth, formatDay, formatMinutes, hhmm, startOfMonth,
  startOfWeek, todayIn,
} from '../../core/ui/dates';
import { EventEditorComponent } from './event-editor.component';

type Mode = 'day' | 'week' | 'month';

@Component({
  selector: 'app-agenda',
  imports: [EventEditorComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.scss',
  host: { class: 'page wide' },
})
export class AgendaComponent {
  private readonly api = inject(EventApi);
  private readonly taskApi = inject(TaskApi);
  private readonly auth = inject(AuthService);

  protected readonly weekdays = WEEKDAYS;
  protected readonly hhmm = hhmm;
  protected readonly areaLabel = areaLabel;
  protected readonly formatDay = formatDay;

  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly mode = signal<Mode>(window.innerWidth < 700 ? 'day' : 'week');
  protected readonly anchor = signal<IsoDate>(this.today());

  protected readonly range = computed(() => {
    const a = this.anchor();
    switch (this.mode()) {
      case 'day':
        return { from: a, to: a };
      case 'week': {
        const from = startOfWeek(a);
        return { from, to: addDays(from, 6) };
      }
      case 'month': {
        const from = startOfWeek(startOfMonth(a));
        const last = endOfMonth(a);
        return { from, to: addDays(startOfWeek(last), 6) };
      }
    }
  });

  protected readonly days = computed(() => daysBetween(this.range().from, this.range().to));
  protected readonly title = computed(() => {
    const { from, to } = this.range();
    switch (this.mode()) {
      case 'day':
        return formatDay(from, 'long');
      case 'week':
        return `${formatDay(from)} – ${formatDay(to)}`;
      case 'month':
        return formatDay(this.anchor(), 'month');
    }
  });

  protected readonly occurrences = signal<Occurrence[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly byDay = computed(() => {
    const map = new Map<IsoDate, Occurrence[]>();
    for (const o of this.occurrences() ?? []) {
      const list = map.get(o.date) ?? [];
      list.push(o);
      map.set(o.date, list);
    }
    return map;
  });
  /** Minutos ocupados por dia: duração dos compromissos mais o deslocamento de ida e volta. */
  protected readonly dayLoad = computed(() => {
    const map = new Map<IsoDate, { busy: number; travel: number }>();
    for (const o of this.occurrences() ?? []) {
      const cur = map.get(o.date) ?? { busy: 0, travel: 0 };
      if (!o.allDay && o.startTime && o.endTime) cur.busy += minutes(o.startTime, o.endTime);
      cur.travel += (o.travelBefore ?? 0) + (o.travelAfter ?? 0);
      map.set(o.date, cur);
    }
    return map;
  });

  protected readonly openTasks = signal<Task[]>([]);
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingDate = signal<IsoDate | null>(null);
  protected readonly newDate = signal<IsoDate>(this.today());

  constructor() {
    effect(() => this.load(this.range().from, this.range().to));
    this.taskApi.list('OPEN').subscribe({ next: (t) => this.openTasks.set(t), error: () => this.openTasks.set([]) });
  }

  protected load(from = this.range().from, to = this.range().to): void {
    this.error.set(null);
    this.api.occurrences(from, to).subscribe({
      next: (list) => this.occurrences.set(list),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
  }

  protected move(step: number): void {
    const a = this.anchor();
    const m = this.mode();
    this.anchor.set(m === 'day' ? addDays(a, step) : m === 'week' ? addDays(a, 7 * step) : addMonths(a, step));
  }

  protected goToday(): void {
    this.anchor.set(this.today());
  }

  protected openDay(day: IsoDate): void {
    this.anchor.set(day);
    this.mode.set('day');
  }

  protected newEvent(date: IsoDate = this.mode() === 'day' ? this.anchor() : this.today()): void {
    this.editingId.set(null);
    this.editingDate.set(null);
    this.newDate.set(date);
    this.editorOpen.set(true);
  }

  protected edit(o: Occurrence): void {
    this.editingId.set(o.eventId);
    this.editingDate.set(o.date);
    this.editorOpen.set(true);
  }

  protected onChanged(): void {
    this.editorOpen.set(false);
    this.load();
  }

  protected inMonth(day: IsoDate): boolean {
    return day.slice(0, 7) === this.anchor().slice(0, 7);
  }

  protected loadLabel(day: IsoDate): string {
    const l = this.dayLoad().get(day);
    if (!l || l.busy + l.travel === 0) return '';
    const total = formatMinutes(l.busy + l.travel) + ' ocupadas';
    return l.travel ? `${total} (${formatMinutes(l.travel)} de deslocamento)` : total;
  }

  /** Horário de saída de casa, considerando o deslocamento de ida. */
  protected leaveAt(o: Occurrence): string {
    if (!o.startTime || !o.travelBefore) return '';
    const [h, m] = o.startTime.split(':').map(Number);
    const t = (((h * 60 + m - o.travelBefore) % 1440) + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  }
}

function minutes(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}
