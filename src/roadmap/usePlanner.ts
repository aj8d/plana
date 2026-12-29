import { useCallback, useEffect, useRef, useState } from 'react';
import { nanoAvailability, createNano, type Nano } from './nano';
import { demoReview, demoSuggestions, demoTurn } from './demo';
import { groundTurn } from './grounding';
import type { Context, ReviewContext, Turn } from './types';

type Availability = Awaited<ReturnType<typeof nanoAvailability>>;

export function usePlanner() {
  const [availability, setAvailability] = useState<Availability>();
  const [enabled, setEnabled] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const nano = useRef<Nano | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    void nanoAvailability().then(setAvailability);
    return () => {
      request.current?.abort();
      nano.current?.destroy();
    };
  }, []);

  function cancel() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setProgress(null);
  }

  function demo() {
    cancel();
    nano.current?.destroy();
    nano.current = null;
    setEnabled(false);
    setNotice('');
  }

  async function start() {
    const controller = new AbortController();
    request.current = controller;
    setProgress(0);
    setNotice('');
    try {
      const session = await createNano(controller.signal, amount => {
        if (!controller.signal.aborted) setProgress(amount);
      });
      if (controller.signal.aborted) {
        session.destroy();
        return false;
      }
      nano.current = session;
      setEnabled(true);
      setAvailability('available');
    } catch {
      if (!controller.signal.aborted) setNotice('内蔵AIを起動できませんでした。デモモードで続けられます。');
    } finally {
      if (controller === request.current) {
        setProgress(null);
        request.current = null;
      }
    }
    return !controller.signal.aborted;
  }

  // Never replay a failed message automatically. Keep it for review and resubmission.
  async function run<T>(local: () => T, ai: (model: Nano, signal: AbortSignal) => Promise<T>) {
    setNotice('');
    if (!nano.current) return local();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const fail = () => {
      if (request.current !== controller) return;
      demo();
      setNotice('内蔵AIが応答できなかったため、デモに切り替えました。もう一度お試しください。');
    };
    const timeout = window.setTimeout(fail, 45000);
    try {
      const result = await ai(nano.current, controller.signal);
      if (!controller.signal.aborted) return result;
    } catch {
      fail();
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        setBusy(false);
        request.current = null;
      }
    }
  }

  // A failed review must never silently substitute demo proposals.
  const review = useCallback(async (ctx: ReviewContext, signal: AbortSignal) => {
    if (!enabled) return demoReview(ctx);
    if (!nano.current) throw new Error('内蔵AIが停止しました。');
    return nano.current.review(ctx, signal);
  }, [enabled]);

  return {
    review,
    enabled, availability, progress, busy, notice, setNotice, start, demo, cancel,
    turn: (ctx: Context, text: string) =>
      run<Turn>(() => demoTurn(ctx, text), (model, signal) => model.turn(ctx, text, signal).then(turn => groundTurn(ctx, text, turn))),
    suggest: (ctx: Context) =>
      run(() => demoSuggestions(ctx), (model, signal) => model.suggest(ctx, signal)),
  };
}
