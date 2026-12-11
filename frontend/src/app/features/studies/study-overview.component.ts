import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { LEVELS, StudiesApi, StudyOverview } from '../../core/data/studies';
import { formatDay, formatMinutes, relativeDay, todayIn } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';

@Component({
  selector: 'app-study-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (data() === null) {
      <div class="skeleton"></div>
    } @else if (data()!.subjects.length === 0) {
      <div class="empty">
        <strong>Nenhuma disciplina ou área de estudo.</strong>
        <p>Cadastre as disciplinas da faculdade e as áreas que quer desenvolver para acompanhar tempo, provas e revisões.</p>
        <button type="button" class="btn secondary" (click)="goTo.emit('disciplinas')">Cadastrar disciplinas</button>
      </div>
    } @else {
      @let d = data()!;
      <div class="stat-grid">
        <div class="panel stat">
          <div class="label">Estudado nesta semana</div>
          <div class="value">{{ fmt(d.minutesThisWeek) }}</div>
          <div class="sub">@if (d.goalThisWeek) { meta {{ fmt(d.goalThisWeek) }} · {{ pct(d.minutesThisWeek, d.goalThisWeek) }}% } @else { sem meta semanal }</div>
        </div>
        <div class="panel stat">
          <div class="label">Revisões para hoje</div>
          <div class="value">{{ d.reviewsDue.length }}</div>
          <div class="sub">{{ overdueReviews() }} atrasada(s)</div>
        </div>
        <div class="panel stat">
          <div class="label">Entregas em 30 dias</div>
          <div class="value">{{ d.upcoming.length }}</div>
          <div class="sub">{{ overdueAssessments() }} com prazo vencido</div>
        </div>
      </div>

      <div class="two-col">
        <section class="panel" aria-labelledby="st-week">
          <h2 id="st-week">Semana por disciplina</h2>
          <ul class="rows">
            @for (s of d.subjects; track s.subject.id) {
              <li>
                <div class="grow">
                  <div>{{ s.subject.name }}</div>
                  @if (s.weeklyGoalMinutes) {
                    <div class="progress" role="progressbar" [attr.aria-valuenow]="pct(s.minutesThisWeek, s.weeklyGoalMinutes)"
                      aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="'Meta semanal de ' + s.subject.name">
                      <span [style.width.%]="min100(pct(s.minutesThisWeek, s.weeklyGoalMinutes))"></span>
                    </div>
                  }
                  <div class="meta">
                    {{ fmt(s.minutesThisWeek) }}@if (s.weeklyGoalMinutes) { de {{ fmt(s.weeklyGoalMinutes) }} }
                    · 28 dias: {{ fmt(s.minutesLast28Days) }}
                    @if (s.average !== null && s.average !== undefined) { · média {{ s.average }} }
                  </div>
                </div>
              </li>
            }
          </ul>
        </section>

        <section class="panel" aria-labelledby="st-reviews">
          <h2 id="st-reviews">Revisões pendentes</h2>
          @if (d.reviewsDue.length === 0) {
            <p class="small">Nada para revisar hoje. Ao registrar uma sessão, marque “agendar revisões” para revisar em 1, 7 e 30 dias.</p>
          } @else {
            <ul class="rows">
              @for (r of d.reviewsDue; track r.id) {
                <li>
                  <div class="grow">
                    <div>{{ r.content }}</div>
                    <div class="meta">{{ r.subjectName }} · <span [class.danger-text]="r.overdue">{{ relative(r.dueDate) }}</span></div>
                  </div>
                  <button type="button" class="btn secondary sm" (click)="complete(r.id)" [disabled]="busy()">Revisei</button>
                </li>
              }
            </ul>
          }
        </section>

        <section class="panel" aria-labelledby="st-up">
          <h2 id="st-up">Próximas entregas</h2>
          @if (d.upcoming.length === 0) {
            <p class="small">Nenhuma prova ou trabalho nos próximos 30 dias.</p>
          } @else {
            <ul class="rows">
              @for (a of d.upcoming; track a.id) {
                <li>
                  <div class="grow">
                    <div>{{ a.title }}</div>
                    <div class="meta">{{ a.subjectName }} · <span [class.danger-text]="a.overdue">{{ relative(a.dueDate) }}</span></div>
                  </div>
                </li>
              }
            </ul>
          }
          <button type="button" class="btn ghost sm" (click)="goTo.emit('avaliacoes')">Ver avaliações</button>
        </section>

        <section class="panel" aria-labelledby="st-hist">
          <h2 id="st-hist">Últimas 8 semanas</h2>
          <div class="week-bars" role="img" [attr.aria-label]="weeksLabel()">
            @for (w of d.weeks; track w.weekStart) {
              <div><span>{{ w.minutes ? fmtShort(w.minutes) : '' }}</span><span class="bar" [style.height.%]="barHeight(w.minutes)"></span><span>{{ day(w.weekStart) }}</span></div>
            }
          </div>
          @if (d.gaps.length) {
            <h2 class="gap-title">Maiores lacunas de nível</h2>
            <ul class="rows">
              @for (g of d.gaps.slice(0, 4); track g.id) {
                <li><span class="grow">{{ g.name }}</span><span class="meta">{{ levels[g.level!] }} → {{ levels[g.targetLevel!] }}</span></li>
              }
            </ul>
          }
        </section>
      </div>
    }
  `,
  styles: `.gap-title { margin-top: var(--space-4); }`,
})
export class StudyOverviewComponent {
  readonly goTo = output<string>();
  private readonly api = inject(StudiesApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  protected readonly levels = LEVELS;
  protected readonly data = signal<StudyOverview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  private readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly overdueReviews = computed(() => this.data()?.reviewsDue.filter((r) => r.overdue).length ?? 0);
  protected readonly overdueAssessments = computed(() => this.data()?.upcoming.filter((a) => a.overdue).length ?? 0);
  private readonly maxWeek = computed(() => Math.max(1, ...(this.data()?.weeks.map((w) => w.minutes) ?? [1])));
  protected readonly weeksLabel = computed(
    () => 'Minutos por semana: ' + (this.data()?.weeks.map((w) => `${formatDay(w.weekStart)} ${w.minutes}`).join(', ') ?? ''),
  );

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.overview().subscribe({ next: (d) => this.data.set(d), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected complete(id: string): void {
    this.busy.set(true);
    this.api.completeReview(id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Revisão registrada.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(e).message);
      },
    });
  }

  protected fmt(m: number): string {
    return m ? formatMinutes(m) : '0 min';
  }
  protected fmtShort(m: number): string {
    return m >= 60 ? `${Math.round(m / 6) / 10}h` : `${m}m`;
  }
  protected pct(v: number, goal: number): number {
    return goal ? Math.round((v * 100) / goal) : 0;
  }
  protected min100(v: number): number {
    return Math.min(100, v);
  }
  protected barHeight(m: number): number {
    return (m * 85) / this.maxWeek();
  }
  protected day(iso: string): string {
    return formatDay(iso);
  }
  protected relative(iso: string): string {
    return relativeDay(iso, this.today());
  }
}
