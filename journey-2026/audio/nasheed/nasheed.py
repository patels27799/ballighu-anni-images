"""Original a-cappella Arabic nasheed for the travel reel, sung by MBROLA diphone voices (ar1, ar2).

Vocals only: lead voice, harmony voices and wordless "ooh/aah" choir pads. No instruments, no samples,
no recordings, no imitation of any singer. Melody in maqam Nahawand on D, phrased to the film's scenes.
The film's own sound design (engines, whooshes, chimes, sea) is kept underneath as quiet ambience.

Reads build/timeline.json and audio/stems/fx.wav; writes audio/nasheed/nasheed_mix.wav (48 kHz stereo).
Requires: mbrola, mbrola-ar1, mbrola-ar2 (Debian/Ubuntu packages), numpy, scipy.
"""
import json, os, subprocess, tempfile
import numpy as np
from scipy import signal
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SR = 48000
TL = json.load(open(os.path.join(ROOT, 'build', 'timeline.json')))
DUR = TL['DURATION']
N = int(round(DUR * SR))
VOICES = {'ar1': '/usr/share/mbrola/ar1/ar1', 'ar2': '/usr/share/mbrola/ar2/ar2'}
rng = np.random.default_rng(1446)
TMP = tempfile.mkdtemp(prefix='nasheed_')
WARN = []

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)

# ------------------------------------------------------------------ lyrics (MBROLA ar1/ar2 phonemes)
# Each syllable: onset consonants, vowel (':' = long), coda consonants; syllables separated by '|'.
# Arabic text and meaning are documented in lyrics.md.
SYL = {
    'A1': 's a: | f a r | t u | f i: | ? a r | d. i. l | l a: h',           # سَافَرْتُ فِي أَرْضِ اللّٰهْ
    'A2': 'w a l | q a l | b u | j a D | k u | r u | m a w | l a: h',        # وَالْقَلْبُ يَذْكُرُ مَوْلَاهْ
    'A3': 'f i: | k u l | l i | d a r | b i n | n i H | m a h',              # فِي كُلِّ دَرْبٍ نِعْمَةْ
    'A4': 'f a l | X a m | d u | l i l | l a: | h i | H a | l a: | H a | t. a.: h',  # فَالْحَمْدُ لِلّٰهِ عَلَى عَطَاهْ
    'C1': 'j a: | r a b | b i X | f a z. | x u | t. a.: | n a:',             # يَا رَبِّ احْفَظْ خُطَانَا
    'C2': 'w a k | t u b | l a | n a s | s a | l a: | m a h',               # وَاكْتُبْ لَنَا السَّلَامَةْ
    'B1': 'D i k | r a | j a: | t u n | f i s | s a | m a:',                 # ذِكْرَيَاتٌ فِي السَّمَاءْ
    'B2': 'w a | l a | m a l | n u: | r u l | f u | ? a: d',                # وَالْأَمَلْ نُورُ الْفُؤَادْ (wa-la-mal: connected speech)
    'H1': 'H u d | n a: | ? i | l a d | d i | j a: r',                       # عُدْنَا إِلَى الدِّيَارْ
    'H2': 'w a l | X a m | d u | l i l | l a: h',                            # وَالْحَمْدُ لِلّٰهْ
    'E1': 'w a r | r i X | l a | t u | m u s | t a | m i r | r a h',        # وَالرِّحْلَةُ مُسْتَمِرَّةْ
    'E2': 'b i | ? i D | n i l | l a: h',                                    # بِإِذْنِ اللّٰهْ
    'VX': 'a:',                                                              # wordless vocalise
}
# Melodies: one entry per syllable: (pitch or [melisma pitches], beats). Nahawand on D:
# A2 45 Bb2 46 C#3 49 D3 50 E3 52 F3 53 G3 55 A3 57 Bb3 58 C#4 61 D4 62 E4 64 F4 65
MEL = {
    'A1': [(57, 1.5), (58, .75), (57, .75), (55, 1.5), (53, .75), ([55, 53], 1), ([53, 52], 3)],
    'A2': [(50, .75), (53, .75), (55, .5), (57, 1.25), (58, .5), (57, .75), ([57, 55], 1), ([53, 52, 50], 3)],
    'A3': [(57, 1), (58, .5), (57, .5), (62, 1.5), (61, .5), (58, .75), ([57, 58, 57], 2.5)],
    'A4': [(57, .5), (58, .5), (57, .5), (55, .5), (57, 1), (55, .5), (53, .5), (55, 1), (52, .5), ([53, 52, 50], 3)],
    'C1': [([62, 61, 62], 2), (62, .75), (64, .75), (62, 1), (61, .5), (58, 1), ([57, 58, 57], 2.5)],
    'C2': [(57, .75), (58, .75), (61, .5), (62, 1), (58, .5), ([57, 55], 1.5), ([53, 52, 50], 3)],
    'B1': [(58, .75), (62, .75), (65, 1.5), (64, .5), (62, .75), (61, .5), ([62, 64, 62], 3)],
    'B2': [(58, .5), (57, .5), (58, 1), (62, 1.5), (61, .75), (58, .5), ([57, 55, 57], 3)],
    'H1': [(62, 1), (65, 1.5), (64, .5), (62, .75), (64, .75), ([65, 64, 65, 64, 62], 3.5)],
    'H2': [(62, 1), (61, 1), (58, .75), (57, .75), ([58, 57, 55, 53, 52, 50], 4)],
    'E1': [(50, .5), (53, .75), (55, .5), (57, .75), (57, .75), (58, .5), (57, .75), ([55, 57], 2)],
    'E2': [(53, .75), (52, .75), (50, 1), (50, 4)],
    'VX': [([57, 58, 57, 58, 61, 62, 61, 62, 64], 1)],
}
SCALE = [45, 46, 49, 50, 52, 53, 55, 57, 58, 61, 62, 64, 65, 67, 69, 70, 73, 74]  # Nahawand/harmonic minor on D
def dia(m, steps):
    """Move a pitch by diatonic steps in the scale (negative = down)."""
    lo = [p for p in range(33, 80) if (p - 50) % 12 in (0, 2, 3, 5, 7, 8, 11)]
    i = min(range(len(lo)), key=lambda k: abs(lo[k] - m)); return lo[i + steps]

