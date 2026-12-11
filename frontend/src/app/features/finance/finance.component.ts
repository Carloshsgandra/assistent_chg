import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { todayIn } from '../../core/ui/dates';
import { addMonthsYm, monthLabel } from '../../core/ui/money';
import { CategoriesComponent } from './categories.component';
import { DebtsComponent } from './debts.component';
import { FinanceSummaryComponent } from './finance-summary.component';
import { SavingsComponent } from './savings.component';
import { TransactionsComponent } from './transactions.component';

const TABS = [
  { id: 'resumo', label: 'Resumo', monthly: true },
  { id: 'lancamentos', label: 'Lançamentos', monthly: true },
  { id: 'caixinhas', label: 'Caixinhas', monthly: false },
  { id: 'dividas', label: 'Dívidas', monthly: false },
  { id: 'categorias', label: 'Categorias e limites', monthly: true },
] as const;

@Component({
  selector: 'app-finance',
  imports: [RouterLink, FinanceSummaryComponent, TransactionsComponent, SavingsComponent, DebtsComponent, CategoriesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page wide' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Dinheiro</p>
        <h1 class="display">Finanças</h1>
        <p class="lead">Previsto, pago e guardado, separados. Sem conexão com bancos: você registra, o sistema organiza.</p>
      </div>
      <a class="btn ghost" routerLink="/financas/importar">Importar extrato CSV</a>
    </header>

    <div class="bar">
      <nav class="tabs" role="tablist" aria-label="Seções de finanças">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" (click)="go(t.id)">{{ t.label }}</button>
        }
      </nav>
      @if (monthly()) {
        <div class="month" role="group" aria-label="Mês">
          <button type="button" class="btn ghost sm" (click)="setMonth(addMonthsYm(month(), -1))" aria-label="Mês anterior">‹</button>
          <span aria-live="polite">{{ monthLabel(month()) }}</span>
          <button type="button" class="btn ghost sm" (click)="setMonth(addMonthsYm(month(), 1))" aria-label="Próximo mês">›</button>
          @if (month() !== currentMonth()) { <button type="button" class="btn ghost sm" (click)="setMonth(currentMonth())">Atual</button> }
        </div>
      }
    </div>

    @switch (tab()) {
      @case ('resumo') { <app-finance-summary [month]="month()" (goTo)="go($event)" /> }
      @case ('lancamentos') { <app-transactions [month]="month()" /> }
      @case ('caixinhas') { <app-savings /> }
      @case ('dividas') { <app-debts /> }
      @case ('categorias') { <app-categories [month]="month()" /> }
    }
  `,
  styles: `
    :host.wide { max-width: 1180px; }
    .bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-3); margin-bottom: var(--space-5); }
    .month { display: flex; align-items: center; gap: 4px; font-weight: 600; span { min-width: 150px; text-align: center; }
      .btn { min-width: 30px; } }
  `,
})
export class FinanceComponent {
  readonly aba = input<string>();
  readonly mes = input<string>();
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  protected readonly tabs = TABS;
  protected readonly monthLabel = monthLabel;
  protected readonly addMonthsYm = addMonthsYm;

  protected readonly currentMonth = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo').slice(0, 7));
  protected readonly tab = computed(() => (TABS.some((t) => t.id === this.aba()) ? this.aba()! : 'resumo'));
  protected readonly monthly = computed(() => TABS.find((t) => t.id === this.tab())!.monthly);
  protected readonly month = computed(() => (/^\d{4}-\d{2}$/.test(this.mes() ?? '') ? this.mes()! : this.currentMonth()));

  protected go(tab: string): void {
    void this.router.navigate([], { queryParams: { aba: tab }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected setMonth(ym: string): void {
    void this.router.navigate([], { queryParams: { mes: ym }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
