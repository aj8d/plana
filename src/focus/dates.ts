import { localDay } from '../today-schedule';

export { localDay, validDay } from '../today-schedule';

export function shiftDay(day: string, offset: number) {
  const date = new Date(day + 'T12:00:00');
  date.setDate(date.getDate() + offset);
  return localDay(date);
}

export function dayLabel(day: string) {
  const d = new Date(day + 'T12:00:00');
  return d.getMonth() + 1 + '月' + d.getDate() + '日（' + '日月火水木金土'[d.getDay()] + '）';
}
