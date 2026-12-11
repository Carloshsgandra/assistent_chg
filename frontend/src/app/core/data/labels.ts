export type LifeArea =
  | 'WORK' | 'COLLEGE' | 'STUDY' | 'TRAINING' | 'HEALTH' | 'RELATIONSHIP' | 'FAMILY' | 'FINANCE' | 'CAREER' | 'PERSONAL' | 'REST';

export const AREAS: { value: LifeArea; label: string }[] = [
  { value: 'WORK', label: 'Trabalho' },
  { value: 'COLLEGE', label: 'Faculdade' },
  { value: 'STUDY', label: 'Estudos' },
  { value: 'TRAINING', label: 'Treino' },
  { value: 'HEALTH', label: 'Saúde' },
  { value: 'RELATIONSHIP', label: 'Relacionamento' },
  { value: 'FAMILY', label: 'Família' },
  { value: 'FINANCE', label: 'Finanças' },
  { value: 'CAREER', label: 'Carreira' },
  { value: 'PERSONAL', label: 'Pessoal' },
  { value: 'REST', label: 'Descanso' },
];

export function areaLabel(area: LifeArea | null | undefined): string {
  return AREAS.find((a) => a.value === area)?.label ?? '';
}

export type GoalCategory =
  | 'CAREER' | 'EDUCATION' | 'MONEY' | 'HEALTH' | 'RELATIONSHIP' | 'FAMILY' | 'EXPERIENCES' | 'PERSONAL_GROWTH' | 'POSSESSIONS' | 'PROJECTS';

export const GOAL_CATEGORIES: { value: GoalCategory; label: string }[] = [
  { value: 'CAREER', label: 'Carreira' },
  { value: 'EDUCATION', label: 'Educação' },
  { value: 'MONEY', label: 'Dinheiro' },
  { value: 'HEALTH', label: 'Saúde e físico' },
  { value: 'RELATIONSHIP', label: 'Relacionamento' },
  { value: 'FAMILY', label: 'Família' },
  { value: 'EXPERIENCES', label: 'Experiências' },
  { value: 'PERSONAL_GROWTH', label: 'Desenvolvimento pessoal' },
  { value: 'POSSESSIONS', label: 'Bens e conquistas' },
  { value: 'PROJECTS', label: 'Projetos pessoais' },
];

export function categoryLabel(c: GoalCategory | null | undefined): string {
  return GOAL_CATEGORIES.find((x) => x.value === c)?.label ?? '';
}

export const QUADRANTS: Record<string, { label: string; hint: string }> = {
  DO: { label: 'Fazer agora', hint: 'Importante e urgente' },
  PLAN: { label: 'Planejar', hint: 'Importante, não urgente' },
  DELEGATE: { label: 'Resolver rápido', hint: 'Urgente, pouco importante' },
  DROP: { label: 'Questionar', hint: 'Nem urgente nem importante' },
};

export const RECURRENCES = [
  { value: 'NONE', label: 'Não repete' },
  { value: 'DAILY', label: 'Todo dia' },
  { value: 'WEEKDAYS', label: 'Dias úteis' },
  { value: 'WEEKLY', label: 'Toda semana' },
  { value: 'MONTHLY', label: 'Todo mês' },
] as const;

export const EVENT_KINDS = [
  { value: 'FIXED', label: 'Fixo', hint: 'Inegociável: trabalho, aula' },
  { value: 'FLEXIBLE', label: 'Flexível', hint: 'Pode mudar de horário' },
  { value: 'TIME_BLOCK', label: 'Bloco de tempo', hint: 'Horário reservado para uma tarefa' },
] as const;

/** Rótulo de uma opção { value, label } pelo valor. */
export function optionLabel<T extends string>(list: { value: T; label: string }[], value: T): string {
  return list.find((k) => k.value === value)?.label ?? value;
}
