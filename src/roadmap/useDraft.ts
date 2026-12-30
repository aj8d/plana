import { useCallback, useEffect, useState } from 'react';
import { blank } from './plan';
import { checkProposals, type Draft, type Review } from './review';
import type { usePlanner } from './usePlanner';

type State = { visible: Draft[]; staged?: Draft[] };

function needsReview(plan: Draft, source: Review['source']) {
  return !plan.finished && !!plan.current && plan.current !== plan.goal && plan.review?.source !== source;
}

export function useDraft({ enabled, review }: ReturnType<typeof usePlanner>) {
  const [state, setState] = useState<State>({ visible: [blank] });
  const source = enabled ? 'nano' : 'demo';
  const history = state.visible;
  const plan = history[history.length - 1];
  const pending = state.staged ?? history;
  const target = pending[pending.length - 1];
  const checking = needsReview(target, source);
  const result = !plan.finished && plan.review?.source === source ? plan.review : undefined;

  // Keep the last complete roadmap on screen until BOTH model calls are done.
  function setHistory(next: Draft[]) {
    setState(needsReview(next[next.length - 1], source)
      ? { visible: history, staged: next }
      : { visible: next });
  }

  const publish = useCallback((value: Review) => {
    setState(prev => prev === state
      ? { visible: [...pending.slice(0, -1), { ...target, review: value }] }
      : prev);
  }, [pending, target, state]);

  useEffect(() => {
    if (!checking || !target.current) return;
    const ctx = { goal: target.goal, steps: target.steps, current: target.current };
    const controller = new AbortController();
    const failed = () => publish({ source, pending: [], failed: true });
    const timer = window.setTimeout(() => {
      controller.abort();
      failed();
    }, 45000);

    review(ctx, controller.signal).then(proposals => {
      if (!controller.signal.aborted) {
        publish({ source, pending: checkProposals(ctx, proposals) });
      }
    }).catch(() => {
      if (!controller.signal.aborted) failed();
    }).finally(() => window.clearTimeout(timer));

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [checking, target, publish, review, source]);

  return {
    history, setHistory, plan, result, checking,
    retry: () => setHistory([...history.slice(0, -1), { ...plan, review: undefined }]),
    skip: () => publish({ source, pending: [], feedback: '工程の見直しを省きました。' }),
  };
}
