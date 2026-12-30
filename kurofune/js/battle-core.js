// Sekigahara, 21 October 1600. Troop figures are the round traditional ones; sources differ on all of them.
// Pure simulation: no rendering, so tests can fight the battle in milliseconds. x runs east, z runs south.

const U = (id, name, side, men, x, z, q, tx, tz) => ({ id, name, side, men, full: men, x, z, hx: x, hz: z, q, morale: 100, state: 'hold', foe: null, tx, tz });
const HILL = new Set(['ishida', 'konishi', 'ukita', 'otani', 'shimazu']); // dug in on rising ground behind palisades
export const TUNE = { toku: 0.45, hill: 0.4, flank: 1.5, ukita: 0.75, rate: 0.018 };
export const START = 8 * 60, END = 15 * 60;

export class Battle {
  constructor(intel = {}) {
    this.intel = intel; this.t = START; this.used = {}; this.log = []; this.result = null;
    this.units = [
      U('ishida', 'Ishida Mitsunari', 'W', 6000, -100, -72, 1.05), U('shimazu', 'Shimazu Yoshihiro', 'W', 1500, -92, -42, 1.4), U('konishi', 'Konishi Yukinaga', 'W', 4000, -92, -18, 0.95),
      U('ukita', 'Ukita Hideie', 'W', 17000, -88, 12, TUNE.ukita), U('otani', '\u014ctani Yoshitsugu', 'W', 4000, -98, 50, 1.45), U('wakizaka', 'Wakizaka Yasuharu', 'W', 4200, -72, 76, 0.9),
      U('kobayakawa', 'Kobayakawa Hideaki', 'W', 15000, -70, 118, 0.9), U('mori', 'M\u014dri and Kikkawa', 'W', 18000, 168, 92, 0.95),
      U('kuroda', 'Kuroda Nagamasa', 'E', 5400, -30, -74, 1.1), U('hosokawa', 'Hosokawa Tadaoki', 'E', 5000, -28, -48, 1.1), U('ii', 'Ii Naomasa', 'E', 6600, -28, -20, 1.15),
      U('fukushima', 'Fukushima Masanori', 'E', 6000, -26, 10, 1.2), U('todo', 'T\u014dd\u014d Takatora', 'E', 5500, -34, 44, 1.05), U('tokugawa', 'Tokugawa Ieyasu', 'E', 30000, 62, 6, TUNE.toku), U('ikeda', 'Ikeda Terumasa', 'E', 11000, 118, 44, 0.85),
    ];
    const pair = (a, b) => { this.u(a).foe = b; this.u(a).state = 'fight'; };
    this.engage = () => { pair('kuroda', 'ishida'); pair('hosokawa', 'ishida'); pair('ii', 'konishi'); pair('fukushima', 'ukita'); pair('todo', 'otani'); pair('ishida', 'kuroda'); pair('konishi', 'ii'); pair('ukita', 'fukushima'); pair('otani', 'todo'); };
    this.say('fog', 'Eight in the morning. Fog fills the valley. Neither army can see the other.');
  }
  u(id) { return this.units.find((k) => k.id === id); }
  say(id, text, focus) { this.log.push({ id, text, t: this.t, focus }); }
  once(id) { if (this.used[id]) return false; return (this.used[id] = true); }

  // The three secrets are orders you can give, if you brought them home.
  can(card) {
    if (this.result || this.used['card' + card] || !this.intel[card]) return false;
    if (card === 'B') return this.t < 11 * 60;
    return this.t >= 10 * 60 && this.t < 14 * 60;
  }
  play(card) {
    if (!this.can(card)) return false;
    this.used['card' + card] = true;
    if (card === 'B') this.say('B', 'A rider takes Kikkawa\u2019s own promise up Mount Nang\u016b. Eighteen thousand M\u014dri men stay on the mountain. Their general sends word that his soldiers are busy eating lunch.', 'mori');
    if (card === 'A') { this.turnAt = this.t + 12; this.say('A', 'Ieyasu\u2019s gunners fire on Kobayakawa\u2019s hill. It is the signal in his letter. Fifteen thousand men begin to move.', 'kobayakawa'); }
    if (card === 'C') { this.turn('wakizaka', 'otani'); this.say('C', 'Wakizaka sees his own secret promise carried back to him under an eastern flag. He lowers his spears and turns them on \u014ctani.', 'wakizaka'); }
    return true;
  }
  turn(id, foe) { const k = this.u(id); k.side = 'E'; k.foe = foe; k.state = 'fight'; k.turned = true; k.morale = 100; }

