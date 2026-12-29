// Builds dist/ (production) or dist-demo/ (one self-contained page, unlocked).
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { buildPlan } from '../src/plan.mjs';
import { toBuffer } from '../src/docx.mjs';
import { soloSample } from '../test/fixtures.mjs';

const demo = process.argv.includes('--demo');
const env = process.env, out = demo ? 'dist-demo' : 'dist';
const need = ['CHECKOUT_URL', 'LICENCE_PUBLIC_KEY', 'SELLER_NAME', 'SUPPORT_EMAIL', 'LEGAL_DATE'];
const lacking = need.filter(k => !env[k]);
if (!demo && lacking.length) { console.error(`Set these before a production build: ${lacking.join(', ')}`); process.exit(1); }
if (!demo && !/^https:\/\/buy\.stripe\.com\//.test(env.CHECKOUT_URL)) { console.error('CHECKOUT_URL must be a Stripe payment link.'); process.exit(1); }

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const seller = demo ? 'Preview copy.' : `Sold by ${esc(env.SELLER_NAME)}. <a href="mailto:${esc(env.SUPPORT_EMAIL)}">${esc(env.SUPPORT_EMAIL)}</a>.`;
const define = { __DEMO__: String(demo), __CHECKOUT_URL__: JSON.stringify(demo ? '' : env.CHECKOUT_URL), __LICENCE_PUBLIC_KEY__: JSON.stringify(demo ? '' : env.LICENCE_PUBLIC_KEY), __SUPPORT_EMAIL__: JSON.stringify(demo ? '' : env.SUPPORT_EMAIL) };
// docx only calls require('buffer') where atob is missing, which is never true in a browser.
const external = ['buffer'];
const font = 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2';

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
let index = await readFile('site/index.html', 'utf8');
const css = await readFile('site/style.css', 'utf8');
const fill = (h, head, scripts) => h.replace('<!--head-->', () => head).replace('<!--scripts-->', () => scripts).replaceAll('<!--seller-->', () => seller).replace('<!--legaldate-->', () => esc(env.LEGAL_DATE || 'at launch'));

if (demo) {
  const js = await build({ entryPoints: ['src/app.mjs'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, external, define });
  const face = (await readFile(font)).toString('base64');
  index = index.replace(/<title>[\s\S]*?<\/title>/, '<title>HonestWISP preview</title>\n<meta name="claude:search" content="A working preview of a written information security plan builder for tax preparers. A person answers questions about their office, sees which safeguards are missing, and downloads the finished plan as a Word file. Yellow and white, like a tax form with sign-here tabs.">')
    .replace(/<p><a href="sample-plan.docx"[\s\S]*?<\/p>/, '').replace(' <a href="legal.html">Terms, privacy and refunds</a>', '');
  await writeFile(`${out}/index.html`, fill(index, `<style>${css.replace('url(archivo.woff2)', `url(data:font/woff2;base64,${face})`)}</style>`, `<script>${js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>`));
} else {
  await build({ entryPoints: ['src/app.mjs'], bundle: true, minify: true, format: 'esm', splitting: true, target: 'es2022', outdir: out, external, define });
  await cp(font, `${out}/archivo.woff2`);
  await writeFile(`${out}/style.css`, css);
  const head = '<link rel="stylesheet" href="style.css">\n<link rel="icon" href="icon.svg" type="image/svg+xml">';
  const visits = '<script defer src="/_vercel/insights/script.js"></script>';
  await writeFile(`${out}/index.html`, fill(index, head, `<script type="module" src="app.js"></script>\n${visits}`));
  await writeFile(`${out}/legal.html`, fill(await readFile('site/legal.html', 'utf8'), head, visits));
  await cp('site/icon.svg', `${out}/icon.svg`);
  await writeFile(`${out}/sample-plan.docx`, await toBuffer(buildPlan(soloSample())));
}
console.log(`Built ${out}/`);
