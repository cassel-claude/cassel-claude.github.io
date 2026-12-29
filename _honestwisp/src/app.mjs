import { applicable, GROUPS } from './controls.mjs';
import { assess, buildPlan, emptyAnswers, longDate, missing, STATUS } from './plan.mjs';
import { readLicence } from './licence.mjs';

/* global __CHECKOUT_URL__, __LICENCE_PUBLIC_KEY__, __DEMO__, __SUPPORT_EMAIL__ */
const KEY = 'honestwisp.answers.v1', LIC = 'honestwisp.licence';
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del: k => { try { localStorage.removeItem(k); } catch { /* storage is off */ } },
};
const count = name => { try { window.va?.('event', { name }); } catch { /* counting is optional */ } };

let A = load(), step = 0, licence = null, message = '', begun = false;

function load(text = store.get(KEY)) {
  const base = emptyAnswers();
  try {
    const saved = JSON.parse(text);
    if (!saved || typeof saved !== 'object') return base;
    // Keep only known fields of the expected type, so an old or damaged file cannot break the page.
    for (const k of Object.keys(base)) if (saved[k] !== undefined && typeof saved[k] === typeof base[k] && Array.isArray(saved[k]) === Array.isArray(base[k])) base[k] = saved[k];
    base.controls = Object.fromEntries(Object.entries(base.controls || {}).filter(([, v]) => STATUS[v]));
    return base;
  } catch { return base; }
}
const save = () => store.set(KEY, JSON.stringify(A));

const STATES = 'Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Puerto Rico,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming'.split(',');
const SERVICES = ['Individual tax returns', 'Business tax returns', 'Bookkeeping', 'Payroll', 'Tax planning and advice'];

const err = id => `<p class="err" id="e-${id}" role="alert"></p>`;
const text = (k, label, o = {}) => `<div class="field"><label for="${k}">${label}${o.optional ? ' <span class="small">(optional)</span>' : ''}</label>${o.help ? `<p class="help">${o.help}</p>` : ''}<input id="${k}" data-k="${k}" type="${o.type || 'text'}" ${o.attrs || ''} value="${esc(A[k])}" autocomplete="off">${err(k)}</div>`;
const select = (k, label, opts, help) => `<div class="field"><label for="${k}">${label}</label>${help ? `<p class="help">${help}</p>` : ''}<select id="${k}" data-k="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}"${String(A[k]) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${err(k)}</div>`;
const radios = (k, label, opts, help) => `<fieldset><legend>${label}</legend>${help ? `<p class="help">${help}</p>` : ''}${opts.map(([v, t], i) => `<label class="pick"><input type="radio" name="${k}" id="${i ? `${k}-${v}` : k}" data-k="${k}" data-redraw value="${v}"${A[k] === v ? ' checked' : ''}>${t}</label>`).join('')}${err(k)}</fieldset>`;
const check = (k, label, redraw) => `<label class="pick"><input type="checkbox" id="${k}" data-k="${k}"${redraw ? ' data-redraw' : ''}${A[k] ? ' checked' : ''}>${label}</label>`;
const rows = (k, cols, add) => `${(A[k] || []).map((r, i) => `<div class="row">${cols.map(([c, l]) => `<label>${l}<input id="${k}-${i}-${c}" data-list="${k}" data-i="${i}" data-c="${c}" value="${esc(r[c])}" autocomplete="off"></label>`).join('')}<button type="button" class="plain" data-act="remove" data-list="${k}" data-i="${i}" aria-label="Remove ${esc(r.name || `row ${i + 1}`)}">Remove</button></div>`).join('')}<button type="button" class="plain" data-act="add" data-list="${k}">${add}</button>`;

