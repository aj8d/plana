import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { nanoAvailability } from '../roadmap/nano';
import { prepareNano } from './nanoSession';

type State = Awaited<ReturnType<typeof nanoAvailability>> | 'checking' | 'preparing' | 'failed';

export function NanoSetup({ children, onReturn, checking }: {
  children?: ReactNode; onReturn?: (ready: boolean) => void; checking?: ReactNode;
}) {
  const [state, setState] = useState<State>('checking');
  const [fraction, setFraction] = useState<number>();
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    if (state !== 'checking' && state !== 'downloading') return;
    let active = true;
    let timer: number;
    // Another tab may already be downloading. Wait for Chrome rather than
    // persisting a flag that would be stale if the model were ever evicted.
    async function check() {
      const status = await nanoAvailability();
      if (!active) return;
      setState(status);
      if (state === 'downloading' && status === 'downloading') timer = window.setTimeout(check, 2500);
    }
    void check();
    return () => { active = false; window.clearTimeout(timer); };
  }, [state]);

  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => {
    if (state === 'available') onReturn?.(true);
  }, [state, onReturn]);

  async function prepare() {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setFraction(undefined);
    setState('preparing');
    try {
      await prepareNano(controller.signal, n => {
        if (running.current === controller) setFraction(Math.min(1, Math.max(0, n)));
      });
      if (!controller.signal.aborted) setState('available');
    } catch {
      if (!controller.signal.aborted) setState('failed');
    } finally {
      if (running.current === controller) running.current = null;
    }
  }

  function cancel() {
    running.current?.abort();
    running.current = null;
    setState('checking');
  }

  if (state === 'available') return <>{children}</>;
  if (state === 'checking' && checking) return <>{checking}</>;
  const waiting = state === 'preparing';
  const unsupported = state === 'unavailable';
  return <main className="fk-shell fk-setup">
    <section className="fk-sheet" aria-labelledby="fk-setup-title">
      <div className="fk-brand">Plana</div>
      <h1 id="fk-setup-title">{state === 'checking' ? '準備状況を確認中…'
        : unsupported ? 'この環境では開始できません'
        : state === 'failed' ? '準備が完了しませんでした'
        : waiting || state === 'downloading' ? '作業環境を準備しています' : onReturn ? 'Gemini Nano の再準備' : '初回の準備'}</h1>
      {state !== 'checking' && <>
        {onReturn && <p>入力は残っています。準備ができると入力画面に戻ります。</p>}
        <p>作業メモをこの端末で整理するため、Chrome の Gemini Nano が必要です。</p>
        {unsupported ? <>
          <p role="alert">日本語の処理を利用できません。Chrome のプロフィールがあるドライブの空き容量と、端末の対応状況を確認してください。</p>
          <p>導入には22GB以上の空きが必要です。10GBを下回ると、Chrome がモデルを削除することがあります。</p>
          <a href="https://developer.chrome.com/docs/ai/prompt-api?hl=ja" target="_blank" rel="noreferrer">Chrome の利用条件を見る</a>
          <button className="fk-action" onClick={() => setState('checking')}><RefreshCw size={17}/>もう一度確認する</button>
        </> : waiting ? <>
          <progress max={1} value={fraction} aria-label="ダウンロードの進み具合"/>
          <p role="status">{fraction === 1 ? 'ダウンロード完了。起動しています…' :
            fraction === undefined ? 'ダウンロードを準備中…' : 'ダウンロード中　' + Math.round(fraction * 100) + '%'}</p>
          <button className="fk-link" onClick={cancel}>中止する</button>
        </> : <>
          {state === 'failed' ? <p role="alert">接続と空き容量を確認して、もう一度お試しください。</p>
            : state === 'downloading' ? <p role="status">Chrome でダウンロード中です。</p>
            : <p>数GBのダウンロードに時間がかかることがあります。</p>}
          <button className="fk-action" onClick={prepare}><Download size={17}/>
            {state === 'failed' ? 'もう一度試す' : state === 'downloading' ? '進み具合を確認する' : 'ダウンロードして始める'}
          </button>
        </>}
        {onReturn && !waiting && <button className="fk-link" onClick={() => onReturn(false)}>入力に戻る</button>}
      </>}
    </section>
  </main>;
}
