import { useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { baseKeymap } from 'prosemirror-commands';
import { closeHistory, history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Fragment, Schema, Slice, type Node as TextNode } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import type { NoteText, WorkspaceNote } from './goal-workspace';
import { locatePassage, selectedPassage, type PassageRange } from './passage-range';
import 'prosemirror-view/style/prosemirror.css';

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, linebreakReplacement: true,
      parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
  },
});

export const passageDrag = 'application/x-plana-step-source';

type Props = {
  note: WorkspaceNote;
  jump: { start: number; end: number } | null;
  cacheKey: string;
  editorCache: Map<string, EditorState>;
  draggedParagraph: number | null;
  taskPassages: PassageRange[];
  onChange: (text: NoteText, movedPassage?: (passage: PassageRange) => number | undefined) => void;
  onSelection: (range: PassageRange | null) => void;
  onDragStart: (event: globalThis.DragEvent, range: PassageRange, index?: number) => void;
  onDragEnd: () => void;
  onAddParagraph: (range: PassageRange) => void;
};

function openDocument({ body, softBreaks }: NoteText) {
  const breaks = new Set(Array.isArray(softBreaks) ? softBreaks : []);
  const paragraphs: TextNode[] = [];
  let content: TextNode[] = [];
  let start = 0;

  for (let index = 0; index < body.length; index++) {
    if (body[index] !== '\n') continue;
    if (index > start) content.push(schema.text(body.slice(start, index)));
    if (breaks.has(index)) content.push(schema.nodes.hard_break.create());
    else {
      paragraphs.push(schema.nodes.paragraph.create(null, content));
      content = [];
    }
    start = index + 1;
  }
  if (start < body.length) content.push(schema.text(body.slice(start)));
  paragraphs.push(schema.nodes.paragraph.create(null, content));
  return schema.nodes.doc.create(null, paragraphs);
}

function paragraphText(node: TextNode) {
  return node.textBetween(0, node.content.size, '', '\n');
}

function readDocument(doc: TextNode): NoteText {
  const softBreaks: number[] = [];
  const paragraphs: string[] = [];
  doc.forEach((node, pos, index) => {
    node.forEach((inline, offset) => {
      if (inline.type === schema.nodes.hard_break) softBreaks.push(pos - index + offset);
    });
    paragraphs.push(paragraphText(node));
  });
  return { body: paragraphs.join('\n'), softBreaks: softBreaks.length ? softBreaks : undefined };
}

function textOffset(doc: TextNode, pos: number) {
  const point = doc.resolve(pos);
  if (point.depth) return point.before() - point.index(0) + point.parentOffset;
  return pos - point.index(0) - (pos === doc.content.size ? 1 : 0);
}

function editorPosition(doc: TextNode, offset: number) {
  let position = 1;
  doc.forEach((node, pos, index) => {
    const start = pos - index;
    if (start <= offset) position = pos + 1 + Math.min(offset - start, node.content.size);
  });
  return position;
}

function taskDecorations(doc: TextNode, passages: PassageRange[], draggedParagraph: number | null) {
  const { body } = readDocument(doc);
  const ranges = passages.flatMap(passage => {
    const start = locatePassage(body, passage);
    return start < 0 ? [] : [{ start, end: start + passage.text.length }];
  }).sort((a, b) => a.start - b.start);
  const merged: typeof ranges = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && range.start < previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push(range);
  }

  const decorations: Decoration[] = [];
  doc.forEach((node, position, index) => {
    const text = paragraphText(node);
    const start = position - index;
    const end = start + text.length;
    const trimmedStart = end - text.trimStart().length;
    const trimmedEnd = start + text.trimEnd().length;
    const whole = trimmedEnd > trimmedStart && merged.some(range => range.start <= trimmedStart && range.end >= trimmedEnd);
    if (whole || index === draggedParagraph) {
      const attributes: Record<string, string> = {};
      if (whole) attributes['data-task-source'] = 'true';
      if (index === draggedParagraph) attributes['data-drag-source'] = 'true';
      decorations.push(Decoration.node(position, position + node.nodeSize, attributes));
    }
    if (!whole) for (const range of merged) {
      const from = Math.max(start, range.start);
      const to = Math.min(end, range.end);
      if (from < to) decorations.push(Decoration.inline(position + 1 + from - start, position + 1 + to - start,
        { class: 'gw-task-source-text' }));
    }
  });
  return DecorationSet.create(doc, decorations);
}

