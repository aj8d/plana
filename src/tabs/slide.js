import { $, all, overview } from './layout.js';
import { branchId, drawTree, links, mode, rightPanel, stage, view } from './graph.js';

// Measure both layouts in viewport coordinates, then animate only the change.
// On a one-level move the window going across stays the same DOM element.
const reduceShift = matchMedia('(prefers-reduced-motion: reduce)');
let inFlight = null;
function stopShift() {
  const flight = inFlight;
  if (!flight) return;
  inFlight = null;
  flight.animations.forEach((a) => a.cancel());
  flight.overlay?.remove();
  stage.classList.remove('shifting');
  drawTree();
}
reduceShift.addEventListener('change', stopShift);
function prepareShift(direction, series, owner) {
  stopShift();
  if (mode || overview.hidden) return null;
  const group = '.branch[data-series="' + series + '"]';
  const panel =
    direction === 'forward'
      ? rightPanel(owner)
      : stage.querySelector(direction === 'enter' ? group : '.branch-left');
  if (!panel) return null;
  const live = direction === 'forward' || direction === 'back' || direction === 'switch';
  const state = { direction, group, window: live ? panel : null, owner: panel.dataset.parent };
  if (reduceShift.matches || direction === 'jump') return state;
  state.rect = panel.getBoundingClientRect();
  if (direction === 'switch') return state;
  // This outgoing fragment is inert. Its isolated styles and IDs cannot collide
  // with the new controls, even during very fast navigation.
  const rect = stage.getBoundingClientRect();
  const ghost = stage.cloneNode(true);
  const moving = direction === 'enter' ? group : '.pair-window[data-parent="' + state.owner + '"]';
  ghost.querySelector(moving).style.visibility = 'hidden';
  ghost.querySelector('#links').style.visibility = 'hidden';
  ghost.querySelectorAll('.lit,.moving').forEach((el) => el.classList.remove('lit', 'moving'));
  ghost.style.cssText +=
    ';position:absolute;left:0;top:0;width:' +
    stage.offsetWidth +
    'px;height:' +
    stage.offsetHeight +
    'px;margin:0;zoom:1;transform-origin:0 0;transform:scale(' +
    rect.width / stage.offsetWidth +
    ')';
  const scrolls = all('.branch-stack,.branch-rows').map((el) => el.scrollTop);
  state.exit = { ghost, rect, scrolls };
  return state;
}
function playShift(move) {
  if (!move?.rect || reduceShift.matches || overview.hidden || mode) return;
  const { direction, group, rect, exit } = move;
  const forward = direction === 'forward' || direction === 'enter';
  const switching = direction === 'switch';
  const dest =
    direction === 'back'
      ? rightPanel(move.owner)
      : stage.querySelector(direction === 'leave' ? group : '.branch-left');
  if (!dest) return;
  const end = dest.getBoundingClientRect();
  if (!end.width || !rect.width) return;
  const run = { animations: [], overlay: null };
  inFlight = run;
  stage.classList.add('shifting');
  const span = switching ? 210 : 440;
  const easing = 'cubic-bezier(.24,.74,.19,1)';
  function animate(el, frames, options = {}) {
    if (!el) return;
    const a = el.animate(frames, { duration: span, fill: 'both', easing, ...options });
    run.animations.push(a);
    return a;
  }
  if (exit) {
    const overlay = document.createElement('div');
    overlay.inert = true;
    overlay.setAttribute('aria-hidden', 'true');
    overlay.className = 'shift-exit';
    const region = view.getBoundingClientRect();
    Object.assign(overlay.style, {
      top: region.y + 'px',
      left: region.x + 'px',
      width: region.width + 'px',
      height: region.height + 'px',
    });
    const shadow = overlay.attachShadow({ mode: 'closed' });
    // Vite injects style elements in development and links CSS files in a build.
    const styles = all('head style, head link[rel="stylesheet"]').map((el) => el.cloneNode(true));
    const body = document.createElement('div');
    body.className = 'overview';
    body.style.cssText =
      'position:absolute;inset:0;--muted:#71757c;--line:#e7e8eb;color:#292d34;container-type:inline-size';
    body.append(exit.ghost);
    shadow.append(...styles, body);
    document.body.append(overlay);
    run.overlay = overlay;
    const image = exit.ghost;
    image.style.left = exit.rect.x - region.x + 'px';
    image.style.top = exit.rect.y - region.y + 'px';
    image.querySelectorAll('.branch-stack,.branch-rows').forEach((el, i) => (el.scrollTop = exit.scrolls[i]));
    const out = forward ? -1 : 1;
    animate(
      overlay,
      [
        { opacity: 1, transform: 'translateX(0)' },
        { opacity: 0, transform: 'translateX(' + out * (direction === 'enter' ? 45 : 96) + 'px)' },
      ],
      { duration: 235, easing: 'cubic-bezier(.4,0,.45,1)' },
    );
  }
  // Correct for CSS zoom. The root list and the two-column window have
  // different padding and only the latter has a header.
  const z = end.width / dest.offsetWidth;
  const start = direction === 'leave' ? rect.top + 44 * z : rect.top;
  const dx = (rect.left - end.left) / z;
  let dy = (start - end.top) / z;
  const sx = rect.width / end.width;
  const header = direction === 'enter' ? 44 : 0;
  if (header) dy -= header;
  const finish = 'translate3d(0,0,0) scale(1)';
  const travel = (x, y, scale) => 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
  // Move the scroll viewport with the returning panel so its left edge is never clipped.
  const carrier = animate(
    direction === 'back' ? dest.parentElement : dest,
    [
      { transformOrigin: '0 0', transform: travel(dx, dy, sx) },
      { transformOrigin: '0 0', transform: finish },
    ],
    { easing: switching ? easing : 'cubic-bezier(.36,.02,.14,1)' },
  );
  if (header) {
    animate(dest, [{ clipPath: 'inset(44px 0 0 round 14px)' }, { clipPath: 'inset(0 0 0 round 14px)' }], {
      duration: 310,
    });
    animate(dest.querySelector('.pair-head'), [{ opacity: 0 }, { opacity: 1 }], { duration: 235, delay: 28 });
  }
  const incoming =
    direction === 'leave'
      ? [...stage.querySelectorAll('.trunk .tray,.group>.node-line,.branch')].filter((b) => b !== dest)
      : forward
        ? [$('.branch-stack')]
        : switching
          ? [rightPanel(branchId)]
          : all('.pair-window').filter((b) => b !== dest);
  for (const panel of incoming) {
    const shift = switching ? 0 : direction === 'leave' ? -35 : forward ? 88 : -88;
    animate(
      panel,
      [
        { opacity: 0, transform: travel(shift, 0, 0.976) },
        { opacity: 1, transform: finish },
      ],
      {
        duration: switching ? 185 : 285,
        delay: switching ? 0 : 145,
        easing: 'cubic-bezier(.2,.78,.24,1.06)',
      },
    );
  }
  if (!switching)
    animate(stage.querySelector('.depth-bar'), [{ opacity: 0 }, { opacity: 1 }], {
      delay: 165,
      duration: 220,
    });
  animate(links, [{ opacity: 0 }, { opacity: 1 }], {
    delay: switching ? 65 : 310,
    duration: switching ? 135 : 125,
  });
  carrier.onfinish = () => {
    if (inFlight === run) stopShift();
  };
}

export { inFlight, playShift, prepareShift, stopShift };
