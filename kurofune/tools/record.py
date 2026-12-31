"""Records the voices. Only needed when a spoken line changes; the game itself uses the finished files in voice/.

    node kurofune/tests/script.mjs > lines.json
    python record.py speak lines.json WORK        one take of every line that has none yet (WORK/<id>.wav)
    python record.py hear  lines.json WORK        a speech recogniser writes down each take and marks it
    python record.py pack  lines.json WORK kurofune/voice

Three short lines (O-Tane's "umi", Shino's "teki da", the pilot's "umi e iku") were chosen from a wider sweep of speeds and sounds;
"umi" was cut from "hora, umi", because alone it began with a glide.

KOKORO is a folder with kokoro.onnx, config.json and voices/*.bin (Kokoro-82M v1.0, Apache 2.0); WHISPER one with a
faster-whisper model. PART=1/4 does a quarter of the work, so four can run at once.
Python packages: onnxruntime, numpy, scipy, soundfile, misaki[en,ja], pyopenjtalk, faster-whisper; and ffmpeg.
"""
import difflib, functools, json, os, re, subprocess, sys, unicodedata
import numpy as np, soundfile as sf
from scipy.signal import resample_poly

SR = 24000
# Each part is a blend of the model's own invented speakers: name:share. size resamples the voice, so above 1 is a smaller,
# younger body and below 1 a larger one; pace is speaking speed; age adds a tremor.
CAST = {
    'narrator': dict(mix='bm_george:.7+bm_fable:.3', pace=.95),
    'pilot': dict(mix='bm_lewis:.5+am_michael:.5', pace=.97),
    'shino': dict(mix='jf_alpha:.45+bf_emma:.55', pace=.95),
    'padre': dict(mix='pm_santa:.6+pm_alex:.4', size=.96, pace=.86),
    'gonbei': dict(mix='jm_kumo:.55+pm_santa:.45', size=.95, pace=.86, age=.5),
    'sakuma': dict(mix='jm_kumo:.6+am_onyx:.4', pace=.88),
    'tane': dict(mix='jf_nezumi:.5+jf_gongitsune:.5', size=.9, pace=.78, age=1),
    'letter': dict(mix='jm_kumo:.55+am_puck:.45', size=1.1, pace=.86),
    'captain1': dict(mix='jm_kumo:.6+am_fenrir:.4', size=.97, pace=.92),
    'captain2': dict(mix='jm_kumo:.55+bm_lewis:.45', size=1.05, pace=.92),
    'watchman1': dict(mix='jm_kumo:.6+am_michael:.4', size=.98, pace=.95),
    'watchman2': dict(mix='jm_kumo:.55+am_echo:.45', size=1.06, pace=.95),
    'jin': dict(mix='jm_kumo:.6+em_santa:.4', size=.91, pace=.82, age=.8),
    'joost': dict(mix='am_santa:.5+bm_fable:.5', size=.97, pace=.93, age=.35),
    'ronin': dict(mix='jm_kumo:.5+am_fenrir:.5', size=.92, pace=.95),
    'fisher': dict(mix='jm_kumo:.6+am_puck:.4', size=1.02, pace=.95),
    'farmer': dict(mix='jm_kumo:.5+em_santa:.5', size=.93, pace=.88, age=.4),
    'wife': dict(mix='jf_tebukuro:.4+jf_gongitsune:.6', size=.96, pace=.92),
}
# Japanese names inside English lines, in the model's British sounds (A as in say, I sigh, Q so, W now).
NAMES = {k: v for k, v in (p.split('=') for p in '''Shino=ʃˈiːnQ Marta=mˈɑːtə Ieyasu=ˌiːəjˈɑːsuː Tokugawa=tˌQkuɡˈɑːwə Ishida=ɪʃˈiːdə Mitsunari=mˌɪtsunˈɑːɹi
Konishi=kənˈiːʃi Yukinaga=jˌuːkinˈɑːɡə Kobayakawa=kˌQbəjəkˈɑːwə Hideaki=hˌiːdAˈɑːki Hosokawa=hˌɒsəkˈɑːwə Gracia=ɡɹˈɑːsiə Osaka=QsˈɑːkA Sakuma=səkˈuːmə Genzo=ɡˈɛnzQ
Sekigahara=sˌɛkiɡəhˈɑːɹə Kikkawa=kɪkˈɑːwə Mori=mˈɔːɹi Wakizaka=wˌækɪzˈɑːkə Otani=Qtˈɑːni Nangu=nˈæŋɡuː Naomasa=nˌWmˈɑːsə Ii=ˈiː Shimazu=ʃɪmˈɑːzuː Yoshihiro=jˌɒʃihˈɪəɹQ
Ukita=uːkˈiːtə Hideie=hˌiːdAˈiːA Yoshitsugu=jˌɒʃitsˈuːɡuː Yasuharu=jˌæsuhˈɑːɹuː Kuroda=kəɹˈQdə Nagamasa=nˌɑːɡəmˈɑːsə Tadaoki=tˌɑːdəˈQki Fukushima=fˌuːkuʃˈiːmə
Masanori=mˌæsənˈɔːɹi Todo=tˈQdQ Takatora=tˌækətˈɔːɹə Ikeda=ɪkˈAdə Terumasa=tˌɛɹumˈɑːsə Ibuki=ɪbˈuːki Isohama=ˌiːsQhˈɑːmə Zeevalk=zˈAvælk Higo=hˈiːɡQ Kyoto=kiˈQtQ
Nagasaki=nˌæɡəsˈɑːki Amakusa=ˌæməkˈuːsə Tane=tˈɑːnA Gonbei=ɡˈɒnbA Yakusoku=jˌækusˈQkuː'''.split())}