def parse(key):
    out = []
    for s in SYL[key].split('|'):
        tok = s.split(); vi = next(i for i, t in enumerate(tok) if t.rstrip(':') in ('a', 'a.', 'i', 'i.', 'u', 'u.'))
        out.append({'on': tok[:vi], 'v': tok[vi].rstrip(':'), 'long': tok[vi].endswith(':'), 'co': tok[vi + 1:]})
    return out

def cdur(c):
    if c in ('b', 't', 't.', 'd', 'd.', 'k', 'q', '?'): return 0.055
    if c in ('m', 'n', 'l', 'r', 'j', 'w'): return 0.065
    return 0.08

# ------------------------------------------------------------------ MBROLA rendering
def run_mbrola(voice, phones):
    """phones: list of (name, dur_s, [(pct, hz)...]). Returns float mono at 48 kHz."""
    p = os.path.join(TMP, 'x.pho'); w = os.path.join(TMP, 'x.wav')
    with open(p, 'w') as f:
        for name, d, pts in phones:
            # MBROLA limits an input line to ~1 KB: split long, densely pitched phones into chunks of the same phone
            k = max(1, int(np.ceil(len(pts) / 55)))
            for c in range(k):
                lo, hi = c * 100 / k, (c + 1) * 100 / k
                sub = [((pc - lo) * k, h) for pc, h in pts if lo - 1e-9 <= pc <= hi + 1e-9] if pts else []
                if pts and k > 1:  # make sure each chunk has its end points
                    fx = np.interp([lo, hi], [q for q, _ in pts], [h for _, h in pts])
                    sub = [(0.0, fx[0])] + [q for q in sub if 0 < q[0] < 100] + [(100.0, fx[1])]
                nm_ = name if (c == 0 or not name.endswith('.') or voice == 'ar2') else name[:-1]
                f.write(f"{nm_} {max(1, int(round(d * 1000 / k)))}" + ''.join(f" {pc:.1f} {h:.1f}" for pc, h in sub) + '\n')
    r = subprocess.run(['mbrola', '-e', VOICES[voice], p, w], capture_output=True, text=True)
    for ln in (r.stderr or '').splitlines():
        if 'unknown' in ln or 'rror' in ln: WARN.append(f'{voice}: {ln.strip()}')
    sr, x = wavfile.read(w)
    x = x.astype(np.float64) / 32768.0
    from math import gcd
    k = gcd(SR, sr); return signal.resample_poly(x, SR // k, sr // k)  # 16k -> 48k

def f0_curve(targets, t, vib_depth=0.016, vib_rate=5.2, glide=0.075, phase=0.0, drift=0.004):
    """targets: list of (t_start, hz) segments. Smooth glides between, vibrato grows within long notes."""
    ts = np.array([a for a, _ in targets]); hs = np.log(np.array([b for _, b in targets]))
    out = np.empty_like(t)
    for i, tt in enumerate(t):
        k = np.searchsorted(ts, tt, 'right') - 1; k = max(0, k)
        lf = hs[k]
        if k + 1 < len(ts):  # glide into the next note, starting slightly before it
            u = (tt - (ts[k + 1] - glide * 0.7)) / glide
            if u > 0: lf = hs[k] + (hs[k + 1] - hs[k]) * (0.5 - 0.5 * np.cos(np.pi * min(1, u)))
        since = tt - ts[k]
        if k + 1 < len(ts) and tt > ts[k + 1] - glide * 0.7: since = 0
        vib = vib_depth * np.clip((since - 0.22) / 0.35, 0, 1) * np.sin(2 * np.pi * vib_rate * tt + phase)
        out[i] = np.exp(lf + vib + drift * np.sin(2 * np.pi * 0.7 * tt + phase * 2))
    return out

def sing_line(key, t0, t1, voice='ar1', transpose=0, harm=0, detune=1.0, delay=0.0, vib=0.016, phase=0.0, accent=1.0):
    """Sing lyric line `key` so its first vowel starts at t0 and the last note ends at t1.
    harm: diatonic steps for harmony voices. Returns (start_time, mono signal)."""
    syl = parse(key); mel = MEL[key]
    assert len(syl) == len(mel), (key, len(syl), len(mel))
    beats = sum(b for _, b in mel); spb = (t1 - t0) / beats
    starts = [t0]
    for _, b in mel[:-1]: starts.append(starts[-1] + b * spb)
    ends = starts[1:] + [t1]
    phones = []; targets = []
    pre = sum(cdur(c) for c in syl[0]['on'])
    tcur = t0 - pre
    for i, s in enumerate(syl):
        for c in s['on']: phones.append([c, cdur(c), tcur]); tcur += cdur(c)
        nxt_on = sum(cdur(c) for c in syl[i + 1]['on']) if i + 1 < len(syl) else 0
        co = sum(cdur(c) for c in s['co'])
        vd = max(0.07, ends[i] - starts[i] - co - nxt_on)
        tcur = starts[i]
        phones.append([s['v'] if not s['long'] or True else s['v'], vd, tcur]); tcur += vd
        for c in s['co']: phones.append([c, cdur(c), tcur]); tcur += cdur(c)
        ps = mel[i][0] if isinstance(mel[i][0], list) else [mel[i][0]]
        w = np.array([1.4] + [1.0] * (len(ps) - 1)) if len(ps) > 1 else np.array([1.0])
        w = w / w.sum() * (ends[i] - starts[i])
        tt = starts[i]
        for p, d in zip(ps, w):
            m = dia(p, harm) if harm else p
            targets.append((tt, hz(m + transpose) * detune)); tt += d
    first = phones[0][2] - 0.06
    # pitch points every ~25 ms inside each phone
    out = [('_', 0.06, [])]
    for name, d, ts in phones:
        n = max(2, int(d / 0.025)); pcts = np.linspace(0, 100, n); tt = ts + pcts / 100 * d
        f = f0_curve(targets, tt, vib_depth=vib, phase=phase)
        out.append((name, d, list(zip(pcts, f))))
    out.append(('_', 0.12, []))
    x = run_mbrola(voice, out)
    # phrase envelope: gentle swell and soft release, slight accent on the first syllable
    n = len(x); e = np.ones(n)
    a = int(0.05 * SR); r = int(0.35 * SR)
    e[:a] = np.linspace(0, 1, a); e[-r:] *= np.linspace(1, 0, r) ** 1.3
    return first + delay, x * e * accent

def hum(notes, t0, t1, voice='ar2', vowel='u', gain=1.0, phase=0.0, detune=1.0):
    """Wordless choir pad: 'mm' into a sustained vowel on each note."""
    outs = []
    d = t1 - t0
    for j, m in enumerate(notes):
        tt = np.linspace(0, d, max(4, int(d / 0.05)))
        f = hz(m) * detune * np.exp(0.009 * np.sin(2 * np.pi * (4.6 + 0.3 * j) * tt + phase + j) + 0.004 * np.sin(2 * np.pi * 0.3 * tt + j))
        md = 0.18; vd = max(0.2, d - md)
        pts_m = [(0, f[0]), (100, f[0])]
        pts_v = [(p, h) for p, h in zip(np.linspace(0, 100, len(f)), f)]
        x = run_mbrola(voice, [('_', 0.05, []), ('m', md, pts_m), (vowel, vd, pts_v), ('_', 0.1, [])])
        n = len(x); e = np.ones(n); a = int(min(1.2, d * 0.35) * SR); r = int(min(1.4, d * 0.4) * SR)
        e[:a] = np.linspace(0, 1, a) ** 1.6; e[-r:] *= np.linspace(1, 0, r) ** 1.4
        outs.append((t0 - 0.05, x * e * gain, (j - (len(notes) - 1) / 2) * 0.5))
    return outs

# ------------------------------------------------------------------ DSP helpers
def bq_peak(x, f0, gain_db, q=1.0):
    A = 10 ** (gain_db / 40); w = 2 * np.pi * f0 / SR; al = np.sin(w) / (2 * q)
    b = [1 + al * A, -2 * np.cos(w), 1 - al * A]; a = [1 + al / A, -2 * np.cos(w), 1 - al / A]
    return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x, axis=0)
