import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { FinSummary, FinanceApi, Tx } from '../../core/data/finance';
import { formatDay } from '../../core/ui/dates';
import { money, moneyShort, monthShort } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';

@Component({
  selector: 'app-finance-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './finance-summary.component.html',
  styleUrl: './finance-summary.component.scss',
})
export class FinanceSummaryComponent {
  readonly month = input.required<string>();
  readonly goTo = output<string>();

  private readonly api = inject(FinanceApi);
  private readonly toast = inject(ToastService);
  protected readonly money = money;
  protected readonly moneyShort = moneyShort;
  protected readonly monthShort = monthShort;
  protected readonly formatDay = formatDay;

  protected readonly data = signal<FinSummary | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly isEmpty = computed(() => {
    const d = this.data();
    return !!d && d.income.total === 0 && d.expense.total === 0 && d.history.every((h) => h.income === 0 && h.expense === 0)
      && d.savingsBalance === 0 && d.debtBalance === 0 && !d.upcoming.length;
  });
  protected readonly historyMax = computed(() => {
    const h = this.data()?.history ?? [];
    return Math.max(1, ...h.map((p) => Math.max(p.income, p.expense)));
  });

  constructor() {
    effect(() => this.load(this.month()));
  }

  protected load(month = this.month()): void {
    this.error.set(null);
    this.api.summary(month).subscribe({
      next: (d) => this.data.set(d),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected copyFixed(): void {
    this.busy.set(true);
    this.api.copyFixed(this.month()).subscribe({
      next: (list) => {
        this.busy.set(false);
        this.toast.success(`Mês planejado: ${list.filter((t) => t.fixed).length} lançamentos fixos.`);
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected pay(t: Tx): void {
    this.api.pay(t.id).subscribe({
      next: () => {
        this.toast.success(`“${t.description}” marcado como pago.`);
        this.load();
      },
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected barWidth(value: number, limit?: number): number {
    const d = this.data();
    if (!d) return 0;
    const max = limit ?? Math.max(1, ...d.byCategory.map((c) => c.total));
    return Math.min(100, (value / max) * 100);
  }
}
