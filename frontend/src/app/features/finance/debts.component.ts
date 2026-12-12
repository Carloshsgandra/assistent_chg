import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { Debt, DebtInput, FinanceApi } from '../../core/data/finance';
import { formatDay, todayIn } from '../../core/ui/dates';
import { money } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-debts',
  imports: [ReactiveFormsModule, FormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toolbar">
      <p class="muted">Saldo devedor total: <strong>{{ money(total()) }}</strong></p>
      <button type="button" class="btn primary" (click)="openNew()">Nova dívida</button>
    </div>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (debts() === null) {
      <div class="skeleton"></div>
    } @else if (debts()!.length === 0) {
      <div class="empty"><strong>Nenhuma dívida registrada.</strong><p>Registre empréstimos, parcelamentos e cartões para ver quanto falta e quanto tempo leva para quitar.</p></div>
    } @else {
      <div class="list">
        @for (d of debts(); track d.id) {
          <article class="panel debt">
            <header>
              <div>
                <h3>{{ d.creditor }}</h3>
                @if (d.description) { <p class="muted small">{{ d.description }}</p> }
              </div>
              <button type="button" class="btn ghost sm" (click)="openEdit(d)" [attr.aria-label]="'Editar ' + d.creditor">Editar</button>
            </header>
            <p class="balance">{{ money(d.balance) }} <span class="muted">de {{ money(d.originalAmount) }}</span></p>
            <div class="progress" role="progressbar" [attr.aria-valuenow]="d.paidPercent" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="'Quitado de ' + d.creditor">
              <span [style.width.%]="d.paidPercent"></span>
            </div>
            <p class="small">
              {{ d.paidPercent }}% quitado
              @if (d.monthlyInterestRate !== undefined && d.monthlyInterestRate !== null) { · juros {{ d.monthlyInterestRate }}% a.m. }
              @if (d.dueDay) { · vence dia {{ d.dueDay }} }
            </p>
            @if (d.balance === 0) {
              <p class="small pos">Quitada.</p>
            } @else if (d.neverPaysOff) {
              <p class="form-alert">Com pagamento de {{ money(d.minimumPayment) }} os juros do mês não são cobertos: a dívida cresce. Vale renegociar ou aumentar o pagamento.</p>
            } @else if (d.monthsToPayOff) {
              <p class="small">Pagando {{ money(d.minimumPayment) }}/mês, quita em cerca de <strong>{{ d.monthsToPayOff }} meses</strong> (estimativa, juros constantes).</p>
            }
            <div class="actions">
              <button type="button" class="btn secondary sm" (click)="openPay(d)" [disabled]="d.balance === 0">Registrar pagamento</button>
            </div>
            @if (d.payments.length) {
              <ul class="payments">
                @for (p of d.payments.slice(0, 5); track p.id) {
                  <li><span>{{ formatDay(p.paidDate ?? p.dueDate) }}</span><span>{{ money(p.paidAmount ?? p.amount) }}</span></li>
                }
              </ul>
            }
          </article>
        }
      </div>
      <p class="muted note">O saldo é o que você informa e o que os pagamentos abatem. Juros não são lançados automaticamente: atualize o saldo pelo extrato.</p>
    }

    <app-dialog [heading]="editing() ? 'Editar dívida' : 'Nova dívida'" [open]="editorOpen()" (closed)="editorOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (formError()) { <p class="form-alert" role="alert">{{ formError() }}</p> }
        <div class="form-grid">
          <div class="field full"><label for="db-cred">Credor</label><input id="db-cred" formControlName="creditor" maxlength="120" placeholder="Banco, loja, pessoa" /></div>
          <div class="field"><label for="db-orig">Valor original (R$)</label><input id="db-orig" type="number" min="0.01" step="0.01" formControlName="originalAmount" /></div>
          <div class="field"><label for="db-bal">Saldo atual (R$)</label><input id="db-bal" type="number" min="0" step="0.01" formControlName="balance" placeholder="Igual ao original" /></div>
          <div class="field"><label for="db-rate">Juros ao mês (%)</label><input id="db-rate" type="number" min="0" max="100" step="0.01" formControlName="monthlyInterestRate" /></div>
          <div class="field"><label for="db-min">Pagamento mensal (R$)</label><input id="db-min" type="number" min="0.01" step="0.01" formControlName="minimumPayment" /></div>
          <div class="field"><label for="db-day">Dia de vencimento</label><input id="db-day" type="number" min="1" max="31" formControlName="dueDay" /></div>
          <div class="field full"><label for="db-desc">Descrição</label><textarea id="db-desc" formControlName="description" maxlength="2000"></textarea></div>
        </div>
        <div class="dialog-actions">
          @if (editing()) { <button type="button" class="btn ghost danger-text" (click)="remove()" [disabled]="busy()">Excluir</button> }
          <div class="right">
            <button type="button" class="btn ghost" (click)="editorOpen.set(false)">Cancelar</button>
            <button type="submit" class="btn primary" [disabled]="busy()">Salvar</button>
          </div>
        </div>
      </form>
    </app-dialog>

    <app-dialog [heading]="'Pagamento — ' + (paying()?.creditor ?? '')" [open]="payOpen()" (closed)="payOpen.set(false)">
      <form (ngSubmit)="savePay()" novalidate>
        @if (payError()) { <p class="form-alert" role="alert">{{ payError() }}</p> }
        <p class="muted small">Cria uma despesa paga em Lançamentos e abate o saldo.</p>
        <div class="form-grid">
          <div class="field"><label for="pay-amount">Valor (R$)</label><input id="pay-amount" name="amount" type="number" min="0.01" step="0.01" [(ngModel)]="payAmount" /></div>
          <div class="field"><label for="pay-date">Data</label><input id="pay-date" name="date" type="date" [(ngModel)]="payDate" [max]="today()" /></div>
        </div>
        <div class="dialog-actions"><div class="right">
          <button type="button" class="btn ghost" (click)="payOpen.set(false)">Cancelar</button>
          <button type="submit" class="btn primary" [disabled]="busy()">Registrar</button>
        </div></div>
      </form>
    </app-dialog>
  `,
  styles: `
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4);
      p { flex: 1; font-size: 14px; strong { color: var(--text); } } }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: var(--space-4); }
    .debt { padding: var(--space-4) var(--space-5); display: flex; flex-direction: column; gap: var(--space-2);
      header { display: flex; justify-content: space-between; align-items: flex-start; h3 { font-size: 16px; font-weight: 600; } }
      .balance { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; span { font-size: 14px; font-weight: 400; } } }
    .small { font-size: 13px; color: var(--text-2); strong { color: var(--text); } }
    .pos { color: var(--success); }
    .danger-text { color: var(--danger); }
    .payments { list-style: none; margin: 0; padding: 0; li { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0;
      border-top: 1px solid var(--border); font-variant-numeric: tabular-nums; color: var(--text-2); } }
    .note { font-size: 12.5px; margin-top: var(--space-4); }
  `,
})
export class DebtsComponent {
  private readonly api = inject(FinanceApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly money = money;
  protected readonly formatDay = formatDay;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  protected readonly debts = signal<Debt[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly total = computed(() => (this.debts() ?? []).reduce((s, d) => s + d.balance, 0));
  protected readonly busy = signal(false);

  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<Debt | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    creditor: ['', [Validators.required, Validators.maxLength(120)]],
    originalAmount: [null as number | null, [Validators.required, Validators.min(0.01)]],
    balance: [null as number | null, Validators.min(0)],
    monthlyInterestRate: [null as number | null, [Validators.min(0), Validators.max(100)]],
    minimumPayment: [null as number | null, Validators.min(0.01)],
    dueDay: [null as number | null, [Validators.min(1), Validators.max(31)]],
    description: [''],
  });

  protected readonly payOpen = signal(false);
  protected readonly paying = signal<Debt | null>(null);
  protected readonly payError = signal<string | null>(null);
  protected payAmount: number | null = null;
  protected payDate = '';

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.debts().subscribe({ next: (d) => this.debts.set(d), error: (err: unknown) => this.error.set(toApiError(err).message) });
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ creditor: '', originalAmount: null, balance: null, monthlyInterestRate: null, minimumPayment: null, dueDay: null, description: '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(d: Debt): void {
    this.editing.set(d);
    this.form.reset({
      creditor: d.creditor, originalAmount: d.originalAmount, balance: d.balance, monthlyInterestRate: d.monthlyInterestRate ?? null,
      minimumPayment: d.minimumPayment ?? null, dueDay: d.dueDay ?? null, description: d.description ?? '',
    });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Revise os campos: credor e valor original são obrigatórios; valores não podem ser negativos.');
      return;
    }
    const v = this.form.getRawValue();
    const num = (x: number | null) => (x === null || (x as unknown) === '' ? null : Number(x));
    const input: DebtInput = {
      creditor: v.creditor.trim(), originalAmount: Number(v.originalAmount), balance: num(v.balance),
      monthlyInterestRate: num(v.monthlyInterestRate), minimumPayment: num(v.minimumPayment), dueDay: num(v.dueDay),
      description: v.description || null,
    };
    const d = this.editing();
    this.busy.set(true);
    (d ? this.api.updateDebt(d.id, input) : this.api.createDebt(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success(d ? 'Dívida atualizada.' : 'Dívida registrada.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(err).message);
      },
    });
  }

  protected remove(): void {
    const d = this.editing();
    if (!d || !confirm(`Excluir a dívida “${d.creditor}”? Os pagamentos já lançados continuam no histórico.`)) return;
    this.api.deleteDebt(d.id).subscribe({
      next: () => {
        this.editorOpen.set(false);
        this.toast.success('Dívida excluída.');
        this.load();
      },
      error: (err: unknown) => this.formError.set(toApiError(err).message),
    });
  }

  protected openPay(d: Debt): void {
    this.paying.set(d);
    this.payAmount = d.minimumPayment ? Math.min(d.minimumPayment, d.balance) : null;
    this.payDate = this.today();
    this.payError.set(null);
    this.payOpen.set(true);
  }

  protected savePay(): void {
    const d = this.paying();
    const amount = Number(this.payAmount);
    if (!d || !amount || amount <= 0) {
      this.payError.set('Informe um valor positivo.');
      return;
    }
    this.busy.set(true);
    this.api.payDebt(d.id, amount, this.payDate).subscribe({
      next: () => {
        this.busy.set(false);
        this.payOpen.set(false);
        this.toast.success('Pagamento registrado.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.payError.set(toApiError(err).message);
      },
    });
  }
}
