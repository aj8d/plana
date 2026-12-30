import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Flag, MapPin, Plus, Trash2, X } from 'lucide-react';
import { planText, type Plan } from './plan';
import type { usePlanner } from './usePlanner';

export function Dialog({ title, close, children }: { title: string; close(): void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className="rm-dialog" ref={dialog} aria-labelledby="rm-title" onCancel={close}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div>
      <header><h2 id="rm-title">{title}</h2><button aria-label="閉じる" onClick={close}><X size={20}/></button></header>
      {children}
    </div>
  </dialog>;
}

export function ModeDialog({ planner, close }: { planner: ReturnType<typeof usePlanner>; close(): void }) {
  const { enabled, availability, progress, start, cancel, demo } = planner;
  const ready = availability === 'available';
  return <Dialog title="対話モード" close={() => { cancel(); close(); }}>
    <h3>デモモード { !enabled && '・使用中' }</h3>
    <p>AIを使わず、区切り文字や「今は〜中」などの言葉を手がかりに整理します。候補はサンプルです。</p>
    <h3>ブラウザ内蔵AI {enabled && '・使用中'}</h3>
    <p>対応する Chrome で Gemini Nano が工程を読み取り、現在地からゴールまでに抜けていそうな工程を提案します。入力はこの端末で処理します。</p>
    {!enabled && <p role="status">{progress !== null
      ? '準備中… ' + Math.round(progress * 100) + '%'
      : !availability ? '利用できるか確認しています…'
      : availability === 'unavailable' ? 'この環境では日本語の内蔵AIを利用できません。'
      : !ready ? '初回の準備にはモデルのダウンロードが必要です。' : 'この端末で利用できます。'}</p>}
    <footer>
      {enabled ? <button className="rm-primary" onClick={() => { demo(); close(); }}>デモモードに戻す</button>
        : progress !== null ? <button onClick={cancel}>準備を中止</button>
        : availability && availability !== 'unavailable' ?
          <button className="rm-primary" onClick={async () => { if (await start()) close(); }}>{ready ? '内蔵AIを使う' : 'ダウンロードして使う'}</button>
          : <button className="rm-primary" onClick={close}>デモモードで続ける</button>}
    </footer>
  </Dialog>;
}

export function EditDialog({ plan, index, close, save }: { plan: Plan; index: number; close(): void; save(plan: Plan): void }) {
  const [items, setItems] = useState(() => [plan.goal, ...plan.steps].map((text, id) => ({ id, text })));
  const [pin, setPin] = useState(items.find(row => row.text === plan.current)?.id);
  const next = useRef(items.length);
  const selected = useRef<HTMLInputElement>(null);
  useEffect(() => { selected.current?.select(); }, []);
  const names = items.map(row => row.text.trim());
  const invalid = names.some(s => !s) || new Set(names).size !== names.length;

  function move(index: number, offset: number) {
    const rows = [...items];
    const [item] = rows.splice(index, 1);
    rows.splice(index + offset, 0, item);
    setItems(rows);
  }

  return <Dialog title="ロードマップを編集" close={close}>
    <p>ゴールに近い順に上から並べます。ピンで現在地を選べます。</p>
    <form onSubmit={e => {
      e.preventDefault();
      if (invalid) return;
      const current = items.find(row => row.id === pin)?.text.trim() || null;
      const original = [plan.goal, ...plan.steps];
      if (current === plan.current && names.length === original.length && names.every((s, i) => s === original[i])) {
        close();
        return;
      }
      save({ goal: names[0], steps: names.slice(1), current, finished: false });
    }}>
      {items.map(({ id, text }, i) => <div className="rm-edit" key={id}>
        <button type="button" aria-label={text + 'を現在地にする'} aria-pressed={pin === id}
          onClick={() => setPin(pin === id ? undefined : id)}><MapPin size={17}/></button>
        <input ref={id === index ? selected : null} aria-label={i ? '工程' + i : 'ゴール'} value={text} required
          onChange={e => setItems(items.map(item => item.id === id ? { ...item, text: e.target.value } : item))}/>
        {i ? <>
          <button type="button" aria-label={text + 'を上へ'} disabled={i === 1} onClick={() => move(i, -1)}><ArrowUp size={16}/></button>
          <button type="button" aria-label={text + 'を下へ'} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16}/></button>
          <button type="button" aria-label={text + 'を削除'} onClick={() => setItems(items.filter(item => item.id !== id))}><Trash2 size={16}/></button>
        </> : <Flag size={18}/>}
      </div>)}
      <button type="button" className="rm-add" onClick={e => {
        const form = e.currentTarget.form!;
        setItems([...items, { id: next.current++, text: '' }]);
        requestAnimationFrame(() => form.querySelectorAll('input')[items.length]?.focus());
      }}><Plus size={16}/>工程を追加</button>
      {invalid && <p role="alert">空欄や同じ名前の項目があります。</p>}
      <footer><button type="button" onClick={close}>キャンセル</button>
        <button className="rm-primary" disabled={invalid}><Check size={17}/>変更を反映</button></footer>
    </form>
  </Dialog>;
}

export function downloadPlan(plan: Plan) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([planText(plan)], { type: 'text/plain;charset=utf-8' }));
  link.download = 'Plana-roadmap.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
