import { $ } from './layout.js';
import { planner } from './session.ts';

const dialog = $('#settings');
const summary = $('#local-data');
const prompt = $('#reset-prompt');
const error = prompt.querySelector('[role=alert]');
const cancel = $('#cancel-reset');
const reset = $('#confirm-reset');

$('[aria-controls=settings]').onclick = () => {
  const tasks = planner.data.tasks;
  const goals = tasks.filter(t => t.id === 'root').length;
  const reports = tasks.reduce((sum, task) => sum + (task.reports?.length ?? 0), 0);
  summary.querySelector('small').textContent =
    '目標 ' + goals + '件　タスク ' + (tasks.length - goals) + '件　報告 ' + reports + '件';
  summary.hidden = false;
  prompt.hidden = true;
  error.hidden = true;
  dialog.showModal();
};
dialog.querySelector('.mini').onclick = () => dialog.close();
dialog.onkeydown = event => event.stopPropagation();
$('#request-reset').onclick = () => {
  summary.hidden = true;
  prompt.hidden = false;
  cancel.focus();
};
cancel.onclick = () => dialog.close();
reset.onclick = () => {
  try {
    planner.reset();
  } catch (reason) {
    error.textContent = reason instanceof DOMException
      ? '削除できませんでした。ブラウザの保存設定を確認してください。'
      : reason.message;
    error.hidden = false;
    return;
  }
  location.replace('/');
};
