import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { optionLabel } from '../../core/data/labels';
import { HealthApi, HealthOverview, WORKOUT_KINDS, WorkoutKind } from '../../core/data/life';
import { formatDay, formatMinutes, relativeDay, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';
import { BodyTrackingComponent } from './body-tracking.component';

/** Treino e sono: registro rápido e números da semana. Sem cobrança nem sequência. */
@Component({
  selector: 'app-health',
  imports: [FormsModule, DialogComponent, BodyTrackingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page wide' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Saúde</p>
        <h1 class="display">Treino, sono e corpo</h1>
        <p class="lead">Registro leve. Os números servem para você perceber padrões, não para cobrar.</p>
      </div>
    </header>

    <div class="two-col forms">
      <form class="panel" (ngSubmit)="addWorkout()" novalidate aria-labelledby="hl-w">
        <h2 id="hl-w">Registrar treino</h2>
        <div class="form-grid">
          <div class="field"><label for="w-kind">Tipo</label>
            <select id="w-kind" name="kind" [(ngModel)]="wKind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></div>
          <div class="field"><label for="w-min">Minutos</label><input id="w-min" name="minutes" type="number" min="1" max="600" step="5" [(ngModel)]="wMinutes" /></div>
          <div class="field"><label for="w-date">Data</label><input id="w-date" name="date" type="date" [max]="today()" [(ngModel)]="wDate" /></div>
          <div class="field"><label for="w-int">Intensidade</label>
            <select id="w-int" name="intensity" [(ngModel)]="wIntensity"><option [ngValue]="null">—</option><option [ngValue]="1">Leve</option><option [ngValue]="2">Moderada</option><option [ngValue]="3">Intensa</option></select></div>
        </div>
        @if (wError()) { <p class="form-alert" role="alert">{{ wError() }}</p> }
        <button type="submit" class="btn primary" [disabled]="busy()">Registrar treino</button>
      </form>
      <form class="panel" (ngSubmit)="addSleep()" novalidate aria-labelledby="hl-s">
        <h2 id="hl-s">Registrar sono</h2>
        <div class="form-grid">
          <div class="field"><label for="s-date">Acordei em</label><input id="s-date" name="sdate" type="date" [max]="today()" [(ngModel)]="sDate" /></div>
          <div class="field"><label for="s-hours">Horas dormidas</label><input id="s-hours" name="hours" type="number" min="0.25" max="24" step="0.25" [(ngModel)]="sHours" /></div>
          <div class="field full"><label for="s-q">Qualidade</label>
            <select id="s-q" name="quality" [(ngModel)]="sQuality"><option [ngValue]="null">—</option>@for (i of [1, 2, 3, 4, 5]; track i) { <option [ngValue]="i">{{ i }} · {{ quality[i] }}</option> }</select></div>
        </div>
        @if (sError()) { <p class="form-alert" role="alert">{{ sError() }}</p> }
        <button type="submit" class="btn primary" [disabled]="busy()">Salvar noite</button>
        <p class="small">Registrar de novo a mesma data substitui o valor.</p>
      </form>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (data() === null) {
      <div class="skeleton"></div>
    } @else {
      @let d = data()!;
      <div class="stat-grid">
        <div class="panel stat"><div class="label">Treinos nesta semana</div>
          <div class="value">{{ d.workoutsThisWeek }}@if (d.settings.weeklyWorkoutTarget) { <span class="muted">/{{ d.settings.weeklyWorkoutTarget }}</span> }</div>
          <div class="sub">{{ fmt(d.minutesThisWeek) }}</div></div>
        <div class="panel stat"><div class="label">Sono médio (7 dias)</div>
          <div class="value">{{ d.avgSleep7 !== null && d.avgSleep7 !== undefined ? num(d.avgSleep7) + 'h' : '—' }}</div>
          <div class="sub">{{ d.nightsLogged7 }} noite(s) registrada(s)@if (d.settings.sleepTargetHours) { · referência {{ num(d.settings.sleepTargetHours) }}h }</div></div>
        <div class="panel stat"><div class="label">Referências pessoais</div>
          <div class="value small-value">{{ d.settings.weeklyWorkoutTarget ? d.settings.weeklyWorkoutTarget + ' treinos/sem' : 'Sem meta' }}</div>
          <button type="button" class="btn ghost sm" (click)="openSettings()">Ajustar</button></div>
      </div>
      <div class="two-col">
        <section class="panel" aria-labelledby="hl-weeks">
          <h2 id="hl-weeks">Treinos por semana (8 semanas)</h2>
          <div class="week-bars" role="img" [attr.aria-label]="weeksLabel()">
            @for (w of d.weeks; track w.weekStart) {
              <div><span>{{ w.workouts || '' }}</span><span class="bar" [style.height.%]="barHeight(w.workouts)"></span><span>{{ day(w.weekStart) }}</span></div>
            }
          </div>
        </section>
        <section class="panel" aria-labelledby="hl-recent">
          <h2 id="hl-recent">Registros recentes</h2>
          @if (!d.recentWorkouts.length && !d.recentSleep.length) {
            <p class="small">Nada registrado nas últimas semanas.</p>
          }
          <ul class="rows">
            @for (w of d.recentWorkouts; track w.id) {
              <li><span class="grow">{{ kindLabel(w.kind) }} · {{ fmt(w.minutes) }}</span><span class="meta">{{ relative(w.date) }}</span>
                <button type="button" class="btn ghost sm" (click)="deleteWorkout(w.id)" aria-label="Excluir treino">×</button></li>
            }
            @for (s of d.recentSleep; track s.id) {
              <li><span class="grow">Sono · {{ num(s.hours) }}h@if (s.quality) { · {{ quality[s.quality] }} }</span><span class="meta">{{ relative(s.date) }}</span>
                <button type="button" class="btn ghost sm" (click)="deleteSleep(s.id)" aria-label="Excluir registro de sono">×</button></li>
            }
          </ul>
        </section>
      </div>
    }

    <app-body-tracking [today]="today()" />

    <app-dialog heading="Referências pessoais" [open]="settingsOpen()" (closed)="settingsOpen.set(false)">
      <form (ngSubmit)="saveSettings()" novalidate>
        <p class="small">Opcional. Só aparecem como referência ao lado dos números, sem alertas.</p>
        <div class="form-grid">
          <div class="field"><label for="st-w">Treinos por semana</label><input id="st-w" name="w" type="number" min="1" max="14" [(ngModel)]="stWorkouts" /></div>
          <div class="field"><label for="st-s">Horas de sono</label><input id="st-s" name="s" type="number" min="3" max="14" step="0.5" [(ngModel)]="stSleep" /></div>
        </div>
        @if (stError()) { <p class="form-alert" role="alert">{{ stError() }}</p> }
        <div class="dialog-actions"><div class="right">
          <button type="button" class="btn ghost" (click)="settingsOpen.set(false)">Cancelar</button>
          <button type="submit" class="btn primary">Salvar</button>
        </div></div>
      </form>
    </app-dialog>
  `,
  styles: `
    :host.wide { max-width: 1180px; }
    .forms { margin-bottom: var(--space-5); form { display: flex; flex-direction: column; gap: var(--space-3); } .btn { align-self: flex-start; } }
    .small-value { font-size: 16px !important; }
  `,
})
export class HealthComponent {
  private readonly api = inject(HealthApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  protected readonly kinds = WORKOUT_KINDS;
  protected readonly quality = ['', 'Péssima', 'Ruim', 'Ok', 'Boa', 'Ótima'];
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly data = signal<HealthOverview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly wError = signal<string | null>(null);
  protected readonly sError = signal<string | null>(null);
  protected readonly stError = signal<string | null>(null);
  protected readonly settingsOpen = signal(false);
  private readonly maxWeek = computed(() => Math.max(1, ...(this.data()?.weeks.map((w) => w.workouts) ?? [1])));
  protected readonly weeksLabel = computed(
    () => 'Treinos por semana: ' + (this.data()?.weeks.map((w) => `${formatDay(w.weekStart)} ${w.workouts}`).join(', ') ?? ''),
  );

  protected wKind: WorkoutKind = 'STRENGTH';
  protected wMinutes: number | null = 45;
  protected wDate = '';
  protected wIntensity: number | null = null;
  protected sDate = '';
  protected sHours: number | null = null;
  protected sQuality: number | null = null;
  protected stWorkouts: number | null = null;
  protected stSleep: number | null = null;

  constructor() {
    this.wDate = this.today();
    this.sDate = this.today();
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.overview().subscribe({ next: (d) => this.data.set(d), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected addWorkout(): void {
    const minutes = Number(this.wMinutes);
    if (!minutes || minutes < 1 || minutes > 600) return this.wError.set('Informe de 1 a 600 minutos.');
    if (this.wDate > this.today()) return this.wError.set('Registre só o que já aconteceu.');
    this.wError.set(null);
    this.busy.set(true);
    this.api.createWorkout({ kind: this.wKind, minutes, date: this.wDate || this.today(), intensity: this.wIntensity, notes: null }).subscribe({
      next: () => this.done('Treino registrado.'),
      error: (e: unknown) => this.fail(e, this.wError),
    });
  }

  protected addSleep(): void {
    const hours = Number(this.sHours);
    if (!hours || hours <= 0 || hours > 24) return this.sError.set('Informe as horas dormidas (até 24).');
    if (!this.sDate || this.sDate > this.today()) return this.sError.set('Informe uma data até hoje.');
    this.sError.set(null);
    this.busy.set(true);
    this.api.saveSleep({ date: this.sDate, hours, quality: this.sQuality, notes: null }).subscribe({
      next: () => {
        this.sHours = null;
        this.done('Sono registrado.');
      },
      error: (e: unknown) => this.fail(e, this.sError),
    });
  }

  protected openSettings(): void {
    const s = this.data()?.settings;
    this.stWorkouts = s?.weeklyWorkoutTarget ?? null;
    this.stSleep = s?.sleepTargetHours ?? null;
    this.stError.set(null);
    this.settingsOpen.set(true);
  }

  protected saveSettings(): void {
    const w = this.stWorkouts ? Number(this.stWorkouts) : null;
    const s = this.stSleep ? Number(this.stSleep) : null;
    if ((w !== null && (w < 1 || w > 14)) || (s !== null && (s < 3 || s > 14))) {
      this.stError.set('Treinos de 1 a 14; sono entre 3 e 14 horas.');
      return;
    }
    this.api.saveSettings({ weeklyWorkoutTarget: w, sleepTargetHours: s }).subscribe({
      next: () => {
        this.settingsOpen.set(false);
        this.load();
      },
      error: (e: unknown) => this.stError.set(toApiError(e).message),
    });
  }

  protected deleteWorkout(id: string): void {
    if (!confirm('Excluir este treino?')) return;
    this.api.deleteWorkout(id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.error(toApiError(e).message) });
  }

  protected deleteSleep(id: string): void {
    if (!confirm('Excluir este registro de sono?')) return;
    this.api.deleteSleep(id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.error(toApiError(e).message) });
  }

  private done(msg: string): void {
    this.busy.set(false);
    this.toast.success(msg);
    this.load();
  }

  private fail(e: unknown, target: { set: (v: string | null) => void }): void {
    this.busy.set(false);
    target.set(toApiError(e).message);
  }

  protected kindLabel(k: WorkoutKind): string {
    return optionLabel(WORKOUT_KINDS, k);
  }
  protected fmt(m: number): string {
    return m ? formatMinutes(m) : '0 min';
  }
  protected num(n: number): string {
    return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }
  protected barHeight(n: number): number {
    return (n * 85) / this.maxWeek();
  }
  protected day(iso: string): string {
    return formatDay(iso);
  }
  protected relative(iso: string): string {
    return relativeDay(iso, this.today());
  }
}
