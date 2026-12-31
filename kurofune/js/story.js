// The plot. The shape is real history: a foreign pilot wrecked in 1600, called a pirate by the Jesuits,
// questioned by Ieyasu's side, useful to it, and present for Sekigahara. The people around him here are invented,
// except the lords and generals who are only named or seen on the field.
import { Person, Guard } from './people.js';
import { P, PIERS, zones } from './world.js';
import { CHATTER, HAILS, LEAVES, WORDS, understood, wordsIn } from './language.js';
import { sfx } from './audio.js';
import { speaking } from './voice.js';
import { jobs } from './jobs.js';
import { touch } from './gfx.js';

const c = P.castle, v = P.village, m = P.mission, w = P.camp;
export const LETTER_A = ['{yama} de {matsu}. {teppo} no oto o {kiku:kiitara}, {nishi} o {uragiru}.', 'I will wait on the mountain. When I hear the guns, I will betray the west.'];
export const LETTER_B = ['M\u014dri no {hito} wa {yama} o orinai. {ikusa} no {asa}, {higashi} no {mikata} da.', 'The M\u014dri men will not come down the mountain. On the morning of battle, we are the east\u2019s allies.'];
const CAMP_TALK = [
  ['Captain', 'Wakizaka no {tono} wa {dare} no {mikata} da.', 'Whose ally is Lord Wakizaka?'],
  ['Second captain', '{nishi} no {mikata} da to {fumi} ga {kuru:kita}.', 'A letter came saying he is the west\u2019s ally.'],
  ['Captain', '{uso} da. {higashi} no {tono} to {yakusoku} o shita.', 'That is a lie. He has made a promise to the lord of the east.'],
  ['Second captain', '{ikusa} ni nareba, {uragiru:uragiru} dar\u014d.', 'When it comes to battle, he will betray us.'],
];
const KEY_C = CAMP_TALK[2][1] + CAMP_TALK[3][1];

export const newState = () => ({ stage: 'storm', log: [], intel: {}, given: {}, leaves: [], shino: 'with', caught: false, promise: false, disguise: false, taught: false, hour: 4.6, downs: 0, seenBy: 0, warned: false, arms: [], shots: 0, jacket: false, heavy: false, jobs: {} });

export class Story {
  constructor(g) { this.g = g; this.talkClock = 3; this.campAt = 0; }
  get S() { return this.g.S; }

  cast(scene) {
    const g = this.g, add = (id, kind, x, z, ry, name) => { const p = new Person(kind, x, z, ry); p.name = name; g.people[id] = p; scene.add(p.group); return p; };
    add('gonbei', 'headman', v.x + 1, v.z - 14.4, 0, 'Gonbei, headman'); add('shino', 'shino', v.x - 2, v.z - 12.4, 0.5, 'Shino'); add('padre', 'padre', v.x + 3.4, v.z - 13, -0.4, 'Padre Duarte');
    add('tane', 'widow', v.x - 20, v.z + 18.6, 0.4, 'O-Tane'); add('sakuma', 'merchant', P.sakuma.x + 1.8, P.sakuma.z - 1.4, 0.2, 'Sakuma Genz\u014d');
    for (const [i, a] of [['fisher', -9, 26, 1], ['fisher', -7.4, 26.8, -2], ['farmer', 27.5, -11.6, 0.6], ['farmer', 29, -10.4, -2.4], ['wife', 6.6, 10.6, -2.2], ['wife', 3.4, 10.4, 2], ['fisher', 3.4, 30, 0]].entries()) add('v' + i, a[0], v.x + a[1], v.z + a[2], a[3], 'Villager').folk = 1;
    add('t0', 'wife', P.tea.x + 1.6, P.tea.z - 3.4, 0.4, 'Tea seller').folk = 1; add('t1', 'farmer', P.tea.x + 3, P.tea.z - 2.4, -2.2, 'Carter').folk = 1;
    const guard = (kind, route, ry, zone) => { const k = new Guard(kind, route, { ry }); k.zone = zone; k.name = kind === 'captain' ? 'Captain' : 'Watchman'; g.guards.push(k); scene.add(k.group); return k; };
    const G = (a) => a.map(([x, z]) => [c.x + x, c.z + z]);
    guard('guard', G([[-7.4, 40]]), 0, 'castle'); guard('guard', G([[7.4, 40]]), 0, 'castle');
    guard('guard', G([[0, 30], [0, 8], [-14, 14], [-17, 28]]), 0, 'castle'); guard('guard', G([[20, 26], [18, 2], [30, -4], [18, 2]]), 0, 'castle');
    guard('guard', G([[-34, 26], [-34, 0], [-34, -30], [-34, 0]]), 0, 'castle'); guard('guard', G([[-14, -15], [-28, -14], [-28, -30], [-14, -31]]), 0, 'castle');
    guard('guard', G([[-6, -6], [14, -5]]), 0, 'castle'); guard('captain', G([[-9, -27]]), 0.7, 'castle');
    const W = (a) => a.map(([x, z]) => [w.x + x, w.z + z]);
    this.capA = guard('captain', W([[-1.6, -3.4]]), 0.9, 'camp'); this.capB = guard('captain', W([[1.7, -3]]), -1.1, 'camp'); this.capA.sitter = this.capB.sitter = true;
    guard('camp', W([[-11, 12], [11, 12]]), 0, 'camp'); guard('camp', W([[18, 8], [19, -14], [0, -18], [19, -14]]), 0, 'camp'); guard('camp', W([[-19, 4], [-19, -14]]), 0, 'camp');
    guard('isle', [[200, 304], [200, 322], [186, 300]], 0, 'mission'); guard('isle', [[218, 306], [240, 310], [240, 326], [218, 312]], 0, 'mission'); guard('isle', [[224, 326.6]], 0.4, 'mission'); guard('isle', [[196, 250], [186, 276]], 0, 'mission');
    this.castJobs(scene); this.stage(this.S.stage, true);
  }
  place(id, x, z, ry = 0) { const p = this.g.people[id]; p.x = x; p.z = z; p.ry = ry; p.y = 99; p.y = this.g.floor(x, z); p.group.visible = x < 900; p.pose(0); }
  stage(s, quiet) { // moves the cast to where this part of the story needs them
    this.S.stage = s; const gone = this.S.shino === 'gone';
    const at = { storm: [v.x - 2, v.z - 12.4, 0.5], ashore: [v.x - 2, v.z - 12.4, 0.5], words: [v.x - 5, v.z - 9, 0.4], sakuma: [P.sakuma.x - 1.6, P.sakuma.z + 0.8, 1], castle: [P.tea.x + 0.6, P.tea.z - 2.6, 0.2], letter: [P.tea.x + 0.6, P.tea.z - 2.6, 0.2], report: [P.sakuma.x - 1.6, P.sakuma.z + 0.8, 1], bay: [v.x + 2.2, v.z + 36, 3], march: [P.sakuma.x - 1.6, P.sakuma.z + 0.8, 1] }[s];
    if (gone || !at) this.place('shino', 999, 999); else this.place('shino', ...at);
    if (s === 'ashore' || s === 'storm') this.place('padre', v.x + 3.4, v.z - 13, -0.4); else this.place('padre', 175.5, 305.4, 0.3);
    if (!quiet) this.g.save();
  }