function movedPassages(before: TextNode, after: TextNode) {
  if (before.childCount !== after.childCount) return;
  const oldStarts = new Map<TextNode, number>();
  before.forEach((node, pos, index) => oldStarts.set(node, pos - index));
  const moved = new Map<number, { size: number; start: number }>();
  after.forEach((node, pos, index) => {
    const previous = oldStarts.get(node);
    if (previous !== undefined) moved.set(previous, { size: node.content.size, start: pos - index });
  });
  // Preserve each moved paragraph's identity even when identical text occurs elsewhere.
  if (moved.size !== before.childCount || ![...moved].some(([previous, next]) => previous !== next.start)) return;
  return (passage: PassageRange) => {
    for (const [previous, next] of moved) {
      const offset = passage.start - previous;
      if (offset >= 0 && offset + passage.text.length <= next.size) return next.start + offset;
    }
  };
}

function paragraphView(node: TextNode, view: EditorView, getPos: () => number | undefined,
  callbacks: { current: Props }) {
  const dom = document.createElement('div');
  dom.className = 'gw-note-paragraph';
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'gw-paragraph-handle';
  handle.contentEditable = 'false';
  handle.title = 'ドラッグで移動・クリックで今日に追加';
  const dots = document.createElement('span');
  dots.setAttribute('aria-hidden', 'true');
  handle.append(dots);
  const contentDOM = document.createElement('p');
  dom.append(contentDOM, handle);

  function update(next: TextNode) {
    const text = paragraphText(next).trim();
    handle.disabled = !text;
    handle.draggable = !!text;
    handle.setAttribute('aria-label', text ? '段落を今日に追加「' + text.slice(0, 36) + '」' : '空の段落');
    dom.dataset.empty = String(!next.content.size);
  }

  function act(callback: (range: PassageRange, index: number) => void) {
    const pos = getPos();
    if (pos === undefined) return;
    const paragraph = view.state.doc.nodeAt(pos);
    if (!paragraph) return;
    const index = view.state.doc.resolve(pos).index();
    const text = paragraphText(paragraph);
    const range = selectedPassage(text, 0, text.length);
    if (range) callback({ ...range, start: range.start + pos - index }, index);
  }

  handle.addEventListener('dragstart', event => {
    act((range, index) => callbacks.current.onDragStart(event, range, index));
  });
  handle.addEventListener('click', () => act(range => callbacks.current.onAddParagraph(range)));
  update(node);

  return { dom, contentDOM, update: (next: TextNode) => {
    if (next.type !== node.type) return false;
    update(next);
    return true;
  }, stopEvent: (event: Event) => handle.contains(event.target as Node) };
}