def hp(x, fc, o=2): b, a = signal.butter(o, fc / (SR / 2), 'high'); return signal.lfilter(b, a, x, axis=0)
def lp(x, fc, o=2): b, a = signal.butter(o, fc / (SR / 2), 'low'); return signal.lfilter(b, a, x, axis=0)
def place(buf, t, x, gain=1.0, pan=0.0):
    i = int(round(t * SR)); j = 0
    if i < 0: j = -i; i = 0
    if i >= len(buf): return
    x = x[j:]
    l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
    n = min(len(x), len(buf) - i)
    buf[i:i + n, 0] += x[:n] * gain * l; buf[i:i + n, 1] += x[:n] * gain * r
def make_ir(sec, damp, seed):
    r = np.random.default_rng(seed); n = int(sec * SR); t = np.arange(n) / SR
    ir = r.standard_normal((n, 2)) * np.exp(-t * damp)[:, None]
    ir = lp(ir, 5200); ir[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum(0))
def reverb(x, ir, wet, pre=0.02):
    y = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
    d = int(pre * SR); y = np.vstack([np.zeros((d, 2)), y[:-d]])
    return x * (1 - wet * 0.5) + y * wet
def compress(x, thr_db=-18, ratio=3.0, att=0.01, rel=0.18):
    lvl = np.sqrt(np.maximum(lp(np.mean(x ** 2, 1), 30), 0) + 1e-12); db = 20 * np.log10(lvl + 1e-9)
    gr = np.where(db > thr_db, (thr_db - db) * (1 - 1 / ratio), 0.0)
    g = 10 ** (gr / 20)
    # smooth gain (attack/release)
    out = np.empty_like(g); s = 1.0; ka = np.exp(-1 / (att * SR)); kr = np.exp(-1 / (rel * SR))
    for i in range(len(g)):
        k = ka if g[i] < s else kr; s = g[i] + (s - g[i]) * k; out[i] = s
    return x * out[:, None]