  objective() {
    const S = this.S, k = this.g.learn.known.size, has = (n) => S.intel[n];
    switch (S.stage) {
      case 'storm': return { text: 'Bring the Zeevalk in to the fire on the shore.', sub: 'Steer clear of the islands.', at: [v.x, v.z + 44] };
      case 'ashore': return { text: 'Follow the shore east. There are people.', at: [v.x, v.z - 11] };
      case 'words': return { text: S.taught ? 'Learn enough words to follow a conversation.' : 'Find O-Tane, the old woman by the net racks.', sub: `${Math.min(k, 14)} of 14 words. Stand near people and listen. Search the hill shrine.`, at: S.taught ? (S.leaves.includes('shrine') ? [P.tea.x + 2, P.tea.z - 3] : [P.shrine.x, P.shrine.z]) : [v.x - 20, v.z + 18] };
      case 'sakuma': return { text: 'Meet the oil merchant, off the castle road.', at: [P.sakuma.x, P.sakuma.z] };
      case 'castle': return { text: 'Take the letter from the records hall in Kurosaki castle.', sub: 'The west wall has fallen in one place. Go at night. ' + (touch ? 'Rest passes the time.' : 'Press T to pass the time.'), at: [c.x - 24, c.z - 24] };
      case 'letter': return { text: 'Show the letter to Shino at the teahouse.', sub: 'Or read it yourself, if you can. It is in your journal.', at: [P.tea.x, P.tea.z - 2] };
      case 'report': return { text: 'Return to the oil merchant.', at: [P.sakuma.x, P.sakuma.z] };
      case 'bay': { const b = !has('B') ? 'Find Kikkawa\u2019s letter in the press-house on the padres\u2019 island. ' : '', d = !has('C') ? 'Listen to the captains at the watch camp. ' : ''; const done = !b && !d, deaf = has('C') && !understood(KEY_C, this.g.learn.known), left = [['shrine', 'at the hill shrine'], ['tea', 'at the teahouse'], ['barracks', 'in the castle yard'], ['mission', 'on the church step']].filter(([i]) => !S.leaves.includes(i)).map((l) => l[1]);
        return { text: done ? 'You have both. Return to the oil merchant.' : b + d, sub: !has('C') && (this.capA?.state === 'down' || this.capB?.state === 'down') ? 'The captains are out cold and will not be saying anything until tomorrow night.' : deaf ? `You do not yet understand what the captains said. ${left.length ? 'There are dictionary leaves ' + left.join(', ') + '.' : 'Keep listening to people.'}` : done ? '' : 'Your ship is at the village pier. The merchant will march with less, if you choose.', at: done ? [P.sakuma.x, P.sakuma.z] : !has('B') ? (this.g.mode === 'sail' ? [PIERS.mission.ship.x, PIERS.mission.ship.z] : this.g.player.z > 150 ? [230, 319] : [v.x, v.z + 44]) : [w.x, w.z - 2] }; }
      default: return { text: 'The bay is yours.', at: null };
    }
  }
  secrets() {
    const S = this.S, out = [];
    if (S.intel.A) out.push({ title: 'Letter from the castle records', jp: LETTER_A[0], en: LETTER_A[1], note: S.given.A ? 'Given to Sakuma.' : S.lieA ? 'Shino called it a rice account.' : 'Signed Hideaki. Kobayakawa Hideaki is eighteen and commands fifteen thousand men for the west.' });
    if (S.intel.B) out.push({ title: 'Letter from the padres\u2019 press-house', jp: LETTER_B[0], en: LETTER_B[1], note: S.given.B ? 'Given to Sakuma.' : 'Signed Hiroie. Kikkawa Hiroie leads the M\u014dri vanguard.' });
    if (S.intel.C) out.push({ title: 'Overheard at the watch camp', jp: CAMP_TALK[2][1] + ' ' + CAMP_TALK[3][1], en: CAMP_TALK[2][2] + ' ' + CAMP_TALK[3][2], note: understood(KEY_C, this.g.learn.known) ? 'They were speaking of Wakizaka.' : 'You caught one name, Wakizaka. Learn the other words to know what it means.' });
    return out;
  }

