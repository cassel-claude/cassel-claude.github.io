import { emptyAnswers } from '../src/plan.mjs';
import { applicable } from '../src/controls.mjs';

const fill = (a, not = {}) => { for (const c of applicable(a)) a.controls[c.id] = not[c.id] || 'yes'; return a; };

export const soloSample = () => fill({ ...emptyAnswers('2027-01-04'),
  firm: 'Riverbend Tax Service', address: '118 Sample Street', city: 'Dayton, OH 45402', phone: '(937) 555-0142', state: 'Ohio',
  consumers: 'under', qiName: 'Dana Whitfield', taxSoftware: 'Example Tax Pro', email: 'Example Mail', storage: 'Example Portal',
}, { mfaEmail: 'no', transit: 'partly', backup: 'partly', dispose: 'no', vendors: 'no', testing: 'no' });

export const officeSample = () => fill({ ...emptyAnswers('2027-01-04'),
  firm: 'Alder & Finch Accounting <LLC>', dba: 'A&F Tax', address: '9 Sample Avenue', city: 'Tucson, AZ 85701', phone: '(520) 555-0167', state: 'Arizona',
  consumers: 'over', qiType: 'vendor', qiName: 'Morgan Tate', qiCompany: 'Example IT Partners', seniorName: 'Robin Finch',
  staffCount: 'team', seasonal: true, staff: [{ name: 'Robin Finch', role: 'Partner', access: 'All client files' }, { name: 'Lee Ortiz', role: 'Preparer', access: 'Assigned clients' }],
  computers: 6, phones: true, server: true, remote: true, usb: true, services: ['Individual tax returns', 'Business tax returns', 'Bookkeeping'],
  taxSoftware: 'Example Tax Pro', email: 'Example Mail', storage: 'Example Drive', vendors: [{ name: 'Example Payroll', service: 'Payroll', data: 'Employee records' }],
  itContact: 'Example IT Partners', insurer: 'Example Mutual, policy 000',
}, { mfaRemote: 'no', least: 'partly', offboard: 'no', pentest: 'no' });
