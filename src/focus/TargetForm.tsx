import { useState } from 'react';
import { Check } from 'lucide-react';
import { dayLabel } from './dates';
import type { Task } from './types';

export function TargetForm({ task, day, value, save }: {
  task: Task; day: string; value: string; save: (text: string) => void;
}) {
  const [text, setText] = useState(value);
  return <form className="fk-target-form" data-dirty={text !== value} onSubmit={e => {
    e.preventDefault();
    if (text.trim() || value) save(text.trim());
  }}>
    <div>{dayLabel(day)}　{task.title}</div>
    <label>今日はどこまで進めたいですか？
      <textarea autoFocus rows={2} maxLength={240} placeholder="例　ログイン画面を2案描いて比較する"
        value={text} onChange={e => setText(e.target.value)}/>
    </label>
    <small>今日の区切りとして使います。タスク全体を完了する必要はありません。</small>
    <div className="fk-row">
      {value && <button className="fk-link" type="button" onClick={() => save('')}>到達点を外す</button>}
      <button className="fk-action" disabled={!text.trim() || text.trim() === value}><Check size={16}/>保存する</button>
    </div>
  </form>;
}
