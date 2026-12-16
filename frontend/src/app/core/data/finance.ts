import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export type FinKind = 'INCOME' | 'EXPENSE';
export type TxStatus = 'PAID' | 'PENDING' | 'OVERDUE';
export type SavingsKind = 'EMERGENCY' | 'GOAL' | 'PURCHASE';

export const SAVINGS_KINDS: { value: SavingsKind; label: string }[] = [
  { value: 'EMERGENCY', label: 'Reserva de emergência' },
  { value: 'GOAL', label: 'Meta de economia' },
  { value: 'PURCHASE', label: 'Compra planejada' },
];

export interface FinCategory {
  id: string;
  name: string;
  kind: FinKind;
  archived: boolean;
}

export interface Tx {
  id: string;
  kind: FinKind;
  description: string;
  amount: number;
  dueDate: string;
  paidAmount?: number;
  paidDate?: string;
  status: TxStatus;
  categoryId?: string;
  categoryName?: string;
  fixed: boolean;
  debtId?: string;
  notes?: string;
  installmentGroup?: string;
}

export type BulkAction = 'PAY' | 'UNPAY' | 'DELETE' | 'CATEGORIZE';

export interface ShortcutKey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface TxInput {
  kind: FinKind;
  description: string;
  amount: number;
  dueDate: string;
  categoryId?: string | null;
  fixed: boolean;
  notes?: string | null;
  paidAmount?: number | null;
  paidDate?: string | null;
}

export interface Totals {
  total: number;
  realized: number;
  pending: number;
}

export interface FinSummary {
  month: string;
  income: Totals;
  expense: Totals;
  balanceRealized: number;
  balanceProjected: number;
  fixedExpenses: number;
  variableExpenses: number;
  byCategory: { categoryId?: string; name: string; total: number; realized: number; limit?: number; percent?: number; over: boolean }[];
  history: { month: string; income: number; expense: number }[];
  expenseChangePercent?: number;
  upcoming: Tx[];
  overdueCount: number;
  savingsBalance: number;
  debtBalance: number;
  hasFixedToCopy: boolean;
}

export interface BudgetLimit {
  categoryId: string;
  amount: number;
}

export interface Debt {
  id: string;
  creditor: string;
  description?: string;
  originalAmount: number;
  balance: number;
  monthlyInterestRate?: number;
  minimumPayment?: number;
  dueDay?: number;
  paidPercent: number;
  monthsToPayOff?: number;
  neverPaysOff: boolean;
  payments: Tx[];
}

export interface DebtInput {
  creditor: string;
  description?: string | null;
  originalAmount: number;
  balance?: number | null;
  monthlyInterestRate?: number | null;
  minimumPayment?: number | null;
  dueDay?: number | null;
}

export interface SavingsBox {
  id: string;
  name: string;
  kind: SavingsKind;
  targetAmount?: number;
  targetDate?: string;
  goalId?: string;
  archived: boolean;
  notes?: string;
  balance: number;
  progress?: number;
  remaining?: number;
  monthsLeft?: number;
  suggestedMonthly?: number;
  moves: { id: string; date: string; amount: number; note?: string }[];
}

export interface SavingsInput {
  name: string;
  kind: SavingsKind;
  targetAmount?: number | null;
  targetDate?: string | null;
  goalId?: string | null;
  archived: boolean;
  notes?: string | null;
}

