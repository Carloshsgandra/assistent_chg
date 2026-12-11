import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { QUADRANTS, areaLabel } from '../../core/data/labels';
import { Task } from '../../core/data/models';
import { formatMinutes, relativeDay } from '../../core/ui/dates';

/** Linha de tarefa reutilizável (lista de tarefas e painel). */
@Component({
  selector: 'app-task-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row" [class.done]="task().status === 'DONE'">
      <button type="button" class="check-circle" [class.done]="task().status === 'DONE'" (click)="toggle.emit(task())"
        [attr.aria-label]="task().status === 'DONE' ? 'Reabrir ' + task().title : 'Concluir ' + task().title">✓</button>
      <button type="button" class="main" (click)="edit.emit(task())">
        <span class="title">{{ task().title }}</span>
        <span class="meta">
          @if (dateLabel(); as d) { <span class="chip" [class.danger]="task().overdue">{{ d }}</span> }
          @if (task().quadrant === 'DO' || task().quadrant === 'PLAN') {
            <span class="chip accent" [title]="quadrant().hint">{{ quadrant().label }}</span>
          }
          @if (area()) { <span class="chip">{{ area() }}</span> }
          @if (task().estimateMinutes) { <span class="chip">{{ estimate() }}</span> }
          @if (task().recurrence !== 'NONE') { <span class="chip" title="Recorrente">↻</span> }
        </span>
      </button>
      @if (showPriority() && task().status === 'OPEN') {
        <button type="button" class="star" [class.on]="isPriority()" (click)="priority.emit(task())"
          [attr.aria-pressed]="isPriority()"
          [attr.aria-label]="isPriority() ? 'Remover das prioridades de hoje' : 'Marcar como prioridade de hoje'"
          [title]="isPriority() ? 'Prioridade de hoje' : 'Tornar prioridade de hoje'">★</button>
      }
    </div>
  `,
  styles: `
    .row {
      display: flex; align-items: flex-start; gap: var(--space-3);
      padding: var(--space-3) var(--space-2);
      border-bottom: 1px solid var(--border);
      .check-circle { margin-top: 2px; }
    }
    .main {
      flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;
      background: none; border: 0; padding: 0; text-align: left; color: inherit; font: inherit; cursor: pointer;
    }
    .title { font-size: 14.5px; overflow-wrap: anywhere; }
    .meta { display: flex; flex-wrap: wrap; gap: 4px; &:empty { display: none; } }
    .done .title { color: var(--text-3); text-decoration: line-through; }
    .star {
      flex: none; width: 30px; height: 30px; border: 0; border-radius: var(--radius-sm);
      background: transparent; color: var(--border-strong); font-size: 16px; cursor: pointer;
      &:hover { color: var(--text-2); background: var(--surface-2); }
      &.on { color: #c99a2e; }
    }
  `,
})
export class TaskRowComponent {
  readonly task = input.required<Task>();
  readonly today = input.required<string>();
  readonly isPriority = input(false);
  readonly showPriority = input(true);
  readonly toggle = output<Task>();
  readonly edit = output<Task>();
  readonly priority = output<Task>();

  protected readonly quadrant = computed(() => QUADRANTS[this.task().quadrant]);
  protected readonly area = computed(() => areaLabel(this.task().area));
  protected readonly estimate = computed(() => formatMinutes(this.task().estimateMinutes ?? 0));
  protected readonly dateLabel = computed(() => {
    const t = this.task();
    if (t.dueDate) return (t.overdue ? 'Venceu ' : 'Prazo ') + relativeDay(t.dueDate, this.today()).toLowerCase();
    if (t.plannedDate) return relativeDay(t.plannedDate, this.today());
    return '';
  });
}
