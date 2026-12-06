export type PassageRange = { start: number; text: string };

export function selectedPassage(body: string, start: number, end: number): PassageRange | null {
  const selected = body.slice(start, end);
  const text = selected.trim();
  return text ? { start: start + selected.length - selected.trimStart().length, text } : null;
}

export function locatePassage(body: string, passage: PassageRange): number {
  if (passage.start >= 0 && body.startsWith(passage.text, passage.start)) return passage.start;
  return findUniquePassage(body, passage.text);
}

function findUniquePassage(body: string, text: string): number {
  const match = body.indexOf(text);
  return match >= 0 && match === body.lastIndexOf(text) ? match : -1;
}

export function remapPassages(previous: string, body: string) {
  const limit = Math.min(previous.length, body.length);
  let prefix = 0;
  while (prefix < limit && previous[prefix] === body[prefix]) prefix++;
  let suffix = 0;
  while (suffix < limit - prefix && previous[previous.length - suffix - 1] === body[body.length - suffix - 1]) suffix++;

  return (passage: PassageRange): number => {
    if (passage.start >= 0 && previous.startsWith(passage.text, passage.start)) {
      if (passage.start + passage.text.length <= prefix) return passage.start;
      if (passage.start >= previous.length - suffix) return passage.start + body.length - previous.length;
    }
    return findUniquePassage(body, passage.text);
  };
}
