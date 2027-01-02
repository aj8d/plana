document.title = '今日の予定';
document.getElementById('root').innerHTML = `
<div class="layout">
  <nav aria-label="メイン">
    <button type="button" class="item" aria-label="ホーム" aria-controls="home">@House[17]@</button>
    <button type="button" class="item" aria-label="今日の予定" aria-current="page">@ListTodo[17]@</button>
    <button type="button" class="item" aria-label="ノード">@Waypoints[17]@</button>
    <button type="button" class="item" aria-label="カレンダー">@CalendarDays[17]@</button>
    <button type="button" class="item" aria-label="設定" aria-haspopup="dialog" aria-controls="settings">@Settings2[17]@</button>
  </nav>
  <main>
<section id="home" aria-label="ホーム" hidden>
  <div id="home-content"></div>
  <p id="home-error" role="alert" hidden></p>
</section>
<section class="day" aria-label="今日の予定">
 <header class="day-head">
   <div class="date-tools">
    <div class="day-date">@CalendarRange[16]@<b></b><span></span></div>
    <div class="memo-shell">
     <button id="memo-toggle" aria-label="引継ぎメモ" aria-expanded="false" aria-controls="memo-pages" title="引継ぎメモ">@NotebookPen[16]@</button>
     <div id="memo-pages" role="region" aria-label="引継ぎメモ" hidden>
      <div class="memo-head"><strong>引継ぎメモ</strong><button id="close-memo" aria-label="閉じる">@X[14]@</button></div>
      <div class="note-page"><div class="memo-source"></div><p></p></div>
      <div class="note-footer"><button id="memo-task"></button><div><button id="prev-memo" aria-label="前のメモ">@ChevronLeft[13]@</button><span id="page-no"></span><button id="next-memo" aria-label="次のメモ">@ChevronRight[13]@</button></div></div>
     </div>
    </div>
   </div>
 </header>
 <div class="day-board">
  <div class="map-zone">
   <svg class="connections" aria-hidden="true"><g class="drawn"></g><path class="draft" fill="none"/></svg>
   <section class="source-window window-frame" aria-labelledby="source-title">
    <div class="board-title">
     <span class="window-mark">@ListChecks[17]@</span><h2 id="source-title">予定候補</h2>
     <button class="add-work" aria-label="予定を追加">@Plus[16]@</button>
    </div>
    <div class="source-scroll"><div class="sources window-content" role="group" aria-labelledby="source-title"></div></div>
   </section>
   <section class="slot-window window-frame" aria-labelledby="slot-title">
    <div class="board-title">
     <span class="window-mark">@Clock3[16]@</span><h2 id="slot-title">時間帯</h2>
     <button id="undo-board" hidden>@Undo2[14]@予定を戻す</button>
     <button id="compose-day" title="時間帯と予定を組む" aria-expanded="false" aria-controls="day-conditions">@ListStart[14]@今日を組む</button>
     <button id="slot-add" aria-label="時間帯を追加">@Plus[16]@</button>
    </div>
    <form id="day-conditions" hidden>
     <input aria-label="今日の都合" placeholder="10時から、夜は休みたい" maxlength="500" autocomplete="off">
     <button type="submit" class="primary-btn">提案する</button>
     <button type="button" id="stop-board" hidden>中止</button>
     <button type="button" id="cancel-board" aria-label="閉じる" title="閉じる">@X[14]@</button>
    </form>
    <div id="board-review" hidden>
     <span>今日の案</span>
     <button id="revise-board" title="組み直す" aria-label="組み直す">@RotateCcw[14]@</button>
     <button id="discard-board">取り消す</button>
     <button id="accept-board" class="primary-btn">この案を使う</button>
    </div>
    <p id="board-plan-message" role="status" hidden></p>
    <div class="slot-scroll"><div class="periods window-content" role="group" aria-labelledby="slot-title"></div></div>
   </section>
  </div>
 </div>
 <span id="link-result" role="status" aria-live="polite"></span>
 <dialog id="day-editor" aria-labelledby="editor-title"></dialog>
</section>
<div class="overview" hidden>
  <header>
    <div class="choose">
      <button id="project" aria-expanded="false" aria-controls="projects" aria-haspopup="listbox">@FolderOpen[16]@<span></span>@ChevronDown[13]@</button>
      <div id="projects" role="listbox" aria-label="目標を選択" hidden></div>
    </div>
    <div class="tree-tools"><div class="summary"></div>
     <button id="new-phase" title="タスクを追加" aria-label="タスクを追加">@Plus[17]@</button>
     <button id="open-done" aria-label="完了タスク一覧" aria-haspopup="dialog">@ListChecks[17]@</button>
     <button id="open-trash" aria-label="ゴミ箱" aria-haspopup="dialog">@Trash2[15]@</button></div>
  </header>
  <section id="tree" aria-label="ノード">
    <div class="tree-fit">
      <div class="tree-stage">
        <svg id="links" aria-hidden="true"></svg>
        <div class="trunk"></div><div class="columns"></div>
      </div>
    </div>
    <div class="tree-foot">
      <div class="legend"><span class="order-hint">@ArrowUp[14]@工程順</span><span><i class="dot done"></i>完了</span><span><i class="dot active"></i>進行中</span><span><i class="dot idle"></i>未着手</span></div>
      <div class="scale"><button id="less" aria-label="縮小" title="縮小">@Minus[14]@</button><button title="等倍に戻す" id="size" aria-label="等倍に戻す">100%</button><button id="more" aria-label="拡大" title="拡大">@Plus[14]@</button><button id="fit" title="全体を表示" aria-label="全体を表示">@Scan[14]@</button></div>
    </div>
  </section>
  <section id="history" aria-label="カレンダー" hidden>
    <div class="history-fit">
      <div class="history-view window-frame">
        <div class="hist-head">
          <div><button id="cal-jump" aria-label="日付を選択" aria-haspopup="dialog" aria-controls="due-calendar" title="日付を選択"><span class="window-mark">@CalendarRange[16]@</span><span id="period"></span>@ChevronDown[12]@</button><span id="log-count"></span></div>
          <div class="record-steps">
            <span class="cal-key"><i></i>予定<i></i>実績</span>
            <button id="previous" aria-label="前月" title="前月">@ChevronLeft[15]@</button>
            <button id="cal-today">今日</button>
            <button id="next" aria-label="翌月" title="翌月">@ChevronRight[15]@</button>
            <button id="cal-add" aria-label="選んだ日に予定を追加" title="予定を追加">@Plus[16]@</button>
          </div>
        </div>
        <div class="timeline window-content">
          <div id="lanes"></div>
          <div id="plot">
            <div id="axis"></div>
            <svg id="forks" aria-hidden="true"></svg>
            <div id="blocks"></div>
            <div id="cursor"></div>
          </div>
          <div class="slider"><button id="date" aria-controls="cal-day" title="この日の予定と実績"></button><input type="range" min="0" step="0.05" id="scrub" aria-label="進捗を確認する日"></div>
        </div>
        <div id="cal-agenda">
          <button class="logline" aria-controls="cal-day"></button>
          <section id="cal-day" hidden>
            <div class="cal-heading"><strong id="cal-date-label"></strong><button id="cal-close" title="閉じる" aria-label="日の詳細を閉じる">@X[14]@</button></div>
            <form id="cal-compose" hidden>
              <input id="cal-title" type="text" placeholder="予定の名前" aria-label="予定の名前" maxlength="100" autocomplete="off" required>
              <select id="cal-parent" aria-label="追加先"></select>
              <button class="cal-save" type="submit" aria-label="追加" title="追加">@Check[16]@</button>
              <button id="cal-cancel" type="button" aria-label="追加をやめる">@X[14]@</button>
            </form>
            <div class="cal-lists"></div>
          </section>
        </div>
        <div class="progress"></div>
      </div>
    </div>
  </section>
</div>
<dialog id="detail" aria-label="タスクの詳細"></dialog>
<dialog id="report-panel" class="window-frame task-panel" aria-labelledby="report-title">
  <div class="report-head">
    @MessageCircle[15]@<h2 id="report-title">作業報告</h2>
    <button id="report-close" aria-label="作業報告を閉じる" title="閉じる">@X[15]@</button>
  </div>
  <ol id="report-list" aria-label="このタスクの報告" class="window-content" tabindex="0" hidden></ol>
  <div id="report-error" role="alert" hidden>保存できませんでした。本文は残っています。</div>
  <form id="report-compose">
    <textarea id="report-text" aria-label="作業報告の本文" placeholder="どこまで進んだ？" rows="1" maxlength="2000" required autofocus></textarea>
    <button type="submit" id="report-save" aria-label="作業報告を送信" title="送信（Enter）" disabled>@ArrowUp[16]@</button>
  </form>
</dialog>
<dialog id="due-calendar" class="window-frame task-panel" aria-label="期限を選択">
  <div class="due-head">
    <button id="due-prev" aria-label="前の月">@ChevronLeft[15]@</button>
    <strong id="due-month" aria-live="polite"></strong>
    <button id="due-next" aria-label="次の月">@ChevronRight[15]@</button>
  </div>
  <div role="grid" aria-labelledby="due-month" aria-multiselectable="true">
    <div role="row" class="due-weekdays"></div>
    <div role="rowgroup" id="due-days"></div>
  </div>
  <div class="due-foot">
    <div id="due-interval" role="status"></div>
    <button id="due-today" title="今日に移動">今日</button>
    <button id="due-close" aria-label="カレンダーを閉じる" title="閉じる">@X[14]@</button>
  </div>
</dialog>
<dialog id="shelf" class="window-frame" aria-labelledby="shelf-title"></dialog>
<dialog id="settings" class="window-frame" aria-labelledby="settings-title">
  <div class="settings-head">
    <span class="window-mark">@Settings2[16]@</span>
    <h2 id="settings-title">設定</h2>
    <button type="button" aria-label="閉じる" class="mini" autofocus>@X[15]@</button>
  </div>
  <div id="planner-options"></div>
  <div class="window-content">
    <div id="local-data">
      <div>このブラウザの保存データ<small></small></div>
      <button type="button" id="request-reset">データをリセット</button>
    </div>
    <section id="reset-prompt" aria-labelledby="reset-question" hidden>
      <h3 id="reset-question">保存データを削除しますか？</h3>
      <p id="reset-scope">このブラウザの目標、タスク、予定、作業報告、ゴミ箱の中身、重み、時間帯、ホームの設定を削除します。<br>元には戻せません。</p>
      <p role="alert" hidden></p>
      <div class="reset-actions">
        <button type="button" id="cancel-reset" aria-describedby="reset-scope">キャンセル</button>
        <button type="button" id="confirm-reset">削除して最初から始める</button>
      </div>
    </section>
  </div>
</dialog>
<div id="sync-warning" role="alert" hidden></div>
<div id="save-status" role="status" hidden></div>
</main>
</div>
`;

