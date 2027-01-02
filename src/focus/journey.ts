export const periodLabel = { morning: '午前', afternoon: '午後', evening: '夜' };
export type Period = keyof typeof periodLabel;

export function periodAt(time: string): Period {
  return time < '12:00' ? 'morning' : time < '18:00' ? 'afternoon' : 'evening';
}

export const sameTitle = (a: string, b: string) => {
  const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s。]+/g, '');
  return key(a) === key(b);
};

export type FirstDay = {
  goal: string; purpose: string; steps: string[]; current: number;
  action: string; target: string; period: Period; closeEarlier: boolean;
};
