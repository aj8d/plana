export type UnavailableRule = {
  id: string;
  label: string;
  days: number[];
  startHour: number;
  endHour: number;
  enabled: boolean;
};

export const UNAVAILABILITY_STORAGE_KEY = 'plana.unavailability.v1';

export const DAY_OPTIONS = [
  { value: 1, label: '月' },
  { value: 2, label: '火' },
  { value: 3, label: '水' },
  { value: 4, label: '木' },
  { value: 5, label: '金' },
  { value: 6, label: '土' },
  { value: 0, label: '日' },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHour(value: unknown, first: number, last: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= first && value <= last;
}

function isRule(value: unknown): value is UnavailableRule {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim() || typeof value.label !== 'string' || !value.label.trim() || typeof value.enabled !== 'boolean') return false;
  if (!Array.isArray(value.days) || value.days.length === 0 || value.days.length > 7 || !value.days.every((day) => isHour(day, 0, 6)) || new Set(value.days).size !== value.days.length) return false;
  return isHour(value.startHour, 0, 23) && isHour(value.endHour, 1, 24) && value.startHour !== value.endHour;
}

export function readUnavailability(raw: string | null): { version: 1; rules: UnavailableRule[] } {
  const empty = (): { version: 1; rules: UnavailableRule[] } => ({ version: 1, rules: [] });
  if (raw === null) return empty();
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.rules)) return empty();
    const ids = new Set<string>();
    const rules: UnavailableRule[] = [];
    for (const candidate of value.rules) {
      if (!isRule(candidate) || ids.has(candidate.id)) return empty();
      ids.add(candidate.id);
      rules.push({ id: candidate.id, label: candidate.label, days: [...candidate.days], startHour: candidate.startHour, endHour: candidate.endHour, enabled: candidate.enabled });
    }
    return { version: 1, rules };
  } catch {
    return empty();
  }
}

// The weekday belongs to the START of the unavailable period. An overnight
// Sunday rule therefore also applies to Monday's early hours.
export function blockingRules(rules: UnavailableRule[], date: Date, hour: number): UnavailableRule[] {
  if (!Number.isFinite(date.getTime()) || !isHour(hour, 0, 23)) return [];
  const day = date.getDay();
  const previousDay = (day + 6) % 7;
  return rules.filter((rule) => {
    if (!isRule(rule) || !rule.enabled) return false;
    if (rule.startHour < rule.endHour) return rule.days.includes(day) && hour >= rule.startHour && hour < rule.endHour;
    return (rule.days.includes(day) && hour >= rule.startHour) || (rule.days.includes(previousDay) && hour < rule.endHour);
  });
}

export function blockedHours(rules: UnavailableRule[], date: Date): Set<number> {
  const blocked = new Set<number>();
  for (let hour = 0; hour < 24; hour++) if (blockingRules(rules, date, hour).length) blocked.add(hour);
  return blocked;
}

export function formatRuleDays(days: number[]): string {
  const selected = DAY_OPTIONS.filter((day) => days.includes(day.value));
  if (selected.length === 7) return '毎日';
  if (selected.length === 5 && selected.every((day) => day.value >= 1 && day.value <= 5)) return '平日';
  if (selected.length === 2 && selected.every((day) => day.value === 0 || day.value === 6)) return '土日';
  return selected.map((day) => day.label).join('・') || '曜日未設定';
}

export function formatRuleTime(rule: UnavailableRule): string {
  if (rule.startHour === 0 && rule.endHour === 24) return '終日';
  const hour = (value: number) => `${String(value).padStart(2, '0')}:00`;
  return `${hour(rule.startHour)}〜${rule.startHour > rule.endHour ? '翌' : ''}${hour(rule.endHour)}`;
}
