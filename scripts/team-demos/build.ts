// bun scripts/team-demos/build.ts /path/to/output
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build, type Plugin } from 'vite';
import config from '../../vite.config';

const here = import.meta.dir;
const root = resolve(here, '../..');
if (!process.argv[2]) throw new Error('出力フォルダを指定してください。');
const output = resolve(process.argv[2]);
const variants = [
  'setup', 'home', 'day', 'nodes', 'detail', 'deadline', 'weights',
  'reports', 'handoff', 'calendar', 'completed', 'trash', 'settings', 'resume',
];

function substitute(source: string, find: string, replacement: string) {
  if (!source.includes(find)) throw new Error('Demo integration changed: ' + find);
  return source.replace(find, () => replacement);
}

// These changes apply to the demo builds only. No model or storage adapter is
// shipped. The normal Vite pipeline still renders the same icons and styles.
function demoOnly(): Plugin {
  return {
    name: 'plana-team-demo',
    enforce: 'pre',
    resolveId(id, importer) {
      if (importer?.endsWith('/src/focus/JourneySetup.tsx') &&
          ['../roadmap/nano', './NanoSetup', './setupNano'].includes(id)) return resolve(here, 'suggestions.ts');
      if (importer?.endsWith('/src/tabs/assistant.js') && id === './assistantNano.ts') return resolve(here, 'assistant.ts');
      if (importer?.includes('/src/tabs/') && /^\.\/session(\.ts)?$/.test(id)) return resolve(here, 'session.ts');
    },
    transform(code, id) {
      if (id.endsWith('/src/focus/JourneySetup.tsx')) {
        const seed = substitute(code, "if (!initialPlan) return '';", "if (!initialPlan) return example;");
        return substitute(seed, '<div className="js-actions">',
          '<p className="sample-note">デモ用の固定回答を使います。入力内容は送信されません。</p><div className="js-actions">');
      }
      if (id.endsWith('/src/tabs/graph.js')) {
        return substitute(code, "location.assign('/?setup')", "window.demo.open('setup', window.demo.data)");
      }
      if (id.endsWith('/src/tabs/settings.js')) {
        return substitute(code, "location.replace('/')", "window.demo.open('setup')");
      }
      if (id.endsWith('/src/tabs/timePlan.ts') || id.endsWith('/src/tabs/reports.js')) {
        return substitute(code, 'const now = new Date();',
          'const now = new Date(); if (window.demo.ai) now.setHours(10, 45, 0, 0);');
      }
    },
  };
}

async function bundle(entry: string) {
  const result = await build({
    ...config, configFile: false, root, logLevel: 'error', envFile: false,
    plugins: [demoOnly(), ...(config.plugins || [])],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false, copyPublicDir: false, target: 'es2022',
      lib: { entry: resolve(here, entry), formats: ['iife'], name: 'PlanaDemo' },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!('output' in bundle)) throw new Error('A single build is required.');
  const files = bundle.output;
  const chunks = files.filter(f => f.type === 'chunk');
  const style = files.find(f => f.type === 'asset' && f.fileName.endsWith('.css'));
  if (chunks.length !== 1 || !style || style.type !== 'asset' || files.length !== 2) {
    throw new Error('Unexpected external dependency: ' + files.map(f => f.fileName).join(', '));
  }
  const code = chunks[0].code;
  if (/localStorage|sessionStorage|indexedDB|LanguageModel|location\.(?:assign|replace|href\s*=(?!=))/.test(code)) {
    throw new Error(entry + ' includes an online or persistent dependency.');
  }
  return { code, css: String(style.source) };
}

const setup = await bundle('setup.tsx');
const board = await bundle('board.ts');

function html(initial: string) {
  // A new document clears listeners and modal state on the same local file.
  // User input stays in JS objects and never goes through the HTML parser.
  const script = `
  (() => {
    const initial = ${JSON.stringify(initial)};
    function page(view, data) {
      const setup = view === 'setup';
      const style = document.createElement('style');
      style.textContent = setup ? ${JSON.stringify(setup.css)} : ${JSON.stringify(board.css)};
      document.head.append(style);
      const app = document.createElement('div');
      app.id = 'root';
      document.body.append(app);
      const observers = [];
      const intervals = [];
      const scene = window.demo = { variant: view, ai: initial === 'ai', data, open(next, saved) {
        for (const observer of observers) observer.disconnect();
        for (const id of intervals) window.clearInterval(id);
        document.open();
        document.write('<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>Plana デモ</title></head><body></body></html>');
        document.close();
        page(next, saved);
      }};
      if (setup) {
        ${setup.code}
      } else {
        // Keep callbacks from the previous planner view off the new document.
        const ResizeObserver = class extends window.ResizeObserver {
          constructor(callback) { super(callback); observers.push(this); }
        };
        const active = callback => (...args) => {
          if (scene === window.demo) callback(...args);
        };
        const setTimeout = (fn, ...args) => window.setTimeout(active(fn), ...args);
        const setInterval = (fn, ...args) => {
          const id = window.setInterval(active(fn), ...args);
          intervals.push(id);
          return id;
        };
        const requestAnimationFrame = fn => window.requestAnimationFrame(active(fn));
        ${board.code}
      }
    }
    page(initial);
  })();`;
  return `<!doctype html>
<html lang="ja"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>Plana デモ</title></head>
<body><script>${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}

const files = variants.map((variant, i) => ({
  variant, name: String(i + 1).padStart(2, '0') + '-' + variant + '.html',
}));
const template = html('__PLANA_SAMPLE__');
const inline = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');
const catalog = await readFile(resolve(here, 'catalog.html'), 'utf8');
const index = substitute(substitute(catalog, '__PLANA_FILES__', inline(files)), '__PLANA_TEMPLATE__', inline(template));

await mkdir(output, { recursive: true });
for (const { name, variant } of files) {
  await writeFile(resolve(output, name), substitute(template, '__PLANA_SAMPLE__', variant));
  console.log(name);
}
await writeFile(resolve(output, 'index.html'), index);
console.log('index.html');
// The standalone walkthrough is separate from the fourteen feature examples.
await writeFile(resolve(output, 'Plana-AI.html'), substitute(template, '__PLANA_SAMPLE__', 'ai'));
console.log('Plana-AI.html');
