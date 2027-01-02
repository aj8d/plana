// The standalone measurement uses the same Prompt API and planner as the app.
// Do not use the team demo's model substitutions here.
import { resolve } from 'node:path';

const output = process.argv[2];
if (!output) throw new Error('出力ファイル名を指定してください。');
const mode = process.argv.includes('--hybrid') ? 'hybrid' : process.argv.includes('--intent') ? 'intent' : 'plan';
const titles = { hybrid: 'Planaで組んだ予定', intent: '希望の読み取り', plan: '今日の予定' };
const bundle = await Bun.build({
  entrypoints: [resolve(import.meta.dir, 'entry.tsx')],
  target: 'browser', format: 'iife', minify: true,
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env.PLANA_DAY_MODE': JSON.stringify(mode === 'hybrid' && process.argv.includes('--holdout') ? 'holdout' : mode),
  },
});
if (!bundle.success) throw new AggregateError(bundle.logs, '測定ページを作成できませんでした。');
const script = await bundle.outputs.find(f => f.path.endsWith('.js'))?.text();
const css = await bundle.outputs.find(f => f.path.endsWith('.css'))?.text();
if (bundle.outputs.length !== 2 || !script?.includes('LanguageModel') || !css) {
  throw new Error('測定用のスクリプトとスタイルを単体化できませんでした。');
}
await Bun.write(output, `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titles[mode]}を測定 | Plana</title>
<style>
*{box-sizing:border-box}body{margin:0}button{font:inherit;cursor:pointer;color:inherit;border:none;background:none}
button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid #4f6d9f}
${css}
</style></head><body><div id="root"></div>
<script>${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`);