const $ = (s) => document.querySelector(s),
  all = (s) => Array.from(document.querySelectorAll(s));
const overview = $('.overview'),
  detail = $('#detail'),
  choose = $('#project'),
  menu = $('#projects');

const nav = document.querySelector('nav');
const controls = [...nav.querySelectorAll('.item')];
// A dialog participates in keyboard navigation but never switches the page behind it.
const items = controls.filter(button => !button.hasAttribute('aria-haspopup'));
function select(button) {
  for (const item of items) item.removeAttribute('aria-current');
  button.setAttribute('aria-current', 'page');
  document.title = button.getAttribute('aria-label');
}
controls.forEach((item, i) => {
  item.addEventListener('click', () => {
    item.classList.add('quiet');
    if (items.includes(item)) select(item);
  });
  for (const event of ['pointerleave', 'blur'])
    item.addEventListener(event, () => item.classList.remove('quiet'));
  item.addEventListener('keydown', (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'Escape') item.classList.add('quiet');
    const index = {
      ArrowRight: (i + 1) % controls.length,
      ArrowLeft: (i + controls.length - 1) % controls.length,
      Home: 0,
      End: controls.length - 1,
    }[event.key];
    if (typeof index !== 'number') return;
    event.preventDefault();
    controls[index].focus();
  });
});

export { $, all, choose, detail, items, menu, overview };
