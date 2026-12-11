import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { CareerApi, Salary, SalaryKind } from '../../core/data/career';
import { formatDate, todayIn } from '../../core/ui/dates';
import { money } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';

@Component({
  selector: 'app-salary',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="panel add" (ngSubmit)="add()" novalidate aria-label="Novo registro de salário">
      <div class="field"><label for="sl-kind">Tipo</label>
        <select id="sl-kind" name="kind" [(ngModel)]="kind"><option value="ACTUAL">Salário recebido</option><option value="TARGET">Salário pretendido</option></select></div>
      <div class="field"><label for="sl-amount">Valor mensal (R$)</label><input id="sl-amount" name="amount" type="number" min="0.01" step="0.01" [(ngModel)]="amount" /></div>
      <div class="field"><label for="sl-date">A partir de</label><input id="sl-date" name="date" type="date" [(ngModel)]="date" /></div>
      <div class="field grow"><label for="sl-note">Observação</label><input id="sl-note" name="note" maxlength="200" [(ngModel)]="note" placeholder="Ex.: promoção, novo emprego" /></div>
      <button type="submit" class="btn primary" [disabled]="busy()">Adicionar</button>
    </form>
    @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
    <p class="small note">Valores ficam só aqui, para você acompanhar a evolução. Nenhum dado é enviado a terceiros.</p>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (items() === null) {
      <div class="skeleton"></div>
    } @else if (items()!.length === 0) {
      <div class="empty"><strong>Sem histórico salarial.</strong><p>Registre o salário atual e o pretendido para ver a distância entre eles.</p></div>
    } @else {
      <div class="panel list">
        <ul class="rows">
          @for (s of items(); track s.id) {
            <li>
              <div class="grow">
                <div>{{ money(s.amount) }} <span class="chip" [class.accent]="s.kind === 'TARGET'">{{ s.kind === 'TARGET' ? 'Pretendido' : 'Recebido' }}</span></div>
                <div class="meta">a partir de {{ fmtDate(s.date) }}@if (s.date > today()) { (futuro) }@if (s.note) { · {{ s.note }} }</div>
              </div>
              <button type="button" class="btn ghost sm" (click)="remove(s)" aria-label="Excluir registro">×</button>
            </li>
          }
        </ul>
      </div>
    }
  `,
  styles: `
    .add { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-3); padding: var(--space-4) var(--space-5); .grow { flex: 1; min-width: 180px; } .field { margin: 0; } }
    .note { margin: var(--space-2) 0 var(--space-4); }
    .list { padding: var(--space-2) var(--space-5); }
  `,
})
export class SalaryComponent {
  private readonly api = inject(CareerApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  protected readonly money = money;
  protected readonly fmtDate = formatDate;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));
  protected readonly items = signal<Salary[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected kind: SalaryKind = 'ACTUAL';
  protected amount: number | null = null;
  protected date = '';
  protected note = '';

  constructor() {
    this.date = this.today();
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.salaries().subscribe({ next: (s) => this.items.set(s), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected add(): void {
    const amount = Number(this.amount);
    if (!amount || amount <= 0 || !this.date) {
      this.formError.set('Informe um valor positivo e a data.');
      return;
    }
    this.formError.set(null);
    this.busy.set(true);
    this.api.createSalary({ kind: this.kind, amount, date: this.date, note: this.note.trim() || null }).subscribe({
      next: () => {
        this.busy.set(false);
        this.amount = null;
        this.note = '';
        this.toast.success('Registro adicionado.');
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(e).message);
      },
    });
  }

  protected remove(s: Salary): void {
    if (!confirm(`Excluir o registro de ${money(s.amount)}?`)) return;
    this.api.deleteSalary(s.id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.error(toApiError(e).message) });
  }
}