export default function GoalNoteEditor(props: Props) {
  const { draggedParagraph, jump, taskPassages } = props;
  const container = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  const callbacks = useRef(props);
  const [insertion, setInsertion] = useState<{ index: number; top: number } | null>(null);

  useLayoutEffect(() => { callbacks.current = props; });
  useLayoutEffect(() => {
    if (!container.current) return;
    const { cacheKey, editorCache } = callbacks.current;
    const editor = new EditorView(container.current, {
      state: editorCache.get(cacheKey) ?? EditorState.create({
        doc: openDocument(callbacks.current.note),
        plugins: [
          history(),
          keymap({
            'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo,
            'Mod-a': ({ doc, tr }, dispatch) => {
              dispatch?.(tr.setSelection(TextSelection.create(doc, 1, doc.content.size - 1)));
              return true;
            },
            'Shift-Enter': (state, dispatch) => {
              dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView());
              return true;
            },
          }),
          keymap(baseKeymap),
        ],
      }),
      attributes: { class: 'gw-note-body', role: 'textbox', 'aria-label': 'メモ本文', 'aria-multiline': 'true',
        'aria-placeholder': 'ここに書き始める' },
      clipboardTextParser: text => new Slice(openDocument({ body: text.replace(/\r\n?/g, '\n') }).content, 1, 1),
      nodeViews: { paragraph: (node, editor, getPos) => paragraphView(node, editor, getPos, callbacks) },
      dispatchTransaction(transaction) {
        const previous = editor.state.doc;
        const state = editor.state.apply(transaction);
        editorCache.set(cacheKey, state);
        const { doc, selection } = state;
        editor.updateState(state);
        const { body, softBreaks } = readDocument(doc);
        if (transaction.docChanged) callbacks.current.onChange({ body, softBreaks }, movedPassages(previous, doc));
        if (transaction.docChanged || transaction.selectionSet) {
          callbacks.current.onSelection(transaction.getMeta('jumpToQuote') ? null
            : selectedPassage(body, textOffset(doc, selection.from), textOffset(doc, selection.to)));
        }
      },
    });
    view.current = editor;
    return () => { editor.destroy(); view.current = null; };
  }, []);

  useLayoutEffect(() => {
    view.current?.setProps({ decorations: state => taskPassages.length || draggedParagraph !== null
      ? taskDecorations(state.doc, taskPassages, draggedParagraph) : DecorationSet.empty });
  }, [taskPassages, draggedParagraph]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (!jump || !editor) return;
    const { doc } = editor.state;
    const selection = TextSelection.create(doc, editorPosition(doc, jump.start), editorPosition(doc, jump.end));
    editor.focus();
    editor.dispatch(editor.state.tr.setSelection(selection).setMeta('jumpToQuote', true).scrollIntoView());
  }, [jump]);

  function dropPosition(y: number) {
    const top = container.current?.getBoundingClientRect().top ?? 0;
    const paragraphs = Array.from(view.current?.dom.children ?? []);
    for (const [index, paragraph] of paragraphs.entries()) {
      const bounds = paragraph.getBoundingClientRect();
      if (y < bounds.top + bounds.height / 2) return { index, top: bounds.top - top - 2 };
    }
    const last = paragraphs.at(-1);
    return { index: paragraphs.length, top: last ? last.getBoundingClientRect().bottom - top : 0 };
  }

  function onDragOver(event: DragEvent) {
    if (draggedParagraph === null || !event.dataTransfer.types.includes(passageDrag)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    const next = dropPosition(event.clientY);
    setInsertion(next.index === draggedParagraph || next.index === draggedParagraph + 1 ? null : next);
  }

  function onDrop(event: DragEvent) {
    if (draggedParagraph === null || !event.dataTransfer.types.includes(passageDrag)) return;
    event.preventDefault();
    event.stopPropagation();
    setInsertion(null);
    callbacks.current.onDragEnd();
    const editor = view.current;
    if (!editor) return;
    const { index } = dropPosition(event.clientY);
    if (index === draggedParagraph || index === draggedParagraph + 1) return;
    const { doc, tr } = editor.state;
    const paragraphs: TextNode[] = [];
    doc.forEach(node => paragraphs.push(node));
    const target = index > draggedParagraph ? index - 1 : index;
    const [paragraph] = paragraphs.splice(draggedParagraph, 1);
    if (!paragraph) return;
    paragraphs.splice(target, 0, paragraph);
    const position = 1 + paragraphs.slice(0, target).reduce((size, node) => size + node.nodeSize, 0);
    tr.replaceWith(0, doc.content.size, Fragment.fromArray(paragraphs));
    editor.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, position))).scrollIntoView());
    editor.focus();
  }

  return <div className="gw-paragraph-editor" onDragOverCapture={onDragOver} onDropCapture={onDrop}
    onDragStart={event => {
      const state = view.current?.state;
      if (!state || state.selection.empty || event.dataTransfer.types.includes(passageDrag)) return;
      const { doc, selection } = state;
      const { body } = readDocument(doc);
      const range = selectedPassage(body, textOffset(doc, selection.from), textOffset(doc, selection.to));
      if (range) callbacks.current.onDragStart(event.nativeEvent, range);
    }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setInsertion(null);
    }} onDragEnd={() => {
      setInsertion(null);
      callbacks.current.onDragEnd();
    }}>
    <div ref={container} />
    {draggedParagraph !== null && insertion && <div className="gw-paragraph-insert" style={{ top: insertion.top }} />}
  </div>;
}
