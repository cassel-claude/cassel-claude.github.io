// Plays the story through every branch without a screen and writes down each line someone says, and who says it.
import { readFileSync } from 'node:fs';
import { Story, newState } from '../js/story.js';
import { CHATTER, HAILS, Learner, WORDS } from '../js/language.js';
import { DARE, FOUND } from '../js/jobs.js';
import { Battle } from '../js/battle-core.js';

const SPOKEN = /[.?!]$/; // a choice that ends like a sentence is said aloud; one that does not is something the pilot does
// Said by the narrator from main.js, where there is no story to walk.
export const ASIDES = ['You look for somewhere to sit. How long will you stay?', 'You wait until the lamps are lit.', 'They search you for rice, find none, and leave you in the ditch as a matter of principle.', 'Twenty-two months out of Rotterdam. A hundred and ten men signed. Thirty are alive.', 'The lookout is shouting. There is a fire on the shore, to the north.', 'Islands ahead. Keep her off the rocks.', 'She strikes. Timber goes somewhere below.', 'Beyond here is only ocean, and you have had enough of it.', 'Isohama, on the inland coast of Japan. You have no idea that it is called that.', 'A patrol boat has seen you. Outrun it, or give it a broadside.',
  'The mast goes first, then the noise, then the cold. Somebody is pulling you by the hair.', 'When you can see again there is sand, and it is not moving.', 'You sleep. The surf does most of the talking.', 'They tie your hands and argue over you until someone remembers that the lord wants the pilot alive.', 'You are walked to the castle road and kicked off it.', 'You wake on the road with a sore head and all your words.', 'She fills from the bow. The fishermen of Isohama pull you out, and then, because wood is wood, they pull her out too.'];

