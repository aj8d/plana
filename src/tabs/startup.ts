import './loading.css';

// Keep the existing planner's entry point independent of React. layout.js
// replaces this temporary content as soon as its modules are ready.
export function showStartup(view: 'home' | 'day') {
  const root = document.getElementById('root')!;
  if (root.childElementCount) return;
  const home = view === 'home';
  const panel = (count: number) => `
    <div class="sk-window">
      <div class="sk-heading"><i></i><i></i></div>
      <div class="sk-inset">${'<i></i>'.repeat(count)}</div>
    </div>`;
  root.innerHTML = `
    <div class="sk-start" role="status" aria-label="${home ? 'ホーム' : '今日の予定'}を読み込み中">
      <div data-skeleton="${view}" aria-hidden="true">
        <div class="sk-nav">${'<i></i>'.repeat(5)}</div>
        ${home
          ? '<div class="sk-work"><i></i><i></i><i></i><i></i><i></i></div>'
          : '<div class="sk-day">' + panel(5) + panel(7) + '</div>'}
      </div>
    </div>`;
}
