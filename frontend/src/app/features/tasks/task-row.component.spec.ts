import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Task } from '../../core/data/models';
import { TaskRowComponent } from './task-row.component';

const base: Task = {
  id: 't1', title: 'Enviar relatório', status: 'OPEN', important: true, urgent: true, quadrant: 'DO', recurrence: 'NONE',
  overdue: false, createdAt: '2026-12-01T10:00:00Z',
};

function render(task: Task, isPriority = false) {
  const fixture = TestBed.createComponent(TaskRowComponent);
  fixture.componentRef.setInput('task', task);
  fixture.componentRef.setInput('today', '2026-12-11');
  fixture.componentRef.setInput('isPriority', isPriority);
  fixture.detectChanges();
  return fixture;
}

describe('TaskRowComponent', () => {
  it('mostra quadrante, prazo vencido e emite eventos', () => {
    const fixture = render({ ...base, dueDate: '2026-12-10', overdue: true });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Fazer agora');
    expect(el.textContent).toContain('Venceu ontem');

    let toggled: Task | undefined;
    fixture.componentInstance.toggle.subscribe((t) => (toggled = t));
    (el.querySelector('.check-circle') as HTMLButtonElement).click();
    expect(toggled?.id).toBe('t1');
  });

  it('estrela reflete prioridade e some quando concluída', () => {
    const fixture = render(base, true);
    const star = fixture.nativeElement.querySelector('.star') as HTMLButtonElement;
    expect(star.getAttribute('aria-pressed')).toBe('true');

    const done = render({ ...base, status: 'DONE' });
    expect(done.nativeElement.querySelector('.star')).toBeNull();
  });
});
