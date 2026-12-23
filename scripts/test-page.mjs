// Builds the whole site into one HTML file to try out by double-clicking it: node scripts/test-page.mjs <out.html>
// It shows a copy of the live gallery list taken now, and it can't send anything: every call to the forms server is
// answered inside the page.
import fs from 'node:fs';
import { build, loadEnv } from 'vite';

const out = process.argv[2], live = loadEnv('production', '.', 'VITE_').VITE_FORMS_ENDPOINT.replace(/\/$/, ''), dir = 'node_modules/.test-page';
const gallery = await (await fetch(live + '/gallery')).text();
process.env.VITE_FORMS_ENDPOINT = 'https://test-copy.invalid';
await build({
  logLevel: 'warn', base: './',
  build: { outDir: dir, emptyOutDir: true, assetsInlineLimit: 1e8, cssCodeSplit: false, chunkSizeWarningLimit: 1e5, modulePreload: false, rollupOptions: { output: { codeSplitting: false } } },
  plugins: [{ name: 'home-page-only', enforce: 'post', config: c => { c.build.rollupOptions.input = { home: 'index.html' }; } }],
});
const assets = fs.readdirSync(dir + '/assets'), read = x => fs.readFileSync(`${dir}/assets/${assets.find(f => f.endsWith(x))}`, 'utf8');
const shim = `const f=window.fetch;window.fetch=(u,o)=>String(u).startsWith('https://test-copy.invalid')?(String(u).endsWith('/gallery')?Promise.resolve(new Response(${JSON.stringify(gallery)})):Promise.reject(new Error('This is a test copy, so nothing is sent.'))):f(u,o);`;
const safe = s => s.replace(/<\/(script|style)/gi, '<\\/$1');
let html = fs.readFileSync(dir + '/index.html', 'utf8').replace(/<script[^>]*src="[^"]*assets[^"]*"[^>]*><\/script>/g, '').replace(/<link[^>]*href="[^"]*assets[^"]*\.css"[^>]*>/g, '');
html = html.replace('</head>', () => `<meta name="robots" content="noindex"><style>${safe(read('.css'))}</style><script>${safe(shim)}</script></head>`).replace('</body>', () => `<script type="module">${safe(read('.js'))}</script></body>`);
fs.writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(2) + ' MB');