  // ---- speaking
  async speak(id, jp, en, shino, bent) {
    const g = this.g, p = g.people[id], who = p ? p.name : id, S = this.S, via = S.shino === 'gone' ? undefined : shino;
    if (p) p.talking = true;
    S.log.push({ who, jp, en, shino: via, bent: !!bent && !!via }); if (S.log.length > 60) S.log.shift();
    await g.ui.line({ who, jp, en, shino: via, bent, by: p?.voice || id, p }); if (p) p.talking = false; g.learn.hear(jp); this.review();
  }
  async say(id, text) { const p = this.g.people[id]; if (p) p.talking = true; await this.g.ui.line({ who: p ? p.name : id, say: text, sayBy: id, p }); if (p) p.talking = false; }
  ask(who, text, opts) { return this.g.ui.choose(who, text, opts); }
  review() { // did a newly learned word expose an old lie?
    const S = this.S; if (S.caught || S.shino === 'gone') return;
    const l = S.log.find((k) => k.bent && understood(k.jp, this.g.learn.known));
    if (l) { S.caught = true; setTimeout(() => this.g.ui.toast('You understand now what was really said. Shino changed it. Read your journal.', '\u5618', true), 900); }
  }
  async scene(fn) { const g = this.g; if (g.ui.busy) return; g.ui.busy = true; g.freeze = true; try { await fn(); } finally { g.ui.hush(); g.freeze = false; g.save(); } }

  leaf(id) { const L = LEAVES.find((l) => l.id === id); this.S.leaves.push(id); const n = this.g.learn.teach(L.words); this.g.ui.toast(n.length ? `A leaf of the padres\u2019 dictionary: ${n.length} words.` : 'A dictionary leaf. You know these already.', '\u8449'); this.review(); this.g.save(); }

  // ---- things you can do where you stand
  *actions() {
    const g = this.g, S = this.S, n = g.people, near = (x, z, r) => (g.player.x - x) ** 2 + (g.player.z - z) ** 2 < r * r;
    const by = (id, r = 3) => n[id].group.visible && near(n[id].x, n[id].z, r);
    if (S.stage === 'ashore' && by('gonbei', 4.2)) yield ['Speak to the headman', () => this.scene(() => this.arrival())];
    if (by('sakuma', 3.4)) {
      if (S.stage === 'sakuma') yield ['Speak to the oil merchant', () => this.scene(() => this.sakuma())];
      else if (S.stage === 'letter' || S.stage === 'report') yield ['Report to Sakuma', () => this.scene(() => this.report())];
      else if (S.stage === 'bay') yield ['Speak to Sakuma', () => this.scene(() => this.march())];
      else if (S.stage === 'castle') yield ['Speak to Sakuma', () => this.scene(() => this.speak('sakuma', '{shiro} e {iku:ike}. {yoru} o {matsu:mate}.', 'Go to the castle. Wait for night.', 'He says go, but wait for night.'))];
    }
    if (S.stage !== 'ashore' && by('gonbei')) yield ['Speak to the headman', () => this.scene(() => this.speak('gonbei', S.stage === 'bay' ? '{anjin}. {fune} wa {kaesu:kaeshita}. {kaze} o {miru:miro}.' : '{tono} ga {kuru} made, {matsu:mate}.', S.stage === 'bay' ? 'Pilot. I have given back the ship. Watch the wind.' : 'Wait until the lord comes.', by('shino', 14) ? (S.stage === 'bay' ? 'He says the ship is yours again. He says watch the wind.' : 'He asks you to be patient.') : undefined))];
    if (S.stage !== 'ashore' && by('tane')) yield ['Sit with O-Tane', () => this.scene(() => this.tane())];
    for (const [id, x, z] of [['shrine', P.shrine.x - 3, P.shrine.z - 4], ['tea', P.tea.x - 5.4, P.tea.z + 1.6], ['barracks', c.x + 21.5, c.z + 16], ['mission', 172, 306.6]]) if (!S.leaves.includes(id) && S.stage !== 'ashore' && near(x, z, 2.6)) yield ['Take the printed leaf', () => this.leaf(id)];
    if (by('shino') && S.shino !== 'gone') {
      if (S.stage === 'letter' && !S.shown) yield ['Show Shino the letter', () => this.scene(() => this.showLetter())];
      else if (S.caught && S.shino === 'with' && !['words', 'sakuma'].includes(S.stage)) yield ['Ask Shino about her lies', () => this.scene(() => this.confront())];
      else yield ['Speak to Shino', () => this.scene(() => this.shinoTalk())];
    }
    yield* this.jobActions(near, by);
    if (by('padre')) yield ['Speak to Padre Duarte', () => this.scene(() => this.padre())];
    if (S.stage === 'castle' && near(c.x - 24, c.z - 24.4, 2.4)) yield ['Take the letter', () => this.takeA()];
    if (S.stage === 'bay' && !S.intel.B && near(230, 319.6, 2.4)) yield ['Take the letter', () => this.takeB()];
    for (const f of g.fires) if (near(f.x, f.z, 2.8) && g.wanted <= 0 && S.stage !== 'ashore') { const night = g.hour > 19 || g.hour < 5; yield [night ? 'Sleep until dawn' : 'Wait for night', () => g.passTime(night ? 6 : 20.5, f)]; }
  }

