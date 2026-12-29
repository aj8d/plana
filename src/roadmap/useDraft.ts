import { useCallback, useEffect, useState } from 'react';
import { blank } from './plan';
import { checkProposals, type Draft, type Review } from './review';
import type { usePlanner } from './usePlanner';

export function useDraft({ enabled, review }: ReturnType<typeof usePlanner>) {
  const [history, setHistory] = useState<Draft[]>([blank]);
  const plan = history[history.length - 1];
  const source = enabled ? 'nano' : 'demo';
  const result = !plan.finished && plan.review?.source === source ? plan.review : undefined;
  const checking = !plan.finished && !!plan.current && plan.current !== plan.goal && !result;

  // A reply belongs to the exact snapshot that initiated it. Receiving it isn't an undo step.
  const replaceReview = useCallback((value?: Review) => {
    setHistory(prev => prev.at(-1) === plan
      ? [...prev.slice(0, -1), { ...plan, review: value }] : prev);
  }, [plan]);

  useEffect(() => {
    if (!checking || !plan.current) return;
    const ctx = { goal: plan.goal, steps: plan.steps, current: plan.current };
    const controller = new AbortController();
    const failed = () => replaceReview({ source, pending: [], failed: true });
    const timer = window.setTimeout(() => {
      controller.abort();
      failed();
    }, 45000);

    review(ctx, controller.signal).then(proposals => {
      if (!controller.signal.aborted) {
        replaceReview({ source, pending: checkProposals(ctx, proposals) });
      }
    }).catch(() => {
      if (!controller.signal.aborted) failed();
    }).finally(() => window.clearTimeout(timer));

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [checking, plan, replaceReview, review, source]);

  return { history, setHistory, plan, result, checking, retry: () => replaceReview() };
}
