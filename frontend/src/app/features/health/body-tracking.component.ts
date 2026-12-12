import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { BODY_FIELDS, BodyKey, BodyMeasurement, HealthApi } from '../../core/data/life';
import { formatDay, relativeDay } from '../../core/ui/dates';
import { ToastService } from '../../core/ui/toast.service';

/** Acompanhamento físico: peso e medidas ao longo do tempo, com a variação desde a primeira medida do período. */
@Component({
  selector: 'app-body-tracking',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel body" aria-labelledby="bt-title">
      <header class="head">
        <div>
          <h2 id="bt-title">Acompanhamento físico</h2>
          <p class="small">Meça sempre nas mesmas condições (ex.: ao acordar). Uma medida por dia; repetir a data substitui.</p>
        </div>
      </header>

      <form (ngSubmit)="save()" novalidate class="form">
        <div class="fields">
          <div class="field"><label for="bt-date">Data</label>
            <input id="bt-date" name="date" type="date" [max]="today()" [(ngModel)]="date" /></div>
          @for (f of fields; track f.key) {
            <div class="field"><label [for]="'bt-' + f.key">{{ f.label }} ({{ f.unit }})</label>
              <input [id]="'bt-' + f.key" [name]="f.key" type="number" inputmode="decimal" [min]="f.min" [max]="f.max" step="0.1"
                [(ngModel)]="values[f.key]" /></div>
          }
        </div>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <button type="submit" class="btn primary" [disabled]="busy()">Salvar medidas</button>
      </form>

      @if (error()) {
        <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
      } @else if (list() === null) {
        <div class="skeleton"></div>
      } @else if (list()!.length === 0) {
        <p class="small">Nenhuma medida ainda. Comece pelo peso; as outras são opcionais.</p>
      } @else {
        <div class="stat-grid">
          @for (s of stats(); track s.key) {
            <div class="panel stat">
              <div class="label">{{ s.label }}</div>
              <div class="value">{{ num(s.last) }} <span class="unit">{{ s.unit }}</span></div>
              <div class="sub">
                @if (s.delta !== null) {
                  <span class="delta">{{ s.delta > 0 ? '+' : '' }}{{ num(s.delta) }} {{ s.unit }}</span>
                  desde {{ day(s.since) }}
                } @else { primeira medida }
              </div>
            </div>
          }
        </div>

        @if (weightPoints().length > 1) {
          <figure class="chart" aria-labelledby="bt-chart">
            <figcaption id="bt-chart" class="small">Peso no último ano ({{ num(weightRange().min) }}–{{ num(weightRange().max) }} kg)</figcaption>
            <svg viewBox="0 0 300 80" preserveAspectRatio="none" role="img" [attr.aria-label]="weightLabel()">
              <polyline [attr.points]="weightLine()" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" />
            </svg>
          </figure>
        }

        <h3 class="sub-title">Histórico</h3>
        <ul class="rows">
          @for (m of list()!.slice(0, 12); track m.id) {
            <li>
              <span class="grow">
                <span class="when">{{ relative(m.date) }}</span>
                @for (f of fields; track f.key) {
                  @if (m[f.key] !== null && m[f.key] !== undefined) { <span class="chip">{{ f.label }} {{ num(m[f.key]!) }} {{ f.unit }}</span> }
                }
              </span>
              <button type="button" class="btn ghost sm" (click)="remove(m)" aria-label="Excluir medida">×</button>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .body { padding: var(--space-4) var(--space-5); margin-top: var(--space-4); display: flex; flex-direction: column; gap: var(--space-4); }
    .head h2 { font-size: 15px; font-weight: 600; margin-bottom: var(--space-1); }
    .form { display: flex; flex-direction: column; gap: var(--space-3); .btn { align-self: flex-start; } }
    .fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(130px, 100%), 1fr)); gap: var(--space-3); }
    .unit { font-size: 13px; font-weight: 500; color: var(--text-3); }
    /* Sem verde/vermelho: subir ou descer é bom ou ruim conforme o objetivo de cada um. */
    .delta { font-weight: 600; color: var(--text); }
    .stat-grid { margin-bottom: 0; }
    .chart { margin: 0; svg { width: 100%; height: 90px; display: block; } }
    .sub-title { font-size: 14px; font-weight: 600; }
    .when { font-weight: 500; margin-right: var(--space-2); }
    .chip { margin: 2px 4px 2px 0; }
    .rows .grow { display: flex; flex-wrap: wrap; align-items: center; }
  `,
})
export class BodyTrackingComponent implements OnInit {
  readonly today = input.required<string>();

  private readonly api = inject(HealthApi);
  private readonly toast = inject(ToastService);

  protected readonly fields = BODY_FIELDS;
  protected readonly list = signal<BodyMeasurement[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected date = '';
  protected values: Partial<Record<BodyKey, number | null>> = {};

  /** Última medida de cada campo e variação em relação à mais antiga do período carregado. */
  protected readonly stats = computed(() => {
    const list = this.list() ?? [];
    return BODY_FIELDS.flatMap((f) => {
      const withValue = list.filter((m) => m[f.key] !== null && m[f.key] !== undefined);
      if (!withValue.length) return [];
      const last = withValue[0];
      const first = withValue[withValue.length - 1];
      const delta = withValue.length > 1 ? round(last[f.key]! - first[f.key]!) : null;
      return [{ key: f.key, label: f.label, unit: f.unit, last: last[f.key]!, delta, since: first.date }];
    });
  });

  protected readonly weightPoints = computed(() =>
    (this.list() ?? []).filter((m) => m.weight !== null && m.weight !== undefined)
      .map((m) => ({ date: m.date, value: m.weight! })).reverse());
  protected readonly weightRange = computed(() => {
    const v = this.weightPoints().map((p) => p.value);
    return { min: Math.min(...v), max: Math.max(...v) };
  });
  protected readonly weightLine = computed(() => {
    const pts = this.weightPoints();
    const { min, max } = this.weightRange();
    const t0 = Date.parse(pts[0].date);
    const span = Math.max(1, Date.parse(pts[pts.length - 1].date) - t0);
    const h = Math.max(0.1, max - min);
    return pts.map((p) => `${((Date.parse(p.date) - t0) / span) * 300},${74 - ((p.value - min) / h) * 68}`).join(' ');
  });
  protected readonly weightLabel = computed(() =>
    'Peso: ' + this.weightPoints().map((p) => `${formatDay(p.date)} ${this.num(p.value)} kg`).join(', '));

  ngOnInit(): void {
    // Inputs só existem a partir daqui (no construtor, ler today() dispara o erro NG0950).
    this.date = this.today();
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.body().subscribe({ next: (l) => this.list.set(l), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected save(): void {
    const input: Omit<BodyMeasurement, 'id'> = { date: this.date || this.today(), notes: null };
    let any = false;
    for (const f of BODY_FIELDS) {
      const raw = this.values[f.key];
      if (raw === null || raw === undefined || (raw as unknown) === '') continue;
      const n = round(Number(raw));
      if (!Number.isFinite(n) || n < f.min || n > f.max) {
        this.formError.set(`${f.label} entre ${f.min} e ${f.max} ${f.unit}.`);
        return;
      }
      input[f.key] = n;
      any = true;
    }
    if (!any) return this.formError.set('Informe pelo menos uma medida.');
    if (input.date > this.today()) return this.formError.set('Registre só medidas já feitas.');
    this.formError.set(null);
    this.busy.set(true);
    this.api.saveBody(input).subscribe({
      next: () => {
        this.busy.set(false);
        this.values = {};
        this.toast.success('Medidas salvas.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(e).message);
      },
    });
  }

  protected remove(m: BodyMeasurement): void {
    if (!confirm(`Excluir as medidas de ${formatDay(m.date)}?`)) return;
    this.api.deleteBody(m.id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.error(toApiError(e).message) });
  }

  protected num(n: number): string {
    return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }
  protected day(iso: string): string {
    return formatDay(iso);
  }
  protected relative(iso: string): string {
    return relativeDay(iso, this.today());
  }
}

const round = (n: number) => Math.round(n * 100) / 100;
