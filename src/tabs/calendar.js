import { $, all, detail, items, overview } from './layout.js';
import { dateValue, deadlineLabel, localToday, plusDays, shortDate, weekdayIndex } from './dates.js';
import {
  data,
  entry,
  html,
  makeTask,
  materialize,
  notifyDay,
  projects,
  rootTask,
  states,
  taskReports,
  tones,
} from './tasks.js';
import { dueCalendar, jumpCalendar, positionCalendar, weekdays } from './range.js';
import { openEditor } from './editor.js';
import {
  byId,
  calendarScope,
  clamp,
  dot,
  loadProject,
  mode,
  pathFor,
  position,
  project,
  revealNode,
  selected,
  shade,
  tone,
} from './graph.js';

// The timeline and the day inspector use the same selected local date.
const calendar = (() => {
  const scrub = $('#scrub'),
    timeline = $('.timeline'),
    forks = $('#forks'),
    axis = $('#axis'),
    plot = $('#plot'),
    pan = $('#cal-day');
  const composer = $('#cal-compose'),
    name = $('#cal-title'),
    parent = $('#cal-parent');
  const windowDays = Number(scrub.max) + 1;
  const offset = (first, date) => Math.round((dateValue(date) - dateValue(first)) / 86400000);
  const label = (d) => Number(d.slice(5, 7)) + '月' + Number(d.slice(-2)) + '日';
  const weekday = (d) => weekdays[weekdayIndex(dateValue(d))];
  const dateAt = (n) => plusDays(first, n);
  const live = () => mode === 1 && !overview.hidden;
  let today = localToday(),
    first = plusDays(today, -20),
    day = today,
    hot = null,
    rows = [],
    events = [],
    blocks = [],
    trees = [],
    completed;
  const actual = (e) => !e.plan;
  const hasDay = (e, d) => e.start <= d && e.end >= d;
  const doneBy = (n) => (day >= today ? !!n.done : completed.has(n.key) && completed.get(n.key) <= day);
  function remember(key, d) {
    if (!completed.has(key) || d < completed.get(key)) completed.set(key, d);
  }
  function badge(row) {
    return '<span class="mark window-mark" aria-hidden="true">' + row.icon + '</span>';
  }
  function collect() {
    const every = calendarScope === -1;
    trees = projects.map((p, i) => materialize(i));
    const maps = trees.map((tree) => new Map(tree.nodes.map((n) => [n.key, n])));
    const aggregate = [
      { title: '全体', icon: '@Layers[16]@' },
      ...projects.map((p, i) => ({ title: p.name, node: trees[i].root, icon: '@Flag[16]@' })),
      { title: 'その他', icon: '@Coffee[16]@' },
    ];
    rows = (
      every
        ? aggregate
        : trees[calendarScope].lanes.map((node) => ({
            node,
            title: node.depth ? node.title : '目標',
            icon: node.depth ? '@Layers[16]@' : '@Flag[16]@',
          }))
    ).map((row, lane) => ({ ...row, lane, events: [] }));
    events = [];
    completed = new Map();
    const dates = window.calendarDays(),
      seen = new Map();
    function add(t, start, end, plan, opts = {}) {
      const pi = t.pi;
      if (!every && pi !== calendarScope) return;
      const node = maps[pi]?.get(t.key);
      const lane = every ? (pi < 0 ? projects.length + 1 : pi + 1) : node?.lane || 0;
      const color = node?.color ?? t.color ?? (pi < 0 ? entry(t.key)?.color : undefined);
      const e = { key: t.key, pi, title: t.title, color, lane, start, end, plan, ...opts };
      if (start === end) {
        const id = JSON.stringify([t.key, start, plan]);
        if (seen.has(id)) return seen.get(id);
        seen.set(id, e);
      }
      events.push(e);
      const row = rows[lane];
      row.events.push(e);
      if (!row.start || start < row.start) row.start = start;
      if (!row.end || end > row.end) row.end = end;
      return e;
    }
    // Use saved titles for past days, even if the live task has since changed.
    for (const [d, tasks] of Object.entries(dates)) {
      for (const t of tasks) {
        if (t.planned) add(t, d, d, true, { slot: t.slot });
        if (t.done) {
          add(t, d, d, false, { done: true });
          remember(t.key, d);
        }
      }
    }
    for (const t of data.tasks) {
      if (t.bin) continue;
      if (t.due) add(t, t.startDate || t.due, t.due, true, { period: true });
      if (t.plannedOn) add(t, t.plannedOn, t.plannedOn, true);
      if (t.done && t.doneOn) {
        add(t, t.doneOn, t.doneOn, false, { done: true });
        remember(t.key, t.doneOn);
      }
      // Share one calendar result per task and day, even after several reports and completion.
      for (const report of taskReports(t)) {
        const result = add(t, report.day, report.day, false, { title: report.title || t.title });
        if (!result) continue;
        (result.reports ??= []).push(report);
        result.note = result.reports[0].text;
      }
    }
    events.sort((a, b) => a.end.localeCompare(b.end));
  }
  function renderAxis() {
    const last = dateAt(windowDays - 1);
    $('#period').textContent = label(first) + ' — ' + label(last);
    $('#cal-jump').title =
      first.slice(0, 4) + '年' + label(first) + ' — ' + last.slice(0, 4) + '年' + label(last);
    axis.innerHTML = Array.from({ length: windowDays }, (_, i) => {
      const d = dateAt(i),
        x = ((i + 0.5) * 100) / windowDays;
      const title = d.slice(0, 4) + '年' + label(d) + '（' + weekday(d) + '）';
      const txt = d.endsWith('-01') || i === 0 ? shortDate(d) : Number(d.slice(-2));
      return (
        (i % 4 ? '' : '<i class="tick" style="left:' + x + '%"></i>') +
        '<button type="button" title="' +
        title +
        '" aria-label="' +
        title +
        '" data-day="' +
        d +
        '"' +
        (today === d ? ' aria-current="date"' : '') +
        '>' +
        txt +
        '</button>'
      );
    }).join('');
  }
  function shine(lane) {
    all('#forks [data-lane],.time-block').forEach((b) =>
      b.classList.toggle('dim', lane != null && Number(b.dataset.lane) !== lane),
    );
    all('.lane').forEach((b, i) => b.classList.toggle('current-lane', lane === i));
  }
  function layout() {
    blocks = [];
    const last = dateAt(windowDays - 1);
    // Only overlapping items get extra vertical space.
    for (const row of rows) {
      const tracks = [],
        single = new Map();
      row.line = 0;
      const visible = row.events
        .filter((e) => e.end >= first && e.start <= last)
        .sort((a, b) => Number(a.plan) - Number(b.plan) || a.start.localeCompare(b.start));
      for (const e of visible) {
        const key = e.start + e.plan;
        if (e.start === e.end && single.has(key)) {
          single.get(key).push(e);
          continue;
        }
        let track = tracks.findIndex((end) => end < e.start);
        if (track < 0) track = tracks.length;
        tracks[track] = e.end;
        const group = [e];
        if (e.start === e.end) single.set(key, group);
        blocks.push({
          e,
          track,
          group,
          left: Math.max(0, offset(first, e.start)),
          right: Math.min(windowDays, offset(first, e.end) + 1),
        });
      }
      row.count = tracks.length;
      row.line = tracks.length ? (tracks.length - 1) * 15 : 0;
    }
    $('#lanes').style.gridTemplateRows = rows
      .map((r) => 'max(var(--row), ' + (r.count * 30 + 9) + 'px)')
      .join(' ');
    $('#lanes').innerHTML = rows
      .map(
        (r) =>
          '<button class="lane" data-lane="' +
          r.lane +
          '" aria-pressed="' +
          (r.lane === hot) +
          '" title="' +
          html(r.node?.title || r.title) +
          '" style="' +
          tone(r) +
          '">' +
          badge(r) +
          '<span class="lane-text"><span class="nowrap">' +
          html(r.title) +
          '</span><small></small></span></button>',
      )
      .join('');
    $('#blocks').innerHTML = blocks
      .map(({ e, group, left, right }) => {
        const short = right - left === 1;
        const title =
          (e.plan ? '予定　' : '実績　') +
          group.map((g) => g.title).join('、') +
          '　' +
          shortDate(e.start) +
          (e.end === e.start ? '' : ' – ' + shortDate(e.end));
        return (
          '<button class="time-block' +
          (e.plan ? ' planned' : '') +
          (short ? ' single' : '') +
          '" data-lane="' +
          e.lane +
          '" style="' +
          tone(group.length > 1 ? rows[e.lane] : e) +
          ';left:' +
          (left * 100) / windowDays +
          '%;width:' +
          ((right - left) * 100) / windowDays +
          '%" title="' +
          html(title) +
          '" aria-label="' +
          html(title) +
          '" ' +
          (group.length > 1 ? 'aria-controls="cal-day"' : 'aria-haspopup="dialog"') +
          '><span>' +
          (group.length > 1
            ? group.length
            : short
              ? e.plan
                ? '@CalendarDays[14]@'
                : e.done
                  ? '@Check[14]@'
                  : '@NotebookPen[13]@'
              : html(e.title)) +
          '</span></button>'
        );
      })
      .join('');
    all('.time-block').forEach((b, i) => {
      const { e, group } = blocks[i];
      b.onclick = () => {
        if (!hasDay(e, day)) move(clamp(offset(first, e.end), 0, windowDays - 1));
        if (group.length > 1) {
          expand(true);
          shine(hot);
        } else showEvent(e, b);
      };
    });
    all('.lane').forEach(
      (b, i) =>
        (b.onclick = () => {
          hot = hot === i ? null : i;
          all('.lane').forEach((v, j) => v.setAttribute('aria-pressed', String(j === hot)));
          shine(hot);
        }),
    );
    all('.lane,.time-block').forEach((b) => {
      b.onfocus = b.onmouseenter = () => shine(Number(b.dataset.lane));
      b.onblur = b.onmouseleave = () => shine(hot);
    });
    $('.progress').innerHTML = rows
      .slice(1)
      .filter((r) => r.node)
      .map(
        (r) =>
          '<div style="' +
          tone(r) +
          '"><div class="progress-title">' +
          badge(r) +
          '<span class="nowrap">' +
          html(calendarScope === -1 ? r.title : r.node.title) +
          '</span><span></span></div><span class="meter"><span></span></span></div>',
      )
      .join('');
    resize();
  }
  function resize() {
    if (!live() || !rows.length) return;
    const w = forks.clientWidth,
      h = forks.clientHeight;
    if (!w) return;
    const top = forks.getBoundingClientRect().top;
    const ys = all('.lane').map((b) => {
      const rect = b.getBoundingClientRect();
      return rect.top + rect.height / 2 - top;
    });
    const m = ys[0] + rows[0].line;
    let path = '';
    function line(d, row, extra = '') {
      const p = '<path d="' + d + '" data-lane="' + row.lane + '" ';
      path +=
        p +
        'class="ghost"/>' +
        p +
        'class="' +
        extra +
        '" clip-path="url(#elapsed)" style="' +
        tone(row) +
        '"/>';
    }
    line('M0 ' + m + 'H' + w, rows[0], 'wait');
    all('.await-lane').forEach((el) => el.remove());
    for (const row of rows.slice(1)) {
      const n = row.node,
        c = ys[row.lane] + row.line;
      if (!row.events.length) {
        if (n?.after && !n.after.done && n.state === 'idle') {
          const note = document.createElement('span');
          note.className = 'await-lane nowrap';
          note.style.top = c + 'px';
          note.style.maxWidth = 'calc(100% - 18px)';
          note.textContent = n.after.title + 'の完了後に開始';
          $('#blocks').append(note);
        }
        continue;
      }
      // Span the actual dated items in this lane. Only a completed phase joins
      // the goal again; planned work alone keeps a dashed line.
      const left = (w * offset(first, row.start)) / windowDays,
        right = (w * (offset(first, row.end) + 1)) / windowDays;
      if (left >= w || right <= 0) continue;
      const bend = Math.min(45, w * 0.048);
      const branch = `M${left - bend} ${m} C${left - 8} ${m} ${left - bend + 8} ${c} ${left} ${c} H${right}`;
      const end = n?.done
        ? ` C${right + bend - 8} ${c} ${right + 8} ${m} ${right + bend} ${m}`
        : '';
      line(branch + end, row, row.events.some(actual) ? '' : 'wait');
    }
    forks.innerHTML =
      '<defs><clipPath id="elapsed"><rect id="cutoff" x="0" y="0" height="' +
      h +
      '" width="' +
      (w * (Number(scrub.value) + 0.5)) / windowDays +
      '"/></clipPath></defs>' +
      path;
    all('.time-block').forEach((b, i) => {
      const { e, track } = blocks[i],
        count = rows[e.lane].count;
      b.style.top = ys[e.lane] + rows[e.lane].line - track * 30 + 'px';
      b.style.height = (count > 1 ? 25 : 31) + 'px';
    });
    shine(hot);
    if (dueCalendar.open) positionCalendar();
  }
  function showEvent(e, b) {
    const task = entry(e.key);
    if (e.plan && task && !task.bin) {
      openEditor(task, b);
      return;
    }
    detail.className = 'snapshot';
    detail.style.setProperty('--tone', shade(e));
    const reports = e.reports?.filter((r) => r.day === day) || [];
    const content = reports.length
      ? reports
          .map(
            (r) =>
              '<dt>' +
              label(day) +
              (r.time ? '　' + html(r.time) : '') +
              '　作業報告</dt><dd>' +
              html(r.text) +
              '</dd>',
          )
          .join('')
      : '<dt>' +
        (e.plan ? '予定' : '作業記録') +
        '　' +
        label(e.start) +
        (e.start !== e.end ? ' – ' + label(e.end) : '') +
        '</dt><dd>' +
        html(e.note || e.slot || (e.done ? '完了' : '予定')) +
        '</dd>';
    detail.innerHTML =
      '<div class="detail-head">' +
      badge(rows[e.lane]) +
      '<h2 id="detail-title">' +
      html(e.title) +
      '</h2><button aria-label="閉じる" class="close">@X[15]@</button></div>' +
      '<dl class="window-content">' +
      content +
      '</dl>' +
      (task && !task.bin ? '<button class="open-report-detail">タスク詳細@ChevronRight[14]@</button>' : '') +
      (task && !task.bin && task.pi >= 0
        ? '<button class="switch">ノードで見る@ArrowRight[14]@</button>'
        : '');
    detail.querySelector('.close').onclick = () => detail.close();
    const open = detail.querySelector('.open-report-detail');
    if (open)
      open.onclick = () => {
        detail.close();
        openEditor(task, b);
      };
    const link = detail.querySelector('.switch');
    if (link)
      link.onclick = () => {
        detail.close();
        items[2].click();
        if (project !== projects[task.pi]) loadProject(task.pi);
        revealNode(byId(task.id));
        pathFor(selected, true);
      };
    detail.showModal();
    position(b);
  }
  function renderDay() {
    const current = events.filter((e) => hasDay(e, day));
    const plans = Array.from(
      new Map(
        current
          .filter((e) => e.plan)
          .sort((a, b) => Number(!!a.slot) - Number(!!b.slot))
          .map((e) => [e.key, e]),
      ).values(),
    );
    const work = current.filter(actual);
    const previous = events.filter((e) => actual(e) && e.end <= day);
    const last = previous.at(-1);
    const line = $('.logline');
    $('#log-count').textContent = '作業記録 ' + previous.filter((e) => e.end >= first).length + '件';
    $('#cal-date-label').textContent = label(day) + '（' + weekday(day) + '）';
    if (pan.hidden) {
      line.style.setProperty('--tone', last ? shade(last) : tones[0]);
      line.innerHTML =
        (last
          ? badge(rows[last.lane]) +
            '<b class="nowrap">' +
            shortDate(last.end) +
            '　' +
            html(last.title) +
            '</b><span class="nowrap">' +
            html(last.note || '完了') +
            '</span>'
          : '<span>作業記録なし</span>') +
        '<span class="day-count">' +
        shortDate(day) +
        '　予定 ' +
        plans.length +
        '　実績 ' +
        work.length +
        '@ChevronDown[13]@</span>';
      return;
    }
    function list(title, entries) {
      return (
        '<div><h3>' +
        title +
        '</h3>' +
        (entries.length
          ? entries
              .map((e) => {
                const state = e.plan
                  ? e.slot || (e.period ? deadlineLabel({ startDate: e.start, due: e.end }, true) : '')
                  : e.done
                    ? '完了'
                    : '作業記録';
                return (
                  '<button class="cal-entry" data-event="' +
                  events.indexOf(e) +
                  '" style="' +
                  tone(e) +
                  '" aria-haspopup="dialog">' +
                  '<i class="key-mark' +
                  (e.plan ? ' pale' : '') +
                  '"></i><span class="nowrap">' +
                  html(e.title) +
                  '</span><small>' +
                  html(state) +
                  '</small></button>'
                );
              })
              .join('')
          : '<span class="empty-list">なし</span>') +
        '</div>'
      );
    }
    $('.cal-lists').innerHTML = list('予定', plans) + list('実績', work);
    all('.cal-entry').forEach((b) => (b.onclick = () => showEvent(events[Number(b.dataset.event)], b)));
  }
  function expand(show) {
    pan.hidden = !show;
    $('.logline').hidden = show;
    $('#date').setAttribute('aria-expanded', String(show));
    if (!show) composer.hidden = true;
    renderDay();
    resize();
  }
  function renderProgress() {
    const existed = (n) => !n.createdOn || n.createdOn <= day;
    const leaves = trees
      .filter((_, i) => calendarScope < 0 || i === calendarScope)
      .flatMap((t) => t.nodes.filter((n) => n.depth && existed(n) && !n.children.some(existed)));
    const records = events.filter((e) => actual(e) && e.start <= day);
    const started = new Set(records.map((e) => e.key));
    const startedProjects = new Set(records.map((e) => e.pi));
    function active(n) {
      return !doneBy(n) && (started.has(n.key) || (n.active && day >= today));
    }
    $('.summary').innerHTML =
      '<span>' +
      dot('active') +
      '進行中 <b>' +
      leaves.filter(active).length +
      '</b></span><span>' +
      dot('done') +
      '完了 <b>' +
      leaves.filter(doneBy).length +
      ' / ' +
      leaves.length +
      '</b></span>';
    all('.lane small').forEach((el, i) => {
      const row = rows[i],
        n = row.node;
      if (!n) return;
      const inProgress =
        (day >= today && n.state === 'active') ||
        (n.depth ? row.events.some((e) => actual(e) && e.start <= day) : startedProjects.has(n.pi));
      el.textContent = states[doneBy(n) ? 'done' : inProgress ? 'active' : 'idle'];
    });
    rows
      .slice(1)
      .filter((r) => r.node)
      .forEach(({ node }, i) => {
        const el = $('.progress').children[i],
          sum = (nodes) => nodes.reduce((s, n) => s + n.weight, 0);
        const children = node.children.filter(existed),
          total = sum(children);
        const value = (total ? (100 * sum(children.filter(doneBy))) / total : 0).toFixed(1) + '%';
        el.querySelector('.progress-title span:last-child').textContent = value;
        el.querySelector('.meter span').style.width = value;
      });
  }
  function move(t, force = false) {
    scrub.value = t;
    const at = Number(scrub.value),
      cursor = (at + 0.5) / windowDays;
    scrub.style.setProperty('--elapsed', (at * 100) / (windowDays - 1) + '%');
    $('#cursor').style.left = cursor * 100 + '%';
    $('#cutoff')?.setAttribute('width', forks.clientWidth * cursor);
    all('.time-block').forEach((b, i) => {
      const { left, right, e } = blocks[i];
      if (e.plan) return;
      const part = clamp((at + 1 - left) / (right - left), 0, 1);
      b.style.setProperty('--fill', part * 100 + '%');
      b.classList.toggle('faded', part === 0);
    });
    const selected = dateAt(Math.round(at));
    if (!force && day === selected) return;
    day = selected;
    $('#date').innerHTML = label(day) + '（' + weekday(day) + '）@ChevronDown[12]@';
    scrub.setAttribute('aria-valuetext', label(day) + ' ' + weekday(day) + '曜日');
    all('#axis button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.day === day)));
    renderProgress();
    renderDay();
  }
  function refresh() {
    if (!live()) return;
    collect();
    renderAxis();
    layout();
    move(offset(first, day), true);
  }
  function shift(d, place) {
    day = d;
    const i = offset(first, d);
    if (place != null || i < 0 || i >= windowDays) {
      first = plusDays(d, -(place ?? Math.floor(windowDays / 2)));
      refresh();
    } else move(i, true);
  }
  function step(n) {
    const i = offset(first, day) + n;
    shift(plusDays(day, n), i < 0 ? windowDays - 1 : i >= windowDays ? 0 : undefined);
  }
  scrub.oninput = () => move(Number(scrub.value));
  scrub.onchange = () => move(Math.round(Number(scrub.value)));
  scrub.onkeydown = (e) => {
    const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7 }[e.key];
    if (delta) {
      e.preventDefault();
      step(delta);
    }
  };
  // Date columns and the range input share the same day centres. A label has
  // no date of its own, so a drag starting there moves from the selected day.
  let drag = null;
  timeline.onpointerdown = (e) => {
    if (drag || !e.isPrimary || e.button !== 0 || e.target.closest('.slider')) return;
    const rect = plot.getBoundingClientRect();
    const unit = rect.width / windowDays;
    drag = {
      id: e.pointerId,
      start: e.clientX,
      origin: e.clientX < rect.left ? e.clientX - Number(scrub.value) * unit : rect.left + unit / 2,
      unit,
      active: false,
    };
    // Keep the original click target until the pointer actually starts dragging.
    (e.target.closest('button') || e.target).setPointerCapture(e.pointerId);
  };
  timeline.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.active) {
      if (Math.abs(e.clientX - drag.start) < 4) return;
      drag.active = true;
      // The release now belongs to the timeline, not a date or task button.
      timeline.setPointerCapture(e.pointerId);
      timeline.classList.add('scrubbing');
      scrub.focus({ preventScroll: true });
    }
    move((e.clientX - drag.origin) / drag.unit);
  };
  function finishDrag(e) {
    if (drag?.id !== e.pointerId) return;
    if (drag.active) {
      timeline.classList.remove('scrubbing');
      move(Math.round(Number(scrub.value)));
    }
    drag = null;
  }
  timeline.onpointerup = timeline.onpointercancel = finishDrag;
  timeline.onlostpointercapture = (e) => {
    // Ignore the handoff from the pressed button to the timeline itself.
    if (!timeline.hasPointerCapture(e.pointerId)) finishDrag(e);
  };
  let distance = 0,
    lastWheel = 0;
  timeline.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (drag) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (e.timeStamp - lastWheel > 200 || distance * delta < 0) distance = 0;
      lastWheel = e.timeStamp;
      distance += delta * (e.deltaMode ? 25 : 1);
      if (Math.abs(distance) >= 48) {
        step(Math.sign(distance));
        distance = 0;
      }
    },
    { passive: false },
  );
  axis.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    move(offset(first, b.dataset.day));
    expand(true);
  };
  plot.onclick = (e) => {
    if (e.target.closest('button')) return;
    const r = plot.getBoundingClientRect();
    move(clamp(Math.floor(((e.clientX - r.left) * windowDays) / r.width), 0, windowDays - 1));
    expand(true);
  };
  $('#cal-jump').onclick = (e) =>
    jumpCalendar(e.currentTarget, day, (d) => {
      shift(d);
      expand(true);
    });
  $('#previous').onclick = () => shift(plusDays(day, -windowDays), offset(first, day));
  $('#next').onclick = () => shift(plusDays(day, windowDays), offset(first, day));
  $('#cal-today').onclick = () => {
    shift(localToday(), 20);
    expand(false);
  };
  $('#date').onclick = () => expand(pan.hidden);
  $('.logline').onclick = () => {
    expand(true);
    $('#cal-close').focus({ preventScroll: true });
  };
  $('#cal-close').onclick = () => {
    expand(false);
    $('#date').focus({ preventScroll: true });
  };
  $('#cal-add').onclick = () => {
    expand(true);
    if (composer.hidden) {
      parent.innerHTML =
        rows
          .slice(1)
          .filter((r) => r.node)
          .map((r) => '<option value="' + html(r.node.key) + '">' + html(r.title) + '</option>')
          .join('') + (calendarScope === -1 ? '<option value="">その他</option>' : '');
      const preferred = rows[hot] || rows.find((r) => r.node?.state === 'active') || rows[1];
      if (preferred?.node && preferred.lane) parent.value = preferred.node.key;
      if (!parent.options.length)
        parent.add(new Option(projects[calendarScope].name, rootTask(calendarScope).key));
    }
    composer.hidden = false;
    name.focus();
  };
  $('#cal-cancel').onclick = () => {
    composer.hidden = true;
    name.value = '';
    $('#cal-add').focus({ preventScroll: true });
  };
  composer.onsubmit = (e) => {
    e.preventDefault();
    const title = name.value.trim();
    if (!title) {
      name.focus();
      return;
    }
    const target = entry(parent.value);
    const t = makeTask(title, target, day);
    name.value = '';
    composer.hidden = true;
    notifyDay();
    const button = all('.cal-entry').find((b) => events[b.dataset.event]?.key === t.key);
    button?.focus({ preventScroll: true });
  };
  document.addEventListener('keydown', (e) => {
    if (
      e.key !== 'Escape' ||
      e.defaultPrevented ||
      !live() ||
      detail.open ||
      dueCalendar.open ||
      pan.hidden ||
      e.target.closest('.choose')
    )
      return;
    if (!composer.hidden) $('#cal-cancel').click();
    else $('#cal-close').click();
  });
  window.addEventListener('todo-updated', refresh);
  new ResizeObserver(resize).observe(plot);
  window.addEventListener('day-changed', () => {
    const follow = day === today;
    today = localToday();
    if (follow) {
      first = plusDays(today, -20);
      day = today;
    }
    refresh();
  });
  return {
    refresh,
    resize,
    scopeChanged() {
      hot = null;
      composer.hidden = true;
      refresh();
    },
  };
})();

export { calendar };
