import { reportBadge, reportLabel } from './reportCount.js';
import { $, all, items } from './layout.js';
import { dateValue, localToday } from './dates.js';
import { changeDay, data as saved, entry, stash, todoAddPersonal, todoDayRows } from './tasks.js';
import { openEditor } from './editor.js';
import { boardPlan } from './boardPlan.js';
import { liftAssignment } from './dayOrder.js';
import { clock, schedule } from './timePlan.ts';
import { editFixed, editTime } from './timeEditor.js';

export { editFixed, editTime };

function todoOpenDay(key, button) {
  const t = entry(key);
  if (t && !t.bin) openEditor(t, button);
}
(() => {
  const day = $('.day'),
    sources = $('.sources'),
    track = $('.periods'),
    memo = $('.memo-shell');
  const zone = $('.map-zone'),
    wires = $('.drawn'),
    draft = $('.draft'),
    dialog = $('#day-editor');
  const left = $('.source-scroll'),
    right = $('.slot-scroll');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const work = Object.create(null);
  let memos = [];
  const skies = ['rise', 'blue', 'moon', 'dusk', 'leaf'];
  // The same board can edit either a private proposal or the actual day's plan.
  const { journal } = saved;
  let data = saved, groups = data.groups;
  const planner = boardPlan(showBoard);
  const fixed = document.createElement('button');
  fixed.id = 'day-fixed';
  fixed.setAttribute('aria-label', '固定予定');
  fixed.setAttribute('aria-haspopup', 'dialog');
  fixed.innerHTML = '@CalendarClock[16]@<span></span>';
  fixed.onclick = () => editFixed(fixed);
  memo.after(fixed);
  function refreshTimes() {
    const events = [...(data.fixed || [])].sort((a, b) => a.start - b.start);
    const lines = events.map(e => clock(e.start) + '–' + clock(e.end) + ' ' + e.title);
    fixed.title = lines.join('\n') || '固定予定を追加';
    fixed.querySelector('span').textContent = lines[0] || '';
    fixed.setAttribute('aria-description', fixed.title);
    if (lines.length > 1) fixed.dataset.extra = '+' + (lines.length - 1);
    else delete fixed.dataset.extra;

    const plan = new Map(schedule(data).map(row => [row.task.key, row]));
    for (const button of track.querySelectorAll('.assigned-time')) {
      const row = plan.get(button.closest('.assigned').dataset.task);
      button.hidden = !row || row.slot.id !== button.closest('.period').dataset.slot;
      if (button.hidden) continue;
      const { start, minutes, task } = row;
      const label = start == null ? '未定' : clock(start);
      button.textContent = label + ' ' + minutes + '分';
      button.title = start == null ? '時刻を調整' : label + ' – ' + clock(start + minutes);
      button.setAttribute('aria-label', task.title + 'の時間を編集');
      button.setAttribute('aria-description', button.textContent);
    }
  }
  // Only the first placement owns a start constraint. A later copy can move
  // freely without changing the time the user set for the earlier one.
  function changeSlots(update, movedKey, origin) {
    const previous = groups.map(g => [g, { ...g, ids: [...g.ids] }]);
    const timing = data.timing;
    const entries = journal.entries[journal.day];
    update();
    for (const [key, item] of Object.entries(timing || {})) {
      if (item.start == null) continue;
      const first = previous.find(([, slot]) => slot.ids.includes(key))?.[0];
      if (first !== assigned(key)[0] || (movedKey === key && first === origin)) {
        if (data.timing === timing) data.timing = { ...timing };
        data.timing[key] = { ...item };
        delete data.timing[key].start;
      }
    }
    if (data !== saved || stash()) {
      planner.changed();
      return true;
    }
    groups.splice(0, groups.length, ...previous.map(([g, saved]) => Object.assign(g, saved)));
    data.timing = timing;
    journal.entries[journal.day] = entries;
    const warning = $('#save-status');
    warning.textContent = '保存できなかったため、変更を戻しました。';
    warning.hidden = false;
    setTimeout(() => warning.hidden = true, 3500);
    return false;
  }
  let serial = 3,
    page = 0,
    drag = null,
    suppressSlotClick = false,
    picked = null,
    peek = null;
  const slot = (id) => groups.find((g) => g.id === id);
  const assigned = (id) => groups.filter((g) => g.ids.includes(id));
  // Keep the original position for tasks that may be restored or reopened.
  const visibleIds = (g) => g.ids.filter((id) => work[id]);
  const src = (id) => sources.querySelector('.source[data-task="' + CSS.escape(id) + '"]');
  const dst = (id) => track.querySelector('[data-slot="' + id + '"]');
  const clockText = (g) => (g.start ? g.start + ' – ' + g.end : '');
  const notify = (s) => {
    $('#link-result').textContent = s;
  };
  function displayDay() {
    const date = dateValue(journal.day);
    $('.day-date b').textContent = date.getUTCMonth() + 1 + '月' + date.getUTCDate() + '日';
    $('.day-date span').textContent = '日月火水木金土'[date.getUTCDay()] + '曜日';
  }
  function checkDay() {
    const date = localToday();
    if (!changeDay(saved, date)) return false;
    dialog.close();
    planner.leave();
    stash();
    displayDay();
    showBoard(saved);
    window.dispatchEvent(new Event('day-changed'));
    return true;
  }
  window.calendarDays = () => {
    checkDay();
    return structuredClone(journal.entries);
  };
  function anim(el, frames, duration = 450, easing = 'ease-out', delay = 0) {
    if (reduced.matches || !el) return;
    return el.animate(frames, { duration, easing, delay, fill: 'backwards' });
  }
  function sky(type) {
    const spark = '<path d="M38 3q.6 5.4 5 6-4.4 1-5 5.6Q37 10 33 9q4.3-.7 5-6" fill="#ffcd69"/>';
    const cloud =
      '<path d="M12 39C1 39 1 26 11 25C12 13 28 12 32 24C46 21 47 39 36 39Z" fill="#71a4cb" opacity=".22" transform="translate(0 1.5)"/><path d="M12 39C1 39 1 26 11 25C12 13 28 12 32 24C46 21 47 39 36 39Z" fill="url(#whitecloud)"/>';
    let art = {
      rise: '<path d="M24 3v4m0 34v4M3 24h4m34 0h4M9 9l3 3m24 24 3 3M9 39l3-3m24-24 3-3" stroke="#eca544" stroke-width="3.3" stroke-linecap="round"/><circle cx="24" cy="24" r="13.8" fill="url(#sunshine)"/><path d="M16 21q1.5-5 7-6" stroke="#fff7bf" stroke-linecap="round" stroke-width="2.6" fill="none"/>',
      blue: '<circle cx="30" cy="18" r="12" fill="url(#sunshine)"/>' + cloud,
      moon:
        '<path d="M32 4C13 3 4 19 10 32c7 16 30 13 34-2C25 35 17 13 32 4" fill="url(#night)"/><path d="M12 24q0-10 8-14" fill="none" stroke="#cdc4ff" stroke-width="2.5" stroke-linecap="round"/>' +
        spark +
        '<circle cx="31" cy="22" r="2.3" fill="#ae92de"/><circle cx="6" cy="12" r="2" fill="#9885c9"/>',
      dusk: '<circle cx="24" cy="25" r="15" fill="url(#sunset)"/><path d="M4 30h40M10 36h27M17 42h12" fill="none" stroke="#e0917a" stroke-width="3" stroke-linecap="round"/>',
      leaf:
        '<path d="M7 32Q4 12 40 6q5 36-26 31" fill="#80c6a7"/><path d="M6 42L33 16M15 33l1-12M22 26h10" stroke="#468b77" stroke-width="2.4" stroke-linecap="round"/>' +
        spark,
    };
    return '<svg class="sky-icon" aria-hidden="true" viewBox="0 0 48 48">' + art[type] + '</svg>';
  }
  day.insertAdjacentHTML(
    'afterbegin',
    '<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs>' +
      Object.entries({
        whitecloud: ['#fff', '#afdbf4'],
        bookblue: ['#8eb0e5', '#4F6D9F'],
        sunshine: ['#ffe58b', '#f6a02c'],
        night: ['#b3a4ff', '#7463be'],
        sunset: ['#ffc579', '#ec7864'],
      })
        .map(
          ([key, [c, d]]) =>
            '<linearGradient id="' +
            key +
            '" x2=".4" y2="1"><stop stop-color="' +
            c +
            '"/><stop offset="1" stop-color="' +
            d +
            '"/></linearGradient>',
        )
        .join('') +
      '</defs></svg>',
  );
  function focus(el) {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function bounce(el) {
    anim(
      el,
      [
        { transform: 'scale(.97,.95)' },
        { transform: 'scale(1.014,1.03)', offset: 0.35 },
        { transform: 'scale(1.006,.99)', offset: 0.68 },
        { transform: 'none' },
      ],
      420,
    );
  }
  function dot(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function curve(a, b, rect) {
    const x = a.x - rect.left,
      y = a.y - rect.top,
      u = b.x - rect.left,
      v = b.y - rect.top;
    const step = (u - x) * 0.52;
    return 'M' + x + ' ' + y + ' C' + (x + step) + ' ' + y + ', ' + (u - step) + ' ' + v + ', ' + u + ' ' + v;
  }
  function redraw() {
    if (day.hidden) return;
    const r = zone.getBoundingClientRect();
    const a = Object.create(null),
      b = Object.create(null),
      lbox = left.getBoundingClientRect(),
      rbox = right.getBoundingClientRect();
    for (const e of wires.children) {
      const { from, to } = e.dataset;
      const p = (a[from] ??= dot(src(from).querySelector('.from-dot')));
      const q = (b[to] ??= dot(dst(to).querySelector('.to-dot')));
      e.setAttribute('d', curve(p, q, r));
      e.classList.toggle('off', p.y < lbox.top || p.y > lbox.bottom || q.y < rbox.top || q.y > rbox.bottom);
    }
  }
  function draw(newTask, newSlot) {
    const paths = [];
    for (const g of groups) {
      const shade = getComputedStyle(dst(g.id)).getPropertyValue('--c');
      for (const id of visibleIds(g)) {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('class', 'wire');
        p.dataset.from = id;
        p.dataset.to = g.id;
        p.style.setProperty('--c', shade);
        paths.push(p);
      }
    }
    wires.replaceChildren(...paths);
    redraw();
    accent();
    if (newTask) {
      const wire = paths.find((e) => e.dataset.from === newTask && e.dataset.to === newSlot);
      const len = wire.getTotalLength() + 1;
      anim(
        wire,
        [
          { strokeDasharray: len + ' ' + len, strokeDashoffset: len },
          { strokeDasharray: len + ' ' + len, strokeDashoffset: 0 },
        ],
        340,
      );
    }
  }
  const ro = new ResizeObserver(redraw);
  [zone, left, right, sources, track].forEach((el) => ro.observe(el));
  left.onscroll = right.onscroll = redraw;

  function accent() {
    const mark = drag?.active ? { task: drag.id, slot: drag.over } : picked || peek;
    const t = mark?.task,
      s = mark?.slot;
    for (const e of wires.children) {
      const { from, to } = e.dataset;
      const lit = !!mark && (!t || from === t) && (!s || to === s);
      e.classList.toggle('lit', lit);
      e.classList.toggle('faint', !!mark && !lit);
    }
    for (const el of sources.querySelectorAll('.source')) {
      const id = el.dataset.task;
      el.classList.toggle('related', t ? id === t : !!s && !!slot(s)?.ids.includes(id));
      el.classList.toggle('chosen', picked?.task === id);
      el.setAttribute('aria-pressed', String(picked?.task === id));
    }
    for (const el of track.querySelectorAll('.period')) {
      const id = el.dataset.slot,
        g = slot(id);
      el.classList.toggle('related', s ? s === id : !!t && g.ids.includes(t));
      el.classList.toggle('chosen', picked?.slot === id);
      el.classList.toggle('ready', !!drag?.active && drag.over === id && drag.origin !== g);
      const target = el.querySelector('.slot-target');
      target.setAttribute('aria-pressed', String(picked?.slot === id));
      for (const row of el.querySelectorAll('.assigned'))
        row.classList.toggle('related', !!t && row.dataset.task === t && (!s || s === id));
    }
  }
  function aim(selection) {
    picked = selection;
    day.classList.toggle('has-selection', !!picked);
    accent();
  }
  function preview(el) {
    const task =
        el.closest('[data-task]')?.dataset.task ??
        el.closest('.source-line')?.querySelector('.source').dataset.task,
      slot = el.closest('.period')?.dataset.slot;
    peek = task || slot ? { task, slot } : null;
    accent();
  }
  zone.addEventListener('pointerover', (e) => {
    if (!drag?.active) preview(e.target);
  });
  zone.addEventListener('pointerleave', () => {
    peek = null;
    accent();
  });
  zone.addEventListener('focusin', (e) => {
    if (e.target.matches(':focus-visible')) preview(e.target);
  });
  zone.addEventListener('focusout', (e) => {
    if (!zone.contains(e.relatedTarget)) {
      peek = null;
      accent();
    }
  });
  day.addEventListener('click', (e) => {
    if (!e.composedPath().some((el) => el.matches?.('button,.period,dialog,.memo-shell'))) aim(null);
  });
  function refresh() {
    refreshTimes();
    for (const el of sources.querySelectorAll('.source')) {
      const id = el.dataset.task,
        gs = assigned(id);
      el.classList.toggle('linked', gs.length > 0);
      if (gs.length === 1)
        el.style.setProperty('--c', getComputedStyle(dst(gs[0].id)).getPropertyValue('--c'));
      else el.style.removeProperty('--c');
      el.setAttribute(
        'aria-label',
        work[id][0] + '、' + work[id][1] + '、' + (gs.map((g) => g.name).join('、') || '時間帯未定'),
      );
    }
    peek = null;
    drawNote();
    aim(picked);
  }
  function showBoard(plan) {
    drop(null, true);
    picked = peek = null;
    data = plan;
    groups = data.groups;
    const preview = data !== saved;
    day.classList.toggle('board-preview', preview);
    fixed.disabled = $('.add-work').disabled = preview;
    track.replaceChildren();
    emptySlot();
    syncTasks();
    if (!preview || reduced.matches) return;
    Array.from(track.children).forEach((el, i) =>
      anim(el, [{ opacity: 0, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], 230, 'ease-out', i * 60));
    Array.from(wires.children).forEach((wire, i) => {
      const len = wire.getTotalLength() + 1;
      anim(wire, [{ strokeDashoffset: len, strokeDasharray: len }, { strokeDashoffset: 0, strokeDasharray: len }],
        330, 'ease-out', 80 + i * 45);
    });
  }
  function syncTasks() {
    const rows = todoDayRows(data).filter((r) => !r.done && !r.trashed);
    const active = new Set(rows.map((r) => r.key));
    const memoId = memos[page]?.id;
    memos = rows.filter((r) => r.note).map((r) => ({ id: r.key, note: r.note, date: r.reportDay }));
    page = Math.max(
      0,
      memos.findIndex((m) => m.id === memoId),
    );
    const changes = new Set();
    if (picked?.task && !active.has(picked.task)) picked = null;
    for (const id of Object.keys(work)) {
      if (active.has(id)) continue;
      if (drag?.id === id) drop(null, true);
      const line = src(id).parentElement;
      const lostFocus = line.contains(document.activeElement);
      line.remove();
      if (lostFocus) focus($('.add-work'));
      delete work[id];
      changes.add(id);
    }
    rows.forEach(({ key: id, title, project, pi, color, reportCount }, index) => {
      const prior = work[id];
      if (prior && prior[0] === title && prior[1] === project && prior[2] === color && prior[4] === reportCount) return;
      const icon = pi < 0 ? '@Notebook[16]@' : '@ListTodo[16]@';
      if (!work[id]) addSource(id, index);
      work[id] = [title, project, color, icon, reportCount];
      const b = src(id);
      b.style.setProperty('--task-color', color);
      b.querySelector('.task-icon').innerHTML = icon;
      b.querySelector('.source-text').innerHTML =
        '<b>' + esc(title) + '</b>' + reportBadge(reportCount) + '<small>' + esc(project) + '</small>';
      if (reportCount) b.setAttribute('aria-description', reportLabel(reportCount));
      else b.removeAttribute('aria-description');
      b.title = title;
      b.nextElementSibling.setAttribute('aria-label', title + 'を編集');
      changes.add(id);
    });
    for (const g of groups) {
      if (!dst(g.id)) makeSlot(g);
      else if (day.hidden || g.ids.some((id) => changes.has(id))) paint(g);
    }
    refresh();
    draw();
  }
  function addSource(id, index) {
    const line = document.createElement('div');
    line.className = 'source-line';
    const b = document.createElement('button');
    b.className = 'source';
    b.dataset.task = id;
    b.innerHTML =
      '<span class="task-icon"></span><span class="source-text"></span><i class="from-dot" aria-hidden="true"></i>';
    const edit = document.createElement('button');
    edit.className = 'source-edit';
    edit.title = 'タスクを編集 (F2)';
    edit.setAttribute('aria-haspopup', 'dialog');
    edit.innerHTML = '@Pencil[14]@';
    edit.onclick = () => { if (data === saved) todoOpenDay(id, edit); };
    b.onkeydown = (e) => {
      if (e.key === 'F2' && data === saved) {
        e.preventDefault();
        todoOpenDay(id, b);
      }
    };
    b.onclick = (e) => {
      if (b.swallow && e.detail) return;
      pickSource(id);
    };
    b.onpointerdown = (e) => startDrag(e, b);
    line.append(b, edit);
    sources.insertBefore(line, sources.children[index] || null);
  }
  function pickSource(id) {
    if (picked?.slot) connect(id, slot(picked.slot));
    else aim(picked?.task === id ? null : { task: id });
  }
  function startDrag(e, b, origin) {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    if (!origin) b.swallow = false;
    drag = {
      b, origin, id: b.dataset.task, ptr: e.pointerId, active: false,
      x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY,
    };
    b.setPointerCapture(e.pointerId);
  }
  track.onpointerdown = (e) => {
    if (e.isPrimary && e.button === 0) suppressSlotClick = false;
    const row = e.target.closest('.assigned');
    if (!row || e.target.closest('button')) return;
    startDrag(e, row, slot(row.closest('.period').dataset.slot));
  };
  function makeSlot(g) {
    const el = document.createElement('section');
    el.className = 'period';
    el.dataset.slot = g.id;
    el.dataset.sky = g.sky;
    el.style.setProperty('--delay', -groups.indexOf(g) * 1.3 + 's');
    el.innerHTML =
      '<i class="to-dot" aria-hidden="true"></i><div class="slot-top"><button class="slot-target">' +
      sky(g.sky) +
      '<b></b><time></time></button><button class="adjust" title="時間帯を編集">@Pencil[14]@</button></div><div class="assigned-list"></div>';
    el.querySelector('.adjust').onclick = () => editSlot(g);
    el.onclick = (e) => {
      // After Escape the click may land on the list instead of the dragged row.
      if ((suppressSlotClick && e.detail) || e.target.closest('.adjust,.slot-controls,.assigned-time')) return;
      if (picked?.task) connect(picked.task, g);
      else aim(picked?.slot === g.id ? null : { slot: g.id });
    };
    track.append(el);
    paint(g);
    return el;
  }
  function paint(g) {
    const el = dst(g.id),
      list = el.querySelector('.assigned-list');
    const name = el.querySelector('.slot-target');
    el.setAttribute('aria-label', g.name);
    name.querySelector('b').textContent = g.name;
    name.querySelector('time').textContent = clockText(g);
    el.querySelector('.adjust').setAttribute('aria-label', g.name + 'を編集');
    const ids = visibleIds(g);
    el.classList.toggle('empty', !ids.length);
    list.innerHTML =
      ids
        .map((id, i) => {
          const [title, , color, icon] = work[id],
            safe = esc(title);
          const order =
            ids.length < 2
              ? ''
              : '<button class="reorder" data-shift="-1" ' +
                (i ? '' : 'disabled') +
                ' title="上へ" aria-label="' +
                safe +
                'を上へ">@ChevronUp[13]@</button><button class="reorder" data-shift="1" ' +
                (i < ids.length - 1 ? '' : 'disabled') +
                ' title="下へ" aria-label="' +
                safe +
                'を下へ">@ChevronDown[13]@</button>';
          return (
            '<div class="assigned" data-task="' +
            esc(id) +
            '" style="--task-color:' +
            color +
            '">' +
            icon +
            '<span class="entry-name">' +
            safe +
            '</span><button class="assigned-time" aria-haspopup="dialog" hidden></button><div class="slot-controls">' +
            order +
            '<button class="unlink" title="' +
            esc(g.name) +
            'から外す" aria-label="' +
            safe +
            'を' +
            esc(g.name) +
            'から外す">@X[14]@</button></div></div>'
          );
        })
        .join('') || '<div class="slot-empty">' + '@Plus[13]@' + '</div>';
    for (const b of list.querySelectorAll('button')) {
      const id = b.closest('.assigned').dataset.task;
      if (b.matches('.assigned-time')) {
        b.onclick = () => editTime(id, b, data, () => {
          planner.changed();
          refreshTimes();
        });
        continue;
      }
      b.onclick = () => {
        const index = g.ids.indexOf(id),
          shift = Number(b.dataset.shift);
        if (!changeSlots(() => {
          if (shift) {
            const target = g.ids.indexOf(ids[ids.indexOf(id) + shift]);
            [g.ids[index], g.ids[target]] = [g.ids[target], g.ids[index]];
          } else g.ids.splice(index, 1);
        }, id, g)) return;
        paint(g);
        refresh();
        draw();
        if (!shift) {
          notify('「' + g.name + '」から外しました');
          focus(name);
        } else {
          const row = el.querySelector('.assigned[data-task="' + id + '"]');
          focus(
            row.querySelector('[data-shift="' + shift + '"]:enabled') ||
              row.querySelector('.reorder:enabled'),
          );
          anim(row, [{ transform: 'translateY(' + -shift * 30 + 'px)' }, { transform: 'none' }], 220);
        }
      };
    }
  }
  function connect(id, g) {
    if (!g) return;
    const el = dst(g.id);
    if (g.ids.includes(id)) {
      notify('「' + g.name + '」にはすでに入っています');
      bounce(el.querySelector('.assigned[data-task="' + id + '"]'));
      return;
    }
    if (!changeSlots(() => g.ids.push(id))) return;
    paint(g);
    refresh();
    draw(id, g.id);
    const row = el.querySelector('.assigned[data-task="' + id + '"]');
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    redraw();
    anim(
      row,
      [
        { transform: 'translateX(-10px)', opacity: 0 },
        { transform: 'translateX(2px)', opacity: 1, offset: 0.72 },
        { transform: 'none' },
      ],
      320,
    );
    bounce(el.querySelector('.sky-icon'));
    anim(
      el.querySelector('.to-dot'),
      [{ boxShadow: '0 0 0 0 var(--c)' }, { boxShadow: '0 0 0 12px transparent' }],
      500,
    );
    notify(work[id][0] + 'を' + g.name + 'に追加しました。');
  }
  function destination(d, x, y) {
    const period = document.elementFromPoint(x, y)?.closest('.period');
    if (!period) return null;
    const group = slot(period.dataset.slot);
    if (d.origin && group !== d.origin && group.ids.includes(d.id)) return null;
    return period;
  }
  function placeAssignment(d, period, e) {
    const to = d.lift.preview(e?.clientX ?? d.x, e?.clientY ?? d.y, period);
    const box = d.lift.floating.getBoundingClientRect();
    d.lift.clear();
    const target = period && slot(period.dataset.slot);
    const source = d.origin;
    const ordered = visibleIds(source);
    const from = ordered.indexOf(d.id);
    if (target && from !== -1 && (source !== target || from !== to)) {
      if (!changeSlots(() => {
        if (source === target) {
          ordered.splice(from, 1);
          ordered.splice(to, 0, d.id);
          // Leave hidden completed or trashed tasks in their original positions.
          let i = 0;
          source.ids = source.ids.map((id) => work[id] ? ordered[i++] : id);
        } else {
          source.ids.splice(source.ids.indexOf(d.id), 1);
          const before = visibleIds(target)[to];
          target.ids.splice(before ? target.ids.indexOf(before) : target.ids.length, 0, d.id);
        }
      }, d.id, source)) {
        peek = null;
        accent();
        return;
      }
      if (source !== target) paint(source);
      paint(target);
      refresh();
      draw();
      notify(work[d.id][0] + 'を' + target.name + 'の' + (to + 1) + '番目に移動しました。');
    }
    peek = null;
    accent();
    const row = dst((target || source).id)?.querySelector('.assigned[data-task="' + d.id + '"]');
    if (!row) return;
    const end = row.getBoundingClientRect();
    anim(row, [
      { transform: 'translate(' + (box.left - end.left) + 'px,' + (box.top - end.top) + 'px)' },
      { transform: 'none' },
    ], 195, 'cubic-bezier(.2,.8,.25,1.12)');
  }
  function dragTo() {
    const d = drag;
    if (!d?.active) return;
    const r = zone.getBoundingClientRect(),
      list = right.getBoundingClientRect();
    const node = destination(d, d.x, d.y);
    const at = node?.dataset.slot;
    if (d.over !== at) {
      d.over = at;
      accent();
    }
    if (d.lift) d.lift.preview(d.x, d.y, node);
    else {
      const q = node ? dot(node.querySelector('.to-dot')) : { x: d.x, y: d.y };
      draft.setAttribute('d', curve(dot(d.b.querySelector('.from-dot')), q, r));
      draft.style.setProperty('--c', node ? getComputedStyle(node).getPropertyValue('--c') : 'var(--sky)');
    }
    if (d.x > list.left - 40 && d.x <= list.right) {
      if (d.y < list.top + 28) right.scrollTop -= 8;
      else if (d.y > list.bottom - 28) right.scrollTop += 8;
    }
    d.frame = requestAnimationFrame(dragTo);
  }
  window.addEventListener('pointermove', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.ptr) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.active && Math.hypot(d.x - d.x0, d.y - d.y0) > 5) {
      d.active = true;
      if (d.origin) {
        suppressSlotClick = true;
        d.lift = liftAssignment(d.b, d.x0, d.y0);
      } else d.b.swallow = true;
      day.classList.add('dragging');
      aim(null);
      dragTo();
    }
  });
  function drop(e, cancel) {
    const d = drag;
    if (!d || (e && e.pointerId !== d.ptr)) return;
    drag = null;
    cancelAnimationFrame(d.frame);
    if (!d.active) return;
    if (d.b.hasPointerCapture(d.ptr)) d.b.releasePointerCapture(d.ptr);
    draft.removeAttribute('d');
    day.classList.remove('dragging');
    const over = cancel ? null : destination(d, e.clientX, e.clientY);
    if (d.lift) return placeAssignment(d, over, e);
    if (over) connect(d.id, slot(over.dataset.slot));
    else {
      peek = null;
      accent();
    }
  }
  window.addEventListener('pointerup', (e) => drop(e, false));
  window.addEventListener('pointercancel', (e) => drop(e, true));
  window.addEventListener('blur', () => drop(null, true));
  window.addEventListener('keydown', (e) => {
    if (day.hidden || dialog.open || e.target.closest('dialog')) return;
    if (e.key === 'Escape') {
      if (!drag && !memoPages.hidden) {
        setMemo(false);
        memoButton.focus();
        return;
      }
      if (!drag && !picked) return planner.escape();
      peek = null;
      const back = picked?.task
        ? src(picked.task)
        : picked?.slot
          ? dst(picked.slot)?.querySelector('.slot-target')
          : null;
      drop(null, true);
      aim(null);
      if (back) focus(back);
      return;
    }
    const current = e.target.closest('.source,.slot-target');
    if (!current) return;
    const isLeft = current.matches('.source');
    const buttons = all(isLeft ? '.sources .source' : '.period .slot-target');
    const index = buttons.indexOf(current);
    const target = {
      ArrowDown: buttons[index + 1],
      ArrowUp: buttons[index - 1],
      ArrowRight: isLeft ? $('.slot-target') : null,
      ArrowLeft: !isLeft ? (picked?.task ? src(picked.task) : $('.source')) : null,
    }[e.key];
    if (target) {
      e.preventDefault();
      focus(target);
    }
  });
  function editor(title, contents, button, submit, remove) {
    if (dialog.open) return;
    dialog.innerHTML =
      '<form><div class="dialog-top"><h3 id="editor-title">' +
      title +
      '</h3><button type="button" class="close-edit" aria-label="閉じる">@X[16]@</button></div>' +
      contents +
      '<div class="editor-actions">' +
      (remove
        ? '<button class="remove-period" type="button" aria-label="時間帯を削除">@Trash2[15]@</button>'
        : '') +
      '<button class="primary-btn save-slot" type="submit">' +
      button +
      '</button></div></form>';
    const form = dialog.querySelector('form');
    form.querySelector('.close-edit').onclick = () => dialog.close();
    if (remove)
      form.querySelector('.remove-period').onclick = () => {
        dialog.close();
        remove();
      };
    form.oninput = () => {
      for (const f of form.querySelectorAll('input')) f.setCustomValidity('');
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const { label } = form.elements;
      if (!label.value.trim()) label.setCustomValidity('名前を入力してください。');
      if (form.reportValidity()) submit(form);
    };
    dialog.showModal();
    form.elements.label.focus();
    form.elements.label.select();
    anim(
      form,
      [
        { opacity: 0.4, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      170,
    );
  }
  dialog.onclick = (e) => {
    const r = dialog.getBoundingClientRect();
    if (
      e.target === dialog &&
      (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)
    )
      dialog.close();
  };
  function emptySlot() {
    if (!groups.length) {
      track.innerHTML = '<button class="blank-add" aria-label="時間帯を追加">@Plus[16]@</button>';
      track.firstElementChild.onclick = () => editSlot();
    }
  }
  function editSlot(g = null) {
    const content =
      '<label><input aria-label="時間帯の名前" name="label" value="' +
      esc(g?.name || '') +
      '" maxlength="22" autocomplete="off" required></label>' +
      '<div class="clock-inputs"><label>開始<input type="time" name="start" value="' +
      (g?.start || '') +
      '"></label><label>終了<input type="time" name="end" value="' +
      (g?.end || '') +
      '"></label></div>';
    editor(
      '時間帯',
      content,
      data !== saved ? '案に反映' : g ? '保存' : '追加',
      (form) => {
        const { label, start, end } = form.elements;
        const name = label.value.trim();
        if (groups.some((other) => other !== g && other.name === name))
          label.setCustomValidity('この名前の時間帯はすでにあります。');
        if (!start.value !== !end.value)
          (start.value ? end : start).setCustomValidity('開始と終了を両方入れるか、両方空欄にしてください。');
        else if (start.value && end.value <= start.value)
          end.setCustomValidity('開始より後の時刻を選んでください。');
        if (!form.reportValidity()) return;
        const values = { name, start: start.value, end: end.value };
        dialog.close();
        if (g) {
          if (!changeSlots(() => Object.assign(g, values))) return;
          paint(g);
          focus(dst(g.id).querySelector('.adjust'));
        } else {
          while (slot('new' + ++serial)) {}
          const next = { id: 'new' + serial, sky: skies[groups.length % skies.length], ids: [], ...values };
          if (!changeSlots(() => groups.push(next))) return;
          track.querySelector('.blank-add')?.remove();
          const el = makeSlot(next);
          focus(el.querySelector('.slot-target'));
          anim(
            el.querySelector('.slot-top'),
            [
              { transform: 'scale(.91,.72)', opacity: 0.25 },
              { transform: 'scale(1.01,1.06)', opacity: 1, offset: 0.6 },
              { transform: 'none' },
            ],
            360,
          );
        }
        refresh();
        draw();
      },
      g
        ? () => {
            if (!changeSlots(() => groups.splice(groups.indexOf(g), 1))) return;
            if (picked?.slot === g.id) picked = null;
            dst(g.id).remove();
            emptySlot();
            refresh();
            draw();
            notify('「' + g.name + '」を削除しました。予定は左に残ります。');
            focus($('#slot-add'));
          }
        : null,
    );
  }
  $('#slot-add').onclick = () => editSlot();
  $('.add-work').onclick = () =>
    editor(
      '予定',
      '<label><input aria-label="予定の名前" name="label" autocomplete="off" maxlength="50" required></label>',
      '追加',
      (form) => {
        const { label } = form.elements,
          name = label.value.trim();
        const other = Object.keys(work).find((k) => work[k][0] === name);
        dialog.close();
        if (other) {
          aim({ task: other });
          focus(src(other));
          notify('左の候補に同じ予定があります');
          return;
        }
        const id = todoAddPersonal(name);
        picked = { task: id };
        syncTasks();
        focus(src(id));
        bounce(src(id).querySelector('.task-icon'));
        redraw();
      },
    );
  function drawNote() {
    memo.hidden = !memos.length;
    if (!memos.length) {
      setMemo(false);
      return;
    }
    const { id, note } = memos[page];
    const date = dateValue(memos[page].date);
    $('.memo-source').textContent = date.getUTCMonth() + 1 + '月' + date.getUTCDate() + '日　' + work[id][1];
    $('.note-page p').textContent = note.replace('。', '。\n');
    $('#memo-task').innerHTML = '<span>' + esc(work[id][0]) + '</span>' + '@ArrowUpRight[12]@';
    $('#memo-task').title =
      assigned(id)
        .map((g) => g.name)
        .join('・') || '時間帯を選ぶ';
    $('#page-no').textContent = page + 1 + ' / ' + memos.length;
    $('.note-footer>div').hidden = memos.length === 1;
  }
  $('#memo-task').onclick = () => {
    const id = memos[page].id;
    setMemo(false);
    aim({ task: id });
    focus(src(id));
  };
  for (const [button, shift] of [
    ['#prev-memo', -1],
    ['#next-memo', 1],
  ]) {
    $(button).onclick = () => {
      page = (page + shift + memos.length) % memos.length;
      drawNote();
      anim(
        $('.note-page'),
        [
          { opacity: 0.3, transform: 'translateX(' + shift * 10 + 'px)' },
          { opacity: 1, transform: 'none' },
        ],
        230,
      );
    };
  }
  const memoButton = $('#memo-toggle'),
    memoPages = $('#memo-pages');
  function setMemo(open) {
    if (open === !memoPages.hidden) return;
    memoButton.setAttribute('aria-expanded', String(open));
    memoPages.hidden = !open;
    memoPages.getAnimations().forEach((a) => a.cancel());
    if (open)
      anim(
        memoPages,
        [
          { opacity: 0, transform: 'translateY(-5px) scale(.96,.90)' },
          { opacity: 1, transform: 'translateY(1px) scale(1.004,1.01)', offset: 0.7 },
          { opacity: 1, transform: 'none' },
        ],
        220,
      );
  }
  memoButton.onclick = () => setMemo(memoPages.hidden);
  $('#close-memo').onclick = () => {
    setMemo(false);
    memoButton.focus();
  };
  for (const event of ['pointerdown', 'focusin']) {
    document.addEventListener(event, (e) => {
      if (!memoPages.hidden && !memo.contains(e.target)) setMemo(false);
    });
  }
  emptySlot();
  syncTasks();
  if (!checkDay()) displayDay();
  window.addEventListener('focus', checkDay);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDay();
  });
  day.addEventListener('pointerdown', checkDay, true);
  day.addEventListener('keydown', checkDay, true);
  function waitForMidnight() {
    const now = new Date(),
      next = new Date(now);
    next.setHours(24, 0, 0, 0);
    setTimeout(
      () => {
        checkDay();
        waitForMidnight();
      },
      next - now + 50,
    );
  }
  waitForMidnight();
  window.addEventListener('todo-updated', () => {
    planner.changed();
    syncTasks();
  });
  items.forEach((b, i) =>
    b.addEventListener('click', () => {
      day.hidden = i !== 1;
      if (i === 0 || i === 1) checkDay();
      if (day.hidden) {
        planner.leave();
        setMemo(false);
        drop(null, true);
        aim(null);
      } else {
        peek = null;
        redraw();
        accent();
      }
    }),
  );
})();
