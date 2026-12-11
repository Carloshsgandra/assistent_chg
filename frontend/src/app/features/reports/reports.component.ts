import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { FinanceReport, Patterns, ReportsApi, Trends, WeekPoint } from '../../core/data/reports';
import { formatDate } from '../../core/ui/dates';
import { money, monthShort } from '../../core/ui/money';

interface Metric {
  key: keyof WeekPoint;
  label: string;
  format: (v: number) => string;
  /** Média semanal: contagens com uma casa decimal. */
  formatAvg?: (v: number) => string;
}

const METRICS: Metric[] = [
  { key: 'tasksCompleted', formatAvg: (v) => v.toFixed(1), label: 'Tarefas concluídas', format: (v) => String(v) },
  { key: 'studyMinutes', formatAvg: (v) => v.toFixed(1), label: 'Estudo (min)', format: (v) => String(v) },
  { key: 'workouts', formatAvg: (v) => v.toFixed(1), label: 'Treinos', format: (v) => String(v) },
  { key: 'avgSleepHours', label: 'Sono médio (h)', format: (v) => v.toFixed(1) },
  { key: 'avgMood', label: 'Humor médio (1–5)', format: (v) => v.toFixed(1) },
  { key: 'expensesPaid', label: 'Pago', format: (v) => money(v) },
];

