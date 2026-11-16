export type Point = { x: number; y: number };
export type ClockGeometry = { cx: number; cy: number; radius: number };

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

export function clockGeometry(width: number, height: number): ClockGeometry {
  const w = finite(width) ? Math.max(0, width) : 0;
  const h = finite(height) ? Math.max(0, height) : 0;
  const radius = Math.max(0, Math.min(288, w - 40, h * .46)) / 2;
  return { cx: w / 2, cy: Math.max(radius, h - radius - 24), radius };
}

// The top is midnight; moving clockwise advances through the 24-hour day.
// A small centre dead zone avoids selecting an unstable angle at the origin.
export function hourAtPoint(point: Point, clock: ClockGeometry): number | null {
  if (!finite(point.x) || !finite(point.y) || !finite(clock.cx) || !finite(clock.cy) || !finite(clock.radius) || clock.radius <= 0) return null;
  const dx = point.x - clock.cx;
  const dy = point.y - clock.cy;
  const distance = Math.hypot(dx, dy);
  if (distance < clock.radius * .2 || distance > clock.radius) return null;
  const turns = Math.atan2(dx, -dy) / (Math.PI * 2);
  return (Math.round(turns * 24) + 24) % 24;
}

// Once revealed, the dock stays available across its entire circle, including
// the upper half above the bottom activation band. Leaving both regions hides it.
export function shouldShowClock(point: Point, width: number, height: number, wasVisible: boolean): boolean {
  if (!finite(point.x) || !finite(point.y) || !finite(width) || !finite(height) || width <= 0 || height <= 0) return false;
  if (point.x < -36 || point.x > width + 36 || point.y < -36 || point.y > height + 36) return false;
  const clock = clockGeometry(width, height);
  const inBottomBand = point.y >= height - Math.max(140, clock.radius * 1.25);
  const nearClock = wasVisible && Math.hypot(point.x - clock.cx, point.y - clock.cy) <= clock.radius + 36;
  return inBottomBand || nearClock;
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