  step(dt) { // dt in battle minutes
    if (this.result) return;
    this.t += dt;
    const t = this.t, on = (id, h, m, f) => { if (t >= h * 60 + m && this.once(id)) f(); };
    on('start', 8, 20, () => { this.engage(); this.say('start', 'The fog lifts. Ii Naomasa\u2019s red-armoured men fire first, and the whole line closes.', 'ii'); });
    on('hint', 10, 0, () => this.say('hint', 'Ten o\u2019clock. Ishida lights the signal fire for his allies to attack. On two mountains, nobody moves.', 'kobayakawa'));
    on('reserve', 10, 50, () => { const k = this.u('tokugawa'); if (k.state !== 'fight') { k.tx = 2; k.tz = 0; } this.say('reserve', 'Ieyasu moves his thirty thousand forward to stiffen the line.', 'tokugawa'); });
    on('mori', 11, 10, () => { if (!this.used.cardB) { this.used.moriCame = true; Object.assign(this.u('mori'), { state: 'fight', foe: 'ikeda' }); Object.assign(this.u('ikeda'), { state: 'fight', foe: 'mori' }); this.say('mori', 'The M\u014dri come down Mount Nang\u016b into Ieyasu\u2019s rear. Nobody warned him which way they would go.', 'mori'); } });
    if (this.turnAt && t >= this.turnAt && this.once('kturn')) { this.turn('kobayakawa', 'otani'); this.say('kturn', 'Kobayakawa has changed sides. His men pour off the hill into \u014ctani\u2019s flank.', 'otani'); }
    on('kwest', 12, 30, () => { if (!this.used.cardA) { Object.assign(this.u('kobayakawa'), { state: 'fight', foe: 'todo' }); this.say('kwest', 'Kobayakawa has waited all morning for a sign and had none. He charges for the west.', 'kobayakawa'); } });

    const alive = (k) => k && k.state !== 'rout' && k.men > k.full * 0.12;
    for (const k of this.units) {
      if (k.state === 'rout') { k.x += (k.side === 'W' ? -0.55 : 0.55) * dt; k.z += (k.hz > 40 ? 0.3 : -0.12) * dt; k.men = Math.max(0, k.men - k.full * 0.0015 * dt); continue; }
      if (k.state === 'hold') { if (k.tx !== undefined) this.go(k, k.tx, k.tz, dt * 0.9, 1); continue; }
      let f = this.u(k.foe);
      if (!alive(f) || f.side === k.side) {
        // find the nearest enemy still fighting
        f = this.units.filter((o) => o.side !== k.side && alive(o) && (o.state === 'fight' || o.id === 'tokugawa' || o.id === 'shimazu')).sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0];
        k.foe = f?.id; if (!f) continue;
        if (f.state === 'hold') { f.state = 'fight'; f.foe = k.id; }
      }
      const d = Math.hypot(f.x - k.x, f.z - k.z), reach = 13 + Math.sqrt(k.men + f.men) * 0.045;
      k.contact = d < reach + 3;
      if (!k.contact) { this.go(k, f.x, f.z, dt * 1.5, reach); continue; }
      const flank = f.foe !== k.id && f.contact ? TUNE.flank : 1; // struck while busy with someone else
      const loss = dt * TUNE.rate * Math.pow(k.men, 0.8) * k.q * (0.35 + k.morale / 154) * flank * (HILL.has(f.id) && flank === 1 ? TUNE.hill : 1);
      f.men = Math.max(0, f.men - loss);
      f.morale -= (loss / f.full) * 150 + (k.turned && k.id === 'kobayakawa' ? 0.12 * dt : 0);
      if (f.state === 'hold') { f.state = 'fight'; f.foe = k.id; }
      if (f.morale <= 0 || f.men < f.full * 0.25) this.break(f);
    }
    // reserves feed the hardest-pressed part of the line
    const ie = this.u('tokugawa');
    if (this.used.reserve && ie.state === 'hold' && t > 11 * 60 + 25) {
      ie.state = 'fight'; ie.foe = 'ukita';
    }
    if (this.used.cardB && t > 11 * 60 + 25 && this.once('free')) Object.assign(this.u('ikeda'), { state: 'fight', foe: 'ukita' }); // no need to watch the mountain
    // with an army behind him he cannot help the line at all
    if (this.used.moriCame && !this.used.about) { this.used.about = true; Object.assign(ie, { state: 'fight', foe: 'mori' }); }
    if (!this.used.cardC && this.used.kturn && this.u('wakizaka').state === 'hold') Object.assign(this.u('wakizaka'), { state: 'fight', foe: 'kobayakawa' });
    this.judge();
  }
  go(k, x, z, v, stop) { const d = Math.hypot(x - k.x, z - k.z); if (d > stop) { k.x += ((x - k.x) / d) * v; k.z += ((z - k.z) / d) * v; } }
  break(f) {
    if (f.state === 'rout') return;
    f.state = 'rout';
    this.say('rout-' + f.id, `${f.name} ${f.id === 'mori' ? 'break' : 'breaks'}.`, f.id);
    for (const o of this.units) if (o.side === f.side && o.state !== 'rout' && Math.hypot(o.x - f.x, o.z - f.z) < 60) o.morale -= 9;
  }
  judge() {
    const strong = (s) => this.units.filter((k) => k.side === s && k.state !== 'rout').reduce((n, k) => n + k.men, 0);
    const line = ['ishida', 'konishi', 'ukita', 'otani'].filter((id) => this.u(id).state === 'rout').length;
    const threat = (id) => { const k = this.u(id); return k.side === 'W' && k.state === 'fight' || (id === 'kobayakawa' && k.side === 'W' && k.state === 'hold'); };
    if (this.u('tokugawa').state === 'rout') this.end('west', strong);
    else if (line >= 4 && !threat('kobayakawa') && !threat('mori')) this.end('east', strong);
    else if (this.t >= END) this.end(strong('W') > strong('E') * 0.8 ? 'west' : 'draw', strong); // night favours the side with fresh men nearby
  }
  end(who, strong) {
    this.result = { who, t: this.t, east: Math.round(strong('E')), west: Math.round(strong('W')), turned: ['A', 'B', 'C'].filter((c) => this.used['card' + c]).length };
    this.say('end', { east: 'The western line is gone. Men throw down their spears and run for Mount Ibuki.', west: 'Ieyasu\u2019s fan standard goes down. The east is finished.', draw: 'Rain and dusk close the valley. Both armies are still standing in it.' }[who]);
  }
}
export const clock = (t) => `${((Math.floor(t / 60) + 11) % 12) + 1}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
