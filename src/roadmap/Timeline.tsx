import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { Flag, Lightbulb, MapPin, Plus } from 'lucide-react';
import type { Plan } from './plan';
import type { Review } from './review';

type TimelineProps = {
  plan: Plan;
  edit(index: number): void;
  disabled: boolean;
  review?: Review;
  onDecide(accept: boolean, keyboard: boolean): void;
};

export function Timeline({ plan, edit, disabled, review, onDecide }: TimelineProps) {
  const list = useRef<HTMLOListElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const positions = useRef(new Map<HTMLElement, number>());
  const proposal = review?.pending[0];

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const pin = el.querySelector<HTMLElement>('[data-current=true]');
    const target = el.querySelector<HTMLElement>('.rm-proposal') ?? pin;
    // Leave space for the sticky goal when centering a proposal in a long list.
    const goalHeight = el.firstElementChild?.clientHeight ?? 0;
    el.scrollTop = target
      ? target.offsetTop - goalHeight - Math.max(0, (el.clientHeight - goalHeight - target.offsetHeight) / 2)
      : el.scrollHeight;
    const next = new Map<HTMLElement, number>();
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const row of el.querySelectorAll('li')) {
      const top = row.offsetTop - el.scrollTop;
      const previous = positions.current.get(row);
      if (animate && previous !== undefined && previous !== top) {
        row.animate([{ transform: 'translateY(' + (previous - top) + 'px)' }, { transform: 'none' }],
          { duration: 300, easing: 'ease-out' });
      }
      next.set(row, top);
    }
    positions.current = next;
  }, [plan, proposal]);

  return <ol ref={list} className="rm-timeline" aria-label="ゴールから逆算した工程"
    data-scrolled={scrolled} onScroll={e => setScrolled(e.currentTarget.scrollTop > 38)}>
    {[plan.goal, ...plan.steps].map((text, index) => {
      const current = plan.current === text;
      return <Fragment key={text}>
        <li data-current={current}>
          <span className="rm-node">{!index ? <Flag size={21} fill="currentColor"/> :
            current ? <MapPin size={20}/> : <span/>}</span>
          <button disabled={disabled} onClick={() => edit(index)} aria-label={plan.finished ? undefined : text + 'を編集'}>
            {!index && <small>ゴール{scrolled && plan.steps.length > 0 && <span>全{plan.steps.length}工程 ↑</span>}</small>}
            <strong>{text}</strong>
            {current && <em><MapPin size={13}/>現在地</em>}
          </button>
        </li>
        {review && proposal?.gap === index && <li className="rm-proposal">
          <span className="rm-node"><Lightbulb size={19}/></span>
          <div className="rm-suggestion" role="group" aria-label={'工程の提案　' + proposal.title} aria-describedby="rm-reason">
            <div className="rm-suggestion-title">
              <b>{proposal.title}</b>
              <span>{review.source === 'nano' ? 'AIの提案' : '提案例'}</span>
            </div>
            <p id="rm-reason">{proposal.reason}</p>
            <div className="rm-actions">
              <button onClick={e => onDecide(true, e.detail === 0)}><Plus size={16}/>追加する</button>
              <button onClick={e => onDecide(false, e.detail === 0)}>見送る</button>
              {review.pending.length > 1 && <span>ほか{review.pending.length - 1}件</span>}
            </div>
          </div>
        </li>}
      </Fragment>;
    })}
    {!plan.current && <li className="rm-next">
      <span className="rm-node"><span/></span>
      <span>{plan.steps.length ? 'その前に必要なことは？' : 'ゴールの前に必要なことは？'}</span>
    </li>}
  </ol>;
}
