import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';

import { toApiError } from '../../core/api/api-error';
import { FinCategory, FinKind, FinanceApi } from '../../core/data/finance';
import { money, monthLabel } from '../../core/ui/money';
import { ToastService } from '../../core/ui/toast.service';

/** Categorias personalizadas e limites de gasto do mês. */
@Component({
  selector: 'app-categories',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
    } @else if (categories() === null) {
      <div class="skeleton"></div>
    } @else {
      @if (categories()!.length === 0) {
        <div class="empty">
          <strong>Sem categorias.</strong>
          <p>Crie as suas ou comece com um conjunto básico (moradia, alimentação, transporte…) e ajuste depois.</p>
          <button type="button" class="btn secondary" (click)="defaults()">Criar categorias básicas</button>
        </div>
      }
      <div class="cols">
        @for (group of groups; track group.kind) {
          <section class="panel block" [attr.aria-labelledby]="'cat-' + group.kind">
            <h2 [id]="'cat-' + group.kind">{{ group.label }}</h2>
            <ul>
              @for (c of byKind(group.kind); track c.id) {
                <li [class.archived]="c.archived">
                  @if (renaming() === c.id) {
                    <form class="inline" (ngSubmit)="rename(c)">
                      <label class="visually-hidden" [for]="'rn-' + c.id">Novo nome</label>
                      <input [id]="'rn-' + c.id" name="rn" [(ngModel)]="renameValue" maxlength="60" />
                      <button type="submit" class="btn secondary sm">Salvar</button>
                      <button type="button" class="btn ghost sm" (click)="renaming.set(null)">Cancelar</button>
                    </form>
                  } @else {
                    <span class="name">{{ c.name }}@if (c.archived) { <span class="muted"> · arquivada</span> }</span>
                    @if (group.kind === 'EXPENSE' && !c.archived) {
                      <label class="visually-hidden" [for]="'lim-' + c.id">Limite de {{ c.name }}</label>
                      <input class="limit" [id]="'lim-' + c.id" type="number" min="0" step="10" placeholder="Limite R$"
                        [ngModel]="limits()[c.id]" (ngModelChange)="setLimit(c.id, $event)" />
                    }
                    <button type="button" class="btn ghost sm" (click)="startRename(c)" [attr.aria-label]="'Renomear ' + c.name">Renomear</button>
                    <button type="button" class="btn ghost sm" (click)="toggleArchive(c)">{{ c.archived ? 'Reativar' : 'Arquivar' }}</button>
                    <button type="button" class="btn ghost sm danger-text" (click)="remove(c)" [attr.aria-label]="'Excluir ' + c.name">×</button>
                  }
                </li>
              }
            </ul>
            <form class="inline add" (ngSubmit)="add(group.kind)">
              <label class="visually-hidden" [for]="'new-' + group.kind">Nova categoria de {{ group.label }}</label>
              <input [id]="'new-' + group.kind" [name]="'new-' + group.kind" [(ngModel)]="newName[group.kind]" maxlength="60" placeholder="Nova categoria" />
              <button type="submit" class="btn secondary sm" [disabled]="!newName[group.kind].trim()">Adicionar</button>
            </form>
          </section>
        }
      </div>
      <div class="budget-bar">
        <span>Limites de {{ monthLabel(month()) }}: <strong>{{ money(limitTotal()) }}</strong></span>
        <button type="button" class="btn ghost sm" (click)="copyPrevious()" [disabled]="busy()">Copiar do mês anterior</button>
        <button type="button" class="btn primary sm" (click)="saveLimits()" [disabled]="busy() || !dirty()">Salvar limites</button>
      </div>
    }
  `,
  styles: `
    .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: var(--space-4); align-items: start; }
    .block { padding: var(--space-4) var(--space-5); h2 { font-size: 15px; font-weight: 600; margin-bottom: var(--space-2); } }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; align-items: center; gap: var(--space-1); padding: 6px 0; border-bottom: 1px solid var(--border); font-size: 14px;
      &.archived .name { color: var(--text-3); } }
    .name { flex: 1; min-width: 0; }
    .limit { width: 110px; }
    .inline { display: flex; gap: var(--space-2); flex: 1; }
    .add { margin-top: var(--space-3); }
    input { height: 32px; padding: 0 var(--space-2); border-radius: var(--radius-sm); border: 1px solid var(--border-strong);
      background: var(--surface); color: var(--text); font: inherit; font-size: 13.5px; min-width: 0; }
    .inline input { flex: 1; }
    .danger-text { color: var(--danger); }
    .budget-bar { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-4);
      padding: var(--space-3) var(--space-4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface);
      span { flex: 1; font-size: 14px; } }
  `,
})
export class CategoriesComponent {
  readonly month = input.required<string>();
  private readonly api = inject(FinanceApi);
  private readonly toast = inject(ToastService);
  protected readonly money = money;
  protected readonly monthLabel = monthLabel;
  protected readonly groups: { kind: FinKind; label: string }[] = [
    { kind: 'EXPENSE', label: 'Despesas' },
    { kind: 'INCOME', label: 'Receitas' },
  ];

  protected readonly categories = signal<FinCategory[] | null>(null);
  protected readonly limits = signal<Record<string, number>>({});
  protected readonly dirty = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly renaming = signal<string | null>(null);
  protected renameValue = '';
  protected newName: Record<FinKind, string> = { EXPENSE: '', INCOME: '' };
  protected readonly limitTotal = computed(() => Object.values(this.limits()).reduce((s, v) => s + (v || 0), 0));

  constructor() {
    effect(() => this.load(this.month()));
  }

  protected load(month = this.month()): void {
    this.error.set(null);
    forkJoin({ cats: this.api.categories(), budget: this.api.budget(month) }).subscribe({
      next: ({ cats, budget }) => {
        this.categories.set(cats);
        this.limits.set(Object.fromEntries(budget.map((b) => [b.categoryId, b.amount])));
        this.dirty.set(false);
      },
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected byKind(kind: FinKind): FinCategory[] {
    return (this.categories() ?? []).filter((c) => c.kind === kind);
  }

  protected defaults(): void {
    this.api.createDefaultCategories().subscribe({
      next: (c) => this.categories.set(c),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected add(kind: FinKind): void {
    const name = this.newName[kind].trim();
    if (!name) return;
    this.api.createCategory({ name, kind, archived: false }).subscribe({
      next: () => {
        this.newName[kind] = '';
        this.load();
      },
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected startRename(c: FinCategory): void {
    this.renameValue = c.name;
    this.renaming.set(c.id);
  }

  protected rename(c: FinCategory): void {
    const name = this.renameValue.trim();
    if (!name) return;
    this.api.updateCategory(c.id, { name, kind: c.kind, archived: c.archived }).subscribe({
      next: () => {
        this.renaming.set(null);
        this.load();
      },
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected toggleArchive(c: FinCategory): void {
    this.api.updateCategory(c.id, { name: c.name, kind: c.kind, archived: !c.archived }).subscribe({
      next: () => this.load(),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected remove(c: FinCategory): void {
    if (!confirm(`Excluir a categoria “${c.name}”? Os lançamentos dela ficam sem categoria e os limites são removidos.`)) return;
    this.api.deleteCategory(c.id).subscribe({
      next: () => this.load(),
      error: (err: unknown) => this.toast.error(toApiError(err).message),
    });
  }

  protected setLimit(id: string, value: number | null): void {
    this.limits.update((l) => {
      const next = { ...l };
      if (value === null || (value as unknown) === '' || Number(value) <= 0) delete next[id];
      else next[id] = Number(value);
      return next;
    });
    this.dirty.set(true);
  }

  protected saveLimits(): void {
    const limits = Object.entries(this.limits()).map(([categoryId, amount]) => ({ categoryId, amount }));
    this.busy.set(true);
    this.api.saveBudget(this.month(), limits).subscribe({
      next: () => {
        this.busy.set(false);
        this.dirty.set(false);
        this.toast.success('Limites salvos.');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }

  protected copyPrevious(): void {
    this.busy.set(true);
    this.api.copyBudget(this.month()).subscribe({
      next: () => {
        this.busy.set(false);
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(toApiError(err).message);
      },
    });
  }
}
