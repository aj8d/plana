// Reordering is a preview until the pointer is released. Keep the original
// list in flow so the time slots and their connection points never jump.
export function liftAssignment(row, startX, startY) {
  const list = row.parentElement;
  const rows = [...list.children];
  const from = rows.indexOf(row);
  const box = row.getBoundingClientRect();
  const floating = row.cloneNode(true);
  floating.classList.add('lifted-assignment');
  floating.inert = true;
  floating.style.width = box.width + 'px';
  floating.style.left = box.left + 'px';
  floating.style.top = box.top + 'px';
  document.body.append(floating);
  row.classList.add('order-gap');
  list.classList.add('sorting');

  let index = from, marker;
  function gap(to) {
    if (to === index) return;
    index = to;
    const target = rows[to];
    const delta = target.offsetTop - row.offsetTop +
      (to > from ? target.offsetHeight - row.offsetHeight : 0);
    rows.forEach((el, i) => {
      const shift = i === from ? delta
        : i > from && i <= to ? -row.offsetHeight
        : i < from && i >= to ? row.offsetHeight : 0;
      el.style.translate = '0 ' + shift + 'px';
    });
  }
  function preview(x, y, period) {
    floating.style.translate = (x - startX) + 'px ' + (y - startY) + 'px';
    const target = period?.querySelector('.assigned-list');
    if (marker && marker !== target) {
      marker.style.removeProperty('--insert-y');
      marker.classList.remove('insert-here');
      marker = null;
    }
    if (target !== list) gap(from);
    if (!target) return;
    const localY = y - target.getBoundingClientRect().top;
    // Offset positions ignore the preview translations, including for wrapped titles.
    if (target === list) {
      const to = rows.findIndex((el) => localY < el.offsetTop + el.offsetHeight);
      gap(to < 0 ? rows.length - 1 : to);
      return index;
    }
    const others = [...target.querySelectorAll('.assigned')];
    const before = others.find((el) => localY < el.offsetTop + el.offsetHeight / 2);
    marker = target;
    marker.classList.add('insert-here');
    marker.style.setProperty('--insert-y', (before?.offsetTop ?? marker.offsetHeight) + 'px');
    return before ? others.indexOf(before) : others.length;
  }
  function clear() {
    floating.remove();
    list.classList.remove('sorting');
    row.classList.remove('order-gap');
    rows.forEach((el) => el.style.removeProperty('translate'));
    marker?.style.removeProperty('--insert-y');
    marker?.classList.remove('insert-here');
  }
  return { preview, clear, floating };
}