# ---- from words to sounds
def kana(romaji):
    t = romaji.lower().replace('ō', 'oー').replace('ū', 'uー'); out = ''
    while t:
        for n in (3, 2, 1):
            if t[:n] in KANA: out += KANA[t[:n]]; t = t[n:]; break
        else:
            if len(t) > 1 and t[0] == t[1] and t[0] in 'kstpc' or t[:2] == 'tc': out += 'っ'
            elif t[0] == 'n': out += 'ん'
            else: out += t[0]
            t = t[1:]
    return out
KANA = {}
for c, row in {'': 'あいうえお', 'k': 'かきくけこ', 'g': 'がぎぐげご', 's': 'さ_すせそ', 'z': 'ざ_ずぜぞ', 't': 'た__てと', 'd': 'だ__でど', 'n': 'なにぬねの', 'h': 'はひ_へほ', 'b': 'ばびぶべぼ', 'p': 'ぱぴぷぺぽ', 'm': 'まみむめも', 'r': 'らりるれろ'}.items():
    KANA.update({c + v: k for v, k in zip('aiueo', row) if k != '_'})
KANA.update(dict(shi='し', chi='ち', tsu='つ', fu='ふ', ji='じ', ya='や', yu='ゆ', yo='よ', wa='わ', sha='しゃ', shu='しゅ', sho='しょ', cha='ちゃ', cho='ちょ', kyo='きょ', ryo='りょ', ja='じゃ', jo='じょ'))
bare = lambda t: re.sub(r'\{(\w+)(?::([^}]+))?\}', lambda m: m[2] or ('teppō' if m[1] == 'teppo' else m[1]), t)
plainly = lambda t: ''.join(c for c in unicodedata.normalize('NFD', t) if not unicodedata.combining(c))

def japanese(text):
    from misaki.cutlet import HEPBURN; out = ''; k = kana(bare(text)).replace('...', '…')
    i = 0
    while i < len(k):
        c, two = k[i], k[i:i + 2]
        if two in HEPBURN: out += HEPBURN[two]; i += 2; continue
        nxt = HEPBURN.get(k[i + 1:i + 2], ' ')
        out += {'ん': 'm' if nxt[0] in 'bpm' else 'ŋ' if nxt[0] in 'kɡ' else 'ɲ' if nxt[0] in 'ɲʨʥ' else 'n' if nxt[0] in 'tdnɾʣʦ' else 'ɴ', 'っ': 'ʔ', 'ー': 'ː'}.get(c) or HEPBURN.get(c, c); i += 1
    return out
@functools.cache
def reader():
    from misaki import en; from misaki.espeak import EspeakFallback
    return en.G2P(trf=False, british=True, fallback=EspeakFallback(british=True))
