import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import { FinCategory, FinanceApi } from '../../core/data/finance';
import { ImportPreview, ReportsApi, readTextFile } from '../../core/data/reports';
import { formatDate } from '../../core/ui/dates';
import { money } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';

const MAX_BYTES = 1_000_000;

@Component({
  selector: 'app-finance-import',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow"><a routerLink="/financas">Finanças</a></p>
        <h1 class="display">Importar extrato</h1>
        <p class="lead">Arquivo CSV exportado do banco ou do cartão. Você vê tudo antes; só as linhas marcadas viram lançamentos pagos.
          O arquivo é lido aqui e enviado só ao seu servidor.</p>
      </div>
    </header>

    <section class="panel body">
      <div class="field">
        <label for="file">Arquivo CSV (até 1 MB)</label>
        <input id="file" type="file" accept=".csv,text/csv,text/plain" (change)="pick($event)" />
      </div>
      <label class="check"><input type="checkbox" [checked]="positiveIsExpense()" (change)="setInvert($event)" />
        Valores positivos são gastos (fatura de cartão)</label>
      @if (preview(); as p) {
        <div class="cols">
          <label>Data <select (change)="column('date', $event)">@for (h of p.headers; track $index) { <option [value]="$index" [selected]="$index === p.dateColumn">{{ h || 'coluna ' + ($index + 1) }}</option> }</select></label>
          <label>Descrição <select (change)="column('description', $event)">@for (h of p.headers; track $index) { <option [value]="$index" [selected]="$index === p.descriptionColumn">{{ h || 'coluna ' + ($index + 1) }}</option> }</select></label>
          <label>Valor <select (change)="column('amount', $event)">@for (h of p.headers; track $index) { <option [value]="$index" [selected]="$index === p.amountColumn">{{ h || 'coluna ' + ($index + 1) }}</option> }</select></label>
        </div>
      }
      @if (error()) { <p class="form-alert" role="alert">{{ error() }}</p> }
    </section>

    @if (preview(); as p) {
      <section class="panel body">
        <p>{{ p.valid }} nova(s) · {{ p.duplicates }} já registrada(s) · {{ p.invalid }} com problema
          @if (p.truncated) { · <strong>arquivo cortado em 2000 linhas</strong> }</p>
        <div class="cols">
          <label>Categoria das despesas
            <select (change)="expenseCategory.set(value($event))">
              <option value="">Sem categoria</option>
              @for (c of expenseCategories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
            </select></label>
          <label>Categoria das receitas
            <select (change)="incomeCategory.set(value($event))">
              <option value="">Sem categoria</option>
              @for (c of incomeCategories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
            </select></label>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th scope="col"><span class="visually-hidden">Importar</span></th><th scope="col">Linha</th><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col">Tipo</th><th scope="col" class="num">Valor</th><th scope="col">Situação</th></tr></thead>
            <tbody>
              @for (r of p.rows; track r.line) {
                <tr [class.dim]="r.error || r.duplicate">
                  <td><input type="checkbox" [attr.aria-label]="'Importar linha ' + r.line" [disabled]="!!r.error"
                    [checked]="selected().has(r.line)" (change)="toggle(r.line)" /></td>
                  <td>{{ r.line }}</td>
                  <td>{{ r.date ? date(r.date) : '—' }}</td>
                  <td>{{ r.description }}</td>
                  <td>{{ r.kind === 'EXPENSE' ? 'Despesa' : r.kind === 'INCOME' ? 'Receita' : '—' }}</td>
                  <td class="num">{{ r.amount != null ? brl(r.amount) : '—' }}</td>
                  <td class="small">{{ r.error ?? (r.duplicate ? 'Já existe igual' : 'Nova') }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="actions">
          <button type="button" class="btn primary" (click)="save()" [disabled]="busy() || selected().size === 0">
            Importar {{ selected().size }} lançamento(s)</button>
        </div>
      </section>
    }
  `,
  styles: `
    .check { display: flex; gap: 8px; align-items: center; margin: var(--space-2) 0; }
    .cols { display: flex; flex-wrap: wrap; gap: var(--space-3); margin: var(--space-3) 0; label { display: grid; gap: 4px; font-size: 13px; } }
    .table-wrap { overflow-x: auto; max-height: 60vh; overflow-y: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
    .num { text-align: right; white-space: nowrap; }
    tr.dim td { color: var(--text-3); }
    section + section { margin-top: var(--space-4); }
  `,
})
export class FinanceImportComponent {
  private readonly api = inject(ReportsApi);
  private readonly finance = inject(FinanceApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly date = formatDate;
  protected readonly brl = money;
  protected readonly preview = signal<ImportPreview | null>(null);
  protected readonly selected = signal<Set<number>>(new Set());
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly positiveIsExpense = signal(false);
  protected readonly categories = signal<FinCategory[]>([]);
  protected readonly expenseCategories = computed(() => this.categories().filter((c) => c.kind === 'EXPENSE' && !c.archived));
  protected readonly incomeCategories = computed(() => this.categories().filter((c) => c.kind === 'INCOME' && !c.archived));
  protected readonly expenseCategory = signal('');
  protected readonly incomeCategory = signal('');
  private content = '';
  private columns: { date?: number; description?: number; amount?: number } = {};

  constructor() {
    this.finance.categories().subscribe({ next: (c) => this.categories.set(c), error: () => this.categories.set([]) });
  }

  protected value(ev: Event): string {
    return (ev.target as HTMLSelectElement).value;
  }

  protected async pick(ev: Event): Promise<void> {
    const file = (ev.target as HTMLInputElement).files?.[0];
    this.preview.set(null);
    this.error.set(null);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      this.error.set('Arquivo grande demais (máximo de 1 MB). Exporte um período menor.');
      return;
    }
    this.content = await readTextFile(file);
    this.columns = {};
    this.load();
  }

  protected setInvert(ev: Event): void {
    this.positiveIsExpense.set((ev.target as HTMLInputElement).checked);
    if (this.content) this.load();
  }

  protected column(which: 'date' | 'description' | 'amount', ev: Event): void {
    this.columns = { ...this.columns, [which]: Number(this.value(ev)) };
    this.load();
  }

  protected toggle(line: number): void {
    const next = new Set(this.selected());
    if (next.has(line)) next.delete(line);
    else next.add(line);
    this.selected.set(next);
  }

  private load(): void {
    this.busy.set(true);
    this.api.importPreview({
      content: this.content,
      dateColumn: this.columns.date ?? null,
      descriptionColumn: this.columns.description ?? null,
      amountColumn: this.columns.amount ?? null,
      positiveIsExpense: this.positiveIsExpense(),
    }).subscribe({
      next: (p) => {
        this.preview.set(p);
        this.selected.set(new Set(p.rows.filter((r) => !r.error && !r.duplicate).map((r) => r.line)));
        this.error.set(null);
        this.busy.set(false);
      },
      error: (e) => {
        this.preview.set(null);
        this.error.set(toApiError(e).message);
        this.busy.set(false);
      },
    });
  }

  protected save(): void {
    const p = this.preview();
    if (!p) return;
    const rows = p.rows
      .filter((r) => this.selected().has(r.line) && !r.error && r.date && r.amount != null && r.kind)
      .map((r) => ({ date: r.date!, description: r.description ?? '(sem descrição)', amount: r.amount!, kind: r.kind! }));
    this.busy.set(true);
    this.api.importRows({ rows, expenseCategoryId: this.expenseCategory() || null, incomeCategoryId: this.incomeCategory() || null })
      .subscribe({
        next: (r) => {
          this.busy.set(false);
          this.toast.success(`${r.created} lançamento(s) importado(s)` + (r.skippedDuplicates ? `, ${r.skippedDuplicates} já existiam.` : '.'));
          void this.router.navigate(['/financas']);
        },
        error: (e) => { this.busy.set(false); this.toast.error(toApiError(e).message); },
      });
  }
}
