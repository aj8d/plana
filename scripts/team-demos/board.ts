import '../../src/tabs/index.js';
import { drafts } from '../../src/tabs/reports.js';
import { planner, parentTitle, taskTitle } from './session';

// In this build even the reset action affects only the running example.
document.querySelector('#local-data div')!.firstChild!.textContent = 'このサンプルのデータ';
document.querySelector('#reset-question')!.textContent = 'サンプルをリセットしますか？';
document.querySelector('#reset-scope')!.textContent = 'この画面の変更を破棄し、セットアップに戻ります。再読み込みで元の例を試せます。';

const variant = window.demo.variant;
const note = document.createElement('small');
note.textContent = '操作見本 ・ AIは模擬応答';
note.style.cssText = 'position:absolute;right:12px;top:calc(var(--head-height) / 2);transform:translateY(-50%);font-size:11px;color:#647386;pointer-events:none';
document.querySelector('#home')!.append(note);

function click(selector: string) {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error('Missing demo control: ' + selector);
  el.click();
}

function setupScene() {
  const data = planner.data!;
  const task = data.tasks.find(t => t.title === taskTitle)!;
  const parent = data.tasks.find(t => t.title === parentTitle)!;
  switch (variant) {
    case 'ai':
      // The real composer owns subsequent changes and clears the draft on save.
      drafts.set(task, '入力値は取れた。あと30分かかりそう。');
      return click('nav [aria-label="ホーム"]');
    case 'resume':
    case 'home': return click('nav [aria-label="ホーム"]');
    case 'plan':
      click('nav [aria-label="今日の予定"]');
      click('#compose-day');
      document.querySelector<HTMLInputElement>('#day-conditions input')!.value = '10時から。14時に外出、夜は休み';
      return;
    case 'day': return click('nav [aria-label="今日の予定"]');
    case 'calendar': return click('nav [aria-label="カレンダー"]');
    case 'settings': return click('nav [aria-label="設定"]');
    case 'handoff':
      click('nav [aria-label="今日の予定"]');
      return click('#memo-toggle');
    case 'deadline':
    case 'reports':
      click('nav [aria-label="今日の予定"]');
      click('.source[data-task="' + task.key + '"] + .source-edit');
      return click(variant === 'deadline' ? '#detail .todo-due' : '#detail .report-toggle');
    case 'nodes':
    case 'detail':
    case 'weights':
    case 'completed':
    case 'trash':
      click('nav [aria-label="ノード"]');
      if (variant === 'completed') return click('#open-done');
      if (variant === 'trash') return click('#open-trash');
      if (variant === 'nodes') return;
      click('#n-' + parent.id);
      if (variant === 'detail') click('.child-line[data-key="' + task.key + '"] .child-open');
  }
}

// Wait for the first layout so popovers can measure their actual anchors.
if (variant === 'ai') setupScene();
else requestAnimationFrame(setupScene);