# ------------------------------------------------------------------ arrangement (times in seconds, from the shot list)
S = TL['SHOTS']
def shot(i): return S[i]['start'], S[i]['end']
lead = np.zeros((N, 2)); choir = np.zeros((N, 2)); pads = np.zeros((N, 2))
# (line, t0, t1, intensity, harmonies)  harmonies: list of (voice, diatonic steps, transpose, gain, pan)
H3 = ('ar2', -2, 0, 0.42, -0.45)     # third below
H6 = ('ar1', -5, 0, 0.30, 0.45)      # sixth below
H8 = ('ar2', 0, -12, 0.34, 0.15)     # octave below
DBL = ('ar1', 0, 0, 0.26, 0.35)      # double-tracked lead
PLAN = [
    # prologue: Mumbai -> Manchester (solo, intimate)
    ('A1', 3.30, 6.55, 0.62, []),
    ('A2', 6.85, 10.35, 0.66, []),
    # chapter one: Malaga
    ('A3', 10.70, 13.95, 0.70, []),
    ('A4', 14.30, 19.30, 0.72, [H3]),
    # chapter two: Istanbul (first chorus)
    ('C1', 21.35, 24.75, 0.78, [H3]),
    ('C2', 25.05, 29.40, 0.78, [H3]),
    # chapter three: Istanbul in autumn
    ('A1', 30.00, 33.30, 0.74, [H3]),
    ('A2', 33.70, 38.40, 0.76, [H3]),
    # chapter four: Tirana
    ('A3', 40.60, 43.80, 0.78, [H3]),
    ('A4', 44.10, 49.00, 0.80, [H3, H8]),
    # chapter five: Reykjavik, under the aurora (bridge)
    ('B1', 49.40, 53.70, 0.84, [H3, DBL]),
    ('B2', 54.00, 58.60, 0.86, [H3, DBL]),
    # chapter six: Glasgow -> London -> Mumbai (full chorus)
    ('C1', 60.00, 63.40, 0.90, [H3, H6, DBL]),
    ('C2', 63.70, 68.10, 0.92, [H3, H6, DBL]),
    ('C1', 68.40, 71.90, 0.96, [H3, H6, H8, DBL]),
    ('VX', 72.20, 75.00, 0.95, [H3, H6, DBL]),
    # homecoming: touchdown in Mumbai at ~79.2 s, RETURNING HOME title from ~79.1 s
    ('H1', 75.30, 79.25, 1.00, [H3, H6, H8, DBL]),
    ('H2', 79.55, 84.00, 1.00, [H3, H6, H8, DBL]),
    # "and the adventure continues..."
    ('E1', 84.30, 86.70, 0.70, [H3]),
    ('E2', 86.80, 88.70, 0.60, []),
]
print('singing lead + harmonies...')
for li, (key, t0, t1, inten, harms) in enumerate(PLAN):
    t, x = sing_line(key, t0, t1, 'ar1', phase=li * 1.7, accent=inten)
    place(lead, t, x, 1.0, 0.0)
    for hi, (v, steps, tr, g, pan) in enumerate(harms):
        t, x = sing_line(key, t0, t1, v, transpose=tr, harm=steps, detune=1.0 + 0.003 * (hi + 1) * (-1) ** hi,
                         delay=0.018 + 0.012 * hi, vib=0.013, phase=li * 1.1 + hi * 2.3, accent=inten)
        place(choir, t, x, g, pan)

