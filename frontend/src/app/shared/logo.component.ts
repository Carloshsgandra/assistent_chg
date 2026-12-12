import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Logo do Assistente CG (robô com as iniciais). Três recortes do mesmo desenho:
 * - full: robô, CG e o nome; para telas de entrada.
 * - mark: robô com o CG; para a barra lateral.
 * - head: só o rosto do robô; para espaços pequenos.
 */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (variant()) {
      @case ('full') { <img src="brand/logo.webp" alt="Assistente CG" [style.width.px]="size()" /> }
      @case ('mark') { <img src="brand/mark.webp" alt="" [style.height.px]="size()" /> }
      @default { <img src="brand/head.webp" alt="" [style.height.px]="size()" /> }
    }
  `,
  styles: `
    :host { display: inline-flex; flex: none; line-height: 0; }
    img { display: block; max-width: none; height: auto; }
    img[style*='height'] { width: auto; }
  `,
})
export class LogoComponent {
  readonly variant = input<'full' | 'mark' | 'head'>('head');
  readonly size = input(28);
}
