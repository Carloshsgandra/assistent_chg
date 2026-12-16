import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { FinCategory, FinKind, FinanceApi, Tx, TxInput } from '../../core/data/finance';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-tx-editor',
  imports: [ReactiveFormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog [heading]="tx() ? 'Editar lançamento' : 'Novo lançamento'" [open]="open()" (closed)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        @if (error()) { <p class="form-alert" role="alert">{{ error() }}</p> }
        <div class="form-grid">
          <div class="field full">
            <span class="label-like">Tipo</span>
            <div class="toggle-row" role="radiogroup" aria-label="Tipo">
              <label><input type="radio" formControlName="kind" value="EXPENSE" /> Despesa</label>
              <label><input type="radio" formControlName="kind" value="INCOME" /> Receita</label>
            </div>
          </div>
          <div class="field full">
            <label for="tx-desc">Descrição</label>
            <input id="tx-desc" formControlName="description" maxlength="160" [attr.aria-invalid]="bad('description')" />
            @if (bad('description')) { <span class="error">Descreva o lançamento.</span> }
          </div>
          <div class="field">
            <label for="tx-amount">Valor previsto (R$)</label>
            <input id="tx-amount" type="number" min="0.01" step="0.01" inputmode="decimal" formControlName="amount" [attr.aria-invalid]="bad('amount')" />
            @if (bad('amount')) { <span class="error">Informe um valor positivo.</span> }
          </div>
          <div class="field">
            <label for="tx-date">Data / vencimento</label>
            <input id="tx-date" type="date" formControlName="dueDate" [attr.aria-invalid]="bad('dueDate')" />
          </div>
          <div class="field">
            <label for="tx-cat">Categoria</label>
            <select id="tx-cat" formControlName="categoryId">
              <option value="">Sem categoria</option>
              @for (c of options(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
            </select>
          </div>
          <div class="field">
            <span class="label-like">Recorrência</span>
            <label class="inline"><input type="checkbox" formControlName="fixed" /> Fixa (todo mês)</label>
          </div>
          <fieldset class="full paid">
            <legend><label class="inline"><input type="checkbox" formControlName="paid" /> {{ form.controls.kind.value === 'INCOME' ? 'Já recebido' : 'Já pago' }}</label></legend>
            @if (form.controls.paid.value) {
              <div class="form-grid">
                <div class="field">
                  <label for="tx-paid">Valor efetivo (R$)</label>
                  <input id="tx-paid" type="number" min="0.01" step="0.01" inputmode="decimal" formControlName="paidAmount" placeholder="Igual ao previsto" />
                </div>
                <div class="field">
                  <label for="tx-paid-date">Data do pagamento</label>
                  <input id="tx-paid-date" type="date" formControlName="paidDate" [max]="today()" />
                </div>
              </div>
            }
          </fieldset>
          @if (!tx() && !form.controls.fixed.value) {
            <div class="field full">
              <label for="tx-count">Parcelas (o valor acima é o total)</label>
              <input id="tx-count" type="number" min="1" max="60" step="1" inputmode="numeric" formControlName="installments"
                [attr.aria-invalid]="form.controls.installments.invalid" />
              @if (form.controls.installments.invalid) { <span class="error">De 1 a 60 parcelas.</span> }
            </div>
          }
          <div class="field full">
            <label for="tx-notes">Notas</label>
            <textarea id="tx-notes" formControlName="notes" maxlength="2000"></textarea>
          </div>
        </div>
        <div class="dialog-actions">
          @if (tx(); as current) {
            <button type="button" class="btn ghost danger-text" (click)="remove()" [disabled]="busy()">Excluir</button>
            @if (current.installmentGroup) {
              <button type="button" class="btn ghost danger-text" (click)="remove(true)" [disabled]="busy()">Excluir esta e as próximas</button>
            }
            <button type="button" class="btn ghost" (click)="duplicate.emit(current)" [disabled]="busy()">Duplicar</button>
          }
          <div class="right">
            <button type="button" class="btn ghost" (click)="closed.emit()">Cancelar</button>
            <button type="submit" class="btn primary" [disabled]="busy()">Salvar</button>
          </div>
        </div>
      </form>
    </app-dialog>
  `,
  styles: `
    .label-like { font-size: 13px; font-weight: 500; color: var(--text-2); }
    .inline { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; font-size: 14px; color: var(--text); font-weight: 400; }
    .paid { border: 1px solid var(--border); border-radius: var(--radius); padding: 0 var(--space-4) var(--space-3); margin: 0;
      legend { padding: 0 4px; } }
    .danger-text { color: var(--danger); }
  `,
})
export class TxEditorComponent {
  readonly open = input(false);
  readonly tx = input<Tx | null>(null);
  readonly categories = input<FinCategory[]>([]);
  readonly defaultDate = input.required<string>();
  readonly today = input.required<string>();
  readonly closed = output<void>();
  readonly saved = output<void>();
  /** Lançamento usado como modelo ao duplicar. */
  readonly template = input<Tx | null>(null);
  readonly duplicate = output<Tx>();

  private readonly api = inject(FinanceApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    kind: ['EXPENSE' as FinKind],
    description: ['', [Validators.required, Validators.maxLength(160)]],
    amount: [null as number | null, [Validators.required, Validators.min(0.01)]],
    dueDate: ['', Validators.required],
    categoryId: [''],
    fixed: [false],
    paid: [false],
    paidAmount: [null as number | null, Validators.min(0.01)],
    paidDate: [''],
    notes: [''],
    installments: [1, [Validators.required, Validators.min(1), Validators.max(60), Validators.pattern(/^\d+$/)]],
  });

  private readonly kind = signal<FinKind>('EXPENSE');
  protected readonly options = computed(() => this.categories().filter((c) => c.kind === this.kind() && !c.archived));

  constructor() {
    this.form.controls.kind.valueChanges.subscribe((k) => {
      this.kind.set(k);
      const cat = this.categories().find((c) => c.id === this.form.controls.categoryId.value);
      if (cat && cat.kind !== k) this.form.controls.categoryId.setValue('');
    });
    effect(() => {
      if (!this.open()) return;
      const current = this.tx();
      const model = current ? null : this.template();
      // Cópia nasce pendente, na data padrão.
      const t = current ?? (model ? { ...model, dueDate: this.defaultDate(), paidDate: undefined, paidAmount: undefined } : null);
      this.error.set(null);
      this.form.reset({
        kind: t?.kind ?? 'EXPENSE',
        description: t?.description ?? '',
        amount: t?.amount ?? null,
        dueDate: t?.dueDate ?? this.defaultDate(),
        categoryId: t?.categoryId ?? '',
        fixed: t?.fixed ?? false,
        paid: !!t?.paidDate,
        paidAmount: t?.paidAmount ?? null,
        paidDate: t?.paidDate ?? this.today(),
        notes: t?.notes ?? '',
        installments: 1,
      });
      this.kind.set(t?.kind ?? 'EXPENSE');
    });
  }

  protected bad(name: 'description' | 'amount' | 'dueDate'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    if (v.paid && v.paidDate > this.today()) {
      this.error.set('O pagamento não pode ter data futura.');
      return;
    }
    const input: TxInput = {
      kind: v.kind,
      description: v.description.trim(),
      amount: Number(v.amount),
      dueDate: v.dueDate,
      categoryId: v.categoryId || null,
      fixed: v.fixed,
      notes: v.notes || null,
      paidAmount: v.paid && v.paidAmount ? Number(v.paidAmount) : null,
      paidDate: v.paid ? v.paidDate || this.today() : null,
    };
    const t = this.tx();
    this.busy.set(true);
    this.error.set(null);
    const count = t || v.fixed ? 1 : Number(v.installments);
    const request: Observable<unknown> = t
      ? this.api.updateTx(t.id, input)
      : count > 1
        ? this.api.createInstallments({ ...input, paidAmount: null }, count)
        : this.api.createTx(input);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(t ? 'Lançamento atualizado.' : 'Lançamento registrado.');
        this.saved.emit();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(err).message);
      },
    });
  }

  protected remove(following = false): void {
    const t = this.tx();
    const what = following ? 'esta parcela e as próximas de' : '';
    if (!t || !confirm(`Excluir ${what} “${t.description}”? Isso não pode ser desfeito.`)) return;
    this.busy.set(true);
    this.api.deleteTx(t.id, following).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Lançamento excluído.');
        this.saved.emit();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(err).message);
      },
    });
  }
}