# written score of the lead (for documentation and the sync check)
SCORE = []
for key, t0, t1, inten, _ in PLAN:
    mel = MEL[key]; spb = (t1 - t0) / sum(b for _, b in mel); t = t0
    for (p_, b), sy in zip(mel, parse(key)):
        ps = p_ if isinstance(p_, list) else [p_]
        w = np.array([1.4] + [1.0] * (len(ps) - 1)) if len(ps) > 1 else np.array([1.0]); w = w / w.sum() * b * spb
        for q, d in zip(ps, w): SCORE.append({'line': key, 'syl': ''.join(sy['on']) + sy['v'], 't0': round(t, 3), 't1': round(t + d, 3), 'midi': q}); t += d
json.dump(SCORE, open(os.path.join(HERE, 'score.json'), 'w'), indent=0)

# wordless choir pads ("mm-ooh" in verses, "aah" from the bridge on); chords follow the melody
Dm = [50, 53, 57]; Gm = [50, 55, 58]; Bb = [50, 53, 58]; A = [49, 52, 57]; Dlow = [38]
PADS = [  # (t0, t1, chord, vowel, gain)
    (0.20, 3.60, [50, 57], 'u', 0.55),
    (3.10, 5.20, Dm, 'u', 0.45), (5.00, 7.00, A, 'u', 0.45), (6.70, 8.70, Gm, 'u', 0.45), (8.50, 10.80, Dm, 'u', 0.5),
    (10.50, 12.40, Dm, 'u', 0.5), (12.20, 14.40, A, 'u', 0.5), (14.10, 16.40, Gm, 'u', 0.5), (16.20, 17.90, A, 'u', 0.5), (17.70, 21.40, Dm, 'u', 0.5),
    (21.10, 23.00, Bb, 'u', 0.55), (22.80, 25.20, A, 'u', 0.55), (25.00, 27.00, Gm, 'u', 0.55), (26.80, 28.20, A, 'u', 0.55), (28.00, 30.20, Dm, 'u', 0.55),
    (29.90, 31.90, Dm, 'u', 0.55), (31.70, 33.80, A, 'u', 0.55), (33.60, 35.80, Gm, 'u', 0.55), (35.60, 40.80, Dm, 'u', 0.55),
    (40.40, 42.30, Dm, 'u', 0.6), (42.10, 44.40, A, 'u', 0.6), (44.00, 46.40, Gm, 'u', 0.6), (46.20, 47.80, A, 'u', 0.6), (47.60, 49.60, Dm, 'u', 0.6),
    (49.20, 51.40, Bb, 'a', 0.55), (51.20, 53.80, A, 'a', 0.55), (53.70, 56.20, Gm, 'a', 0.6), (56.00, 58.80, A, 'a', 0.6), (58.60, 60.20, Dm, 'a', 0.6),
    (59.80, 61.60, Bb, 'a', 0.65), (61.40, 63.70, A, 'a', 0.65), (63.50, 65.80, Gm, 'a', 0.65), (65.60, 66.80, A, 'a', 0.65), (66.60, 68.60, Dm, 'a', 0.65),
    (68.20, 70.00, Bb, 'a', 0.7), (69.80, 72.30, A, 'a', 0.7), (72.10, 75.40, A + [61], 'a', 0.75),
    (75.10, 77.00, Dm, 'a', 0.8), (76.80, 78.40, Bb, 'a', 0.8), (78.20, 79.80, Dm, 'a', 0.85),
    (79.40, 81.40, A, 'a', 0.85), (81.20, 82.80, Gm, 'a', 0.8), (82.60, 84.60, Dm, 'a', 0.8),
    (84.10, 86.80, Dm, 'u', 0.6), (86.60, 88.80, Dm, 'u', 0.5),
]
print('choir pads...')
for k, (t0, t1, ch, vw, g) in enumerate(PADS):
    for vi, (voice, det) in enumerate([('ar2', 0.997), ('ar1', 1.003)]):
        for t, x, pan in hum(ch, t0, t1, voice, vw, g, phase=k + vi, detune=det):
            place(pads, t, x, 0.5, np.clip(pan * (1 if vi else -1), -0.8, 0.8))
