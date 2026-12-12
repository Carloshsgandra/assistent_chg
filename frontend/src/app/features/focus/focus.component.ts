import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { TaskApi } from '../../core/data/api.services';
import { FocusApi, FocusSummary } from '../../core/data/life';
import { Task } from '../../core/data/models';
import { StudiesApi, Subject } from '../../core/data/studies';
import { formatDay, formatMinutes, relativeDay, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';

type Phase = 'FOCUS' | 'SHORT' | 'LONG';
interface TimerState {
  phase: Phase;
  /** Fim do ciclo em ms (relógio do sistema). Nulo quando pausado. */
  endsAt: number | null;
  /** Segundos que faltavam quando pausou. */
  remaining: number;
  /** Ciclos de foco concluídos nesta sequência (o 4º leva à pausa longa). */
  cycles: number;
}
interface Settings {
  focus: number;
  short: number;
  long: number;
  autoStart: boolean;
}

const STATE_KEY = 'cg-focus-state';
const SETTINGS_KEY = 'cg-focus-settings';
const DEFAULTS: Settings = { focus: 25, short: 5, long: 15, autoStart: false };
const PHASE_LABEL: Record<Phase, string> = { FOCUS: 'Foco', SHORT: 'Pausa curta', LONG: 'Pausa longa' };

/**
 * Pomodoro: o tempo é calculado pelo horário de término, então sobrevive a aba em segundo plano e a recarregar a
 * página. Só ciclos de foco completos viram registro no servidor.
 */
@Component({
  selector: 'app-focus',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page wide' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Foco</p>
        <h1 class="display">Método Pomodoro</h1>
        <p class="lead">Blocos curtos de atenção total com pausas de verdade. Cada ciclo completo fica registrado.</p>
      </div>
    </header>

    <div class="two-col">
      <section class="panel timer" [attr.data-phase]="state().phase" aria-labelledby="fc-phase">
        <div class="phases" role="group" aria-label="Etapa">
          @for (p of phases; track p) {
            <button type="button" class="btn sm" [class.primary]="state().phase === p" [disabled]="running()" (click)="switchTo(p)">{{ phaseLabel[p] }}</button>
          }
        </div>
        <p id="fc-phase" class="phase-label">{{ phaseLabel[state().phase] }} · @if (state().phase === 'FOCUS') { ciclo {{ (state().cycles % 4) + 1 }} de 4 } @else { {{ state().cycles }} ciclo(s) feito(s) }</p>
        <p class="clock" role="timer" aria-live="off">{{ clock() }}</p>
        <div class="progress" aria-hidden="true"><span [style.width.%]="progress()"></span></div>
        <div class="actions">
          @if (running()) {
            <button type="button" class="btn primary" (click)="pause()">Pausar</button>
          } @else {
            <button type="button" class="btn primary" (click)="start()">{{ paused() ? 'Continuar' : 'Começar' }}</button>
          }
          <button type="button" class="btn ghost" (click)="reset()" [disabled]="!running() && !paused()">Reiniciar</button>
          <button type="button" class="btn ghost" (click)="skip()">Pular etapa</button>
        </div>
        <p class="sr-only" aria-live="polite">{{ announce() }}</p>

        <div class="form-grid link">
          <div class="field"><label for="fc-task">Tarefa</label>
            <select id="fc-task" name="task" [(ngModel)]="taskId">
              <option value="">Nenhuma</option>
              @for (t of tasks(); track t.id) { <option [value]="t.id">{{ t.title }}</option> }
            </select></div>
          <div class="field"><label for="fc-subject">Matéria</label>
            <select id="fc-subject" name="subject" [(ngModel)]="subjectId">
              <option value="">Nenhuma</option>
              @for (s of subjects(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
            </select></div>
          <div class="field full"><label for="fc-label">Nota do ciclo (opcional)</label>
            <input id="fc-label" name="label" maxlength="120" [(ngModel)]="label" placeholder="Ex.: revisar capítulo 3" /></div>
        </div>
      </section>

      <section class="panel" aria-labelledby="fc-stats">
        <h2 id="fc-stats">Seu foco</h2>
        @if (error()) {
          <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
        } @else if (summary() === null) {
          <div class="skeleton"></div>
        } @else {
          @let s = summary()!;
          <div class="stat-grid">
            <div class="panel stat"><div class="label">Hoje</div><div class="value">{{ s.today.sessions }}</div><div class="sub">{{ fmt(s.today.minutes) }}</div></div>
            <div class="panel stat"><div class="label">7 dias</div><div class="value">{{ s.week.sessions }}</div><div class="sub">{{ fmt(s.week.minutes) }}</div></div>
          </div>
          <div class="week-bars" role="img" [attr.aria-label]="daysLabel()">
            @for (d of s.days; track d.date) {
              <div><span>{{ d.sessions || '' }}</span><span class="bar" [style.height.%]="bar(d.minutes)"></span><span>{{ day(d.date) }}</span></div>
            }
          </div>
          <h3 class="sub-title">Últimos ciclos</h3>
          @if (!s.recent.length) { <p class="small">Nenhum ciclo ainda. Comece um acima.</p> }
          <ul class="rows">
            @for (r of s.recent; track r.id) {
              <li><span class="grow">{{ r.minutes }} min@if (r.taskTitle) { · {{ r.taskTitle }} }@if (r.subjectName) { · {{ r.subjectName }} }@if (r.label) { · {{ r.label }} }</span>
                <span class="meta">{{ relative(r.date) }}</span>
                <button type="button" class="btn ghost sm" (click)="remove(r.id)" aria-label="Excluir ciclo">×</button></li>
            }
          </ul>
        }
      </section>
    </div>

    <form class="panel settings" (ngSubmit)="saveSettings()" novalidate aria-labelledby="fc-set">
      <h2 id="fc-set">Ajustes</h2>
      <div class="form-grid">
        <div class="field"><label for="fc-f">Foco (min)</label><input id="fc-f" name="f" type="number" min="1" max="180" [(ngModel)]="draft.focus" /></div>
        <div class="field"><label for="fc-s">Pausa curta (min)</label><input id="fc-s" name="s" type="number" min="1" max="60" [(ngModel)]="draft.short" /></div>
        <div class="field"><label for="fc-l">Pausa longa (min)</label><input id="fc-l" name="l" type="number" min="1" max="60" [(ngModel)]="draft.long" /></div>
        <div class="field check"><label><input type="checkbox" name="auto" [(ngModel)]="draft.autoStart" /> Iniciar a próxima etapa sozinho</label></div>
      </div>
      <div class="row">
        <button type="submit" class="btn">Salvar ajustes</button>
        @if (canNotify()) { <button type="button" class="btn ghost" (click)="askNotify()">Avisar com notificação</button> }
      </div>
    </form>
  `,
  styles: `
    :host.wide { max-width: 1180px; }
    .timer { display: flex; flex-direction: column; align-items: center; gap: var(--space-3); text-align: center; }
    .phases { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
    .phase-label { color: var(--text-2); font-size: 14px; }
    .clock { font-size: clamp(56px, 16vw, 96px); font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1; letter-spacing: -0.02em; }
    .progress { width: 100%; height: 6px; border-radius: 999px; background: var(--surface-2); overflow: hidden;
      span { display: block; height: 100%; background: var(--accent); transition: width 0.4s linear; } }
    [data-phase='SHORT'] .progress span, [data-phase='LONG'] .progress span { background: var(--success); }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); justify-content: center; }
    .link { width: 100%; text-align: left; margin-top: var(--space-3); }
    .sub-title { font-size: 14px; font-weight: 600; margin: var(--space-4) 0 var(--space-2); }
    .settings { margin-top: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); }
    .check { justify-content: flex-end; label { display: flex; align-items: center; gap: 8px; } }
    .row { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `,
})
export class FocusComponent {
  private readonly api = inject(FocusApi);
  private readonly taskApi = inject(TaskApi);
  private readonly studies = inject(StudiesApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  protected readonly phases: Phase[] = ['FOCUS', 'SHORT', 'LONG'];
  protected readonly phaseLabel = PHASE_LABEL;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  private settings: Settings = readJson(SETTINGS_KEY, DEFAULTS);
  protected draft: Settings = { ...this.settings };
  protected readonly state = signal<TimerState>(readJson(STATE_KEY, this.fresh('FOCUS', 0)));
  private readonly now = signal(Date.now());
  protected readonly announce = signal('');

  protected readonly summary = signal<FocusSummary | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly tasks = signal<Task[]>([]);
  protected readonly subjects = signal<Subject[]>([]);
  protected taskId = '';
  protected subjectId = '';
  protected label = '';

  protected readonly running = computed(() => this.state().endsAt !== null);
  protected readonly remaining = computed(() => {
    const s = this.state();
    return s.endsAt === null ? s.remaining : Math.max(0, Math.round((s.endsAt - this.now()) / 1000));
  });
  protected readonly paused = computed(() => !this.running() && this.remaining() < this.duration(this.state().phase) * 60);
  protected readonly clock = computed(() => {
    const r = this.remaining();
    return `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
  });
  protected readonly progress = computed(() => {
    const total = this.duration(this.state().phase) * 60;
    return total ? ((total - this.remaining()) / total) * 100 : 0;
  });
  private readonly maxDay = computed(() => Math.max(25, ...(this.summary()?.days.map((d) => d.minutes) ?? [0])));
  protected readonly daysLabel = computed(
    () => 'Minutos de foco por dia: ' + (this.summary()?.days.map((d) => `${formatDay(d.date)} ${d.minutes}`).join(', ') ?? ''),
  );

  constructor() {
    const timer = setInterval(() => this.tick(), 500);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    this.load();
    this.taskApi.list('OPEN').subscribe({ next: (t) => this.tasks.set(t), error: () => this.tasks.set([]) });
    this.studies.subjects().subscribe({ next: (s) => this.subjects.set(s), error: () => this.subjects.set([]) });
    this.tick();
  }

  protected load(): void {
    this.error.set(null);
    this.api.summary().subscribe({ next: (s) => this.summary.set(s), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected start(): void {
    const s = this.state();
    this.set({ ...s, endsAt: Date.now() + s.remaining * 1000 });
    this.announce.set(`${PHASE_LABEL[s.phase]} iniciado.`);
  }

  protected pause(): void {
    this.set({ ...this.state(), endsAt: null, remaining: this.remaining() });
  }

  protected reset(): void {
    this.set(this.fresh(this.state().phase, this.state().cycles));
  }

  protected switchTo(phase: Phase): void {
    this.set(this.fresh(phase, this.state().cycles));
  }

  /** Pula a etapa sem registrar o ciclo. */
  protected skip(): void {
    this.advance(false);
  }

  private tick(): void {
    this.now.set(Date.now());
    if (this.running() && this.remaining() === 0) this.advance(true);
  }

  private advance(completed: boolean): void {
    const s = this.state();
    let cycles = s.cycles;
    let next: Phase;
    if (s.phase === 'FOCUS') {
      if (completed) {
        cycles += 1;
        this.record(this.duration('FOCUS'));
      }
      next = cycles > 0 && cycles % 4 === 0 && completed ? 'LONG' : 'SHORT';
    } else {
      next = 'FOCUS';
    }
    const fresh = this.fresh(next, cycles);
    const autoStart = completed && this.settings.autoStart;
    this.set(autoStart ? { ...fresh, endsAt: Date.now() + fresh.remaining * 1000 } : fresh);
    if (completed) {
      const msg = s.phase === 'FOCUS' ? `Ciclo de foco concluído. Hora da ${PHASE_LABEL[next].toLowerCase()}.` : 'Pausa encerrada. Bora focar.';
      this.announce.set(msg);
      this.notify(msg);
    }
  }

  private record(minutes: number): void {
    this.api.record({ minutes, label: this.label.trim() || null, taskId: this.taskId || null, subjectId: this.subjectId || null })
      .subscribe({
        next: () => this.load(),
        error: (e: unknown) => this.toast.error('Não consegui registrar o ciclo: ' + toApiError(e).message),
      });
  }

  protected remove(id: string): void {
    if (!confirm('Excluir este ciclo do registro?')) return;
    this.api.delete(id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.error(toApiError(e).message) });
  }

  protected saveSettings(): void {
    const clamp = (n: unknown, max: number, def: number) => {
      const v = Math.round(Number(n));
      return Number.isFinite(v) && v >= 1 ? Math.min(max, v) : def;
    };
    this.settings = {
      focus: clamp(this.draft.focus, 180, DEFAULTS.focus),
      short: clamp(this.draft.short, 60, DEFAULTS.short),
      long: clamp(this.draft.long, 60, DEFAULTS.long),
      autoStart: !!this.draft.autoStart,
    };
    this.draft = { ...this.settings };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    if (!this.running() && !this.paused()) this.reset();
    this.toast.success('Ajustes salvos.');
  }

  protected canNotify(): boolean {
    return typeof Notification !== 'undefined' && Notification.permission === 'default';
  }

  protected askNotify(): void {
    void Notification.requestPermission();
  }

  private notify(msg: string): void {
    beep();
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
      new Notification('Assistente CG', { body: msg });
    }
  }

  private duration(phase: Phase): number {
    return phase === 'FOCUS' ? this.settings.focus : phase === 'SHORT' ? this.settings.short : this.settings.long;
  }

  private fresh(phase: Phase, cycles: number): TimerState {
    return { phase, endsAt: null, remaining: this.duration(phase) * 60, cycles };
  }

  private set(s: TimerState): void {
    this.state.set(s);
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
    this.now.set(Date.now());
  }

  protected fmt(m: number): string {
    return m ? formatMinutes(m) : '0 min';
  }
  protected bar(m: number): number {
    return (m * 85) / this.maxDay();
  }
  protected day(iso: string): string {
    return formatDay(iso);
  }
  protected relative(iso: string): string {
    return relativeDay(iso, this.today());
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

/** Bipe curto pelo Web Audio, sem arquivo de som. Silencioso se o navegador bloquear. */
function beep(): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
    osc.onended = () => void ctx.close();
  } catch {
    // sem áudio disponível
  }
}
