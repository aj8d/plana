import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(new URL('../package.json', import.meta.url));
const { dependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const missing = [...Object.keys(dependencies), 'vite'].filter((name) => {
  // Firebase exposes service entry points through subpath exports.
  const entry = name === 'firebase' ? 'firebase/app' : name;
  try { require.resolve(entry); return false; } catch { return true; }
});

if (missing.length) {
  console.error(`\n必要なパッケージが見つかりません: ${missing.join(', ')}\nplanaフォルダで bun i を実行してから、bun run dev をやり直してください。\n`);
  process.exit(1);
}
