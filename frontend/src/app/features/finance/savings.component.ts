import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { GoalApi } from '../../core/data/api.services';
import { FinanceApi, SAVINGS_KINDS, SavingsBox, SavingsInput, SavingsKind } from '../../core/data/finance';
import { Goal } from '../../core/data/models';
import { formatDate, formatDay, todayIn } from '../../core/ui/dates';
import { money } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';
import { DialogComponent } from '../../shared/dialog.component';

@Component({
  selector: 'app-savings',
  imports: [ReactiveFormsModule, FormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './savings.component.html',
  styleUrl: './savings.component.scss',
})
export class SavingsComponent {
  private readonly api = inject(FinanceApi);
  private readonly goalApi = inject(GoalApi);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly money = money;
  protected readonly formatDay = formatDay;
  protected readonly formatDate = formatDate;
  protected readonly kinds = SAVINGS_KINDS;
  protected readonly today = computed(() => todayIn(this.auth.user()?.timezone ?? 'America/Sao_Paulo'));

  protected readonly boxes = signal<SavingsBox[] | null>(null);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly showArchived = signal(false);
  protected readonly visible = computed(() => (this.boxes() ?? []).filter((b) => this.showArchived() || !b.archived));
  protected readonly total = computed(() => (this.boxes() ?? []).filter((b) => !b.archived).reduce((s, b) => s + b.balance, 0));
  protected readonly monthlyPlan = computed(() =>
    (this.boxes() ?? []).filter((b) => !b.archived).reduce((s, b) => s + (b.suggestedMonthly ?? 0), 0),
  );
  protected readonly expanded = signal<string | null>(null);

  // Caixinha (criar/editar)
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<SavingsBox | null>(null);
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    kind: ['GOAL' as SavingsKind],
    targetAmount: [null as number | null, Validators.min(0.01)],
    targetDate: [''],
    goalId: [''],
    archived: [false],
    notes: [''],
  });

  // Movimentação
  protected readonly moveOpen = signal(false);
  protected readonly moveBox = signal<SavingsBox | null>(null);
  protected moveType: 'in' | 'out' = 'in';
  protected moveAmount: number | null = null;
  protected moveDate = '';
  protected moveNote = '';
  protected readonly moveError = signal<string | null>(null);

  constructor() {
    this.load();
    this.goalApi.list(undefined, 'ACTIVE').subscribe({ next: (g) => this.goals.set(g), error: () => this.goals.set([]) });
  }

  protected load(): void {
    this.error.set(null);
    this.api.savings().subscribe({
      next: (b) => this.boxes.set(b),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected kindLabel(k: SavingsKind): string {
    return SAVINGS_KINDS.find((x) => x.value === k)?.label ?? '';
  }

  protected openNew(): void {
    this.editing.set(null);
    this.form.reset({ name: '', kind: 'GOAL', targetAmount: null, targetDate: '', goalId: '', archived: false, notes: '' });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(b: SavingsBox): void {
    this.editing.set(b);
    this.form.reset({
      name: b.name, kind: b.kind, targetAmount: b.targetAmount ?? null, targetDate: b.targetDate ?? '',
      goalId: b.goalId ?? '', archived: b.archived, notes: b.notes ?? '',
    });
    this.formError.set(null);
    this.editorOpen.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const input: SavingsInput = {
      name: v.name.trim(), kind: v.kind, targetAmount: v.targetAmount ? Number(v.targetAmount) : null,
      targetDate: v.targetDate || null, goalId: v.goalId || null, archived: v.archived, notes: v.notes || null,
    };
    const b = this.editing();
    this.busy.set(true);
    (b ? this.api.updateSavings(b.id, input) : this.api.createSavings(input)).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success(b ? 'Caixinha atualizada.' : 'Caixinha criada.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(err).message);
      },
    });
  }

  protected remove(): void {
    const b = this.editing();
    if (!b || !confirm(`Excluir a caixinha “${b.name}” e todo o histórico de movimentações? Para só guardar, arquive.`)) return;
    this.busy.set(true);
    this.api.deleteSavings(b.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.editorOpen.set(false);
        this.toast.success('Caixinha excluída.');
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.formError.set(toApiError(err).message);
      },
    });
  }

  protected openMove(b: SavingsBox, type: 'in' | 'out'): void {
    this.moveBox.set(b);
    this.moveType = type;
    this.moveAmount = type === 'in' && b.suggestedMonthly ? b.suggestedMonthly : null;
    this.moveDate = this.today();
    this.moveNote = '';
    this.moveError.set(null);
    this.moveOpen.set(true);
  }

  protected saveMove(): void {
    const b = this.moveBox();
    const amount = Number(this.moveAmount);
    if (!b || !amount || amount <= 0) {
      this.moveError.set('Informe um valor positivo.');
      return;
    }
    if (this.moveDate > this.today()) {
      this.moveError.set('A data não pode ser futura.');
      return;
    }
    if (this.moveType === 'out' && amount > b.balance) {
      this.moveError.set('A retirada é maior que o saldo da caixinha.');
      return;
    }
    this.busy.set(true);
    this.api.move(b.id, this.moveType === 'in' ? amount : -amount, this.moveDate, this.moveNote).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.moveOpen.set(false);
        this.boxes.update((list) => list?.map((x) => (x.id === updated.id ? updated : x)) ?? null);
        this.toast.success(this.moveType === 'in' ? 'Depósito registrado.' : 'Retirada registrada.');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.moveError.set(toApiError(err).message);
      },
    });
  }

  protected deleteMove(b: SavingsBox, moveId: string): void {
    if (!confirm('Excluir esta movimentação?')) return;
    this.api.deleteMove(b.id, moveId).subscribe({
      next: (updated) => this.boxes.update((list) => list?.map((x) => (x.id === updated.id ? updated : x)) ?? null),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }
}
