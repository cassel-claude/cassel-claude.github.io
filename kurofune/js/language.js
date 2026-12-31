// Language as the central mechanic. Every Japanese line is stored with its content words marked,
// so the same line reads as noise, then fragments, then sense as the pilot learns.
// Markup: {id} shows the dictionary form; {id:surface} shows an inflected form of the same word.

export const WORDS = { // id: [romaji, writing, meaning]
  umi: ['umi', '海', 'sea'], fune: ['fune', '船', 'ship'], mizu: ['mizu', '水', 'water'], sakana: ['sakana', '魚', 'fish'], hito: ['hito', '人', 'person'],
  yoru: ['yoru', '夜', 'night'], asa: ['asa', '朝', 'morning'], kaze: ['kaze', '風', 'wind'], hi: ['hi', '火', 'fire'], michi: ['michi', '道', 'road'],
  yama: ['yama', '山', 'mountain'], shima: ['shima', '島', 'island'], kome: ['kome', '米', 'rice'], onna: ['onna', '女', 'woman'], shizuka: ['shizuka', '静か', 'quiet'],
  tono: ['tono', '殿', 'lord'], shiro: ['shiro', '城', 'castle'], fumi: ['fumi', '文', 'letter'], bannin: ['bannin', '番人', 'watchman'], anjin: ['anjin', '按針', 'pilot'],
  nanban: ['nanban', '南蛮', 'foreigner'], bateren: ['bateren', '伴天連', 'padre'], teki: ['teki', '敵', 'enemy'], mikata: ['mikata', '味方', 'ally'], ikusa: ['ikusa', '戦', 'battle'],
  teppo: ['teppō', '鉄砲', 'guns'], yakusoku: ['yakusoku', '約束', 'promise'], uragiru: ['uragiru', '裏切', 'betray'], uso: ['uso', '嘘', 'lie'], makoto: ['makoto', '真', 'truth'],
  nishi: ['nishi', '西', 'west'], higashi: ['higashi', '東', 'east'], dare: ['dare', '誰', 'who'], doko: ['doko', '何処', 'where'], nani: ['nani', '何', 'what'],
  kuru: ['kuru', '来', 'come'], iku: ['iku', '行', 'go'], miru: ['miru', '見', 'see'], kiku: ['kiku', '聞', 'hear'], matsu: ['matsu', '待', 'wait'],
  korosu: ['korosu', '殺', 'kill'], shinu: ['shinu', '死', 'die'], tasukeru: ['tasukeru', '助', 'save'], kaesu: ['kaesu', '返', 'give back'],
  katana: ['katana', '刀', 'sword'], utsu: ['utsu', '打', 'strike'], mamoru: ['mamoru', '守', 'guard'],
};
export const NEED = 3; // times a word must be heard before it sticks

export function parse(jp) {
  const out = [], re = /\{(\w+)(?::([^}]+))?\}/g;
  let i = 0, m;
  while ((m = re.exec(jp))) {
    if (m.index > i) out.push({ text: jp.slice(i, m.index) });
    if (!WORDS[m[1]]) throw new Error('Unknown word: ' + m[1]);
    out.push({ id: m[1], text: m[2] || WORDS[m[1]][0] });
    i = re.lastIndex;
  }
  if (i < jp.length) out.push({ text: jp.slice(i) });
  return out;
}
export const wordsIn = (jp) => [...new Set(parse(jp).filter((t) => t.id).map((t) => t.id))];
export const plain = (jp) => parse(jp).map((t) => t.text).join('');

// Share of a line's content words that are known, from 0 to 1.
export function grasp(jp, known) {
  const w = wordsIn(jp);
  return w.length ? w.filter((id) => known.has(id)).length / w.length : 1;
}
export const understood = (jp, known) => grasp(jp, known) >= 1;

export class Learner {
  constructor(save) { this.known = new Set(save?.known || []); this.heard = save?.heard || {}; this.onLearn = () => {}; }
  hear(jp) { for (const id of wordsIn(jp)) this.expose(id, 1); }
  expose(id, n = 1) {
    if (this.known.has(id)) return false;
    this.heard[id] = (this.heard[id] || 0) + n;
    if (this.heard[id] < NEED) return false;
    this.known.add(id); this.onLearn(id);
    return true;
  }
  teach(ids) { return ids.filter((id) => this.expose(id, NEED)); }
  toJSON() { return { known: [...this.known], heard: this.heard }; }
}

