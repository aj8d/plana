import { useRef, useState } from 'react';
import './task-title.css';

type Props = {
  title: string;
  onChange: (title: string) => void;
  onEnter: () => void;
};

export default function TaskTitle({ title, onChange, onEnter }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const original = useRef(title);
  const composing = useRef(false);

  function edit(value: string) {
    const singleLine = value.replace(/[\r\n]+/g, ' ');
    setDraft(singleLine);
    const nextTitle = singleLine.trim() || original.current;
    if (nextTitle !== title) onChange(nextTitle);
  }

  return <h2 className="mvp-task-title" aria-label={title} data-text={draft ?? title}>
    <textarea rows={1} maxLength={160} aria-label="作業名" value={draft ?? title}
      onFocus={() => { original.current = title; }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={(event) => {
        if (composing.current) edit(event.currentTarget.value);
        composing.current = false;
      }}
      onChange={(event) => {
        if (composing.current) setDraft(event.target.value);
        else edit(event.target.value);
      }}
      onBlur={(event) => {
        if (composing.current) edit(event.currentTarget.value);
        composing.current = false;
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === 'Enter') onEnter();
        else if (event.key === 'Escape') {
          event.preventDefault();
          if (original.current !== title) onChange(original.current);
          event.currentTarget.blur();
        }
      }} />
  </h2>;
}
