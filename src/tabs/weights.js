import { defaultLevels, palette } from './personal.ts';
import { data, html } from './tasks.js';

// Sort the view only. Stored positions identify the built-in presets and
// the default for new tasks, and break ties for equal percentages.
function byPercentage(levels) {
  return levels.map((level, index) => ({ level, index }))
    .sort((a, b) => a.level.value - b.level.value);
}

// Each task keeps the exact weight it was given, even if a preset is later
// renamed or removed. Follow matching presets when an earlier row disappears.
function selectedLevel(task) {
  const matches = (level) =>
    level && task.weight === level.value && task.weightLabel === level.label && task.color === level.color;
  return matches(data.levels[task.level]) ? task.level : data.levels.findIndex(matches);
}

export function showWeights(group, task, changed) {
  const selected = selectedLevel(task);
  group.innerHTML = byPercentage(data.levels)
    .map(
      ({ level, index }) =>
        '<button type="button" data-index="' +
        index +
        '" style="--level:' +
        level.color +
        '" aria-pressed="' +
        (selected === index) +
        '">' +
        '<i aria-hidden="true"></i><span>' +
        html(level.label) +
        '</span>' +
        '<small>' +
        level.value +
        '%</small>@Check[13]@</button>',
    )
    .join('');
  group.parentElement.querySelector('.weight-readout').textContent =
    selected < 0 ? '設定中　' + task.weightLabel + ' ' + task.weight + '%' : '';
  // Only scroll this list. Opening the editor must not move focus off the name.
  const active = group.querySelector('[aria-pressed="true"]');
  if (active) {
    const reveal = () => {
      group.scrollTop = Math.max(0, active.offsetTop + active.offsetHeight - group.clientHeight);
    };
    // The initial render runs just before showModal(), while offsets are still zero.
    if (group.clientHeight) reveal();
    else queueMicrotask(reveal);
  }
  group.onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const index = Number(button.dataset.index);
    const level = data.levels[index];
    const top = group.scrollTop;
    Object.assign(task, { level: index, weight: level.value, weightLabel: level.label, color: level.color });
    changed();
    group.scrollTop = top;
    group.querySelector('[data-index="' + index + '"]').focus({ preventScroll: true });
  };
}

// Work only on form rows until the user explicitly saves the preset list.
export function editWeights(panel, apply) {
  const list = panel.querySelector('.custom-list');
  const add = panel.querySelector('.add-weight');
  const rows = () => Array.from(list.children);
  function numberRows() {
    rows().forEach((row, i) => {
      const prefix = i + 1 + '番目の';
      row.querySelector('.level-color').setAttribute('aria-label', prefix + '色を変更');
      row.querySelector('[type=text]').setAttribute('aria-label', prefix + '名称');
      row.querySelector('[type=number]').setAttribute('aria-label', prefix + '重み');
      row.querySelector('.remove-level')?.setAttribute('aria-label', prefix + '重みを削除');
    });
  }
  function append(level, index = data.levels.length) {
    const row = document.createElement('div');
    row.className = 'custom-level';
    row.dataset.index = index;
    const removable = index >= defaultLevels.length;
    row.innerHTML =
      '<button class="level-color" type="button" title="色を変更"><i></i></button>' +
      '<input type="text" required maxlength="20" placeholder="名称" autocomplete="off">' +
      '<input type="number" required min="0" step="any">%' +
      (removable ? '<button class="remove-level" type="button" title="削除">@X[13]@</button>' : '');
    const chip = row.querySelector('.level-color');
    chip.style.setProperty('--level', level.color);
    chip.onclick = () => {
      const index = palette.indexOf(chip.style.getPropertyValue('--level').trim());
      chip.style.setProperty('--level', palette[(index + 1) % palette.length]);
    };
    const name = row.querySelector('[type=text]');
    name.value = level.label;
    row.querySelector('[type=number]').value = level.value;
    if (removable) {
      row.querySelector('.remove-level').onclick = () => {
        const next = row.nextElementSibling?.querySelector('[type=text]') || add;
        row.remove();
        numberRows();
        next.focus();
      };
    }
    list.append(row);
    return name;
  }
  function fill(levels) {
    list.replaceChildren();
    for (const { level, index } of byPercentage(levels)) append(level, index);
    numberRows();
  }
  fill(data.levels);
  add.onclick = () => {
    const name = append({ label: '', value: 50, color: palette[list.children.length % palette.length] });
    numberRows();
    name.focus();
  };
  panel.querySelector('.weights-reset').onclick = () => fill(defaultLevels);
  panel.querySelector('.apply-weights').onclick = () => {
    const next = [];
    for (const row of rows().sort((a, b) => a.dataset.index - b.dataset.index)) {
      const label = row.querySelector('[type=text]');
      const number = row.querySelector('[type=number]');
      label.value = label.value.trim();
      if (!label.reportValidity() || !number.reportValidity()) return;
      next.push({
        label: label.value,
        value: number.valueAsNumber,
        color: row.querySelector('.level-color').style.getPropertyValue('--level').trim(),
      });
    }
    apply(next);
  };
  list.querySelector('[type=text]').focus();
}
