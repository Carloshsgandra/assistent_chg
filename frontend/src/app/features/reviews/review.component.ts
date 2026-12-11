import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import { AssistantApi, Review, ReviewApi, ReviewPeriod } from '../../core/data/assistant';
import { AuthService } from '../../core/auth/auth.service';
import { addDays, addMonths, formatDate, formatMinutes, todayIn } from '../../core/ui/dates';
import { versusPrevious } from '../../core/ui/compare';
import { money } from '../../core/ui/money';

@Component({
  selector: 'app-review',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Revisão</p>
        <h1 class="display">{{ period() === 'WEEK' ? 'Revisão semanal' : 'Revisão mensal' }}</h1>
        <p class="lead">Só o que foi registrado, comparado com o período anterior. A interpretação é sua — ou peça uma análise ao assistente.</p>
      </div>
      <button type="button" class="btn primary" (click)="askAssistant()" [disabled]="!aiConfigured() || !review()"
        [attr.title]="aiConfigured() ? null : 'Assistente com IA não configurado no servidor'">Pedir análise ao assistente</button>
    </header>

    <div class="bar">
      <nav class="tabs" role="tablist" aria-label="Período">
        <button type="button" role="tab" [attr.aria-selected]="period() === 'WEEK'" (click)="setPeriod('WEEK')">Semana</button>
        <button type="button" role="tab" [attr.aria-selected]="period() === 'MONTH'" (click)="setPeriod('MONTH')">Mês</button>
      </nav>
      <div class="nav" role="group" aria-label="Navegar entre períodos">
        <button type="button" class="btn ghost sm" (click)="shift(-1)" aria-label="Período anterior">‹</button>
        @if (review(); as r) { <span aria-live="polite">{{ date(r.from) }} – {{ date(r.to) }}</span> }
        <button type="button" class="btn ghost sm" (click)="shift(1)" [disabled]="review()?.inProgress" aria-label="Próximo período">›</button>
        @if (ref() !== today()) { <button type="button" class="btn ghost sm" (click)="ref.set(today())">Atual</button> }
      </div>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (!review()) {
      <div class="skeleton"></div>
    } @else {
      @let r = review()!;
      @if (r.inProgress) { <p class="small muted">Período em andamento: os números ainda vão mudar.</p> }
      @if (r.attention.length) {
        <section class="panel attention" aria-label="Pontos de atenção">
          <h2>Pede atenção</h2>
          <ul>@for (a of r.attention; track a) { <li>{{ a }}</li> }</ul>
        </section>
      }
      <div class="card-grid">
        <section class="panel card">
          <h2>Tarefas</h2>
          <p class="big">{{ r.tasks.completed }} <span class="small">{{ r.tasks.completed === 1 ? 'concluída' : 'concluídas' }}</span></p>
          <p class="small">{{ versus(r.tasks.completed, r.previous.tasksCompleted) }} · {{ n(r.tasks.created, 'criada', 'criadas') }} · {{ n(r.tasks.openNow, 'aberta', 'abertas') }} agora</p>
          @if (r.tasks.completedTitles.length) { <ul class="small titles">@for (t of r.tasks.completedTitles; track $index) { <li>{{ t }}</li> }</ul> }
          <a routerLink="/tarefas" class="small">Ver tarefas</a>
        </section>
        <section class="panel card">
          <h2>Hábitos</h2>
          @if (r.habits.length === 0) { <p class="small muted">Nenhum hábito ativo.</p> }
          @for (h of r.habits; track h.name) {
            <p class="small row"><span>{{ h.name }}</span><span>{{ h.percent === null || h.percent === undefined ? 'sem dias programados' : h.done + '/' + h.scheduled + ' (' + h.percent + '%)' }}</span></p>
          }
        </section>
        <section class="panel card">
          <h2>Dinheiro</h2>
          <p class="small row"><span>Recebido</span><span>{{ brl(r.money.incomeReceived) }}</span></p>
          <p class="small row"><span>Pago</span><span>{{ brl(r.money.expensesPaid) }}</span></p>
          <p class="small muted">Anterior: {{ brl(r.previous.expensesPaid) }} pagos</p>
          @if (r.money.expensesMonthTotal !== null && r.money.expensesMonthTotal !== undefined) {
            <p class="small row"><span>Despesas do mês (pagas + a pagar)</span><span>{{ brl(r.money.expensesMonthTotal) }}</span></p>
            <p class="small row"><span>Receitas do mês</span><span>{{ brl(r.money.incomeMonthTotal) }}</span></p>
          }
          @if (r.money.overdueBills) { <p class="small danger-text">{{ r.money.overdueBills }} conta(s) vencida(s)</p> }
        </section>
        <section class="panel card">
          <h2>Estudos</h2>
          <p class="big">{{ minutes(r.studies.minutes) }}</p>
          <p class="small">{{ n(r.studies.sessions, 'sessão', 'sessões') }} · anterior {{ minutes(r.previous.studyMinutes) }}</p>
          @if (r.studies.subjects.length) { <p class="small muted">{{ r.studies.subjects.join(', ') }}</p> }
        </section>
        <section class="panel card">
          <h2>Saúde</h2>
          <p class="big">{{ r.health.workouts }} <span class="small">{{ r.health.workouts === 1 ? 'treino' : 'treinos' }}</span></p>
          <p class="small">{{ minutes(r.health.workoutMinutes) }} · anterior {{ n(r.previous.workouts, 'treino', 'treinos') }}</p>
          <p class="small">{{ r.health.avgSleepHours !== null && r.health.avgSleepHours !== undefined ? 'Sono médio ' + r.health.avgSleepHours + 'h em ' + n(r.health.nightsLogged ?? 0, 'noite', 'noites') : 'Sono não registrado' }}</p>
        </section>
        <section class="panel card">
          <h2>Diário e decisões</h2>
          <p class="small">{{ n(r.mood.entries, 'entrada', 'entradas') }}@if (r.mood.avgMood) { · humor médio {{ r.mood.avgMood }}/5 }@if (r.mood.avgEnergy) { · energia {{ r.mood.avgEnergy }}/5 }</p>
          <p class="small">{{ n(r.decisions.decided, 'decisão tomada', 'decisões tomadas') }} · {{ n(r.decisions.reviewed, 'revisada', 'revisadas') }}@if (r.decisions.reviewDueNow) { · {{ r.decisions.reviewDueNow }} aguardando revisão }</p>
          <p class="small">{{ n(r.agenda.events, 'compromisso', 'compromissos') }} ({{ minutes(r.agenda.eventMinutes) }})</p>
        </section>
        <section class="panel card">
          <h2>Objetivos</h2>
          <p class="big">{{ r.goals.active }} <span class="small">ativos</span></p>
          <p class="small">{{ r.goals.withoutPlan }} sem plano · {{ r.goals.pastDeadline }} com prazo vencido</p>
          <a routerLink="/metas" class="small">Ver objetivos</a>
        </section>
      </div>
    }
  `,
  styles: `
    .bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); }
    .nav { display: flex; align-items: center; gap: 4px; font-weight: 600; span { min-width: 190px; text-align: center; } }
    .attention { padding: var(--space-4) var(--space-5); margin-bottom: var(--space-4); border-color: var(--accent);
      h2 { font-size: 15px; margin: 0 0 6px; } ul { margin: 0; padding-left: 18px; } }
    .card h2 { font-size: 15px; margin: 0 0 6px; }
    .big { font-size: 26px; font-weight: 700; margin: 0; }
    .row { display: flex; justify-content: space-between; gap: var(--space-2); margin: 2px 0; }
    .titles { margin: 4px 0; padding-left: 18px; max-height: 120px; overflow-y: auto; }
    .muted { color: var(--text-3); }
  `,
})
export class ReviewComponent {
  private readonly api = inject(ReviewApi);
  private readonly assistant = inject(AssistantApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly periodo = input<string>();
  protected readonly date = formatDate;
  protected readonly minutes = formatMinutes;
  protected readonly brl = money;
  protected readonly versus = versusPrevious;
  protected readonly n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly period = computed<ReviewPeriod>(() => (this.periodo() === 'mes' ? 'MONTH' : 'WEEK'));
  protected readonly ref = signal(this.today());
  protected readonly review = signal<Review | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly aiConfigured = signal(false);

  constructor() {
    this.assistant.status().subscribe({ next: (s) => this.aiConfigured.set(s.configured), error: () => this.aiConfigured.set(false) });
    effect(() => {
      this.period();
      this.ref();
      this.load();
    });
  }

  protected load(): void {
    this.error.set(null);
    this.review.set(null);
    this.api.get(this.period(), this.ref()).subscribe({
      next: (r) => this.review.set(r),
      error: (e) => this.error.set(toApiError(e).message),
    });
  }

  protected setPeriod(p: ReviewPeriod): void {
    this.ref.set(this.today());
    void this.router.navigate([], { queryParams: { periodo: p === 'MONTH' ? 'mes' : 'semana' }, replaceUrl: true });
  }

  protected shift(delta: number): void {
    const next = this.period() === 'WEEK' ? addDays(this.ref(), 7 * delta) : addMonths(this.ref(), delta);
    this.ref.set(next > this.today() ? this.today() : next);
  }

  protected askAssistant(): void {
    const r = this.review();
    if (!r) return;
    const label = r.period === 'WEEK' ? 'semana' : 'mês';
    const pergunta = `Analise minha revisão do ${label} de ${formatDate(r.from)} a ${formatDate(r.to)} (use get_review com a data ${r.from}). Separe fatos de interpretação e sugira no máximo 3 ajustes concretos.`;
    void this.router.navigate(['/assistente'], { queryParams: { pergunta } });
  }
}