const STEPS = [
  { title: 'Your firm', body: () => text('firm', 'Firm name', { help: 'If you work under your own name, enter that.' })
      + text('dba', 'Doing business as', { optional: 1 })
      + `<div class="pair">${text('address', 'Street address', { optional: 1 })}${text('city', 'City, state and ZIP', { optional: 1 })}${text('phone', 'Phone', { optional: 1, type: 'tel' })}${select('state', 'State', [['', 'Choose a state'], ...STATES.map(s => [s, s])])}</div>`
      + `<fieldset><legend>Services you offer</legend>${SERVICES.map((s, i) => `<label class="pick"><input type="checkbox" id="svc-${i}" data-svc="${esc(s)}"${A.services.includes(s) ? ' checked' : ''}>${s}</label>`).join('')}</fieldset>`
      + radios('consumers', 'How many people do you hold information on?', [['under', 'Fewer than 5,000'], ['over', '5,000 or more']], 'Count everyone whose information you still keep, including past clients, spouses and dependents. It is not the number of returns you file in a year.')
      + text('effective', 'Date the plan takes effect', { type: 'date', help: 'Due dates for open items are counted from this day.' }) },
  { title: 'Who is in charge', body: () => radios('qiType', 'Who will be responsible for security?', [['owner', 'I will, as the owner'], ['employee', 'Someone who works for the firm'], ['vendor', 'An outside provider']], 'The Rule calls this person the Qualified Individual. No degree or certificate is required.')
      + text('qiName', 'Their full name')
      + (A.qiType === 'vendor' ? text('qiCompany', 'Their company', { optional: 1 }) + text('seniorName', 'Who in your firm oversees them?', { help: 'The Rule requires a named person inside the firm.' }) : text('qiTitle', 'Their title', { optional: 1 }))
      + radios('staffCount', 'Who else can see client information?', [['solo', 'Nobody. I work alone.'], ['team', 'Other people work here, at least part of the year.']])
      + (A.staffCount === 'team' ? `<fieldset><legend>People with access <span class="small">(you can also fill this in later)</span></legend>${rows('staff', [['name', 'Name'], ['role', 'Role'], ['access', 'What they can open']], 'Add a person')}</fieldset>${check('seasonal', 'Some of them are seasonal')}` : '') },
  { title: 'Where client data lives', body: () => `<div class="pair">${text('computers', 'Number of office computers', { type: 'number', attrs: 'min="1" max="500" inputmode="numeric"' })}${text('taxSoftware', 'Tax software', { optional: 1 })}${text('email', 'Email provider', { optional: 1 })}${A.cloud ? text('storage', 'Cloud storage or portal name', { optional: 1 }) : ''}</div>`
      + `<fieldset><legend>Tick everything you use for client work</legend>${check('cloud', 'Cloud storage or a client portal', 1)}${check('remote', 'Working from outside the office', 1)}${check('paper', 'Paper client files', 1)}${check('phones', 'Phones or tablets')}${check('server', 'A file server in the office')}${check('usb', 'External or USB drives')}</fieldset>`
      + select('retention', 'How long do you keep client tax files?', [[3, '3 years'], [4, '4 years'], [5, '5 years'], [6, '6 years'], [7, '7 years'], [10, '10 years']], 'Preparers must keep a copy or list of returns for at least three years.') },
  { title: 'What is in place today', body: () => {
      let group = '';
      return `<p>Answer for how things are today. "No" is a useful answer, because it becomes a dated item instead of a false statement.</p>${applicable(A).map(c => {
        const head = c.group === group ? '' : `<h3>${GROUPS[group = c.group]}</h3>`;
        return `${head}<fieldset class="control"><legend>${esc(c.q)}</legend>${c.help ? `<p class="help">${esc(c.help)}</p>` : ''}<div class="trio">${[['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']].map(([v, t], i) => `<label><input type="radio" name="${c.id}" id="${i ? `${c.id}-${v}` : c.id}" data-control="${c.id}" value="${v}"${A.controls[c.id] === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>${err(c.id)}</fieldset>`;
      }).join('')}`; } },
  { title: 'Who you would call', body: () => `<p>These go on the one-page breach sheet. Leave blank anything you don't have yet.</p>${text('itContact', 'IT support name and phone', { optional: 1 })}${text('insurer', 'Cyber insurer and policy number', { optional: 1 })}${text('attorney', 'Attorney name and phone', { optional: 1 })}<fieldset><legend>Other companies that handle client information <span class="small">(optional)</span></legend><p class="help">Your tax software, email, storage and IT support are already included. Add others, such as payroll, e-signature or answering services.</p>${rows('vendors', [['name', 'Company'], ['service', 'Service'], ['data', 'What they hold']], 'Add a company')}</fieldset>` },
];

function draw(focus) {
  if (step === STEPS.length) { drawResult(); if (focus) document.getElementById('result-h')?.focus(); return; }
  const s = STEPS[step];
  app.innerHTML = `${message ? `<div class="notice" role="status"><p>${esc(message)}</p></div>` : ''}
    <ol class="steps" aria-hidden="true">${STEPS.map((_, i) => `<li class="${i <= step ? 'on' : ''}"></li>`).join('')}</ol>
    <p class="small">Step ${step + 1} of ${STEPS.length}. Your answers stay on this computer.</p>
    <h2 id="step-h" tabindex="-1">${s.title}</h2>
    <form novalidate>${s.body()}
      <div class="nav">${step ? '<button type="button" class="plain" data-act="back">Back</button>' : ''}<button type="submit">${step === STEPS.length - 1 ? 'See my results' : 'Continue'}</button></div>
      <div class="nav"><button type="button" class="link" data-act="open">Open saved answers</button>${begun || store.get(KEY) ? '<button type="button" class="link" data-act="clear">Clear my answers</button>' : ''}<input type="file" id="file" accept=".json" hidden></div>
    </form>`;
  if (focus) document.getElementById('step-h').focus();
}

function redraw(id) { draw(); document.getElementById(id)?.focus(); }

const html = {
  cover: b => `<p><b>${esc(b.firm)}</b>${b.dba ? `<br>Doing business as ${esc(b.dba)}` : ''}</p><h1>${esc(b.title)}</h1><p>${b.lines.map(esc).join('<br>')}</p><div class="scroll"><table>${b.facts.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table></div>`,
  h1: b => `<h2>${esc(b.text)}</h2>`, h2: b => `<h3>${esc(b.text)}</h3>`, p: b => `<p>${esc(b.text)}</p>`,
  ul: b => `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`, ol: b => `<ol>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ol>`,
  table: b => `<div class="scroll" tabindex="0" role="region" aria-label="${esc(b.head[0])} table"><table><thead><tr>${b.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
  control: b => { const t = `<b>${esc(b.status)}.</b> ${esc(b.text)}`; return `<p>${b.status === 'In place' ? t : `<mark>${t}</mark>`} <span class="cite">[${esc(b.cite)}]</span></p>`; },
  open: b => `<p><b>${b.n}. ${esc(b.title)}</b><br>Due ${esc(b.due)}. ${esc(b.status)}. Owner: ${esc(b.owner)}.<br>${esc(b.fix)}</p>`,
  sign: b => b.rows.map(n => `<p>______________________________<br>${esc(n)}</p>`).join(''), note: b => `<p class="cite">${esc(b.text)}</p>`,
};

function drawResult() {
  const { open, inPlace, total } = assess(A), plan = buildPlan(A), full = !!licence;
  const cut = full ? plan.length : plan.findIndex(b => b.t === 'h1' && b.text.startsWith('4.'));
  const buy = `<div class="buy"><h3>Get the finished plan</h3><p class="price">$79</p><p>A Word document of about ${open.length > 8 ? 14 : 13} pages with everything you entered filled in: risk assessment, safeguards, breach sheet, staff rules, vendor and device lists, logs, and the cross-reference to the Rule. One firm, 12 months of changes, no automatic renewal, 30-day refund.</p>${__CHECKOUT_URL__ ? `<a class="btn" id="buy" href="${esc(__CHECKOUT_URL__)}">Buy the plan for $79</a>` : '<p><b>Checkout is not open yet.</b></p>'}
      <details><summary>I already have a license key</summary><div class="field"><label for="key">License key</label><input id="key" autocomplete="off">${err('key')}</div><button type="button" class="plain" data-act="key">Use this key</button></details></div>`;
  const got = `<div class="buy"><h3>${__DEMO__ ? 'Preview: the paid plan is unlocked' : 'Your plan is ready'}</h3><p>Read it, correct anything that isn't right, then sign it. Fill in the blank rows by hand or in Word.</p><div class="nav"><button type="button" data-act="docx">Download the plan (Word)</button>${licence?.raw ? '<button type="button" class="plain" data-act="copykey">Copy my license key</button>' : ''}</div>${licence?.raw ? `<p class="small">Keep the key to use HonestWISP on another computer or after clearing this browser. It works until ${longDate(new Date(licence.exp * 1000).toISOString().slice(0, 10))}.</p>` : ''}<p class="err" id="e-docx" role="alert"></p></div>`;
  app.innerHTML = `${message ? `<div class="notice" role="status"><p>${esc(message)}</p></div>` : ''}
    <h2 id="result-h" tabindex="-1">Results for ${esc(A.firm)}</h2>
    <div class="score"><b>${inPlace} of ${total}</b><p>${open.length ? `safeguards are in place. ${open.length === 1 ? 'One is' : `${open.length} are`} open, and the first is due ${longDate(open[0].due)}.` : 'safeguards are in place. Nothing is open.'}</p></div>
    ${full ? got : ''}
    ${open.length ? `<h3>What to fix, in order</h3>${open.map(o => `<div class="fix"><h3><span>${esc(o.todo[0].toUpperCase() + o.todo.slice(1))}</span><time datetime="${o.due}">${longDate(o.due)}</time></h3><p>${esc(o.risk)}</p><p>${esc(o.fix)}</p></div>`).join('')}` : ''}
    ${full ? '' : buy}
    <h3>${full ? 'Your plan' : 'The start of your plan'}</h3>
    <div class="doc${full ? '' : ' fade'}">${plan.slice(0, cut).map(b => html[b.t](b)).join('')}</div>
    <div class="nav"><button type="button" class="plain" data-act="back">Change my answers</button><button type="button" class="plain" data-act="export">Save my answers to a file</button><button type="button" class="link" data-act="clear">Clear my answers</button></div>`;
}

async function saveFile(name, blob) {
  if (__DEMO__ && window.claude?.use) {
    const d = await window.claude.use('downloads');
    if (d) return d.save({ filename: name, data: blob });
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const slug = () => (A.firm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'firm');

const actions = {
  back() { message = ''; step = step === STEPS.length ? 3 : step - 1; go(); },
  add(el) { A[el.dataset.list].push({}); save(); redraw(`${el.dataset.list}-${A[el.dataset.list].length - 1}-name`); },
  remove(el) { A[el.dataset.list].splice(+el.dataset.i, 1); save(); draw(); app.querySelector(`[data-act=add][data-list=${el.dataset.list}]`)?.focus(); },
  clear(el) {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Press again to delete your answers'; return; }
    store.del(KEY); A = emptyAnswers(); begun = false; step = 0; message = 'Your answers were deleted from this browser.'; go();
  },
  open() { document.getElementById('file').click(); },
  export() { return saveFile(`honestwisp-answers-${slug()}.json`, new Blob([JSON.stringify(A, null, 1)], { type: 'application/json' })).catch(() => {}); },
  async docx(el) {
    const e = document.getElementById('e-docx'); e.textContent = ''; el.disabled = true; el.textContent = 'Building your plan';
    try { const { toBlob } = await import('./docx.mjs'); await saveFile(`written-information-security-plan-${slug()}.docx`, await toBlob(buildPlan(A))); count('plan_downloaded'); }
    catch (x) { console.error(x); e.textContent = `The file could not be saved. Try again${__SUPPORT_EMAIL__ ? `, or write to ${__SUPPORT_EMAIL__}` : ''}.`; }
    el.disabled = false; el.textContent = 'Download the plan (Word)';
  },
  async key() {
    const raw = document.getElementById('key').value, found = await readLicence(raw, __LICENCE_PUBLIC_KEY__);
    if (!found) { document.getElementById('e-key').textContent = 'That key is not valid or has expired. Paste the whole key, including the dot in the middle.'; return; }
    useLicence(raw.trim(), found); message = 'Your license is active.'; go();
  },
  async copykey(el) { try { await navigator.clipboard.writeText(licence.raw); el.textContent = 'Copied'; } catch { el.textContent = licence.raw; } },
};
function useLicence(raw, data) { licence = { ...data, raw }; store.set(LIC, raw); }
function go() { draw(true); app.scrollIntoView({ block: 'start' }); }

app.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) actions[el.dataset.act](el); });
function take(e) {
  const el = e.target, d = el.dataset;
  if (el.id === 'file' || el.id === 'key') return;
  begun = true;
  if (d.control) A.controls[d.control] = el.value;
  else if (d.svc) A.services = SERVICES.filter((s, i) => document.getElementById(`svc-${i}`).checked);
  else if (d.list) A[d.list][+d.i][d.c] = el.value;
  else if (d.k) A[d.k] = el.type === 'checkbox' ? el.checked : d.k === 'computers' || d.k === 'retention' ? Math.max(1, Math.min(500, Math.round(+el.value) || 1)) : el.value;
  else return;
  save();
  const er = document.getElementById(`e-${d.control || d.k}`); if (er) er.textContent = '';
}
app.addEventListener('input', take);
app.addEventListener('change', async e => {
  if (e.target.id === 'file') {
    const f = e.target.files[0]; if (!f) return;
    let ok = false; try { const v = JSON.parse(await f.text()); ok = v && typeof v === 'object' && 'controls' in v; if (ok) A = load(JSON.stringify(v)); } catch { /* not a saved file */ }
    message = ok ? 'Your saved answers are open. Check each step, because things may have changed.' : 'That file is not a HonestWISP answers file.';
    if (ok) { save(); step = 0; } return go();
  }
  if (e.target.dataset.redraw !== undefined) { const t = e.target; take(e); redraw(t.id); }
});
app.addEventListener('submit', e => {
  e.preventDefault();
  const last = step === STEPS.length - 1, bad = missing(A).filter(m => last || m.step === step);
  if (bad.length) {
    if (bad[0].step !== step) { step = bad[0].step; draw(); }
    for (const b of bad.filter(b => b.step === step)) { const el = document.getElementById(`e-${b.id}`); if (el) el.textContent = step === 3 ? 'Choose an answer.' : b.msg; }
    const first = document.getElementById(bad[0].id); first?.focus(); first?.closest('fieldset, .field')?.scrollIntoView({ block: 'center' });
    return;
  }
  message = ''; step++; if (step === STEPS.length) count('check_completed'); go();
});

(async () => {
  if (__DEMO__) licence = { demo: true };
  else { const raw = store.get(LIC), data = raw && await readLicence(raw, __LICENCE_PUBLIC_KEY__); if (data) licence = { ...data, raw }; }
  const session = new URLSearchParams(location.search).get('session_id');
  if (session && !__DEMO__) {
    app.innerHTML = '<p role="status">Confirming your payment</p>'; app.scrollIntoView();
    let unlocked = false;
    try {
      const r = await fetch(`/api/unlock?session_id=${encodeURIComponent(session)}`), body = await r.json();
      const data = r.ok && await readLicence(body.licence, __LICENCE_PUBLIC_KEY__);
      if (data) { useLicence(body.licence, data); unlocked = true; }
    } catch { /* reported below */ }
    if (unlocked) history.replaceState(null, '', location.pathname);
    message = unlocked ? 'Thank you. Your payment went through and the plan is unlocked.'
      : `We could not confirm your payment. Reload this page to try again. If you were charged, write to ${__SUPPORT_EMAIL__} and we will sort it out.`;
    if (!missing(A).length) step = STEPS.length;
    return go();
  }
  if (licence && !missing(A).length && !__DEMO__) step = STEPS.length;
  draw();
})();
