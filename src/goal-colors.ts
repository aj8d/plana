export const goalColorOptions = [
  { id: 'sage', label: '若草色' },
  { id: 'iris', label: 'すみれ色' },
  { id: 'clay', label: '杏色' },
  { id: 'sky', label: '空色' },
  { id: 'rose', label: '桜色' },
] as const;

export type GoalColor = (typeof goalColorOptions)[number]['id'];

const legacyColors = ['sage', 'iris', 'clay'] as const;

export function goalColor(goal: { id: string; color?: GoalColor }): GoalColor {
  const selected = goalColorOptions.find(option => option.id === goal.color);
  if (selected) return selected.id;
  if (goal.id === 'graduation') return 'sage';
  if (goal.id === 'web-motion') return 'iris';
  return legacyColors[(goal.id.charCodeAt(0) || 0) % legacyColors.length];
}
