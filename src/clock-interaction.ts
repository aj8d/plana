export type Point = { x: number; y: number };

export const INTERACTION_STORAGE_KEY = 'plana.interaction.v1';

export type SavedInteraction = {
  version: 1;
  positions: Record<string, Point>;
  hours: Record<string, number>;
};

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeKeys(value: Record<string, unknown>): boolean {
  return Object.keys(value).every((key) => key.trim().length > 0 && key !== '__proto__' && key !== 'constructor' && key !== 'prototype');
}

function emptyInteraction(): SavedInteraction {
  return {
    version: 1,
    positions: Object.create(null) as Record<string, Point>,
    hours: Object.create(null) as Record<string, number>,
  };
}

export function readInteraction(raw: string | null): SavedInteraction {
  const result = emptyInteraction();
  if (raw === null) return result;
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || !safeKeys(value) || value.version !== 1 || !record(value.positions) || !record(value.hours) || !safeKeys(value.positions) || !safeKeys(value.hours)) return result;
    for (const [id, position] of Object.entries(value.positions)) {
      if (!record(position) || !safeKeys(position) || !finite(position.x) || !finite(position.y)) return emptyInteraction();
      result.positions[id] = { x: position.x, y: position.y };
    }
    for (const [id, hour] of Object.entries(value.hours)) {
      if (!finite(hour) || !Number.isInteger(hour) || hour < 0 || hour > 23) return emptyInteraction();
      result.hours[id] = hour;
    }
    return result;
  } catch {
    return emptyInteraction();
  }
}

export function formatHour(hour: number): string {
  if (!finite(hour) || !Number.isInteger(hour) || hour < 0 || hour > 23) throw new RangeError('Hour must be an integer from 0 to 23.');
  return `${String(hour).padStart(2, '0')}:00`;
}
