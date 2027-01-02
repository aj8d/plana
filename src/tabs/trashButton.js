// Keep the trigger in place. A second click on the bin can only cancel.
const trigger = '.trash-toggle[aria-expanded="true"]';

export function dismissTrash(scope, refocus = true) {
  const bin = scope.querySelector(trigger);
  if (!bin) return;
  bin.setAttribute('aria-expanded', 'false');
  bin.title = bin.getAttribute('aria-label');
  bin.nextElementSibling.inert = true;
  bin.closest('.task-editor,.saved-item').querySelector('.trash-summary')?.remove();
  if (refocus) bin.focus({ preventScroll: true });
}

export function bindTrashDismiss(dialog) {
  dialog.addEventListener('click', (event) => {
    const bin = dialog.querySelector(trigger);
    if (bin && !bin.parentElement.contains(event.target) && !event.target.closest('.trash-summary')) {
      dismissTrash(dialog, false);
    }
  }, true);
  const cancel = (event) => {
    if (!dialog.querySelector(trigger)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dismissTrash(dialog);
  };
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) cancel(event);
  }, true);
  dialog.addEventListener('cancel', cancel, true);
}

export function addTrashButton(host, getRows, accept, permanent = false) {
  const action = document.createElement('div');
  action.className = 'trash-action';
  const label = permanent ? '完全に削除' : 'ゴミ箱へ移動';
  action.innerHTML = `
    <button type="button" class="mini trash-toggle" aria-expanded="false" title="${label}" aria-label="${label}">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path class="bin-lid" d="M3 6h18M9 6V4a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 4v2"/>
        <path d="M5 6.5 6 19a2.2 2.2 0 0 0 2.2 2h7.6a2.2 2.2 0 0 0 2.2-2l1-12.5M10 10v7m4-7v7"/>
      </svg>
    </button>
    <div class="trash-options" inert>
      <button type="button" class="mini trash-cancel" title="キャンセル" aria-label="キャンセル">@X[14]@</button>
      <button type="button" class="trash-confirm">@Check[14]@<span></span></button>
    </div>`;
  host.append(action);
  const bin = action.querySelector('.trash-toggle');
  const cancel = action.querySelector('.trash-cancel');
  const confirm = action.querySelector('.trash-confirm');
  const options = action.querySelector('.trash-options');

  bin.onclick = () => {
    if (!options.inert) return dismissTrash(host);
    const rows = getRows();
    const text = rows.length + (permanent ? '件を削除' : '件を移動');
    confirm.querySelector('span').textContent = text;
    confirm.title = text;
    bin.setAttribute('aria-expanded', 'true');
    bin.title = 'キャンセル';
    options.inert = false;
    if (permanent || rows.length > 1) {
      const summary = document.createElement('div');
      summary.className = 'trash-summary';
      summary.setAttribute('role', 'status');
      if (permanent) {
        summary.innerHTML = '<strong>完全に削除しますか？</strong> この操作は取り消せません。';
        confirm.setAttribute('aria-description', 'この操作は取り消せません。');
      }
      const list = document.createElement('div');
      list.className = 'multi-list';
      for (const row of rows) {
        const item = document.createElement('div');
        item.textContent = row.title;
        list.append(item);
      }
      summary.append(list);
      const target = permanent ? host : host.parentElement.querySelector('.edit-context');
      target.append(summary);
      if (permanent) host.scrollIntoView({ block: 'nearest' });
    }
    cancel.focus({ preventScroll: true });
    confirm.onclick = () => {
      const rect = bin.getBoundingClientRect();
      const dialog = bin.closest('dialog');
      accept(rows);
      showCheck(dialog, rect);
    };
  };
  cancel.onclick = () => dismissTrash(host);
}

// Commit immediately. The check can finish drawing even after the row or editor is gone.
function showCheck(dialog, rect) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const mark = document.createElement('span');
  mark.className = 'trash-success';
  mark.setAttribute('aria-hidden', 'true');
  mark.style.left = rect.left + 'px';
  mark.style.top = rect.top + 'px';
  mark.innerHTML = '<svg width="17" height="17" viewBox="0 0 20 20"><path pathLength="1" d="M3 10l4.5 4.5L17 5"/></svg>';
  (dialog.open ? dialog : document.body).append(mark);
  mark.animate([
    { opacity: 0, transform: 'scale(.65)' },
    { opacity: 1, transform: 'scale(1.12)', offset: .25 },
    { opacity: 1, transform: 'scale(1)', offset: .68 },
    { opacity: 0, transform: 'scale(.9)' },
  ], 540).finished.then(() => mark.remove(), () => mark.remove());
}
