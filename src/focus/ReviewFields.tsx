import { fields, handoffLabels } from './handoff';
import type { Change, ReportContext } from './types';

// No additional prompt or mandatory form. Omitted details stay blank until
// the user chooses to add them, and reaching a target never checks off a task.
export function ReviewFields({ change, ctx, revise }: {
  change: Change; ctx: ReportContext; revise: (patch: Partial<Change>) => void;
}) {
  const goal = change.taskId && ctx.targets?.[change.taskId];
  const partial = change.kind === 'progress';
  const handoff = change.handoff ?? { result: partial ? change.title : '', paused: '', next: '' };
  const editable = partial || change.handoff;
  return <div className="fc-review">
    {partial && <label>作業
      <select aria-label="引継ぎ先の作業" value={change.taskId ?? ''}
        onChange={e => revise({ taskId: e.target.value || undefined, met: undefined })}>
        <option value="">報告履歴だけに残す</option>
        {ctx.tasks.filter(t => !t.doneOn).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
    </label>}
    {editable && fields.map(k => <label key={k}>{handoffLabels[k]}
      <input value={handoff[k]} placeholder="未記入" onChange={e => revise({ handoff: { ...handoff, [k]: e.target.value } })}/>
    </label>)}
    {goal && <div className="fc-verdict">
      <span>今日の到達点</span>{goal}
      <div role="group" aria-label="今日の到達点の振り返り">
        {[true, false].map(met => <button key={String(met)} type="button" aria-pressed={change.met === met}
          onClick={() => revise({ met: change.met === met ? undefined : met })}>
          {met ? '到達した' : '途中まで進んだ'}
        </button>)}
        <small>タスクの完了とは別に記録します。</small>
      </div>
    </div>}
  </div>;
}