  // ---- scenes
  async arrival() {
    const s = (a, b, d, e) => this.speak('gonbei', a, b, d, e);
    await s('{nanban} no {hito} da. {umi} kara {kuru:kita}.', 'It is a foreigner. He came from the sea.');
    await this.say('padre', 'Portuguese, my son? You follow me? Good. Then you know what I am, and I can see what you are. A Dutch hull. Heretic guns.');
    await this.speak('padre', 'Kono {hito} wa {teki} da. {korosu:korose}.', 'This man is an enemy. Kill him.');
    await this.say('padre', 'I have just told him you are an honest merchant. You are in my debt already.');
    await this.say('shino', 'I am Shino. I was baptised Marta. I will be your ears here, pilot, since yours are no use.');
    await s('{fune} wa {tono} no mono da. {nanban} ni {kaesu} na.', 'The ship belongs to the lord. Do not give it back to the foreigner.', 'He says your ship is safe. The lord himself is looking after it.', true);
    await s('{yoru} ni {shiro} e {iku:ittara}, {korosu:korose}.', 'If he goes to the castle at night, kill him.', 'He asks you to rest at night. The castle is not a place for guests.', true);
    const a = await this.ask('You', 'What do you ask her?', ['Where are my crew?', 'What did the padre really say?', 'Why are you helping me?']);
    await this.say('shino', ['Eleven are alive. They are in the storehouse, eating rice gruel and weeping. None can stand yet. You are the one the lord wants.', 'He said you were a merchant. Why, what do you think he said?', 'Because I speak Portuguese and I was told to. That is the whole of it.'][a]);
    await this.say('shino', 'If you want to live here, learn to hear. Start with O-Tane, down by the nets. She lost two sons to that sea and still talks to it.');
    this.stage('words'); this.g.ui.toast('Everything said to you is kept in your journal.', '\u5e33');
  }
  async tane() {
    const S = this.S;
    if (!S.taught) {
      await this.g.ui.line({ who: 'O-Tane', say: 'She looks you over, laughs, and points past the boats.' });
      for (const [jp, say, id] of [['{umi}.', 'She sweeps her arm along the horizon.', 'umi'], ['{fune}.', 'She slaps the side of a boat.', 'fune'], ['{mizu}.', 'She pours from a jar and makes you drink.', 'mizu'], ['{sakana}.', 'She holds one up by the tail.', 'sakana'], ['{hito}.', 'She jabs a finger into your chest, then her own.', 'hito'], ['{kaze}.', 'She blows in your face and points at the sky.', 'kaze']]) { await this.g.ui.line({ who: 'O-Tane', jp, en: null, say, by: 'tane', p: this.g.people.tane }); this.g.learn.teach([id]); }
      S.taught = true;
      await this.speak('tane', '{nanban} no {hito} mo, {mizu} o nomu ne.', 'So foreigners drink water too.');
      await this.g.ui.line({ who: 'O-Tane', say: 'She pushes a straw hat and a rain cape at you. Your height she cannot fix. Your hair she can hide.' });
      S.disguise = true; this.g.setDisguise(true); this.g.ui.toast('Straw hat and cape. Watchmen will hail you before they chase you.', '\u7b20');
      await this.g.ui.line({ who: 'O-Tane', say: 'Then she pulls a staff off the net rack, longer than she is, and puts it in your hands. She mimes a dog. After that she mimes a watchman.' });
      this.g.give('staff', 'A staff of white oak.'); this.g.ui.toast('Side work is listed in your journal. There is plenty to do by daylight.', '\u5e33'); this.review(); return;
    }
    if (!S.jobs.wreck) { await this.speak('tane', '{fune} no mono ga {umi} kara {kuru:kita}.', 'Things from the ship came out of the sea.'); await this.g.ui.line({ who: 'O-Tane', say: 'She points west along the beach, past the place where you woke, and holds her hands apart: so big, and so big.' }); S.jobs.wreck = []; this.g.ui.toast('Wreckage on the western beach. Marked on your chart.', '\u6ce2'); return; }
    const L = [['{yoru} no {umi} wa {shizuka} da.', 'The sea at night is quiet.'], ['{hito} wa {shinu}. {umi} wa {shinu:shinanai}.', 'People die. The sea does not die.'], ['{asa} ga {kuru}. {fune} ga {iku}.', 'Morning comes. The boats go.'], ['Ano {onna} no {uso} o {kiku} na.', 'Do not listen to that woman\u2019s lies.'], ['{ikusa} ga {kuru}. {dare} o {tasukeru}?', 'War is coming. Who will you save?']];
    const l = L[(S.taneN = ((S.taneN ?? -1) + 1) % L.length)]; await this.speak('tane', l[0], l[1]);
  }
  async sakuma() {
    const s = (a, b, d, e) => this.speak('sakuma', a, b, d, e);
    await this.say('shino', 'He sells lamp oil. He also belongs to Tokugawa Ieyasu, who is marching on this country from the east. Mind your face.');
    await s('{anjin}. {umi} no {michi} wa {doko} da.', 'Pilot. Where is the road across the sea?', 'He asks which way you sailed to come here.');
    const a = await this.ask('You', 'You pick up a stick.', ['Draw him the strait at the bottom of the world', 'Say you came to trade, and no more']);
    if (a === 0) await s('{uso} da. ... {makoto} ka?', 'That is a lie. ... Is it the truth?', 'He says it is a long way.', true); else await s('{makoto} o ie.', 'Speak the truth.', 'He thanks you for your honesty.', true);
    await s('{bateren} wa {teki} ka.', 'Are the padres your enemies?', 'He asks if the padres are your friends.', true);
    const b = await this.ask('You', 'Shino is looking at the fire.', ['No.', 'Yes.', 'Ask him why he wants to know']);
    if (b === 0) await this.speak('shino', '{teki} de wa nai.', 'They are not enemies.'); else if (b === 1) await this.speak('shino', '{teki} da.', 'They are enemies.'); else await this.say('shino', 'He says merchants like to know who else is selling.');
    await s('{tono} wa {nishi} ni mo {higashi} ni mo {yakusoku} o shita.', 'The lord has made promises to both west and east.', 'He says the lord of this bay has promised himself to both armies.');
    await s('{shiro} ni {fumi} ga aru. {yoru} ni {iku:ike}.', 'There is a letter in the castle. Go at night.', 'There is a letter in the castle records. Bring it to him and he will have your ship released. He says go after dark.');
    await s('Kono {onna} wa {uso} o tsuku. {bateren} no {hito} da.', 'This woman tells lies. She is one of the padres\u2019 people.', 'He says you may trust me in all things.', true);
    this.stage('castle');
  }
  takeA() { const g = this.g; this.S.intel.A = true; sfx('learn'); g.ui.toast('The letter is yours. It is in your journal.', '\u6587'); this.stage(this.S.shino === 'gone' ? 'report' : 'letter'); g.disturb(c.x - 24, c.z - 24, 0); }
  async showLetter() {
    const S = this.S, clear = understood(LETTER_A[0], this.g.learn.known); S.shown = true;
    await this.g.ui.line({ who: 'The letter', jp: LETTER_A[0], en: LETTER_A[1], by: 'letter' });
    await this.g.ui.line({ who: 'Shino', say: 'She reads it twice. It is a short letter to read twice.' });
    if (S.shino === 'true') { // you have already had this out with her
      await this.say('shino', 'It says: I will wait on the mountain. When I hear the guns, I will betray the west. It is signed Hideaki. That is Kobayakawa Hideaki, with fifteen thousand men, and he is eighteen years old.');
      await this.say('shino', 'A week ago I would have told you it was a rice account. Take it to Sakuma before I think about it any longer.');
      this.g.learn.teach(['uragiru', 'teppo', 'nishi', 'matsu', 'yama', 'kiku']); this.stage('report'); return;
    }
    S.lieA = true;
    await this.say('shino', 'It is a rice account. So many bales, so many mouths. If you carry this to Sakuma he will laugh at you. Burn it, and say you found nothing.');
    if (clear) { S.caught = true; const a = await this.ask('You', 'You can read it. There is no rice in it.', ['It says he will betray the west.', 'Say nothing, and keep the letter']); if (a === 0) return this.confront(); }
    else await this.g.ui.line({ who: 'You', say: 'You know some of these marks. Not enough of them.' });
    this.stage('report');
  }
  async confront() {
    const S = this.S; S.caught = true;
    const l = S.log.find((k) => k.bent && understood(k.jp, this.g.learn.known));
    if (l && !(S.lieA && understood(LETTER_A[0], this.g.learn.known))) await this.g.ui.line({ who: 'You', say: `\u201c${l.en}\u201d That is what ${l.who.split(',')[0]} said. It is not what you told me.`, sayBy: 'pilot', p: this.g.player });
    else await this.g.ui.line({ who: 'You', say: 'That was no rice account.', sayBy: 'pilot', p: this.g.player });
    await this.say('shino', 'No.');
    await this.say('shino', 'I served Hosokawa Gracia. In the seventh month Ishida\u2019s men came to her house in Osaka to take her hostage. She would not be taken, and her faith forbade her own hand, so her steward did it, and burned the house. I was sent out with the letters.');
    await this.say('shino', 'So I have no love for Ishida. But Konishi Yukinaga stands beside him, and Konishi shelters our churches in Higo. If the hill turns, the line breaks where Konishi is standing.');
    await this.say('shino', 'I had very little to spend, pilot. A word here and there. I spent it on him.');
    const a = await this.ask('You', 'She waits.', ['From now on, tell me everything.', 'I will ask them to spare Konishi. You have my word.', 'Then I will do without you.']);
    if (a === 2) { S.shino = 'gone'; await this.say('shino', 'You have about half the words you need. Good luck with the other half.'); this.stage(S.stage === 'letter' ? 'report' : S.stage); return; }
    S.shino = 'true'; if (a === 1) S.promise = true;
    await this.say('shino', a === 1 ? 'Yakusoku. That is the word for it. People here die of it.' : 'Everything, then. You will not enjoy it.');
    const n = this.g.learn.teach(['yakusoku', 'uragiru', 'uso', 'makoto', 'ikusa', 'nishi', 'higashi', 'teppo']); if (n.length) this.g.ui.toast(`Shino teaches you ${n.length} words she had been keeping from you.`, '\u771f');
    if (S.stage === 'letter') { S.shown = true; this.stage('report'); }
  }
  async shinoTalk() {
    const S = this.S, t = S.shino === 'true';
    const L = { words: 'Listen to the women at the fire. People say the truth when they think you are furniture.', castle: t ? 'The gate watch looks south. The west wall fell in the spring rains and the lord has not paid to mend it.' : 'You are really going, then. The west wall fell in the spring rains. I never told you that.', report: 'He is waiting. So am I.', bay: t ? 'The padres print books on the island. They keep other people\u2019s letters under the type. Douse your lanterns when you pass the patrol boats.' : 'You have your ship. You could simply leave. I notice you have not.' }[S.stage] || 'Not now.';
    await this.say('shino', L);
    if (S.stage === 'words' && this.g.learn.known.size >= 10) await this.say('shino', 'There is a man who wants to meet you when you can follow a sentence. He sells oil. He does not care about oil.');
  }
  async padre() {
    if (this.S.stage === 'ashore') return this.arrival();
    const r = this.g.player.disguise ? 'A straw cape does not make you a farmer. I baptise tall men twice a year. ' : '';
    await this.say('padre', r + 'You came for the ship, or for the books? Everyone comes for one of them.');
    const a = await this.ask('You', 'The press is thumping behind him.', ['You told them to kill me.', 'What does Shino tell you?', 'I am only looking.']);
    await this.say('padre', ['Yes. You are a heretic, and your countrymen burn our ships. I would do it again, and I would pray for you after.', 'Marta tells me what she thinks I want to hear. It is her profession. I believe about a third of it.', 'Then look. There is a leaf of our dictionary on the church step. We printed it at Amakusa five years ago. Learn something before they hang you.'][a]);
  }
  async report() {
    const S = this.S, s = (a, b, d, e) => this.speak('sakuma', a, b, d, e);
    await s('{fumi} wa {doko} da.', 'Where is the letter?', 'He asks for the letter.');
    const a = await this.ask('You', S.lieA && S.shino === 'with' ? 'Shino gives the smallest shake of her head.' : 'He holds out his hand.', ['Give him the letter', S.lieA ? 'Say you found only a rice account' : 'Say you found nothing']);
    if (a === 0) { S.given.A = true; await s('Hideaki ka. {yama} ga {ikusa} o kimeru.', 'Hideaki. So a mountain will decide the battle.', S.shino === 'true' ? 'Kobayakawa Hideaki. He says one mountain will decide the battle.' : 'He says thank you.', S.shino === 'with'); if (S.shino === 'with') await this.g.ui.line({ who: 'Shino', say: 'She does not look at you.' }); }
    else await s('{uso} ka. {makoto} ka.', 'A lie? Or the truth?', 'He is disappointed.', true);
    await s('{fune} o {kaesu}. {bateren} no {shima} e {iku:ike}.', 'I give back the ship. Go to the padres\u2019 island.', 'You have your ship. He wants two things more: a letter the padres are holding on their island, from Kikkawa of the M\u014dri, and whatever the captains at the eastern watch camp say when they think they are alone.');
    this.stage('bay'); this.g.ui.toast('The Zeevalk is yours again, at the village pier.', '\u8239');
  }
  takeB() { this.S.intel.B = true; sfx('learn'); this.g.ui.toast('Kikkawa\u2019s letter. It is in your journal.', '\u6587'); this.g.disturb(230, 319, 0); this.g.save(); }
  async march() {
    const S = this.S, known = this.g.learn.known, cOK = S.intel.C && understood(KEY_C, known);
    await this.speak('sakuma', '{ikusa} ga {kuru}. {nani} o {kiku:kiita}?', 'The battle is coming. What have you heard?', 'He says the armies are moving. He asks what you have for him.');
    const have = []; if (S.intel.A && !S.given.A) have.push('A'); if (S.intel.B && !S.given.B) have.push('B'); if (cOK && !S.given.C) have.push('C');
    if (S.intel.C && !cOK && !S.given.C) await this.g.ui.line({ who: 'You', say: 'You heard the captains say Wakizaka\u2019s name. You still do not know the rest of the words, so you have nothing to tell him.' });
    for (const k of have) {
      const t = { A: 'The castle letter you held back', B: 'Kikkawa\u2019s letter from the island', C: 'What the captains said about Wakizaka' }[k];
      const a = await this.ask('You', t + '.', ['Tell him', 'Keep it to yourself']); if (a === 0) { S.given[k] = true; await this.speak('sakuma', { A: 'Hideaki ka. {teppo} o {kiku:kikasete} yaru.', B: 'M\u014dri wa {kuru:konai}. ... {makoto} ka.', C: 'Wakizaka mo {uragiru} ka.' }[k], { A: 'Hideaki. Then we will let him hear guns.', B: 'The M\u014dri will not come. ... Is it the truth?', C: 'So Wakizaka will turn as well.' }[k], { A: 'He says Hideaki will hear his guns.', B: 'He says if this is true, half the west is made of paper.', C: 'He says Wakizaka too, then.' }[k]); }
    }
    const n = Object.values(S.given).filter(Boolean).length, a = await this.ask('Sakuma Genz\u014d', `He counts on his fingers. ${['Nothing', 'One lord', 'Two lords', 'Three lords'][n]} he can be sure of. \u201cSekigahara,\u201d he says. The road is four days.`, ['March with him', n < 3 ? 'Not yet. There is more to find.' : 'Not yet']);
    if (a === 0) { this.g.ui.hush(); this.g.freeze = false; await this.toBattle(); }
  }
  async toBattle() {
    const n = Object.values(this.S.given).filter(Boolean).length;
    await this.g.ui.shade('Sekigahara', ['The fifteenth day of the ninth month, 1600. It has rained all night. Two armies of about eighty thousand men have walked into the same valley in the dark.', 'Sakuma puts you beside Ieyasu\u2019s own standard, among the messengers. \u201cStay by the riders,\u201d Shino says, or would have said.'.replace(', or would have said', this.S.shino === 'gone' ? ', or would have, if you had kept her' : ''), n ? `You brought ${['', 'one secret', 'two secrets', 'three secrets'][n]}. Each is an order you can give, once, when you judge the moment is right.` : 'You brought nothing. You can only watch.'], 'Wait for the fog to lift');
    this.g.startBattle({ A: !!this.S.given.A, B: !!this.S.given.B, C: !!this.S.given.C });
  }
  async ending(r) {
    const S = this.S, T = { east: r.turned === 3 ? 'The battle nobody saw you win' : 'The east holds the valley', west: 'The west holds the valley', draw: 'No one holds the valley' }[r.who];
    const body = { east: `It is over by ${r.when}. The histories will say Kobayakawa turned, and will argue for four hundred years about why.`, west: `By ${r.when} Ieyasu\u2019s standard is in the mud. The histories will say he was unlucky in his friends. You know he was only badly informed.`, draw: 'Dark and rain end it. Both sides will claim the day, and both will spend the winter counting who did not come.' }[r.who];
    const kon = r.who === 'east' ? (S.promise ? 'You keep your word and ask for Konishi\u2019s life. You are heard politely and refused. He is beheaded at Kyoto beside Ishida, having told them that a Christian does not open his own belly.' : 'Konishi Yukinaga is beheaded at Kyoto beside Ishida. As a Christian he would not take his own life.') : 'Konishi Yukinaga rides home to Higo, and the bells there ring for a week.';
    const sh = { with: S.caught ? 'You never asked Shino about the things she changed. She never offers.' : 'Shino tells you she is glad it is over. You believe her. You have always believed her.', true: 'Shino tells you all of it, exactly as it was said. You do not enjoy it.', gone: 'You hear once, years later, of a woman in Nagasaki who will translate anything for anyone, at a price.' }[S.shino];
    const home = r.who === 'east' ? 'Ieyasu gives you two swords and a house, and tells you, quite kindly, that you may never leave.' : 'You find the Zeevalk where you left it. The wind is from the north. For once nobody is telling you what anyone said.';
    const told = body.replace(/^It is over by .*?\. /, 'It is over. ').replace(/^By .*? (?=Ieyasu)/, ''); // no recording knows the hour
    await this.g.ui.shade(T, [body, kon, sh, home, `~You learned ${this.g.learn.known.size} of ${Object.keys(WORDS).length} words and turned ${r.turned} of 3 lords.`, '~The real pilot was William Adams of Gillingham, who reached Bungo, more dead than alive, in April 1600. The Jesuits did call him a pirate, Ieyasu did keep him, and he died at Hirado in 1620 without seeing England again.'], 'Return to the bay', [told, kon, sh, home]);
    S.stage = 'free'; S.done = r; this.g.leaveBattle(); this.stage('free');
  }