def english(text):
    t = plainly(text).replace('O-Tane', 'O Tane').replace(' ... ', '… ').replace('\u2019', "'")
    return reader()(re.sub(r"\b([A-Z][a-z]+)('s)?", lambda m: (f"[{m[1]}](/{NAMES[m[1]]}{'z' if m[2] else ''}/)" if m[1] in NAMES else m[0]), t))[0]

# ---- from sounds to a voice
@functools.cache
def model():
    import onnxruntime as ort; d = os.environ['KOKORO']; o = ort.SessionOptions(); o.intra_op_num_threads = 1
    return ort.InferenceSession(d + '/kokoro.onnx', o), json.load(open(d + '/config.json'))['vocab']
@functools.cache
def blend(mix):
    parts = [p.split(':') for p in mix.split('+')]
    return sum(np.fromfile(f"{os.environ['KOKORO']}/voices/{n}.bin", dtype=np.float32).reshape(-1, 256) * float(a) for n, a in parts) / sum(float(a) for _, a in parts)
def utter(sounds, mix, speed, lean):
    s, vocab = model(); ids = [vocab[c] for c in sounds]; style = blend(mix)[min(len(ids) + lean, 509)][None]
    return s.run(None, dict(input_ids=np.array([[0, *ids, 0]], dtype=np.int64), style=style.astype(np.float32), speed=np.array([speed], dtype=np.float32)))[0].reshape(-1)
def trim(w, floor=.012):
    loud = np.flatnonzero(np.abs(w) > floor * max(np.abs(w).max(), 1e-6) * 2); return w[max(0, loud[0] - 480): loud[-1] + 1900] if len(loud) else w
def tremble(w, age): # an old voice wavers a little in pitch and strength
    t = np.arange(len(w)) / SR; r = np.random.default_rng(7); wob = np.interp(t, np.arange(0, t[-1] + 1, .11), r.normal(0, 1, int((t[-1] + 1) / .11) + 1))
    at = np.arange(len(w)) + age * (12 * np.sin(2 * np.pi * 5.1 * t) / 5.1 * 2 + 6 * wob); return np.interp(at, np.arange(len(w)), w) * (1 - .09 * age * (1 + np.sin(2 * np.pi * 5.6 * t + 1)) / 1)
def take(by, text, jp, n):
    c = CAST[by]; size = c.get('size', 1); speed = c['pace'] / size * (1, .94, 1.05, .9, 1, .95)[n % 6]; lean = (0, 12, 25, 40, 60, 90)[n % 6]
    if len(bare(text)) < 12: speed *= (1.15, 1.25, 1.05)[n % 3]; lean += 14 # a word on its own drags otherwise
    bits, run = [], ''
    for s in re.split(r'(?<=[.?!])\s+', text): # a few sentences at a time keeps the melody steady
        if run and len(run) + len(s) > 120: bits.append(run); run = s
        else: run = f'{run} {s}'.strip()
    bits.append(run); out = []
    for b in bits:
        p = (japanese if jp else english)(b); p = p.replace('β', 'w') if n % 2 else p; p = re.sub('[ɯɨ]', 'u', p) if jp and n > 2 else p; w = trim(utter(p, c['mix'], speed, lean))
        out += [w, np.zeros(int(SR * .34))]
    w = np.concatenate(out[:-1])
    if size != 1: q = 200; w = resample_poly(w, q, round(q * size))
    if c.get('age'): w = tremble(w, c['age'])
    return level(w)