# deep vocal drone (low hum on D) under the climax and homecoming
for t0, t1, g in [(59.8, 75.4, 0.5), (75.1, 84.6, 0.7)]:
    for t, x, pan in hum(Dlow, t0, t1, 'ar2', 'u', g, phase=t0):
        place(pads, t, x, 0.6, 0.0)

# soft inhale before each phrase (filtered noise), for realism
for key, t0, t1, inten, _ in PLAN:
    n = int(0.28 * SR); b = lp(hp(rng.standard_normal(n), 900), 5000) * np.sin(np.linspace(0, np.pi, n)) ** 2
    place(lead, t0 - 0.42, b, 0.012 * inten, 0.0)

print('processing...')
def voice_chain(x, pres=3.0):
    x = hp(x, 85, 2)
    x = bq_peak(x, 250, -2.0, 0.8)       # clear the mud
    x = bq_peak(x, 2900, pres, 0.9)      # presence/intelligibility
    x = bq_peak(x, 5200, -2.5, 1.5)      # tame buzz from the diphone source
    return lp(x, 7600, 2)
lead = compress(voice_chain(lead, 3.0), -20, 3.0)
choir = compress(voice_chain(choir, 1.5), -22, 2.5)
pads = lp(hp(pads, 70), 4500)
IRv = make_ir(3.8, 1.6, 7); IRp = make_ir(5.0, 1.15, 11)
lead = reverb(lead, IRv, 0.32, 0.03)
choir = reverb(choir, IRv, 0.55, 0.035)
pads = reverb(pads, IRp, 0.75, 0.04)

