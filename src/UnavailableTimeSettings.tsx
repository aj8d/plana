import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, Clock3, Pencil, Plus, Trash2, X } from 'lucide-react';
import { DAY_OPTIONS, formatRuleDays, formatRuleTime, type UnavailableRule } from './unavailability';
import './unavailable-time-settings.css';

interface UnavailableTimeSettingsProps {
  open: boolean;
  rules: UnavailableRule[];
  onChange: (rules: UnavailableRule[]) => void;
  onClose: () => void;
}

interface RuleDraft {
  label: string;
  days: number[];
  startHour: number;
  endHour: number;
}

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 0];
const initialDraft = (): RuleDraft => ({ label: '', days: [...EVERY_DAY], startHour: 22, endHour: 7 });
const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const sameDays = (days: number[], preset: number[]) => days.length === preset.length && preset.every((day) => days.includes(day));

export default function UnavailableTimeSettings({ open, rules, onChange, onClose }: UnavailableTimeSettingsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const composing = useRef(false);
  const [draft, setDraft] = useState<RuleDraft>(initialDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDraft(initialDraft()); setEditingId(null); setError(''); setMessage('');
      if (!element.open) element.showModal();
      nameInput.current?.focus();
    } else if (element.open) {
      element.close();
      if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => () => {
    if (dialog.current?.open) dialog.current.close();
    if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
  }, []);

  function changeDraft(patch: Partial<RuleDraft>) {
    setDraft((previous) => ({ ...previous, ...patch })); setError(''); setMessage('');
  }

  function resetEditor() {
    setDraft(initialDraft()); setEditingId(null); setError('');
    nameInput.current?.focus({ preventScroll: true });
  }

  function editRule(rule: UnavailableRule) {
    setDraft({ label: rule.label, days: [...rule.days], startHour: rule.startHour, endHour: rule.endHour });
    setEditingId(rule.id); setError(''); setMessage('');
    nameInput.current?.focus({ preventScroll: true });
    nameInput.current?.scrollIntoView({ block: 'nearest' });
  }

  function submitRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing.current) return;
    const label = draft.label.trim();
    if (!label) { setError('名前を入力してください。'); nameInput.current?.focus(); return; }
    if (label.length > 80) { setError('名前は80文字以内で入力してください。'); nameInput.current?.focus(); return; }
    if (!draft.days.length) { setError('繰り返す曜日を1つ以上選んでください。'); return; }
    if (draft.startHour === draft.endHour) { setError('開始時刻と終了時刻を変えてください。'); return; }
    const existing = rules.find((rule) => rule.id === editingId);
    const rule: UnavailableRule = {
      id: existing?.id ?? crypto.randomUUID(), label,
      days: EVERY_DAY.filter((day) => draft.days.includes(day)),
      startHour: draft.startHour, endHour: draft.endHour, enabled: existing?.enabled ?? true,
    };
    onChange(existing ? rules.map((item) => item.id === existing.id ? rule : item) : [...rules, rule]);
    resetEditor(); setMessage(`「${label}」を${existing ? '変更' : '追加'}しました。`);
  }

  function removeRule(rule: UnavailableRule) {
    onChange(rules.filter((item) => item.id !== rule.id));
    if (editingId === rule.id) resetEditor();
    else nameInput.current?.focus({ preventScroll: true });
    setMessage(`「${rule.label}」を削除しました。`);
  }

  const overnight = draft.startHour > draft.endHour;
  const allDay = draft.startHour === 0 && draft.endHour === 24;

  return <dialog ref={dialog} className="unavailable-settings" aria-labelledby={`${id}-heading`} aria-describedby={`${id}-intro`}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClose={() => { if (open) onClose(); }}>
    <header className="unavailable-settings-heading">
      <Clock3 className="unavailable-settings-symbol" size={19} strokeWidth={1.7} aria-hidden="true" />
      <h2 id={`${id}-heading`}>使えない時間</h2>
      <button type="button" className="unavailable-settings-close" aria-label="閉じる" title="閉じる" onClick={onClose}><X size={19} aria-hidden="true" /></button>
    </header>
    <p id={`${id}-intro`} className="unavailable-settings-intro">睡眠や家事など、作業を入れない時間を登録します。</p>

    <form className="unavailable-settings-form" onSubmit={submitRule} noValidate
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}>
      <h3>{editingId ? '時間を編集' : '時間を追加'}</h3>
      <label className="unavailable-settings-field" htmlFor={`${id}-name`}><span>名前</span>
        <input ref={nameInput} id={`${id}-name`} value={draft.label} onChange={(event) => changeDraft({ label: event.target.value })}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
          maxLength={80} placeholder="例：睡眠、家事" autoComplete="off" />
      </label>

      <fieldset className="unavailable-settings-days">
        <legend>繰り返す曜日</legend>
        <div className="unavailable-settings-presets">
          {([{ label: '毎日', days: EVERY_DAY }, { label: '平日（月〜金）', days: WEEKDAYS }, { label: '土日', days: WEEKEND }]).map((preset) =>
            <button type="button" key={preset.label} aria-pressed={sameDays(draft.days, preset.days)} onClick={() => changeDraft({ days: [...preset.days] })}>{preset.label}</button>)}
        </div>
        <div className="unavailable-settings-weekdays">{DAY_OPTIONS.map((day) =>
          <label key={day.value}><input type="checkbox" aria-label={`${day.label}曜日`} checked={draft.days.includes(day.value)}
            onChange={(event) => changeDraft({ days: event.target.checked ? [...draft.days, day.value] : draft.days.filter((value) => value !== day.value) })} /><span><Check size={11} strokeWidth={3} aria-hidden="true" />{day.label}</span></label>)}
        </div>
      </fieldset>

      <div className="unavailable-settings-hours">
        <label className="unavailable-settings-field" htmlFor={`${id}-start`}><span>開始時刻</span>
          <select id={`${id}-start`} value={draft.startHour} onChange={(event) => changeDraft({ startHour: Number(event.target.value) })}>
            {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
          </select>
        </label>
        <span className="unavailable-settings-until" aria-hidden="true">〜</span>
        <label className="unavailable-settings-field" htmlFor={`${id}-end`}><span>終了時刻</span>
          <select id={`${id}-end`} value={draft.endHour} onChange={(event) => changeDraft({ endHour: Number(event.target.value) })}>
            {Array.from({ length: 24 }, (_, index) => index + 1).map((hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
          </select>
        </label>
      </div>
      <p className="unavailable-settings-time-help">{overnight ? '終了は翌日です。曜日は、開始する日を選びます。' : allDay ? '選んだ曜日は、終日使えない時間になります。' : '開始時刻から終了時刻まで、作業を入れない時間にします。'}</p>
      {error && <p className="unavailable-settings-error" role="alert">{error}</p>}
      <div className="unavailable-settings-form-actions">
        {editingId && <button type="button" className="unavailable-settings-cancel" onClick={() => { resetEditor(); setMessage('編集を取り消しました。'); }}>キャンセル</button>}
        <button type="submit" className="unavailable-settings-submit">{!editingId && <Plus size={13} aria-hidden="true" />}{editingId ? '変更する' : '追加する'}</button>
      </div>
    </form>

    <section className="unavailable-settings-saved" aria-labelledby={`${id}-saved-heading`}>
      <h3 id={`${id}-saved-heading`}>登録した時間<span>{rules.length}</span></h3>
      {rules.length ? <ul>{rules.map((rule) => <li key={rule.id} className={`${rule.enabled ? '' : 'disabled'}${editingId === rule.id ? ' editing' : ''}`}>
        <label className="unavailable-settings-entry">
          <input type="checkbox" className="unavailable-settings-enabled" checked={rule.enabled} aria-label={`${rule.label}を有効にする`}
            onChange={(event) => { onChange(rules.map((item) => item.id === rule.id ? { ...item, enabled: event.target.checked } : item)); setMessage(`「${rule.label}」を${event.target.checked ? '有効' : '無効'}にしました。`); }} />
          <span className="unavailable-settings-rule"><strong>{rule.label}</strong><span>{formatRuleDays(rule.days)}<span aria-hidden="true"> · </span>{formatRuleTime(rule)}{!rule.enabled && <span className="unavailable-settings-off">無効</span>}</span></span>
        </label>
        <div className="unavailable-settings-rule-actions">
          <button type="button" aria-label={`${rule.label}を編集`} title="編集" onClick={() => editRule(rule)}><Pencil size={14} aria-hidden="true" /></button>
          <button type="button" aria-label={`${rule.label}を削除`} title="削除" onClick={() => removeRule(rule)}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      </li>)}</ul> : <p className="unavailable-settings-empty">まだ登録されていません。</p>}
    </section>
    <div className="unavailable-settings-status" role="status" aria-live="polite">{message}</div>
    <footer className="unavailable-settings-footer">平日（月〜金）の設定は祝日にも適用されます。</footer>
  </dialog>;
}
