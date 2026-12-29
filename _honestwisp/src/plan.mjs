// Turns questionnaire answers into a plan: a flat list of blocks that both the
// on-screen preview and the Word export render. Pure functions, no DOM.
import { CONTROLS, GROUPS, applicable } from './controls.mjs';

export const RULE_REVIEWED = '2026-12-29';

export const STATUS = { yes: 'In place', partly: 'Partly in place', no: 'Not yet in place' };

export function emptyAnswers(today = localToday()) {
  return {
    firm: '', dba: '', address: '', city: '', phone: '', state: '', services: ['Individual tax returns'],
    consumers: '', effective: today,
    qiType: 'owner', qiName: '', qiTitle: 'Owner', qiCompany: '', seniorName: '',
    staffCount: 'solo', seasonal: false, staff: [],
    computers: 1, phones: false, server: false, cloud: true, remote: false, paper: true, usb: false,
    taxSoftware: '', email: '', storage: '', retention: 7,
    controls: {}, vendors: [],
    itContact: '', insurer: '', attorney: '',
  };
}

export function localToday(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Date-only strings are handled as calendar dates (UTC on both sides), so no
// time zone can shift a deadline by a day.
const utc = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const addDays = (iso, n) => { const d = utc(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function addYear(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
export const longDate = iso => utc(iso).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && utc(s).toISOString().slice(0, 10) === s;
const clean = s => String(s ?? '').trim();

// What still has to be answered before a plan can be produced.
export function missing(a) {
  const out = [];
  if (!clean(a.firm)) out.push({ step: 0, id: 'firm', msg: 'Enter the name of your firm.' });
  if (!a.consumers) out.push({ step: 0, id: 'consumers', msg: 'Choose how many people you hold information on.' });
  if (!isDate(a.effective)) out.push({ step: 0, id: 'effective', msg: 'Enter the date the plan takes effect.' });
  if (!clean(a.qiName)) out.push({ step: 1, id: 'qiName', msg: 'Name the person in charge of the plan.' });
  if (a.qiType === 'vendor' && !clean(a.seniorName)) out.push({ step: 1, id: 'seniorName', msg: 'Name the person in your firm who oversees the outside provider.' });
  for (const c of applicable(a)) if (!STATUS[a.controls[c.id]]) out.push({ step: 3, id: c.id, msg: c.q });
  return out;
}

export function assess(a) {
  const items = applicable(a).map(c => ({ ...c, answer: a.controls[c.id], due: addDays(a.effective, c.days) }));
  const open = items.filter(i => i.answer !== 'yes')
    .sort((x, y) => x.due.localeCompare(y.due) || rank(x) - rank(y));
  return { items, open, inPlace: items.length - open.length, total: items.length };
}
const rank = i => ({ High: 0, Medium: 1, Low: 2 })[i.impact];
const LIKELIHOOD = { yes: 'Low', partly: 'Medium', no: 'High' };

const list = xs => xs.length < 2 ? xs.join('') : xs.length === 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

export function allVendors(a) {
  const base = [
    [a.taxSoftware, 'Tax preparation software', 'Tax returns and source data'],
    [a.email, 'Email', 'Client messages and attachments'],
    [a.cloud && a.storage, 'Cloud storage or client portal', 'Client documents'],
    [a.itContact, 'IT support', 'Possible access to office systems'],
  ].filter(v => clean(v[0])).map(([name, service, data]) => ({ name: clean(name), service, data }));
  const extra = (a.vendors || []).filter(v => clean(v.name)).map(v => ({ name: clean(v.name), service: clean(v.service) || 'Not stated', data: clean(v.data) || 'Not stated' }));
  return [...base, ...extra];
}

export function buildPlan(a) {
  const gaps = missing(a);
  if (gaps.length) throw new Error(`Answers are incomplete: ${gaps.map(g => g.id).join(', ')}`);

  const { items, open, inPlace, total } = assess(a);
  const firm = clean(a.firm), qi = clean(a.qiName), solo = a.staffCount === 'solo', small = a.consumers === 'under';
  const review = addYear(a.effective);
  const vendors = allVendors(a);
  const b = [];
  const h1 = (text, brk) => b.push({ t: 'h1', text, brk: !!brk });
  const h2 = text => b.push({ t: 'h2', text });
  const p = text => b.push({ t: 'p', text });
  const ul = xs => b.push({ t: 'ul', items: xs });
  const ol = xs => b.push({ t: 'ol', items: xs });
  const table = (head, rows, widths) => b.push({ t: 'table', head, rows, widths });
  const note = text => b.push({ t: 'note', text });
  const blankRows = (n, cols) => Array.from({ length: n }, () => Array(cols).fill(''));
  const control = i => ({ t: 'control', status: STATUS[i.answer], cite: i.cite,
    text: [i.answer === 'yes' ? i.done : `The firm will ${i.todo} by ${longDate(i.due)}.`, i.keep].filter(Boolean).join(' ') });

  b.push({ t: 'cover', title: 'Written Information Security Plan', firm, dba: clean(a.dba),
    lines: [clean(a.address), clean(a.city), clean(a.phone)].filter(Boolean),
    facts: [['Effective', longDate(a.effective)], ['Next review due', longDate(review)], ['Qualified Individual', qi],
      ['Safeguards in place', `${inPlace} of ${total}`], ['Open items', open.length ? `${open.length}, listed in Appendix A` : 'None']] });

  h1('1. Purpose and scope', true);
  p(`${firm} prepares tax returns and holds personal and financial information about its clients. This plan sets out how the firm protects that information, who is responsible, and what the firm will do if something goes wrong. It is the firm's written information security program under the Federal Trade Commission's Safeguards Rule, 16 CFR Part 314.`);
  p(`It covers all client information the firm holds, on paper or electronically, for current and former clients${solo ? '' : ', and applies to everyone who works for the firm, including temporary and contract workers'}. The services covered are ${list((a.services.length ? a.services : ['tax return preparation']).map(s => s.toLowerCase()))}.`);
  p('This plan describes the firm as it is on the effective date. Where a safeguard is not fully in place, the plan says so and sets a date to finish it. Statements marked "In place" reflect the firm\'s own answers and should be corrected at once if they stop being true.');
  p(small
    ? 'The firm holds information on fewer than 5,000 consumers. Under 16 CFR 314.6 it is therefore exempt from four parts of the Rule: the written risk assessment (314.4(b)(1)), penetration testing and vulnerability assessments (314.4(d)(2)), the written incident response plan (314.4(h)) and the annual written report (314.4(i)). The firm has chosen to include a risk assessment and an incident response plan because both are useful in practice. If the count reaches 5,000, the firm will update this plan.'
    : 'The firm holds information on 5,000 or more consumers, so every element of 16 CFR 314.4 applies, including the written risk assessment, penetration testing and vulnerability assessments, the written incident response plan and the annual written report.');

  h1('2. Who is responsible');
  p(a.qiType === 'vendor'
    ? `The Qualified Individual is ${qi}${clean(a.qiCompany) ? ` of ${clean(a.qiCompany)}` : ''}, an outside service provider. ${clean(a.seniorName)} directs and oversees the provider for the firm. The firm remains responsible for complying with the Rule and requires the provider to maintain an information security program that protects the firm.`
    : `The Qualified Individual is ${qi}${clean(a.qiTitle) ? `, ${clean(a.qiTitle)}` : ''}. This person oversees, carries out and enforces this plan.`);
  p('The Qualified Individual will:');
  ul(['keep this plan accurate and complete the open items in Appendix A by their dates',
    'approve new systems and vendors before they are used for client information',
    solo ? 'complete security training at least once a year' : 'make sure that everyone with access to client information is trained and has signed Appendix E',
    'keep up with changes in security threats and how to counter them',
    'lead the response to any security incident',
    small ? `review the whole plan by ${longDate(review)} and at least once a year after that`
      : `review the whole plan by ${longDate(review)} and report in writing at least once a year to ${a.qiType === 'owner' ? 'the firm\'s governing body or, if there is none, keep the report on file as the senior officer responsible' : 'the firm\'s governing body or the senior officer responsible for the program'}`]);
  if (!solo) {
    const staff = (a.staff || []).filter(s => clean(s.name));
    h2('People with access to client information');
    if (staff.length) table(['Name', 'Role', 'Access'], staff.map(s => [clean(s.name), clean(s.role), clean(s.access)]), [35, 30, 35]);
    else { p('Complete this table before adopting the plan.'); table(['Name', 'Role', 'Access'], blankRows(5, 3), [35, 30, 35]); }
    if (a.seasonal) p('Seasonal staff are given accounts only for the period they work. Their access ends on their last day.');
  }

  h1('3. What the firm holds and where');
  p('The firm collects names, addresses, dates of birth, Social Security and taxpayer identification numbers, income and employment records, bank details, and copies of returns and supporting documents. It uses this information only to provide the services its clients ask for, or as the law requires.');
  ul([
    `${a.computers} office computer${Number(a.computers) === 1 ? '' : 's'}`,
    a.server && 'A file server at the office',
    clean(a.taxSoftware) && `Tax software: ${clean(a.taxSoftware)}`,
    clean(a.email) && `Email: ${clean(a.email)}`,
    a.cloud && `Cloud storage or client portal${clean(a.storage) ? `: ${clean(a.storage)}` : ''}`,
    a.phones && 'Phones or tablets used for client work',
    a.usb && 'External drives',
    a.paper && 'Paper client files',
  ].filter(Boolean));
  p(a.remote ? 'Client information is also accessed from outside the office. The safeguards in this plan apply wherever the work is done.' : 'Client information is not accessed from outside the office. The Qualified Individual must approve any change to this and update the plan first.');
  p('Appendix B lists each device and system.');

  h1('4. Risk assessment');
  p('The firm assessed the risks to the security, confidentiality, integrity and availability of client information. Impact is rated by the harm to clients if the event happened. Likelihood is rated by the state of the related safeguard: low if in place, medium if partly in place, and high if not yet in place. A risk is accepted at its current level only where the safeguard is in place. Every other risk is to be reduced by completing the item in Appendix A.');
  table(['Risk', 'Likelihood', 'Impact', 'Response'],
    items.map(i => [i.risk, LIKELIHOOD[i.answer], i.impact, i.answer === 'yes' ? 'Controlled. Keep the safeguard in place.' : `Reduce by ${longDate(i.due)}.`]), [48, 13, 12, 27]);
  p('The assessment is repeated at least once a year, and whenever the firm changes how it works, adds a system that holds client information, or has a security incident.');

  h1('5. Safeguards');
  p('Each entry shows its status on the effective date and the part of the Rule it supports. If multi-factor authentication or encryption cannot be used somewhere, the Qualified Individual must first review an equally effective alternative, approve it in writing and record it in Appendix F.');
  for (const [key, title] of Object.entries(GROUPS)) {
    if (key === 'program') continue;
    const group = items.filter(i => i.group === key);
    if (!group.length) continue;
    h2(title);
    if (key === 'lifecycle') p(`The firm keeps client tax files for ${a.retention} years after filing. Federal law requires preparers to keep a copy or list of prepared returns for at least three years${Number(a.retention) > 3 ? '. The firm keeps them longer for legitimate business needs, such as answering client and IRS questions' : ''}. Other customer information is disposed of no later than two years after it was last used to serve the client, unless it is needed for business or legal reasons. The firm reviews this schedule yearly to avoid keeping data it does not need.`);
    group.forEach(i => b.push(control(i)));
  }

  h1('6. Testing, training and vendors');
  items.filter(i => i.group === 'program').forEach(i => b.push(control(i)));
  
  h1('7. Responding to an incident');
  p('An incident is any event in which client information may have been seen, taken, changed, lost or made unavailable without permission. Examples are a hijacked email account, a stolen laptop, ransomware, returns rejected because one was already filed, or more returns filed under the firm\'s EFIN than the firm prepared.');
  p(`The goals are to stop the harm, protect clients, meet reporting duties and prevent a repeat. ${qi} leads the response and has authority to disconnect systems, engage outside help and notify clients and agencies. ${solo ? '' : 'Anyone who suspects an incident must tell the Qualified Individual immediately. '}Appendix D is the step-by-step sheet to follow.`);
  p('Afterwards the firm will record what happened and what was done, fix the weakness that allowed it, and revise this plan.');
  h2('Reporting to the FTC');
  p('If unencrypted information about 500 or more consumers is acquired without authorization, the firm must notify the Federal Trade Commission as soon as possible and no later than 30 days after discovery, using the form on the FTC\'s website (16 CFR 314.4(j)). Encrypted information counts as unencrypted if the encryption key was also accessed. This duty applies to firms of every size.');
  p('If someone had unauthorized access to unencrypted information, the Rule presumes that they acquired it. The firm may treat it otherwise only if it has reliable evidence that the information was not, and could not reasonably have been, acquired. Discovery is the first day that anyone working for the firm knows of the event (16 CFR 314.2(m) and 314.4(j)(2)).');

  h1('8. Keeping the plan current');
  p(`The Qualified Individual reviews this plan by ${longDate(review)}, then at least yearly, and also after an incident, a failed test, or a material change in staff, systems, vendors or services. Each review is recorded in Appendix F.`);
  if (!small) p('The annual written report covers the overall status of this program and compliance with the Rule, along with risk assessment, risk decisions, vendors, test results, security events and the response to them, and recommended changes.');
  h2('Adoption');
  p(`${firm} adopts this plan effective ${longDate(a.effective)}.`);
  b.push({ t: 'sign', rows: a.qiType === 'vendor' ? [clean(a.seniorName), qi] : a.qiType === 'employee' ? ['Owner or senior officer', qi] : [qi] });

  h1('Appendix A. Open items', true);
  if (open.length) {
    p(`These ${open.length === 1 ? 'is the 1 safeguard' : `are the ${open.length} safeguards`} not fully in place on the effective date. Complete the earliest first, then write in the date finished.`.replace(/^These is/, 'This is'));
    open.forEach((i, n) => b.push({ t: 'open', n: n + 1, title: i.todo[0].toUpperCase() + i.todo.slice(1), due: longDate(i.due), status: STATUS[i.answer], cite: i.cite, owner: qi, fix: i.fix }));
  } else p('There were no open items on the effective date. Record new ones here as they are found.');

  h1('Appendix B. Devices and systems', true);
  p('List every device and system that holds or can reach client information. Do not write passwords here.');
  const devices = [
    ...Array.from({ length: Math.min(Number(a.computers) || 0, 25) }, (_, i) => [`Computer ${i + 1}`, '', '', '']),
    ...(a.server ? [['File server', '', '', '']] : []), ...(a.phones ? [['Phone or tablet', '', '', '']] : []),
    ...(a.usb ? [['External drive', '', '', '']] : []), ['Router', '', '', ''],
    ...vendors.filter(v => v.service !== 'IT support').map(v => [v.name, v.service, 'Online account', '']), ...blankRows(2, 4)];
  table(['Device or system', 'Make, model or purpose', 'Location and user', 'Encrypted? (date checked)'], devices, [26, 28, 24, 22]);

  h1('Appendix C. Vendors with access to client information', true);
  table(['Vendor', 'Service', 'Client information', 'Security terms reviewed (date)'],
    [...vendors.map(v => [v.name, v.service, v.data, '']), ...blankRows(3, 4)], [26, 24, 28, 22]);

  h1('Appendix D. Incident response sheet', true);
  p('Print this page and keep it where you can reach it without a computer.');
  h2('First day');
  ol(['Write down the time, what you noticed and who noticed it. Keep a log from here on.',
    'Disconnect affected computers from the internet and Wi-Fi. Leave them switched on and do not wipe them, because they hold evidence.',
    'From a clean device, change the passwords for email, tax software and storage, and sign out all other sessions.',
    'Call IT support or a security specialist to find the cause and stop it.',
    'Call your insurer before hiring anyone else if you have cyber coverage. The policy may require it.',
    'Report client data theft to your local IRS Stakeholder Liaison. Search "Stakeholder Liaison" on irs.gov and choose your state. Quick reports let the IRS protect your clients\' accounts.']);
  h2('First week');
  ol(['Work out whose information was involved, what kind it was, and whether it was encrypted.',
    'File a police report. Contact the local FBI office, or the Secret Service if directed.',
    `Report to the tax agency of each state where you file, using the Federation of Tax Administrators' "Report a Data Breach" page.`,
    `Check breach notice law in ${clean(a.state) || 'your state'} and in every state where affected clients live. Most states require notice to the attorney general, and clients usually must be told too. Deadlines differ, so ask an attorney.`,
    'If 500 or more consumers\' unencrypted information was involved, notify the FTC within 30 days of discovery. Unauthorized access counts unless you have reliable evidence that nothing was taken.',
    'Tell affected clients what happened, what was involved and what to do. Point them to the IRS Identity Protection PIN program.',
    'Review recent e-file activity under your EFIN, and ask the IRS about a new CAF number if yours may be compromised.']);
  h2('Contacts');
  table(['Contact', 'Name and phone'], [
    ['Qualified Individual', [qi, clean(a.phone)].filter(Boolean).join(', ')], ['IT or security specialist', clean(a.itContact)],
    ['Insurer and policy number', clean(a.insurer)], ['Attorney', clean(a.attorney)],
    ['IRS Stakeholder Liaison', ''], [`State tax agency${clean(a.state) ? ` (${clean(a.state)})` : ''}`, ''], ['Local police and FBI office', '']], [38, 62]);

  h1(solo ? 'Appendix E. Rules for handling client information' : 'Appendix E. Rules and acknowledgment', true);
  p(solo ? 'These rules apply to the owner now, and to anyone who joins the firm. A new person signs a copy before getting access.' : 'Each person signs a copy before getting access to client information, and again every year.');
  ul(['Use client information only for the firm\'s work. Never copy it to a personal account or device.',
    'Never share a password or approve a sign-in prompt you did not start.',
    'Send and receive client documents only through the firm\'s approved secure method.',
    'Check unexpected requests, attachments and changes to bank details by calling a number you already have.',
    'Lock your screen when you step away, and put paper files away.',
    'Report anything suspicious to the Qualified Individual immediately, even if you caused it.',
    'Return all devices, keys and files on your last day.']);
  p('I have read the firm\'s Written Information Security Plan and agree to follow it.');
  b.push({ t: 'sign', rows: ['Name'] });

  h1('Appendix F. Records', true);
  h2('Plan reviews');
  table(['Date', 'Reviewed by', 'Changes made'], [[longDate(a.effective), qi, 'Plan adopted'], ...blankRows(3, 3)], [22, 28, 50]);
  h2('Security training');
  table(['Date', 'Name', 'Topics'], blankRows(solo ? 3 : 4, 3), [22, 28, 50]);
  h2('Safeguard tests');
  table(['Date', 'What was checked', 'Result and follow-up'], blankRows(3, 3), [22, 39, 39]);
  h2('System and vendor changes');
  table(['Date', 'Change', 'Security review and approval'], blankRows(3, 3), [22, 39, 39]);
  h2('Disposal of records');
  table(['Date', 'Records', 'Method'], blankRows(3, 3), [22, 45, 33]);

  h1('Appendix G. Where each part of the Rule is covered', true);
  table(['16 CFR', 'Requirement', 'Where in this plan'], [
    ['314.4(a)', 'Designate a Qualified Individual', 'Section 2'],
    ['314.4(b)', `Risk assessment${small ? ' (written form exempt under 314.6, included by choice)' : ''}`, 'Section 4'],
    ['314.4(c)(1)', 'Access controls', 'Section 5'],
    ['314.4(c)(2)', 'Inventory of data, people, devices and systems', solo ? 'Section 3, Appendix B' : 'Sections 2 and 3, Appendix B'],
    ['314.4(c)(3)', 'Encryption', 'Section 5'],
    ['314.4(c)(4)', 'Secure development and software evaluation', 'Section 5 covers review before new software is used. If the firm writes its own software for client information, add how it is kept secure.'],
    ['314.4(c)(5)', 'Multi-factor authentication', 'Section 5'],
    ['314.4(c)(6)', 'Secure disposal and retention', 'Section 5, Appendix F'],
    ['314.4(c)(7)', 'Change management', 'Section 5, Appendix F'],
    ['314.4(c)(8)', 'Monitoring of user activity', 'Section 5'],
    ['314.4(d)', `Testing and monitoring${small ? ' ((d)(2) exempt under 314.6)' : ''}`, 'Section 6, Appendix F'],
    ['314.4(e)', 'Training and qualified staff', 'Section 6, Appendices E and F'],
    ['314.4(f)', 'Oversight of service providers', 'Section 6, Appendix C'],
    ['314.4(g)', 'Evaluating and adjusting the program', 'Section 8'],
    ['314.4(h)', `Incident response plan${small ? ' (exempt under 314.6, included by choice)' : ''}`, 'Section 7, Appendix D'],
    ['314.4(i)', `Annual written report${small ? ' (exempt under 314.6)' : ''}`, small ? 'Not required' : 'Sections 2 and 8'],
    ['314.4(j)', 'Notice to the FTC', 'Section 7'],
  ], [16, 44, 40]);
  note(`Prepared with HonestWISP from answers given by the firm. Rule text last reviewed ${longDate(RULE_REVIEWED)}. This document is not legal advice, and no government agency has reviewed or approved it.`);
  return b;
}

export { CONTROLS, GROUPS, applicable };
