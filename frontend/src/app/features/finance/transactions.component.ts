import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { BulkAction, FinCategory, FinKind, FinanceApi, Tx } from '../../core/data/finance';
import { formatDay, todayIn } from '../../core/ui/dates';
import { money } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';
import { TxEditorComponent } from './tx-editor.component';
import { filterTx, toCsv } from './tx-tools';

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

    <div class="tools">
      <input type="search" class="search" aria-label="Buscar lançamento" placeholder="Buscar descrição, categoria ou nota"
        [value]="query()" (input)="setQuery($any($event.target).value)" />
      <button type="button" class="btn ghost sm" [attr.aria-pressed]="selecting()" (click)="toggleSelecting()">
        {{ selecting() ? 'Concluir seleção' : 'Selecionar' }}
      </button>
      <button type="button" class="btn ghost sm" (click)="exportCsv()" [disabled]="!visible().length">Exportar CSV</button>
    </div>

    @if (selecting()) {
      <div class="bulk" role="group" aria-label="Ações nos selecionados">
        <button type="button" class="btn ghost sm" (click)="selectAll()">Todos</button>
        <span aria-live="polite">{{ selected().size }} selecionado(s)</span>
        <button type="button" class="btn secondary sm" (click)="bulk('PAY')" [disabled]="!selected().size || busy()">Marcar pagos</button>
        <button type="button" class="btn secondary sm" (click)="bulk('UNPAY')" [disabled]="!selected().size || busy()">Desfazer pagamento</button>
        <select aria-label="Mudar categoria dos selecionados" [disabled]="!selected().size || busy()" (change)="categorize($event)">
          <option value="">Mudar categoria…</option>
          <option value="none">Sem categoria</option>
          @for (c of bulkCategories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
        </select>
        <button type="button" class="btn danger sm" (click)="bulk('DELETE')" [disabled]="!selected().size || busy()">Excluir</button>
      </div>
    }

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (list() === null) {
      <div class="skeleton"></div>
    } @else if (visible().length === 0) {
      <div class="empty"><p>Nenhum lançamento com esses filtros neste mês.</p></div>
    } @else {
      <p class="totals muted">
        {{ visible().length }} lançamento(s) · entradas {{ money(totalIn()) }} · saídas {{ money(totalOut()) }}
      </p>
      <ul class="tx-list">
        @for (t of visible(); track t.id) {
          <li [class.paid]="t.status === 'PAID'">
            @if (selecting()) {
              <input type="checkbox" class="pick" [checked]="selected().has(t.id)" (change)="toggleSelected(t.id)"
                [attr.aria-label]="'Selecionar ' + t.description" />
            } @else {
              <button type="button" class="check-circle" [class.done]="t.status === 'PAID'" (click)="togglePaid(t)"
                [attr.aria-label]="(t.status === 'PAID' ? 'Desfazer pagamento de ' : 'Marcar como pago: ') + t.description">✓</button>
            }
            <button type="button" class="main" (click)="selecting() ? toggleSelected(t.id) : edit(t)">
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
      [today]="today()" [template]="template()" (closed)="editorOpen.set(false)" (saved)="onSaved()"
      (duplicate)="duplicate($event)" />
  `,
  styles: `
    .toolbar { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; margin-bottom: var(--space-4);
      .btn { margin-left: auto; } }
    .tools, .bulk { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-3); }
    .search { flex: 1; min-width: 200px; }
    .bulk select { width: auto; }
    .pick { width: 20px; height: 20px; margin-top: 2px; flex: none; }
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

  protected readonly query = signal('');
  protected readonly selecting = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);
  protected readonly template = signal<Tx | null>(null);
  protected readonly visible = computed(() => filterTx(this.list() ?? [], this.query()));
  /** Só categorias do mesmo tipo de tudo que está selecionado. */
  protected readonly bulkCategories = computed(() => {
    const kinds = new Set((this.list() ?? []).filter((t) => this.selected().has(t.id)).map((t) => t.kind));
    return kinds.size === 1 ? this.categories().filter((c) => !c.archived && kinds.has(c.kind)) : [];
  });

  protected readonly totalIn = computed(() =>
    this.visible().filter((t) => t.kind === 'INCOME').reduce((s, t) => s + (t.paidAmount ?? t.amount), 0),
  );
  protected readonly totalOut = computed(() =>
    this.visible().filter((t) => t.kind === 'EXPENSE').reduce((s, t) => s + (t.paidAmount ?? t.amount), 0),
  );

  constructor() {
    effect(() => {
      this.selected.set(new Set());
      this.load(this.month(), this.kind(), this.status());
    });
    this.api.categories().subscribe({ next: (c) => this.categories.set(c), error: () => this.categories.set([]) });
  }

  protected load(month = this.month(), kind = this.kind(), status = this.status()): void {
    this.error.set(null);
    this.api.transactions(month, { kind: kind ?? undefined, status: status ?? undefined }).subscribe({
      next: (l) => this.list.set(l),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this.selected.set(new Set()); // nunca agir em item escondido pela busca
  }

  protected toggleSelecting(): void {
    this.selecting.update((v) => !v);
    this.selected.set(new Set());
  }

  protected toggleSelected(id: string): void {
    const next = new Set(this.selected());
    if (!next.delete(id)) next.add(id);
    this.selected.set(next);
  }

  protected selectAll(): void {
    this.selected.set(new Set(this.visible().slice(0, 200).map((t) => t.id)));
  }

  protected categorize(ev: Event): void {
    const select = ev.target as HTMLSelectElement;
    const value = select.value;
    select.value = '';
    if (value) this.bulk('CATEGORIZE', value === 'none' ? null : value);
  }

  protected bulk(action: BulkAction, categoryId?: string | null): void {
    const ids = [...this.selected()];
    if (!ids.length) return;
    if (action === 'DELETE' && !confirm(`Excluir ${ids.length} lançamento(s)? Isso não pode ser desfeito.`)) return;
    this.busy.set(true);
    this.api.bulk(ids, action, categoryId).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.selected.set(new Set());
        this.toast.success(`${r.affected} lançamento(s) atualizado(s).`);
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected exportCsv(): void {
    const url = URL.createObjectURL(new Blob([toCsv(this.visible())], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `lancamentos-${this.month()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  protected duplicate(t: Tx): void {
    this.template.set(t);
    this.editing.set(null);
    this.editorOpen.set(true);
  }

  protected openNew(): void {
    this.template.set(null);
    this.editing.set(null);
    this.editorOpen.set(true);
  }

  protected edit(t: Tx): void {
    this.template.set(null);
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