def level(w): # same loudness for everyone, measured where there is speech, with a soft ceiling
    f = w[:len(w) // 480 * 480].reshape(-1, 480); e = np.sqrt((f ** 2).mean(1)); w = w * (.11 / np.sqrt((e[e > e.max() * .15] ** 2).mean()))
    return np.where(np.abs(w) > .6, np.sign(w) * (.6 + .32 * np.tanh((np.abs(w) - .6) / .32)), w).astype(np.float32)

# ---- the work
NUMBER = r'\b(a hundred and ten|(fif|eigh|twen|thir)t(een|y)([- ]two)?( thousand)?|(four|sixteen) hundred)\b' # the recogniser writes figures
def clip_id(by, text):
    h = 0x811c9dc5
    for c in f'{by}|{bare(text)}': h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; s = ''
    while h: h, r = divmod(h, 36); s = d[r] + s
    return s or '0'
def is_jp(l): return bool(l['en']) or '{' in l['text']

def main():
    job, lines, work = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]; os.makedirs(work, exist_ok=True)
    i, n = map(int, os.environ.get('PART', '1/1').split('/')); mine = sorted(lines, key=lambda l: -len(l['text']))[i - 1::n]
    marks = lambda k: json.load(open(f'{work}/{k}.json')) if os.path.exists(f'{work}/{k}.json') else {'n': -1, 'score': -1}
    if job == 'speak': # a new take of whatever is missing or was marked down
        for l in mine:
            k = clip_id(l['by'], l['text']); m = marks(k)
            if m['score'] >= float(os.environ.get('GOOD', .9)) or m.get('tries', 0) >= int(os.environ.get('TRIES', 5)) or os.path.exists(f'{work}/{k}.new.wav'): continue
            sf.write(f'{work}/{k}.new.wav', take(l['by'], l['text'], is_jp(l), m.get('tries', -1) + 1), SR)
    elif job == 'hear':
        from faster_whisper import WhisperModel; W = WhisperModel(os.environ['WHISPER'], device='cpu', compute_type='int8', cpu_threads=1)
        import pyopenjtalk
        sound = lambda t: re.sub(r'[^ァ-ヶ]', '', pyopenjtalk.g2p(t, kana=True)).replace('ヲ', 'オ').replace('ヅ', 'ズ')
        same = lambda a, b: difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()
        for l in mine:
            k = clip_id(l['by'], l['text']); f = f'{work}/{k}.new.wav'
            if not os.path.exists(f): continue
            w, _ = sf.read(f, dtype='float32'); jp = is_jp(l); got = ' '.join(s.text for s in W.transcribe(np.pad(resample_poly(w, 2, 3), 3200), language='ja' if jp else 'en', beam_size=5)[0]).strip()
            if jp: want = ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c for c in kana(bare(l['text']))); norm = lambda t: re.sub('[^ァ-ヶ]', '', re.sub('(?<=[オコソトノホモヨロゴドボョ])ウ', '', t.replace('ー', ''))); score = same(norm(want), norm(sound(got)))
            else: norm = lambda t: re.sub('[^a-z]', '', re.sub(r'\d[\d,]*', '', plainly(t).lower())); score = same(norm(re.sub(NUMBER, '', l['text'], flags=re.I)) if re.search(r'\d', got) else norm(l['text']), norm(got))
            old = marks(k); tries = old.get('tries', -1) + 1; m = dict(by=l['by'], text=bare(l['text']), got=got, score=round(score, 3), n=tries, tries=tries, secs=round(len(w) / SR, 2))
            if score > old['score']: os.replace(f, f'{work}/{k}.wav')
            else: os.remove(f); m = {**old, 'tries': tries}
            json.dump(m, open(f'{work}/{k}.json', 'w'), ensure_ascii=False)
    elif job == 'pack': # one file for each part of the game, every recording a complete MP3 of its own
        out = sys.argv[4]; packs = {'sea': ('aside',), 'village': ('arrival', 'lesson', 'tane', 'overheard'), 'watch': ('hail', 'camp'), 'intrigue': ('sakuma', 'asides', 'letter', 'confront', 'report', 'padre', 'shino'), 'war': ('march', 'battle', 'field', 'ending'), 'side': ('keeper', 'carter', 'crew', 'beg', 'finds', 'robbers')}
        clips = {}; enc = lambda k: subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{work}/{k}.wav', '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '48k', '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', '-f', 'mp3', '-'], capture_output=True, check=True).stdout
        for p, (name, scenes) in enumerate(packs.items()):
            blob = b''
            for l in lines:
                if l['scene'] in scenes: k = clip_id(l['by'], l['text']); b = enc(k); clips[k] = [p, len(blob), len(b), round(sf.info(f'{work}/{k}.wav').duration, 1)]; blob += b
            open(f'{out}/{name}.mp3', 'wb').write(blob); print(name, len(blob))
        assert len(clips) == len(lines), 'two lines share a number, or a scene has no pack'
        open(f'{out}/index.js', 'w').write('// Made by tools/record.py. Each recording: [pack, first byte, bytes, seconds].\nexport const PACKS = ' + json.dumps(list(packs)) + ';\nexport const CLIPS = {\n' + ''.join(f"  '{k}': {json.dumps(v)},\n" for k, v in clips.items()) + '};\n')
if __name__ == '__main__': main()