@Component({
  selector: 'app-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Relatórios</p>
        <h1 class="display">Tendências e padrões</h1>
        <p class="lead">Calculados só com o que você registrou. Semanas sem registro ficam vazias; padrões só aparecem com amostra suficiente.</p>
      </div>
    </header>

    <div class="bar">
      <nav class="tabs" role="tablist" aria-label="Período das tendências">
        @for (w of [8, 12, 26]; track w) {
          <button type="button" role="tab" [attr.aria-selected]="weeks() === w" (click)="weeks.set(w)">{{ w }} semanas</button>
        }
      </nav>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }}</p>
    } @else if (!trends()) {
      <div class="skeleton"></div>
    } @else {
      <div class="card-grid">
        @for (m of metrics; track m.key) {
          @let s = series(m);
          <section class="panel card">
            <h2>{{ m.label }}</h2>
            @if (s.hasData) {
              <div class="bars" role="img" [attr.aria-label]="m.label + ': ' + s.summary">
                @for (p of s.points; track p.week) {
                  <span class="b" [style.height.%]="p.value === null ? 0 : 6 + (p.value / s.max) * 94" [class.none]="p.value === null"
                    [attr.title]="date(p.week) + ': ' + (p.value === null ? 'sem registro' : m.format(p.value))"></span>
                }
              </div>
              <p class="small muted">Última semana: {{ s.last === null ? 'sem registro' : m.format(s.last) }} · média: {{ s.avg === null ? '—' : (m.formatAvg ?? m.format)(s.avg) }}</p>
            } @else {
              <p class="small muted">Nada registrado no período.</p>
            }
          </section>
        }
      </div>
    }

    <section class="panel body block" aria-labelledby="pat-title">
      <h2 id="pat-title">Padrões</h2>
      @if (patterns(); as p) {
        <p class="small muted">{{ p.note }} Últimos 90 dias; mínimo de {{ p.minDaysPerGroup }} dias em cada grupo.</p>
        @if (p.found.length === 0) { <p class="small">Ainda não há registros suficientes para comparar.</p> }
        @for (f of p.found; track f.key) {
          <div class="pattern">
            <strong>{{ f.title }}</strong>
            <p class="small">{{ f.withCondition.label }}: {{ f.withCondition.average }} ({{ f.withCondition.days }} dias) ·
              {{ f.withoutCondition.label }}: {{ f.withoutCondition.average }} ({{ f.withoutCondition.days }} dias) ·
              diferença {{ f.difference > 0 ? '+' : '' }}{{ f.difference }} em {{ f.metric }}</p>
          </div>
        }
        @if (p.insufficient.length) {
          <details><summary class="small">Comparações sem dados suficientes ({{ p.insufficient.length }})</summary>
            <ul class="small">@for (i of p.insufficient; track i) { <li>{{ i }}</li> }</ul>
          </details>
        }
      } @else { <div class="skeleton" style="height: 60px"></div> }
    </section>

    <section class="panel body block" aria-labelledby="fin-title">
      <h2 id="fin-title">Despesas por categoria (6 meses)</h2>
      @if (finance(); as f) {
        <p class="small muted">Total do mês = pago (valor efetivo) + a pagar (valor previsto).</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th scope="col">Categoria</th>@for (m of f.months; track m) { <th scope="col" class="num">{{ short(m) }}</th> }</tr></thead>
            <tbody>
              @for (c of f.categories; track c.category) {
                <tr><th scope="row">{{ c.category }}</th>@for (v of c.values; track $index) { <td class="num">{{ v ? brl(v) : '—' }}</td> }</tr>
              }
              <tr class="total"><th scope="row">Despesas</th>@for (v of f.expenses; track $index) { <td class="num">{{ brl(v) }}</td> }</tr>
              <tr><th scope="row">Receitas</th>@for (v of f.incomes; track $index) { <td class="num">{{ brl(v) }}</td> }</tr>
            </tbody>
          </table>
        </div>
      } @else { <div class="skeleton" style="height: 60px"></div> }
    </section>
  `,
  styles: `
    .bar { margin-bottom: var(--space-4); }
    .card h2, .block h2 { font-size: 15px; margin: 0 0 8px; }
    .bars { display: flex; align-items: flex-end; gap: 3px; height: 64px; margin-bottom: 6px; }
    .b { flex: 1; background: var(--accent); border-radius: 2px 2px 0 0; min-height: 2px; opacity: 0.85; }
    .b.none { background: var(--border); min-height: 2px; }
    .muted { color: var(--text-3); }
    .block { margin-top: var(--space-4); }
    .pattern { padding: 8px 0; border-bottom: 1px solid var(--border); p { margin: 2px 0 0; } }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); font-weight: normal; }
    .num { text-align: right; white-space: nowrap; }
    tr.total th, tr.total td { font-weight: 600; }
  `,
})
export class ReportsComponent {
  private readonly api = inject(ReportsApi);

  protected readonly metrics = METRICS;
  protected readonly date = formatDate;
  protected readonly brl = money;
  protected readonly short = monthShort;
  protected readonly weeks = signal(12);
  protected readonly trends = signal<Trends | null>(null);
  protected readonly patterns = signal<Patterns | null>(null);
  protected readonly finance = signal<FinanceReport | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly seriesCache = computed(() => {
    const t = this.trends();
    const out = new Map<string, ReturnType<ReportsComponent['build']>>();
    if (t) for (const m of METRICS) out.set(m.key, this.build(t, m));
    return out;
  });

  constructor() {
    effect(() => {
      const w = this.weeks();
      this.trends.set(null);
      this.api.trends(w).subscribe({ next: (t) => this.trends.set(t), error: (e) => this.error.set(toApiError(e).message) });
    });
    this.api.patterns(90).subscribe({ next: (p) => this.patterns.set(p), error: (e) => this.error.set(toApiError(e).message) });
    this.api.finance(6).subscribe({ next: (f) => this.finance.set(f), error: (e) => this.error.set(toApiError(e).message) });
  }

  protected series(m: Metric) {
    return this.seriesCache().get(m.key)!;
  }

  private build(t: Trends, m: Metric) {
    const points = t.weeks.map((w) => ({ week: w.weekStart, value: (w[m.key] ?? null) as number | null }));
    const values = points.map((p) => p.value).filter((v): v is number => v !== null);
    const hasData = values.some((v) => v !== 0);
    const max = Math.max(...values, 0) || 1;
    const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    const last = points.at(-1)?.value ?? null;
    const summary = points.map((p) => `${formatDate(p.week)} ${p.value === null ? 'sem registro' : m.format(p.value)}`).join('; ');
    return { points, max, avg, last, hasData, summary };
  }
}
