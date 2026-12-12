import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Marca do Assistente CG: o dia como um arco sobre o horizonte. O trecho cheio é o que já passou, o tracejado é o que
 * falta, e o sol marca o agora. Segue o tema pelas variáveis de cor.
 */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 32 32" [attr.width]="size()" [attr.height]="size()" role="img" aria-label="Assistente CG">
      <rect width="32" height="32" rx="9" class="tile" />
      <path d="M5.5 20.5h21" class="line" />
      <path d="M21.16 13.13A9 9 0 0 1 25 20.5" class="line rest" />
      <path d="M7 20.5a9 9 0 0 1 14.16-7.37" class="line" />
      <circle cx="21.16" cy="13.13" r="3" class="sun" />
    </svg>
  `,
  styles: `
    :host { display: inline-flex; flex: none; line-height: 0; }
    svg { display: block; max-width: none; }
    .tile { fill: var(--logo-tile, var(--accent)); }
    .line { fill: none; stroke: var(--logo-ink, var(--accent-text)); stroke-width: 2.2; stroke-linecap: round; }
    .rest { opacity: 0.35; }
    .sun { fill: var(--logo-sun, #f2b84b); stroke: var(--logo-tile, var(--accent)); stroke-width: 1.6; }
  `,
})
export class LogoComponent {
  readonly size = input(28);
}
