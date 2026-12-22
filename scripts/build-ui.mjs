// Bundles the UI (src/ui/main.ts and what it imports) into public/app.js, an ES module. The catalogs
// (locales/ui/<lang>.json) and the fancy-name words (locales/fancy/<lang>.json) are not in it: each is a chunk of its
// own in public/chunks/ (named by its content hash), and the page loads only its language's (and the fallbacks: English, then French).
// public/app.js and public/chunks/ are generated: they are git-ignored. npm run dev and npm run deploy build them first.
// Usage: node scripts/build-ui.mjs [--watch]
import { rmSync } from 'node:fs';
import * as esbuild from 'esbuild';

const options = {
  entryPoints: [new URL('../src/ui/main.ts', import.meta.url).pathname],
  outdir: new URL('../public/', import.meta.url).pathname,
  entryNames: 'app',
  chunkNames: 'chunks/[name].[hash]',
  bundle: true,
  splitting: true,
  format: 'esm',
  // A catalog chunk is its JSON as a string (JSON.parse is faster than a JS object literal, and half the size).
  loader: { '.json': 'text' },
  target: 'es2022',
  charset: 'utf8',
  logLevel: 'warning',
};

export async function buildUi() {
  rmSync(new URL('../public/chunks/', import.meta.url), { recursive: true, force: true });
  await esbuild.build(options);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--watch')) {
    const ctx = await esbuild.context({ ...options, logLevel: 'info' });
    await ctx.watch();
    console.log('Watching src/ui/ → public/app.js');
  } else {
    await buildUi();
    console.log('public/app.js ready');
  }
}