@Injectable({ providedIn: 'root' })
export class FinanceApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/finance';

  summary(month: string): Observable<FinSummary> {
    return this.http.get<FinSummary>(`${this.base}/summary`, { params: { month } });
  }

  categories(): Observable<FinCategory[]> {
    return this.http.get<FinCategory[]>(`${this.base}/categories`);
  }
  createCategory(input: { name: string; kind: FinKind; archived: boolean }): Observable<FinCategory> {
    return this.http.post<FinCategory>(`${this.base}/categories`, input);
  }
  updateCategory(id: string, input: { name: string; kind: FinKind; archived: boolean }): Observable<FinCategory> {
    return this.http.put<FinCategory>(`${this.base}/categories/${id}`, input);
  }
  deleteCategory(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/categories/${id}`);
  }
  createDefaultCategories(): Observable<FinCategory[]> {
    return this.http.post<FinCategory[]>(`${this.base}/categories/defaults`, null);
  }

  transactions(month: string, filters: { kind?: FinKind; status?: 'PAID' | 'PENDING' } = {}): Observable<Tx[]> {
    let params = new HttpParams().set('month', month);
    if (filters.kind) params = params.set('kind', filters.kind);
    if (filters.status) params = params.set('status', filters.status);
    return this.http.get<Tx[]>(`${this.base}/transactions`, { params });
  }
  createTx(input: TxInput): Observable<Tx> {
    return this.http.post<Tx>(`${this.base}/transactions`, input);
  }
  updateTx(id: string, input: TxInput): Observable<Tx> {
    return this.http.put<Tx>(`${this.base}/transactions/${id}`, input);
  }
  deleteTx(id: string, following = false): Observable<void> {
    return this.http.delete<void>(`${this.base}/transactions/${id}`, { params: { following } });
  }
  createInstallments(transaction: TxInput, count: number): Observable<Tx[]> {
    return this.http.post<Tx[]>(`${this.base}/transactions/installments`, { transaction, count });
  }
  bulk(ids: string[], action: BulkAction, categoryId?: string | null): Observable<{ affected: number }> {
    return this.http.post<{ affected: number }>(`${this.base}/transactions/bulk`, {
      ids,
      action,
      categoryId: categoryId || null,
    });
  }

  shortcutKeys(): Observable<ShortcutKey[]> {
    return this.http.get<ShortcutKey[]>(`${this.base}/shortcut-keys`);
  }
  createShortcutKey(name: string): Observable<{ id: string; name: string; key: string }> {
    return this.http.post<{ id: string; name: string; key: string }>(`${this.base}/shortcut-keys`, { name });
  }
  revokeShortcutKey(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/shortcut-keys/${id}`);
  }
  pay(id: string, amount?: number | null, date?: string | null): Observable<Tx> {
    return this.http.post<Tx>(`${this.base}/transactions/${id}/pay`, { amount: amount || null, date: date || null });
  }
  unpay(id: string): Observable<Tx> {
    return this.http.post<Tx>(`${this.base}/transactions/${id}/unpay`, null);
  }
  copyFixed(month: string): Observable<Tx[]> {
    return this.http.post<Tx[]>(`${this.base}/months/${month}/copy-fixed`, null);
  }

  budget(month: string): Observable<BudgetLimit[]> {
    return this.http.get<BudgetLimit[]>(`${this.base}/budgets/${month}`);
  }
  saveBudget(month: string, limits: BudgetLimit[]): Observable<BudgetLimit[]> {
    return this.http.put<BudgetLimit[]>(`${this.base}/budgets/${month}`, { limits });
  }
  copyBudget(month: string): Observable<BudgetLimit[]> {
    return this.http.post<BudgetLimit[]>(`${this.base}/budgets/${month}/copy-previous`, null);
  }

  debts(): Observable<Debt[]> {
    return this.http.get<Debt[]>(`${this.base}/debts`);
  }
  createDebt(input: DebtInput): Observable<Debt> {
    return this.http.post<Debt>(`${this.base}/debts`, input);
  }
  updateDebt(id: string, input: DebtInput): Observable<Debt> {
    return this.http.put<Debt>(`${this.base}/debts/${id}`, input);
  }
  deleteDebt(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/debts/${id}`);
  }
  payDebt(id: string, amount: number, date?: string | null): Observable<Debt> {
    return this.http.post<Debt>(`${this.base}/debts/${id}/payments`, { amount, date: date || null });
  }

  savings(): Observable<SavingsBox[]> {
    return this.http.get<SavingsBox[]>(`${this.base}/savings`);
  }
  createSavings(input: SavingsInput): Observable<SavingsBox> {
    return this.http.post<SavingsBox>(`${this.base}/savings`, input);
  }
  updateSavings(id: string, input: SavingsInput): Observable<SavingsBox> {
    return this.http.put<SavingsBox>(`${this.base}/savings/${id}`, input);
  }
  deleteSavings(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/savings/${id}`);
  }
  move(id: string, amount: number, date?: string | null, note?: string | null): Observable<SavingsBox> {
    return this.http.post<SavingsBox>(`${this.base}/savings/${id}/moves`, { amount, date: date || null, note: note || null });
  }
  deleteMove(id: string, moveId: string): Observable<SavingsBox> {
    return this.http.delete<SavingsBox>(`${this.base}/savings/${id}/moves/${moveId}`);
  }
}