# section dynamics: a slow emotional build, peaking at the homecoming
tt = np.arange(N) / SR
pts = [(0, 0.55), (3.3, 0.7), (10.5, 0.75), (21, 0.82), (40, 0.86), (49, 0.92), (60, 0.97), (75, 1.0), (84, 0.9), (DUR, 0.85)]
dyn = np.interp(tt, [p for p, _ in pts], [g for _, g in pts])
CG, PG = 0.29, 0.078   # balance: lead on top, choir ~3-4 dB under, pads ~6-9 dB under
voc = (lead * 1.0 + choir * CG + pads * PG) * dyn[:, None]

# film sound design underneath, ducked by the vocals
sr, fx = wavfile.read(os.path.join(ROOT, 'audio', 'stems', 'fx.wav'))
fx = fx.astype(np.float64)[:N]
if len(fx) < N: fx = np.vstack([fx, np.zeros((N - len(fx), 2))])
fx = bq_peak(hp(fx, 75, 4), 160, -3.0, 0.7)   # keep engine rumble from masking the voices
venv = lp(np.abs(lead).mean(1), 4); venv /= venv.max() + 1e-9
fx = fx * (1 - 0.55 * np.clip(venv * 2, 0, 1))[:, None]
VPK = np.abs(voc).max() + 1e-9
voc = voc / VPK * 0.8
def _rms(x): return np.sqrt(np.mean(x ** 2) + 1e-12)
act = lp(np.abs(lead).mean(1), 4) > 0.15 * lp(np.abs(lead).mean(1), 4).max()
lead_rms = _rms((lead * dyn[:, None])[act] / (np.abs((lead * 1.0 + choir * CG + pads * PG) * dyn[:, None]).max() + 1e-9) * 0.8)
gfx = lead_rms * 10 ** (-10 / 20) / (_rms(fx) + 1e-12)   # film sound design ~10 dB under the lead
mix = voc + fx * gfx

# fades, gentle bus compression, true-peak-safe limiter
fi = int(1.2 * SR); mix[:fi] *= (np.linspace(0, 1, fi) ** 2)[:, None]
fo = int(3.2 * SR); mix[-fo:] *= (np.linspace(1, 0, fo) ** 1.6)[:, None]
mix = hp(mix, 30)
mix = compress(mix, -16, 1.8, 0.02, 0.3)
mix = mix / np.abs(mix).max() * 0.70
# lookahead peak limiter at -2 dBFS (no clipping)
from scipy.ndimage import minimum_filter1d, uniform_filter1d
lim = 10 ** (-2 / 20); pk = np.abs(mix).max(1)
need = np.minimum(1.0, lim / np.maximum(pk, 1e-9))
L = int(0.005 * SR)
g = uniform_filter1d(minimum_filter1d(need, 4 * L + 1), 2 * L + 1)   # lookahead window covers the smoothing
mix = mix * g[:, None]
mix = np.clip(mix, -0.98, 0.98)
if os.environ.get('NASHEED_STEMS'):
    d = os.environ['NASHEED_STEMS']; os.makedirs(d, exist_ok=True)
    for nm_, st in [('lead', lead * dyn[:, None]), ('choir', choir * CG * dyn[:, None]), ('pads', pads * PG * dyn[:, None]), ('fx', fx * gfx)]:
        wavfile.write(os.path.join(d, nm_ + '.wav'), SR, (st * 0.8 / VPK if nm_ != 'fx' else st).astype(np.float32))
    np.save(os.path.join(d, 'plan.npy'), np.array([(k, a, b) for k, a, b, _, _ in PLAN], dtype=object), allow_pickle=True)
out = os.path.join(HERE, 'nasheed_mix.wav')
wavfile.write(out, SR, (mix * 32767).astype(np.int16))
wavfile.write(os.path.join(HERE, 'nasheed_vocals_only.wav'), SR, (np.clip(voc / np.abs(voc).max() * 0.89, -1, 1) * 32767).astype(np.int16))
print('wrote', out, len(mix) / SR, 's; peak', np.abs(mix).max())
uw = sorted(set(WARN))
print('mbrola warnings:', len(uw)); [print('  ', w) for w in uw[:40]]
