import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ToastService } from './toast.service';

@Component({
  selector: 'app-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toasts" aria-live="polite" aria-atomic="false">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast rise" [class.error]="toast.kind === 'error'" role="status">
          <span class="dot" aria-hidden="true"></span>
          <span class="msg">{{ toast.message }}</span>
          <button type="button" class="close" (click)="toastService.dismiss(toast.id)" aria-label="Fechar aviso">×</button>
        </div>
      }
    </div>
  `,
  styles: `
    .toasts {
      position: fixed;
      right: var(--space-5);
      bottom: var(--space-5);
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      z-index: 100;
      max-width: min(380px, calc(100vw - 32px));
    }
    .toast {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
      background: var(--text);
      color: var(--bg);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      font-size: 14px;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--accent-soft);
      flex: none;
    }
    .error .dot { background: var(--danger); }
    .msg { flex: 1; }
    .close {
      border: 0;
      background: transparent;
      color: inherit;
      opacity: 0.6;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: var(--radius-sm);
      &:hover { opacity: 1; }
    }
  `,
})
export class ToastsComponent {
  protected readonly toastService = inject(ToastService);
}