// ---------------------------------------------------------------- everything overheard in passing
export const CHATTER = {
  village: [
    ['Kyō no {umi} wa {shizuka} da.', 'The sea is quiet today.'], ['{kaze} ga {kuru}. {fune} o {miru:miro}.', 'Wind is coming. See to the boats.'],
    ['{ikusa} ga {kuru} to {kiku:kiita}.', 'I heard that war is coming.'], ['{tono} no {hito} ga {kome} o motte {iku:itta}.', 'The lord\u2019s men took the rice away.'],
    ['{bateren} no {shima} ni, kuroi {fune} ga {kuru:kita}.', 'A black ship has come to the padres\u2019 island.'], ['{yoru} ni {michi} o {iku} na.', 'Do not go on the road at night.'],
    ['{nishi} to {higashi} no {ikusa} da.', 'It is a war of west and east.'], ['Ano {nanban} o {miru:mita} ka.', 'Did you see that foreigner?'],
    ['{sakana} wa {asa} ga ii.', 'Morning is best for fish.'], ['{mizu} o kure.', 'Give me some water.'],
    ['{teki} ka {mikata} ka, {dare} mo shiranai.', 'Enemy or ally, no one knows.'], ['{yama} no {hi} o {miru:mita} ka.', 'Did you see the fire on the mountain?'],
    ['{yakusoku} wa {yakusoku} da.', 'A promise is a promise.'], ['Ano {onna} wa {bateren} no {hito} da.', 'That woman is one of the padres\u2019 people.'],
  ],
  guard: [
    ['{yoru} no {bannin} wa nemui.', 'The night watchman is sleepy.'], ['{fumi} wa {tono} no heya ni aru.', 'The letter is in the lord\u2019s room.'],
    ['{teppo} no oto o {kiku:kiita} ka.', 'Did you hear the sound of guns?'], ['{teki} ga {kuru:kitara}, {hi} o tsukero.', 'If the enemy comes, light the fire.'],
    ['{nishi} no {mikata} wa {dare} da.', 'Who are the west\u2019s allies?'], ['{uso} o tsuku na.', 'Don\u2019t tell lies.'],
    ['{uragiru:uragiri} wa {shinu:shi} da.', 'Betrayal is death.'], ['{makoto} o ie.', 'Speak the truth.'],
    ['{tono} wa {doko} da.', 'Where is the lord?'], ['{ikusa} o {matsu} no wa iya da.', 'I hate waiting for battle.'],
    ['{higashi} no {tono} ga {kuru}.', 'The lord of the east is coming.'], ['{dare} mo {kuru:konai}. {nani} mo {miru:mienai}.', 'No one comes. I see nothing.'],
    ['{teki} o {tasukeru} na. {korosu:korose}.', 'Do not spare the enemy. Kill him.'], ['{yakusoku} no {fumi} ga {kuru:kita}.', 'The letter with the promise has come.'],
  ],
};

// A watchman stops you. One reply passes; the others are a stranger's mistake.
export const HAILS = [
  { q: ['Tomare! {dare} da?', 'Halt! Who are you?'], a: [['{sakana} o uru {hito} da.', 'I am a man who sells fish.', 1], ['{tono} no {teki} da.', 'I am the lord\u2019s enemy.'], ['{nanban} no {fune} da.', 'I am a foreign ship.']] },
  { q: ['Oi! {doko} e {iku}?', 'Hey! Where are you going?'], a: [['{umi} e {iku}.', 'I am going to the sea.', 1], ['{bannin} o {korosu:koroshi} ni {iku}.', 'I am going to kill the watchman.'], ['{yoru} ga {kuru:kita}.', 'Night has come.']] },
  { q: ['Omae, {nani} o motte iru?', 'You, what are you carrying?'], a: [['{kome} da.', 'It is rice.', 1], ['{teppo} da.', 'It is guns.'], ['{tono} no {fumi} da.', 'It is the lord\u2019s letter.']] },
  { q: ['{dare} no {mikata} da?', 'Whose ally are you?'], a: [['{tono} no {mikata} da.', 'I am the lord\u2019s ally.', 1], ['{teki} no {mikata} da.', 'I am the enemy\u2019s ally.'], ['{mikata} wa {shinu:shinda}.', 'My allies are dead.']] },
  { q: ['{nani} o {miru:mite} iru?', 'What are you looking at?'], a: [['{umi} o {miru:mite} iru.', 'I am looking at the sea.', 1], ['{shiro} no {bannin} o {miru:mite} iru.', 'I am watching the castle guards.'], ['{uso} o {miru:mite} iru.', 'I am looking at a lie.']] },
];

// Loose leaves of the padres' dictionary, printed at Amakusa in 1595.
export const LEAVES = [
  { id: 'shrine', words: ['tono', 'shiro', 'fumi', 'teki', 'mikata', 'yama', 'shima'] },
  { id: 'tea', words: ['nishi', 'higashi', 'teppo', 'kiku', 'matsu', 'yakusoku'] },
  { id: 'barracks', words: ['ikusa', 'uragiru', 'uso', 'makoto', 'bannin', 'dare', 'doko', 'nani'] },
  { id: 'mission', words: ['bateren', 'korosu', 'tasukeru', 'shinu', 'kaesu', 'asa', 'iku', 'kuru'] },
];
