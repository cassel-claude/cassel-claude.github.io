// Side work: four people with something for a pilot to do in daylight. Mixed into the Story class in story.js.
import * as THREE from '../vendor/three.module.min.js';
import { Guard, Person } from './people.js';
import { P } from './world.js';
import { height, shoreFrom } from './terrain.js';
import { MAT, Mesher, solid, tint, twoSided } from './mesher.js';
import { sfx } from './audio.js';

const v = P.village, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const ROAD = [110, -89.5], JOOST = [v.x + 31.6, v.z - 17.6], JIN = [P.shrine.x + 4.6, P.shrine.z + 6.4];
export const WRECK = [-256, -268, -281].map((x) => [x, shoreFrom(x, -30, 0.5, 0.35)]);
export const FOUND = ['A cask of powder. The outside is paste. The middle is dry.', 'Your charts, all pulp. Under them, in its oiled case, your pistol.', 'A bag of shot, six balls, and a shoe that is not yours.'];
export const DARE = ['Tomare! {kome} ka, {katana} ka.', 'Halt! Your rice, or your sword?'];
export const ASK = {
  fish: { who: ['v0', 'v1'], name: 'fish', a: [['{sakana} o kure.', 'Give me some fish.', 1], ['{umi} o kure.', 'Give me the sea.'], ['{hito} o kure.', 'Give me a person.']], back: ['Hora, {sakana}.', 'Here. Fish.'] },
  rice: { who: ['v2', 'v3'], name: 'rice', a: [['{kome} o kure.', 'Give me some rice.', 1], ['{yama} o kure.', 'Give me the mountain.'], ['{yoru} o kure.', 'Give me the night.']], back: ['Hora, {kome}.', 'Here. Rice.'] },
  water: { who: ['v4', 'v5'], name: 'water', a: [['{mizu} o kure.', 'Give me some water.', 1], ['{kaze} o kure.', 'Give me the wind.'], ['{hi} o kure.', 'Give me the fire.']], back: ['Hora, {mizu}.', 'Here. Water.'] },
};

function wreckage(i, x, z) {
  const m = new Mesher(60 + i), oak = tint(MAT.planksDark, 0x5d4937), y = height(x, z);
  m.at(x, y, z, i * 1.7 + 0.4, () => {
    if (i === 0) { m.at(0, 0.27, 0, 0, () => { m.tube([V(-0.4, 0, 0), V(-0.2, 0, 0), V(0, 0, 0), V(0.2, 0, 0), V(0.4, 0, 0)], [0.25, 0.3, 0.315, 0.3, 0.25], 14, oak); for (const q of [-0.3, -0.12, 0.12, 0.3]) m.tube([V(q - 0.02, 0, 0), V(q + 0.02, 0, 0)], 0.3 + (0.3 - Math.abs(q)) * 0.07, 14, MAT.iron, false); }, 0.1, 0.12); for (let k = 0; k < 5; k++) m.at(0.7 + k * 0.16, 0.02, -0.5 + k * 0.23, 0.7 + k * 0.5, () => m.box(0, 0, 0, 0.13, 0.03, 0.9, oak)); }
    if (i === 1) { m.at(0, -0.06, 0, 0, () => { m.box(0, 0, 0, 0.95, 0.46, 0.52, oak); for (const q of [-0.36, 0.36]) m.box(q, -0.01, 0, 0.06, 0.48, 0.54, MAT.iron); m.at(0, 0.46, -0.26, 0, () => m.box(0, 0, 0.26, 0.97, 0.08, 0.54, oak), -0.9); }, 0.08, 0.1); m.box(0.85, 0, 0.3, 0.42, 0.03, 0.3, tint(MAT.canvas, 0xb5a988)); }
    if (i === 2) { m.tube([V(-1.9, 0.12, 0.2), V(0, 0.2, 0), V(1.7, 0.34, -0.15)], [0.09, 0.11, 0.08], 9, MAT.beamGrey); m.blob(0.5, 0.1, 0.55, 0.17, tint(MAT.canvas, 0x8d7f62), 0.8, 0.12, 2); }
  });
  const cloth = new Mesher(70); if (i === 2) cloth.at(x, y, z, i * 1.7 + 0.4, () => cloth.smooth(() => { const f = (a, b) => V(-1.6 + a * 0.42, 0.2 - b * 0.03 + 0.05 * Math.sin(a * 2.1 + b * 1.7) + (b ? 0 : 0.06), 0.1 + b * 0.36 + 0.08 * Math.sin(a * 1.3)); for (let a = 0; a < 7; a++) for (let b = 0; b < 4; b++) cloth.quad(f(a, b), f(a, b + 1), f(a + 1, b + 1), f(a + 1, b), tint(MAT.canvas, 0xc9bd9c)); }));
  return [m.mesh(solid), ...(i === 2 ? [cloth.mesh(twoSided)] : [])];
}

