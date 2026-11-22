import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

type Pane = 'tree' | 'memo';
type PaneSettings = {
  treeOpen: boolean;
  memoOpen: boolean;
  treeWidth: number;
  memoWidth: number | null;
  lastResized: Pane;
};

const storageKey = 'plana.panes.v1';
const limits = { tree: { min: 190, max: 440 }, memo: { min: 260, max: 800 } };
const defaultSettings: PaneSettings = {
  treeOpen: false, memoOpen: true, treeWidth: 245, memoWidth: null, lastResized: 'tree',
};
const graphMinWidth = 260;
const dividerWidth = 12;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function readWidth(value: unknown, pane: Pane) {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, limits[pane].min, limits[pane].max)
    : null;
}

function loadSettings(): PaneSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (!raw || typeof raw !== 'object') return defaultSettings;
    return {
      treeOpen: typeof raw.treeOpen === 'boolean' ? raw.treeOpen : defaultSettings.treeOpen,
      memoOpen: typeof raw.memoOpen === 'boolean' ? raw.memoOpen : defaultSettings.memoOpen,
      treeWidth: readWidth(raw.treeWidth, 'tree') ?? defaultSettings.treeWidth,
      memoWidth: readWidth(raw.memoWidth, 'memo'),
      lastResized: raw.lastResized === 'memo' ? 'memo' : 'tree',
    };
  } catch {
    return defaultSettings;
  }
}

function layoutMode() {
  return {
    treeDocked: window.matchMedia('(min-width: 1051px)').matches,
    stacked: window.matchMedia('(max-width: 700px)').matches,
  };
}

function sizesFor(settings: PaneSettings, width: number, treeVisible: boolean, memoVisible: boolean) {
  const available = Math.floor(width) - graphMinWidth - dividerWidth * (Number(treeVisible) + Number(memoVisible));
  const maxTree = clamp(available - (memoVisible ? limits.memo.min : 0), limits.tree.min, limits.tree.max);
  const maxMemo = clamp(available - (treeVisible ? limits.tree.min : 0), limits.memo.min, limits.memo.max);
  let tree = Math.min(settings.treeWidth, maxTree);
  const preferredMemo = settings.memoWidth ?? clamp(width / 3, limits.memo.min, 448);
  let memo = Math.min(preferredMemo, maxMemo);
  if (treeVisible && memoVisible && tree + memo > available) {
    // Preserve the width the user last adjusted when both preferences cannot fit.
    if (settings.lastResized === 'tree') memo = Math.max(limits.memo.min, available - tree);
    else tree = Math.max(limits.tree.min, available - memo);
  }
  return { tree, memo, maxTree, maxMemo };
}

type DividerOptions = {
  pane: Pane;
  value: number;
  max: number;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
  onCancel: () => void;
};

export function useWorkspacePanes(timelineOpen = false) {
  const layoutRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState(loadSettings);
  const [preview, setPreview] = useState<{ pane: Pane; value: number } | null>(null);
  const [layout, setLayout] = useState(() => ({ width: window.innerWidth, ...layoutMode() }));
  const saved = useRef(settings);

  useLayoutEffect(() => {
    const element = layoutRef.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const mode = layoutMode();
      setLayout(previous => previous.width === width && previous.treeDocked === mode.treeDocked && previous.stacked === mode.stacked
        ? previous : { width, ...mode });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    if (saved.current === settings) return;
    saved.current = settings;
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Keep the layout usable for this visit. */ }
  }, [settings]);

  const current = preview ? { ...settings, [`${preview.pane}Width`]: preview.value, lastResized: preview.pane } : settings;
  const sizes = sizesFor(current, layout.width, settings.treeOpen && layout.treeDocked, (settings.memoOpen || timelineOpen) && !layout.stacked);
  const cancelPreview = useCallback(() => setPreview(null), []);

  function divider(pane: Pane, max: number): DividerOptions {
    return {
      pane, value: sizes[pane], max,
      onPreview: value => setPreview({ pane, value }),
      onCommit: value => {
        setSettings(previous => ({ ...previous, [`${pane}Width`]: value, lastResized: pane }));
        cancelPreview();
      },
      onCancel: cancelPreview,
    };
  }

  return {
    layoutRef, treeDocked: layout.treeDocked, stacked: layout.stacked,
    treeOpen: settings.treeOpen, memoOpen: settings.memoOpen,
    treeWidth: sizes.tree, memoWidth: sizes.memo,
    setTreeOpen: (treeOpen: boolean) => setSettings(previous => ({ ...previous, treeOpen })),
    setMemoOpen: (memoOpen: boolean) => setSettings(previous => ({ ...previous, memoOpen })),
    treeDivider: divider('tree', sizes.maxTree),
    memoDivider: divider('memo', sizes.maxMemo),
  };
}

export function PaneDivider({ pane, value, max, controls, label, onPreview, onCommit, onCancel }: DividerOptions & { controls: string; label?: string }) {
  const drag = useRef<{ id: number; x: number; width: number } | null>(null);
  const min = limits[pane].min;
  const direction = pane === 'tree' ? 1 : -1;

  useEffect(() => () => { if (drag.current) onCancel(); }, [onCancel]);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, width: value };
  }

  function dragWidth(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    return clamp(start.width + direction * (event.clientX - start.x), min, max);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const next = dragWidth(event);
    if (next === undefined || !drag.current) return;
    if (next !== drag.current.width) onCommit(next);
    else onCancel();
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function cancel(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    onCancel();
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case 'Home': next = min; break;
      case 'End': next = max; break;
      case 'ArrowLeft': next = value - direction * 16; break;
      case 'ArrowRight': next = value + direction * 16; break;
      default: return;
    }
    event.preventDefault();
    const width = clamp(next, min, max);
    if (width !== value) onCommit(width);
  }

  return <div className={`mvp-pane-divider ${pane}`} role="separator" tabIndex={0}
    aria-label={label ?? (pane === 'tree' ? 'ツリーの幅' : 'メモの幅')} aria-controls={controls} aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value}ピクセル`}
    style={{ touchAction: 'none' }} onKeyDown={keyDown} onPointerDown={start}
    onPointerMove={event => { const width = dragWidth(event); if (width !== undefined && width !== value) onPreview(width); }}
    onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} />;
}
