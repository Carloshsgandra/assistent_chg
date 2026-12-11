import {
  ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild,
} from '@angular/core';

/**
 * Diálogo modal acessível baseado no elemento nativo <dialog> (foco preso, Esc fecha, backdrop).
 */
@Component({
  selector: 'app-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg class="dialog" (close)="closed.emit()" (click)="onBackdrop($event)" [attr.aria-labelledby]="titleId">
      <div class="dialog-inner">
        <header>
          <h2 [id]="titleId">{{ heading() }}</h2>
          <button type="button" class="btn ghost icon-btn" (click)="close()" aria-label="Fechar">×</button>
        </header>
        <ng-content />
      </div>
    </dialog>
  `,
  styles: `
    .dialog {
      width: min(560px, calc(100vw - 24px));
      max-height: calc(100dvh - 48px);
      padding: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      color: var(--text);
      box-shadow: var(--shadow);
      &::backdrop { background: rgb(0 0 0 / 0.35); }
      &[open] { animation: rise 200ms var(--ease) both; }
    }
    .dialog-inner { padding: var(--space-5); }
    header {
      display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
      margin-bottom: var(--space-4);
      h2 { font-size: 18px; font-weight: 600; }
    }
    .icon-btn { width: 32px; height: 32px; padding: 0; font-size: 20px; }
  `,
})
export class DialogComponent {
  private static seq = 0;
  readonly heading = input.required<string>();
  readonly open = input(false);
  readonly closed = output<void>();
  protected readonly titleId = `dlg-title-${++DialogComponent.seq}`;
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.open() && !el.open) el.showModal();
      if (!this.open() && el.open) el.close();
    });
  }

  close(): void {
    this.dlg().nativeElement.close();
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dlg().nativeElement) this.close();
  }
}