export const jobs = {
  castJobs(scene) {
    const g = this.g, add = (id, p, name, voice) => { p.name = name; if (voice) p.voice = voice; g.people[id] = p; scene.add(p.group); return p; };
    this.jin = add('jin', new Guard('keeper', [JIN], { ry: 0.5 }), 'Jinpachi'); this.jin.keeper = true; add('joost', new Person('sailor', JOOST[0], JOOST[1], -0.5), 'Joost, sailmaker');
    for (const [id, voice] of [['v0', 'fisher'], ['v1', 'fisher'], ['v2', 'farmer'], ['v3', 'farmer'], ['v4', 'wife'], ['v5', 'wife'], ['t1', 'farmer']]) g.people[id].voice = voice;
    this.wreck = WRECK.map(([x, z], i) => { const q = wreckage(i, x, z); q.forEach((m) => scene.add(m)); return q; }); this.scene_ = scene; this.robbers = [];
  },
  setJobs() { // after starting, or carrying on
    const S = this.S, g = this.g; this.endSpar(); g.guards = g.guards.filter((k) => !k.outlaw); this.robbers.forEach((k) => this.scene_.remove(k.group)); this.robbers = []; if (S.jobs.road === 'on') this.ambush();
  },
  ambush() {
    if (this.robbers.length) return; for (const [i, [dx, dz, ry, rank]] of [[0, 0, -1.6, 'chief'], [-2.6, 2.3, -1.2, 'ronin'], [1.9, 2.9, -2.4, 'ronin']].entries()) { const k = new Guard('ronin', [[ROAD[0] + dx, ROAD[1] + dz]], { ry, rank }); k.outlaw = true; k.zone = 'road'; k.name = 'Masterless man'; if (!i) k.group.scale.setScalar(1.06); this.robbers.push(k); this.g.guards.push(k); this.scene_.add(k.group); }
  },
  felled(k) { const g = this.g; if (!k.outlaw) return; if (this.robbers.every((q) => q.state === 'down') && this.S.jobs.road === 'on') { this.S.jobs.road = 'won'; g.wanted = 0; g.ui.toast('The road is clear. Tell the carter.', '\u9053'); g.save(); } },

  // ---- what there is to do, for the journal, the chart and the corner of the screen
  sideWork() {
    const S = this.S, J = S.jobs, out = []; if (['storm', 'ashore'].includes(S.stage)) return out;
    const put = (id, title, state, text, at) => out.push({ id, title, state, text, at });
    if (S.arms.length) put('spar', 'The shrine keeper', S.heavy ? 'done' : J.spar ? 'on' : 'new', S.heavy ? 'Jinpachi has shown you the third stroke. He will always spar again.' : 'The old man who sweeps the hill shrine stands like a swordsman. Ask him for a lesson.', JIN);
    if (S.taught) { const n = (J.wreck || []).length; put('wreck', 'What the sea gave back', n === 3 ? 'done' : J.wreck ? 'on' : 'new', n === 3 ? 'You have your pistol. It is loud, and there are few shots.' : J.wreck ? `Search the wreckage on the western beach. ${n} of 3 found.` : 'O-Tane has something more to tell you.', J.wreck ? WRECK.find((_, i) => !J.wreck.includes(i)) || WRECK[0] : [v.x - 20, v.z + 18.6]); }
    { const c = J.crew, have = c && c !== 'done' ? c : null, need = have ? Object.keys(ASK).filter((k) => !have.includes(k)) : []; const at = need.length ? this.g.people[ASK[need[0]].who[0]] : null; put('crew', 'The men in the storehouse', c === 'done' ? 'done' : c ? 'on' : 'new', c === 'done' ? 'Your crew is eating. Joost has given you a quilted jacket.' : need.length ? `Ask the villagers for ${need.join(', ').replace(/, (\w+)$/, ' and $1')}.` : c ? 'Take the food to Joost.' : 'Somebody from the Zeevalk is standing outside the village storehouse.', at ? [at.x, at.z] : JOOST); }
    put('road', 'The castle road', J.road === 'done' ? 'done' : J.road ? 'on' : 'new', J.road === 'done' ? 'The carter feeds you now. You get your strength back sooner.' : J.road === 'won' ? 'The road is clear. Tell the carter at the teahouse.' : J.road ? 'Three masterless men are robbing carts on the castle road.' : 'The carter at the teahouse looks like a man who has lost something.', J.road === 'on' ? ROAD : [P.tea.x + 3, P.tea.z - 2.4]);
    return out;
  },
  side() { // the piece of side work nearest to you, if you have taken any on
    if (this.bout) return { text: this.bout.land < 3 ? `Hit Jinpachi three times. ${this.bout.land} of 3.` : `Now stop two of his blows. ${this.bout.stop} of 2.`, at: null };
    const p = this.g.player; return this.sideWork().filter((j) => j.state === 'on').sort((a, b) => Math.hypot(a.at[0] - p.x, a.at[1] - p.z) - Math.hypot(b.at[0] - p.x, b.at[1] - p.z))[0] || null;
  },
  *jobActions(near, by) {
    const g = this.g, S = this.S, J = S.jobs; if (['storm', 'ashore'].includes(S.stage)) return;
    if (this.bout) return; if (S.arms.length && by('jin', 3.2)) yield ['Speak to the shrine keeper', () => this.scene(() => this.lesson())];
    if (by('joost', 3.4)) yield ['Speak to Joost', () => this.scene(() => this.crew())];
    if (by('t1', 2.8)) yield ['Speak to the carter', () => this.scene(() => this.carter())];
    if (Array.isArray(J.crew)) for (const [k, a] of Object.entries(ASK)) if (!J.crew.includes(k)) for (const id of a.who) if (by(id, 2.6)) yield [`Ask for ${a.name}`, () => this.scene(() => this.beg(k, id))];
    if (J.wreck) for (const [i, [x, z]] of WRECK.entries()) if (!J.wreck.includes(i) && near(x, z, 2.6)) yield ['Search the wreckage', () => this.search(i)];
    const chief = this.robbers?.[0]; if (chief && chief.state === 'down' && !S.arms.includes('sword') && near(chief.x, chief.z, 2.6)) yield ['Take the sword', () => { g.give('sword', 'A sword, older than anyone on this road.'); chief.disarm('sword'); chief.hold = null; g.save(); }];
  },

  // ---- scenes
  async lesson() {
    const S = this.S, J = S.jobs, g = this.g, p = this.jin, tell = (jp, say, en = null) => g.ui.line({ who: 'Jinpachi', jp, en, say, by: 'jin', p });
    if (S.heavy) { await this.speak('jin', '{yoru} wa {shizuka} da. {katana} wa {shizuka} de wa nai.', 'The night is quiet. A sword is not.'); if ((await this.ask('You', 'He ties back his sleeves and says nothing.', ['Spar with him', 'Bow, and go'])) === 0) this.startSpar(); return; }
    if (!J.spar) { await this.speak('jin', '{nanban} no {anjin} ka. {katana} wa {doko} da.', 'The foreign pilot? Where is your sword?'); await tell('{utsu}.', 'He taps you on the shoulder with his staff. It is not a gentle tap.'); g.learn.teach(['utsu']); await tell('{mamoru}.', 'He lifts the staff across his face and waits for you to do the same.'); g.learn.teach(['mamoru']); J.spar = 1; }
    else await this.speak('jin', '{utsu:ute}. {mamoru:mamore}. {utsu:ute}.', 'Strike. Guard. Strike.');
    if ((await this.ask('You', 'He ties back his sleeves and says nothing.', ['Spar with him', 'Bow, and go'])) === 0) this.startSpar();
  },
  startSpar() {
    const g = this.g, k = this.jin; this.bout = { land: 0, stop: 0, hurt: 0 }; delete g.people.jin; if (!g.guards.includes(k)) g.guards.push(k); k.spar = true; k.state = 'chase'; k.tough = k.foe.tough; k.brain.state = 'measure'; k.brain.t = 1.6; if (!g.brandished) g.takeUp(g.S.arms.includes('staff') ? 'staff' : g.S.arms[0]);
  },
  endSpar() { const g = this.g, k = this.jin; if (!this.bout && g.people.jin) return; this.bout = null; k.spar = false; k.state = 'patrol'; k.move = null; k.ready = k.guarding = false; k.head = undefined; g.turns?.delete(k); g.guards = g.guards.filter((q) => q !== k); g.people.jin = k; g.wanted = 0; k.sus = 0; },
  sparEvent(k, what) { // hit: he got you. blocked: you stopped him. landed: you got him. Returns true when it is only practice.
    if (!k.spar || !this.bout) return false; const b = this.bout, g = this.g; if (what === 'landed') b.land++; else if (what === 'blocked') b.stop++; else if (what === 'hit') b.hurt++;
    if (b.land >= 3 && b.stop >= 2) { this.over(true); } else if (b.hurt >= 5) this.over(false); else if (what === 'landed' && b.land === 3) g.ui.toast('Good. Now hold your guard and stop two of his.', '\u5b88'); return true;
  },
  over(won) { setTimeout(() => { if (!this.bout) return; this.endSpar(); this.scene(() => this.judge(won)); }, this.g.manual ? 0 : 500); },
  async judge(won) {
    const g = this.g, S = this.S; g.putAway?.(); if (!won) { await this.speak('jin', '{matsu:mate}. {mizu} o nome.', 'Wait. Drink some water.'); return; } await this.speak('jin', '{teki} o {miru:miro}. {katana} o {miru} na.', 'Watch the enemy. Do not watch the sword.');
    if (!S.heavy) { await g.ui.line({ who: 'Jinpachi', say: 'He shows you the third stroke: from the top, with the hips behind it. It goes through a raised guard as if the guard were paper.' }); S.heavy = true; sfx('learn'); g.ui.toast('Your third blow in a row now breaks a guard.', '\u6253'); }
  },
  async carter() {
    const S = this.S, J = S.jobs, g = this.g, s = (a, b) => this.speak('t1', a, b);
    if (J.road === 'done') { await s('{michi} wa {shizuka} da.', 'The road is quiet.'); return; }
    if (J.road === 'won') { await s('{makoto} ka. {teki} wa {iku:itta} ka.', 'Is it true? Have the enemies gone?'); await s('{anjin} wa {mikata} da. {kome} o motte {iku:ike}.', 'The pilot is an ally. Take some rice with you.'); J.road = 'done'; sfx('learn'); g.ui.toast('Rice for the road. You get your strength back sooner.', '\u7c73'); return; }
    await s('{michi} ni {teki} ga iru. {kome} o toru.', 'There are enemies on the road. They take the rice.'); if (J.road === 'on') return;
    await g.ui.line({ who: 'Carter', say: 'He holds up three fingers, draws one across his throat, and points east along the castle road.' }); await s('{tasukeru:tasukete} kure, {anjin}.', 'Help us, pilot.');
    if ((await this.ask('You', 'He is looking at your hands, to see what is in them.', ['I will see to it.', 'It is not my road.'])) === 0) { J.road = 'on'; this.ambush(); g.ui.toast('Three masterless men, on the castle road. Marked on your chart.', '\u6575'); }
  },
  async crew() {
    const S = this.S, J = S.jobs, g = this.g, s = (t) => this.say('joost', t);
    if (!J.crew) { await s('Pilot. God\u2019s wounds, you are walking. I sewed your sails for twenty-two months and I never once saw you walk.'); await s('There are eleven of us and I am the only one who can stand. They bring gruel, when they remember. We need fish, and rice that has not been boiled to glue, and clean water.'); await s('None of us has a word of the language. You have a few. Ask somebody.'); J.crew = []; g.ui.toast('Ask the villagers for fish, rice and water.', '\u98df'); return; }
    if (J.crew === 'done') { if (S.arms.includes('pistol') && S.shots < 6 && S.shotAt !== S.stage) { await s('I melted the lead off the stern lantern. Six more. That is the lantern gone.'); S.shots = 6; S.shotAt = S.stage; g.ui.toast('Six shot.', '\u5f3e'); return; } await s('Two of them sat up today. Go and do whatever it is you do at night.'); return; }
    if (J.crew.length < 3) { await s('Fish, rice, water. In that order, if the Lord is taking requests.'); return; }
    await s('Fish. Look at that. It still has eyes.'); await s('Here. I quilted it out of the mizzen staysail, four layers, because I had to do something with my hands. Wear it under your doublet. It has turned a knife before. Do not ask whose.'); J.crew = 'done'; S.jacket = true; g.mendAll(); sfx('learn'); g.ui.toast('A quilted jacket. You can take five blows now, not three.', '\u8863');
  },
  async beg(k, id) {
    const g = this.g, a = ASK[k], order = a.a.map((_, i) => i).sort(() => Math.random() - 0.5), i = await g.ui.choose('You', 'You point at the storehouse. Then you need a word.', order.map((q) => [a.a[q][0], a.a[q][1]]));
    if (i < 0 || !a.a[order[i]][2]) { await g.ui.line({ who: g.people[id].name, say: 'There is a silence, and then a good deal of laughter, and then somebody fetches a cousin so that you can say it again.' }); return; }
    await this.speak(id, ...a.back); this.S.jobs.crew.push(k); sfx('learn'); g.ui.toast(this.S.jobs.crew.length === 3 ? 'That is everything. Take it to Joost.' : `You have the ${a.name}.`, { fish: '\u9b5a', rice: '\u7c73', water: '\u6c34' }[k]);
  },
  search(i) {
    const S = this.S, g = this.g, J = S.jobs; J.wreck.push(i); g.ui.caption('', null, FOUND[J.wreck.length - 1], 5); sfx('learn');
    if (J.wreck.length === 3) { S.shots = 6; g.loaded = true; g.give('pistol', 'Your pistol, and six shot. The whole bay will hear it.'); } else g.ui.toast(`${J.wreck.length} of 3 found.`, '\u6ce2'); g.save();
  },
  tickJobs(dt) {
    const g = this.g, p = g.player; this.wreck.forEach((q, i) => q.forEach((m) => (m.visible = !(this.S.jobs.wreck || []).includes(i) || i === 2)));
    if (this.bout && (g.mode !== 'play' || Math.hypot(p.x - this.jin.x, p.z - this.jin.z) > 13)) { this.endSpar(); g.ui.toast('Jinpachi goes back to the shrine.', '\u5bae'); }
    const c = this.robbers[0]; if (c && !this.dared && c.state !== 'down' && Math.hypot(c.x - p.x, c.z - p.z) < 15 && g.mode === 'play' && !g.ui.busy) { this.dared = true; g.ui.caption(c.name, ...DARE, 4.5, this.heard(c, 'ronin')); }
    if (this.robbers.length && this.S.jobs.road !== 'on' && this.S.arms.includes('sword') && Math.hypot(ROAD[0] - p.x, ROAD[1] - p.z) > 70) { const old = this.robbers; this.robbers = []; g.guards = g.guards.filter((k) => !k.outlaw); old.forEach((k) => this.scene_.remove(k.group)); }
  },
};