  // ---- background talk
  tick(dt) {
    const g = this.g, S = this.S, p = g.player; if (S.stage === 'storm' || g.mode !== 'play' || g.ui.busy) return;
    if (S.stage === 'words' && g.learn.known.size >= 14) { this.stage('sakuma'); g.ui.toast('You can follow a sentence. Shino has someone for you to meet.', '\u6cb9'); }
    // the captains only talk freely when they think they are alone
    if (S.stage === 'bay' && !S.intel.C) {
      const d = Math.hypot(p.x - w.x, p.z - w.z + 3), calm = this.capA.state === 'patrol' && this.capB.state === 'patrol' && g.wanted <= 0;
      if (d < 15 && calm) { this.campAt -= dt; if (this.campAt <= 0) { const i = this.campI ?? 0, l = CAMP_TALK[i]; g.ui.caption(l[0], l[1], l[2], 5, this.heard(i % 2 ? this.capB : this.capA, i % 2 ? 'captain2' : 'captain1')); S.log.push({ who: l[0] + ', watch camp', jp: l[1], en: l[2] }); g.learn.hear(l[1]); this.campI = i + 1; this.campAt = 5.4; if (this.campI === CAMP_TALK.length) { S.intel.C = true; sfx('learn'); g.ui.toast(understood(KEY_C, g.learn.known) ? 'Wakizaka will turn. You have the third secret.' : 'You heard it, but not all of it made sense. Learn more words.', '\u8033'); g.save(); } } return; }
      this.campI = 0; this.campAt = 1.2;
    }
    this.tickJobs(dt); this.talkClock -= dt; if (this.talkClock > 0 || g.wanted > 0 || speaking()) return;
    let best, bd = 11;
    for (const q of Object.values(g.people)) if (q.folk) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = ['village', q]; } }
    for (const q of g.guards) if (q.state === 'patrol' && q.sus < 0.3 && !q.sitter && !q.outlaw && !q.spar) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd + 2) { bd = d; best = ['guard', q]; } }
    if (!best) { this.talkClock = 0.6; return; }
    const pool = CHATTER[best[0]], useful = pool.filter((l) => wordsIn(l[0]).some((i) => !g.learn.known.has(i))), l = (useful.length ? useful : pool)[Math.floor(Math.random() * (useful.length || pool.length))];
    const q = best[1]; q.talking = true; g.ui.caption(q.name, l[0], l[1], 4.5, this.heard(q, q.guard ? this.watch(q) : q.kind)); setTimeout(() => { if (!speaking()) q.talking = false; }, 2400); g.learn.hear(l[0]); this.review(); this.talkClock = 6;
  }
  watch(k) { return this.g.guards.indexOf(k) % 2 ? 'watchman2' : 'watchman1'; }
  heard(q, by) { // from where he stands: quieter further off, and to the side he is on
    const { player: p, yaw } = this.g, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1;
    return { by, p: q, gain: Math.min(1, Math.max(0.35, 1.2 - d / 15)), pan: ((dz * Math.sin(yaw) - dx * Math.cos(yaw)) / d) * 0.6 };
  }
  async hail(guard) { // language as a hiding place
    const g = this.g, h = HAILS[Math.floor(Math.random() * HAILS.length)], order = h.a.map((_, i) => i).sort(() => Math.random() - 0.5);
    g.freeze = true; sfx('hail'); const i = await g.ui.choose('Watchman', h.q, order.map((k) => [h.a[k][0], h.a[k][1]]), 14, this.watch(guard), guard); g.ui.hush(); g.freeze = false; g.learn.hear(h.q[0]);
    if (i >= 0 && h.a[order[i]][2]) { guard.sus = 0; guard.state = 'patrol'; g.player.passUntil = g.time + 40; g.guards.forEach((k) => { if (k.zone === guard.zone && k.state !== 'chase') k.sus = 0; }); g.ui.toast('He waves you on. You have a little time.', '\u901a'); }
    else { g.ui.toast(i < 0 ? 'You said nothing. That was an answer.' : 'That was the wrong thing to say.', '\u5426', true); guard.raise(g); }
  }
}
Object.assign(Story.prototype, jobs);
export { zones };
