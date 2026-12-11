import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, Injectable, effect, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Imagens privadas exigem o Bearer token, então são baixadas como blob e exibidas por object URL. */
@Injectable({ providedIn: 'root' })
export class ImageCache {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Promise<string>>();

  url(id: string): Promise<string> {
    let entry = this.cache.get(id);
    if (!entry) {
      entry = firstValueFrom(this.http.get(`/api/images/${id}`, { responseType: 'blob' })).then((b) => URL.createObjectURL(b));
      entry.catch(() => this.cache.delete(id));
      this.cache.set(id, entry);
    }
    return entry;
  }
}

@Component({
  selector: 'app-auth-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (src(); as s) {
      <img [src]="s" [alt]="alt()" loading="lazy" />
    } @else if (failed()) {
      <span class="ph" role="img" [attr.aria-label]="'Imagem indisponível'">!</span>
    } @else {
      <span class="ph" aria-hidden="true"></span>
    }
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; background: var(--surface-2); }
    img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ph { display: grid; place-items: center; width: 100%; height: 100%; color: var(--text-3); }
  `,
})
export class AuthImageComponent {
  readonly imageId = input.required<string>();
  readonly alt = input('');
  private readonly cache = inject(ImageCache);
  protected readonly src = signal<string | null>(null);
  protected readonly failed = signal(false);

  constructor() {
    effect(() => {
      const id = this.imageId();
      this.src.set(null);
      this.failed.set(false);
      this.cache.url(id).then(
        (url) => this.imageId() === id && this.src.set(url),
        () => this.failed.set(true),
      );
    });
  }
}
