import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { FinCategory, FinKind, FinanceApi, Tx } from '../../core/data/finance';
import { formatDay, todayIn } from '../../core/ui/dates';
import { money } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';
import { TxEditorComponent } from './tx-editor.component';

@Component({
  selector: 'app-transactions',
  imports: [TxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <nav class="tabs" aria-label="Filtrar por tipo">
        <button type="button" [class.on]="kind() === null" (click)="kind.set(null)">Tudo</button>
        <button type="button" [class.on]="kind() === 'EXPENSE'" (click)="kind.set('EXPENSE')">Despesas</button>
        <button type="button" [class.on]="kind() === 'INCOME'" (click)="kind.set('INCOME')">Receitas</button>
      </nav>
      <nav class="tabs" aria-label="Filtrar por situação">
        <button type="button" [class.on]="status() === null" (click)="status.set(null)">Todas</button>
        <button type="button" [class.on]="status() === 'PENDING'" (click)="status.set('PENDING')">Pendentes</button>
        <button type="button" [class.on]="status() === 'PAID'" (click)="status.set('PAID')">Pagas</button>
      </nav>
      <button type="button" class="btn primary" (click)="openNew()">Novo lançamento</button>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (list() === null) {
      <div class="skeleton"></div>
    } @else if (list()!.length === 0) {
      <div class="empty"><p>Nenhum lançamento com esses filtros neste mês.</p></div>
    } @else {
      <p class="totals muted">
        {{ list()!.length }} lançamento(s) · entradas {{ money(totalIn()) }} · saídas {{ money(totalOut()) }}
      </p>
      <ul class="tx-list">
        @for (t of list(); track t.id) {
          <li [class.paid]="t.status === 'PAID'">
            <button type="button" class="check-circle" [class.done]="t.status === 'PAID'" (click)="togglePaid(t)"
              [attr.aria-label]="(t.status === 'PAID' ? 'Desfazer pagamento de ' : 'Marcar como pago: ') + t.description">✓</button>
            <button type="button" class="main" (click)="edit(t)">
              <span class="desc">{{ t.description }}</span>
              <span class="meta">
                <span class="chip" [class.danger]="t.status === 'OVERDUE'">{{ t.status === 'PAID' ? 'Pago ' + formatDay(t.paidDate!) : (t.status === 'OVERDUE' ? 'Venceu ' : 'Vence ') + formatDay(t.dueDate) }}</span>
                @if (t.categoryName) { <span class="chip">{{ t.categoryName }}</span> }
                @if (t.fixed) { <span class="chip">Fixa</span> }
                @if (t.debtId) { <span class="chip">Dívida</span> }
              </span>
            </button>
            <span class="amount" [class.in]="t.kind === 'INCOME'">
              {{ t.kind === 'INCOME' ? '+' : '−' }}{{ money(t.paidAmount ?? t.amount) }}
              @if (t.paidAmount && t.paidAmount !== t.amount) { <small class="muted">previsto {{ money(t.amount) }}</small> }
            </span>
          </li>
        }
      </ul>
    }

    <app-tx-editor [open]="editorOpen()" [tx]="editing()" [categories]="categories()" [defaultDate]="defaultDate()"
      [today]="today()" (closed)="editorOpen.set(false)" (saved)="onSaved()" />
  `,
  styles: `
    .toolbar { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; margin-bottom: var(--space-4);
      .btn { margin-left: auto; } }
    .totals { font-size: 13px; margin-bottom: var(--space-2); }
    .tx-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--border); }
    li { display: flex; align-items: flex-start; gap: var(--space-3); padding: var(--space-3) var(--space-2); border-bottom: 1px solid var(--border);
      .check-circle { margin-top: 2px; } }
    .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; background: none; border: 0; padding: 0;
      text-align: left; color: inherit; font: inherit; cursor: pointer; }
    .desc { font-size: 14.5px; overflow-wrap: anywhere; }
    .meta { display: flex; flex-wrap: wrap; gap: 4px; }
    .amount { display: flex; flex-direction: column; align-items: flex-end; font-variant-numeric: tabular-nums; font-weight: 500; white-space: nowrap;
      &.in { color: var(--success); } small { font-size: 11.5px; font-weight: 400; } }
  `,
})
export class TransactionsComponent {
  readonly month = input.required<string>();
  private readonly api = inject(FinanceApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  protected readonly money = money;
  protected readonly formatDay = formatDay;

  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly defaultDate = computed(() =>
    this.today().startsWith(this.month()) ? this.today() : `${this.month()}-01`,
  );
  protected readonly kind = signal<FinKind | null>(null);
  protected readonly status = signal<'PAID' | 'PENDING' | null>(null);
  protected readonly list = signal<Tx[] | null>(null);
  protected readonly categories = signal<FinCategory[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Tx | null>(null);

  protected readonly totalIn = computed(() =>
    (this.list() ?? []).filter((t) => t.kind === 'INCOME').reduce((s, t) => s + (t.paidAmount ?? t.amount), 0),
  );
  protected readonly totalOut = computed(() =>
    (this.list() ?? []).filter((t) => t.kind === 'EXPENSE').reduce((s, t) => s + (t.paidAmount ?? t.amount), 0),
  );

  constructor() {
    effect(() => this.load(this.month(), this.kind(), this.status()));
    this.api.categories().subscribe({ next: (c) => this.categories.set(c), error: () => this.categories.set([]) });
  }

  protected load(month = this.month(), kind = this.kind(), status = this.status()): void {
    this.error.set(null);
    this.api.transactions(month, { kind: kind ?? undefined, status: status ?? undefined }).subscribe({
      next: (l) => this.list.set(l),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected openNew(): void {
    this.editing.set(null);
    this.editorOpen.set(true);
  }

  protected edit(t: Tx): void {
    this.editing.set(t);
    this.editorOpen.set(true);
  }

  protected onSaved(): void {
    this.editorOpen.set(false);
    this.load();
  }

  protected togglePaid(t: Tx): void {
    const req = t.status === 'PAID' ? this.api.unpay(t.id) : this.api.pay(t.id);
    req.subscribe({ next: () => this.load(), error: (err: unknown) => this.toast.error(toApiError(err).message) });
  }
}
