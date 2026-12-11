import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { AssessmentsComponent } from './assessments.component';
import { StudySessionsComponent } from './sessions.component';
import { StudyOverviewComponent } from './study-overview.component';
import { SubjectsComponent } from './subjects.component';

const TABS = [
  { id: 'semana', label: 'Semana' },
  { id: 'sessoes', label: 'Sessões' },
  { id: 'avaliacoes', label: 'Provas e trabalhos' },
  { id: 'disciplinas', label: 'Disciplinas e áreas' },
];

@Component({
  selector: 'app-studies',
  imports: [StudyOverviewComponent, StudySessionsComponent, AssessmentsComponent, SubjectsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page wide' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Faculdade e estudos</p>
        <h1 class="display">Estudos</h1>
        <p class="lead">Tempo estudado, provas, revisões espaçadas e o seu nível em cada área.</p>
      </div>
    </header>
    <nav class="tabs" role="tablist" aria-label="Seções de estudos">
      @for (t of tabs; track t.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" (click)="go(t.id)">{{ t.label }}</button>
      }
    </nav>
    @switch (tab()) {
      @case ('semana') { <app-study-overview (goTo)="go($event)" /> }
      @case ('sessoes') { <app-study-sessions /> }
      @case ('avaliacoes') { <app-assessments /> }
      @case ('disciplinas') { <app-subjects /> }
    }
  `,
  styles: `:host.wide { max-width: 1180px; } .tabs { margin-bottom: var(--space-5); }`,
})
export class StudiesComponent {
  readonly aba = input<string>();
  private readonly router = inject(Router);
  protected readonly tabs = TABS;
  protected readonly tab = computed(() => (TABS.some((t) => t.id === this.aba()) ? this.aba()! : 'semana'));

  protected go(tab: string): void {
    void this.router.navigate([], { queryParams: { aba: tab }, replaceUrl: true });
  }
}
