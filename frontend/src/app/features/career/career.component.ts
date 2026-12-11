import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { toApiError } from '../../core/api/api-error';
import { CareerApi, CareerOverview, SKILL_LEVELS } from '../../core/data/career';
import { money } from '../../core/ui/money';
import { CareerEntriesComponent } from './entries.component';
import { SalaryComponent } from './salary.component';
import { SkillsComponent } from './skills.component';

const TABS = [
  { id: 'visao', label: 'Visão geral' },
  { id: 'competencias', label: 'Competências' },
  { id: 'trajetoria', label: 'Projetos e trajetória' },
  { id: 'salario', label: 'Salário' },
];

@Component({
  selector: 'app-career',
  imports: [SkillsComponent, CareerEntriesComponent, SalaryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page wide' },
  template: `
    <header class="page-head rise">
      <div>
        <p class="eyebrow">Desenvolvimento profissional</p>
        <h1 class="display">Carreira</h1>
        <p class="lead">Onde você está, onde quer chegar e o que já construiu.</p>
      </div>
    </header>
    <nav class="tabs" role="tablist" aria-label="Seções de carreira">
      @for (t of tabs; track t.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" (click)="go(t.id)">{{ t.label }}</button>
      }
    </nav>
    @switch (tab()) {
      @case ('visao') {
        @if (error()) {
          <p class="form-alert" role="alert">{{ error() }} <button type="button" class="btn ghost sm" (click)="load()">Tentar novamente</button></p>
        } @else if (data() === null) {
          <div class="skeleton"></div>
        } @else {
          @let d = data()!;
          <div class="stat-grid">
            <div class="panel stat"><div class="label">Competências na meta</div><div class="value">{{ d.skillsAtTarget }}/{{ d.skills }}</div></div>
            <div class="panel stat"><div class="label">Projetos concluídos</div><div class="value">{{ d.projectsDone }}</div><div class="sub">{{ d.portfolioItems }} no portfólio</div></div>
            <div class="panel stat"><div class="label">Certificações</div><div class="value">{{ d.certifications }}</div></div>
            <div class="panel stat">
              <div class="label">Salário atual</div>
              <div class="value">{{ d.currentSalary ? money(d.currentSalary.amount) : '—' }}</div>
              <div class="sub">@if (d.gapToTarget !== null && d.gapToTarget !== undefined) {
                @if (d.gapToTarget > 0) { faltam {{ money(d.gapToTarget) }} para {{ money(d.targetSalary!.amount) }} } @else { meta salarial atingida }
              } @else { registre atual e pretendido }</div>
            </div>
          </div>
          <div class="two-col">
            <section class="panel" aria-labelledby="cr-gaps">
              <h2 id="cr-gaps">Maiores lacunas</h2>
              @if (d.biggestGaps.length === 0) {
                <p class="small">{{ d.skills ? 'Todas as competências estão no nível desejado.' : 'Mapeie suas competências para ver onde focar.' }}</p>
              } @else {
                <ul class="rows">
                  @for (s of d.biggestGaps; track s.id) {
                    <li><span class="grow">{{ s.name }}</span><span class="meta">{{ levels[s.level] }} → {{ levels[s.targetLevel] }}</span></li>
                  }
                </ul>
              }
              <button type="button" class="btn ghost sm" (click)="go('competencias')">Ver competências</button>
            </section>
            <section class="panel" aria-labelledby="cr-prog">
              <h2 id="cr-prog">Em andamento</h2>
              @if (d.inProgress.length === 0) {
                <p class="small">Nenhum projeto, curso ou certificação em andamento.</p>
              } @else {
                <ul class="rows">
                  @for (e of d.inProgress; track e.id) { <li><span class="grow">{{ e.title }}</span>@if (e.organization) { <span class="meta">{{ e.organization }}</span> }</li> }
                </ul>
              }
              <button type="button" class="btn ghost sm" (click)="go('trajetoria')">Ver trajetória</button>
            </section>
          </div>
        }
      }
      @case ('competencias') { <app-skills /> }
      @case ('trajetoria') { <app-career-entries /> }
      @case ('salario') { <app-salary /> }
    }
  `,
  styles: `:host.wide { max-width: 1180px; } .tabs { margin-bottom: var(--space-5); }`,
})
export class CareerComponent {
  readonly aba = input<string>();
  private readonly router = inject(Router);
  private readonly api = inject(CareerApi);
  protected readonly tabs = TABS;
  protected readonly money = money;
  protected readonly levels = SKILL_LEVELS;
  protected readonly tab = computed(() => (TABS.some((t) => t.id === this.aba()) ? this.aba()! : 'visao'));
  protected readonly data = signal<CareerOverview | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.overview().subscribe({ next: (d) => this.data.set(d), error: (e: unknown) => this.error.set(toApiError(e).message) });
  }

  protected go(tab: string): void {
    if (tab === 'visao') this.load();
    void this.router.navigate([], { queryParams: { aba: tab }, replaceUrl: true });
  }
}