export async function script() {
  const out = new Map(), all = Object.keys(WORDS); // 'who|line' -> { by, text, en, scene }
  let scene = '';
  const say = (by, text, en) => { if (!by) throw new Error(`Nobody says: ${text}`); const k = `${by}|${text}`; if (!out.has(k)) out.set(k, { by, text, en: en || null, scene }); };

  // one walk through one scene, taking the given choices in order
  async function walk(name, S, known, picks, bent) {
    scene = name; const used = [], learn = new Learner({ known }), person = (id) => ({ name: { tane: 'O-Tane', gonbei: 'Gonbei, headman', sakuma: 'Sakuma Genz\u014d', padre: 'Padre Duarte', shino: 'Shino', jin: 'Jinpachi', joost: 'Joost', t1: 'Carter' }[id] || 'Villager', voice: { t1: 'farmer', v0: 'fisher', v2: 'farmer', v4: 'wife' }[id], group: {}, pose() {}, x: 0, z: 0 });
    const g = { S: { ...newState(), ...structuredClone(S) }, learn, people: Object.fromEntries(['tane', 'gonbei', 'sakuma', 'padre', 'shino', 'jin', 'joost', 't1', 'v0', 'v2', 'v4'].map((i) => [i, person(i)])), player: { disguise: !!S.disguise }, guards: [], save() {}, floor: () => 0, setDisguise() {}, disturb() {}, startBattle() {}, leaveBattle() {}, give() {}, mendAll() {} };
    if (bent) g.S.log.push({ ...bent, bent: true });
    g.ui = { toast() {}, hush() {},
      line: async ({ jp, en, shino, say: t, by, sayBy = 'narrator' }) => { if (jp) say(by, jp, en); if (shino) say('shino', shino); if (t) say(sayBy, t); return {}; },
      choose: async (who, prompt, options) => { say('narrator', prompt); options.forEach((o) => (Array.isArray(o) ? say('pilot', o[0], o[1]) : SPOKEN.test(o) && say('pilot', o))); const i = picks[used.length] ?? 0; used.push(options.length); return i; },
      shade: async (title, lines, button, read = lines) => read.filter((l) => !l.startsWith('~')).forEach((l) => say('narrator', l)) };
    const s = new Story(g); s.stage = (k) => { g.S.stage = k; }; s.startSpar = s.ambush = () => {}; await SCENES[name](s, g); return { used, S: g.S };
  }
  async function every(name, S = {}, known = [], bent) { // all the ways of answering
    const todo = [[]], bends = []; while (todo.length) { const picks = todo.pop(), r = await walk(name, S, known, picks, bent); for (let i = picks.length; i < r.used.length; i++) for (let k = 1; k < r.used[i]; k++) todo.push([...r.used.slice(0, i).map((_, j) => picks[j] ?? 0), k]); bends.push(...r.S.log.filter((l) => l.bent)); } return bends;
  }
  const SCENES = {
    arrival: (s) => s.arrival(), lesson: (s) => s.tane(), sakuma: (s) => s.sakuma(), letter: (s) => s.showLetter(), confront: (s) => s.confront(), report: (s) => s.report(), march: (s) => s.march(), padre: (s) => s.padre(), shino: (s) => s.shinoTalk(), battle: (s) => s.toBattle(),
    tane: async (s) => { for (let i = 0; i < 6; i++) await s.tane(); },
    asides: async (s, g) => { const near = (id) => { for (const [k, p] of Object.entries(g.people)) { p.group.visible = k === id || k === 'shino'; p.x = p.z = k === id || k === 'shino' ? 0 : 999; } Object.assign(g.player, { x: 0, z: 0 }); }; g.fires = []; s.scene = (f) => f(); for (const id of ['gonbei', 'sakuma']) { near(id); for (const [n, f] of s.actions()) if (/headman|Sakuma/.test(n)) await f(); } },
    ending: async (s, g) => { for (const who of ['east', 'west', 'draw']) for (const turned of [2, 3]) await s.ending({ who, turned, when: '12:55 in the afternoon' }); },
  };
  Object.assign(SCENES, { keeper: async (s) => { await s.lesson(); await s.lesson(); await s.judge(false); await s.judge(true); await s.lesson(); }, carter: async (s, g) => { await s.carter(); g.S.jobs.road = 'on'; await s.carter(); g.S.jobs.road = 'won'; await s.carter(); await s.carter(); },
    crew: async (s, g) => { await s.crew(); await s.crew(); g.S.jobs.crew = ['fish', 'rice', 'water']; await s.crew(); await s.crew(); g.S.arms = ['pistol']; await s.crew(); }, beg: async (s, g) => { g.S.jobs.crew = []; for (const [k, id] of [['fish', 'v0'], ['rice', 'v2'], ['water', 'v4']]) await s.beg(k, id); } });
  const bent = []; const run = async (...a) => bent.push(...await every(...a));
  await run('arrival'); await run('lesson'); await run('tane', { taught: true }); await run('sakuma');
  for (const stage of ['castle', 'bay', 'words']) await every('asides', { stage });
  for (const known of [[], all]) for (const shino of ['with', 'true']) await run('letter', { stage: 'letter', shino }, known);
  for (const lieA of [false, true]) for (const shino of ['with', 'true', 'gone']) await run('report', { lieA, shino, stage: 'report' });
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7]) for (const C of [0, 1]) await every('march', { intel: { A: !!(n & 1), B: !!(n & 2), C: !!(n & 4) }, given: {} }, C ? all : []);
  for (const l of bent) await every('confront', { stage: 'bay' }, all, l); await every('confront', { stage: 'bay', lieA: true }, all);
  for (const disguise of [false, true]) await every('padre', { stage: 'bay', disguise });
  for (const stage of ['words', 'castle', 'report', 'bay', 'march', 'free']) for (const shino of ['with', 'true']) await every('shino', { stage, shino }, all);
  for (const n of [0, 1, 2, 3]) for (const shino of ['with', 'gone']) await every('battle', { shino, given: { A: n > 0, B: n > 1, C: n > 2 } });
  for (const promise of [false, true]) for (const caught of [false, true]) for (const shino of ['with', 'true', 'gone']) await every('ending', { promise, caught, shino });

  await every('keeper', { stage: 'castle', arms: ['staff'] }); await every('carter', { stage: 'castle' }); await every('crew', { stage: 'castle' }); await every('beg', { stage: 'castle' });
  scene = 'finds'; for (const t of FOUND) say('narrator', t); scene = 'robbers'; say('ronin', ...DARE);

  scene = 'overheard'; for (const [jp, en] of CHATTER.village) for (const by of ['fisher', 'farmer', 'wife']) say(by, jp, en);
  for (const [jp, en] of CHATTER.guard) for (const by of ['watchman1', 'watchman2']) say(by, jp, en);
  scene = 'hail'; for (const h of HAILS) { for (const by of ['watchman1', 'watchman2']) say(by, ...h.q); for (const a of h.a) say('pilot', a[0], a[1]); }
  scene = 'camp'; const src = readFileSync(new URL('../js/story.js', import.meta.url), 'utf8'), talk = eval(src.match(/const CAMP_TALK = (\[[\s\S]*?\n\]);/)[1]); talk.forEach(([, jp, en], i) => say(i % 2 ? 'captain2' : 'captain1', jp, en));
  scene = 'field'; for (let k = 0; k < 8; k++) for (const at of [485, 615, 700, 800]) { const b = new Battle({ A: k & 1, B: k & 2, C: k & 4 }); while (!b.result) { if (b.t >= at) for (const c of 'ABC') b.play(c); b.step(0.5); } b.log.forEach((l) => say('narrator', l.text)); }
  for (const who of ['east', 'west', 'draw']) { const b = new Battle(); b.end(who, () => 1); say('narrator', b.log.at(-1).text); } for (const u of new Battle().units) say('narrator', `${u.name} ${u.id === 'mori' ? 'break' : 'breaks'}.`);
  scene = 'aside'; for (const t of ASIDES) say('narrator', t);
  return [...out.values()];
}
if (process.argv[1]?.endsWith('script.mjs')) console.log(JSON.stringify(await script(), null, 1));
