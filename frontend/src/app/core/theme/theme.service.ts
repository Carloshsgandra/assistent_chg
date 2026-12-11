import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export type ThemePreference = 'light' | 'dark' | 'system';
const STORAGE_KEY = 'cg-theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia('(prefers-color-scheme: dark)');

  readonly preference = signal<ThemePreference>(this.read());

  constructor() {
    this.apply();
    this.media?.addEventListener('change', () => this.apply());
  }

  set(pref: ThemePreference): void {
    this.preference.set(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      /* armazenamento indisponível: mantém só na sessão */
    }
    this.apply();
  }

  /** Alterna entre claro e escuro a partir do tema efetivamente exibido. */
  toggle(): void {
    this.set(this.isDark() ? 'light' : 'dark');
  }

  isDark(): boolean {
    const pref = this.preference();
    return pref === 'dark' || (pref === 'system' && !!this.media?.matches);
  }

  private apply(): void {
    this.document.documentElement.dataset['theme'] = this.isDark() ? 'dark' : 'light';
  }

  private read(): ThemePreference {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : 'system';
    } catch {
      return 'system';
    }
  }
}
