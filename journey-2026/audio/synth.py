"""Original procedural soundtrack + sound design for 'My Journey Through 2026'.
Everything is synthesised from oscillators and noise (no samples, no recordings).
Reads build/timeline.json (shot timing) and writes audio/soundtrack.wav (48 kHz stereo).
"""
import json, os, sys
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL = json.load(open(os.path.join(ROOT, 'build', 'timeline.json')))
DUR = TL['DURATION'] + 0.5
N = int(DUR * SR)
rng = np.random.default_rng(2026)
music = np.zeros((N, 2)); sfx = np.zeros((N, 2)); amb = np.zeros((N, 2))

def midi(n): return 440.0 * 2 ** ((n - 69) / 12)
NOTE = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
def nm(s):  # 'F#4' -> midi
    name, octv = s[:-1], int(s[-1]); return 12 * (octv + 1) + NOTE[name]
def lp(x, fc, order=2): b, a = signal.butter(order, fc / (SR / 2), 'low'); return signal.lfilter(b, a, x, axis=0)
def hp(x, fc, order=2): b, a = signal.butter(order, fc / (SR / 2), 'high'); return signal.lfilter(b, a, x, axis=0)
def bp(x, f0, f1, order=2): b, a = signal.butter(order, [f0 / (SR / 2), f1 / (SR / 2)], 'band'); return signal.lfilter(b, a, x, axis=0)
def place(buf, t, x, gain=1.0, pan=0.0):
    i = int(t * SR); 
    if i >= len(buf): return
    if x.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4); x = np.stack([x * l * 1.414, x * r * 1.414], 1)
    n = min(len(x), len(buf) - i); buf[i:i + n] += x[:n] * gain
def env_adsr(n, a, r, sus=1.0):
    e = np.ones(n) * sus; na, nr = int(a * SR), int(r * SR)
    e[:na] = np.linspace(0, 1, na) ** 1.5 * sus if na else e[:na]
    if nr: e[-nr:] *= np.linspace(1, 0, nr) ** 1.6
    return e
def sweep_env(n, peak_frac, k1=2.0, k2=3.0):
    x = np.linspace(0, 1, n); p = peak_frac
    return np.where(x < p, (x / p) ** k1, np.exp(-(x - p) / max(1e-3, 1 - p) * k2))

# ---------------------------------------------------------------- reverb
def make_ir(sec=3.2, damp=2.2):
    n = int(sec * SR); t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t * damp)[:, None]
    ir = lp(ir, 6000); ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum(0))
def reverb(x, ir, wet):
    y = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    return x * (1 - wet * 0.5) + y * wet

# ---------------------------------------------------------------- instruments
def strings(notes, dur, gain=0.12, bright=1600, attack=1.4, release=1.8):
    n = int((dur + release) * SR); t = np.arange(n) / SR; out = np.zeros((n, 2))
    for k, m in enumerate(notes):
        f = midi(m)
        for d, pan in ((-0.07, -0.6), (0.0, 0.0), (0.06, 0.6)):
            vib = 1 + 0.0025 * np.sin(2 * np.pi * (4.6 + k * 0.3) * t + k)
            ph = np.cumsum(f * 2 ** (d / 12) * vib) / SR
            w = signal.sawtooth(2 * np.pi * ph + rng.random() * 6)
            l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
            out[:, 0] += w * l; out[:, 1] += w * r
    out = lp(out, bright, 2) * (gain / np.sqrt(len(notes) * 3))
    return out * env_adsr(n, attack, release)[:, None]

def piano(m, dur=3.5, vel=0.5):
    n = int(dur * SR); t = np.arange(n) / SR; f = midi(m); x = np.zeros(n)
    for k in range(1, 10):
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > 15000: break
        x += np.sin(2 * np.pi * fk * t + k) * (1 / k ** 1.1) * np.exp(-t * (0.9 + 0.55 * k) * (1 + f / 2000))
    x += 0.15 * lp(rng.standard_normal(n), 3000) * np.exp(-t * 60)
    x *= np.minimum(1, t / 0.004)
    return x * vel * 0.22

def bell(m, dur=4.0, vel=0.4):
    n = int(dur * SR); t = np.arange(n) / SR; f = midi(m)
    x = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * dk) for r, a, dk in ((1, 1, 1.2), (2.0, .5, 2), (2.76, .35, 2.8), (5.4, .2, 4.5), (8.9, .1, 7)))
    return x * np.minimum(1, t / 0.002) * vel * 0.18

def boom(dur=3.0, f0=62, f1=34, vel=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 3); ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * np.exp(-t * 1.5) + 0.6 * lp(rng.standard_normal(n), 180) * np.exp(-t * 6)
    return x * vel * 0.6

def timpani(m=38, vel=0.8):
    n = int(2.5 * SR); t = np.arange(n) / SR; f = midi(m)
    x = (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 1.5 * t) * np.exp(-t * 3)) * np.exp(-t * 1.8)
    x += lp(rng.standard_normal(n), 900) * np.exp(-t * 25) * .5
    return x * vel * .45

def noise_sweep(dur, f_from, f_to, peak=0.6, q=0.35, gain=0.3):
    """Filtered-noise whoosh: a band sweeping from f_from to f_to (processed in short blocks)."""
    n = int(dur * SR); x = rng.standard_normal((n, 2)); y = np.zeros_like(x)
    blk = 1024; zi = None
    for i in range(0, n, blk):
        u = i / n; fc = f_from * (f_to / f_from) ** u
        lo, hi = max(30, fc * (1 - q)), min(SR / 2 - 100, fc * (1 + q))
        b, a = signal.butter(2, [lo / (SR / 2), hi / (SR / 2)], 'band')
        if zi is None: zi = np.zeros((max(len(a), len(b)) - 1, 2))
        y[i:i + blk], zi = signal.lfilter(b, a, x[i:i + blk], axis=0, zi=zi)
    return y * sweep_env(n, peak)[:, None] * gain

def jet(dur, shape, base=1.0, whine=2600, whine_rise=1.25, doppler_t=None):
    """Turbofan: rumble + roar + fan whine. shape: amplitude envelope array resampled to dur."""
    n = int(dur * SR); t = np.arange(n) / SR
    e = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(shape)), shape)
    brown = np.cumsum(rng.standard_normal((n, 2)), 0); brown = hp(brown, 20); brown /= np.abs(brown).max() + 1e-9
    roar = bp(rng.standard_normal((n, 2)), 110, 1500) * 0.35 + lp(brown, 220) * 1.7
    fw = whine * (1 + (whine_rise - 1) * np.linspace(0, 1, n))
    if doppler_t is not None:  # pitch falls as the aircraft passes the camera
        fw *= 1 + 0.06 * np.tanh(-(t - doppler_t) * 3)
    wh = np.sin(2 * np.pi * np.cumsum(fw) / SR) * 0.06 + np.sin(2 * np.pi * np.cumsum(fw * 0.5) / SR) * 0.04
    x = roar * 0.5 + wh[:, None]
    return x * e[:, None] * base * 0.55

# ---------------------------------------------------------------- music
shots = TL['SHOTS']
chap_starts = [s['start'] for s in shots if s['params'].get('chapter')]
finale = chap_starts[-1]
mumbai = next(s['start'] for s in shots if s['type'] == 'mumbai')
bom_land = next(s['start'] for s in shots if s['params'].get('finale'))
end_s = next(s['start'] for s in shots if s['type'] == 'end')
CH = {
    'D': ['D3', 'A3', 'D4', 'F#4', 'A4', 'E5'], 'A/C#': ['C#3', 'A3', 'E4', 'A4', 'C#5'], 'Bm': ['B2', 'F#3', 'D4', 'F#4', 'B4'],
    'G': ['G2', 'D3', 'B3', 'D4', 'G4', 'A4'], 'A': ['A2', 'E3', 'C#4', 'E4', 'A4'], 'Em': ['E3', 'B3', 'E4', 'G4', 'B4'],
    'Gmaj7': ['G2', 'D3', 'B3', 'F#4', 'B4'], 'Dadd9': ['D3', 'A3', 'E4', 'F#4', 'A4', 'E5'], 'F#m': ['F#2', 'C#3', 'A3', 'C#4', 'F#4'],
}
BASS = {'D': 'D2', 'A/C#': 'C#2', 'Bm': 'B1', 'G': 'G1', 'A': 'A1', 'Em': 'E2', 'Gmaj7': 'G1', 'Dadd9': 'D2', 'F#m': 'F#1'}
plan = []  # (time, chord, len, intensity)
t = 0.0
OPEN = round(shots[1]['start'], 3)
plan.append((0.0, 'Dadd9', OPEN, 0.6)); t = OPEN
CL = 4.0
prog_a = ['D', 'A/C#', 'Bm', 'G']; prog_b = ['Bm', 'G', 'D', 'A']; prog_c = ['G', 'A', 'F#m', 'Bm']
while t < finale - 0.01:
    ci = sum(1 for c in chap_starts if c <= t + 0.01)
    prog = prog_b if ci in (3, 5) else prog_a
    k = int(round((t - OPEN) / CL)) % 4
    L = min(CL, finale - t)
    plan.append((t, prog[k], L, 0.55 + 0.05 * ci)); t += L
k = 0
while t < bom_land - 0.01:
    L = min(CL, bom_land - t); plan.append((t, prog_b[k % 4], L, 0.8)); t += L; k += 1
k = 0
while t < end_s - 0.01:
    L = min(CL, end_s - t); plan.append((t, prog_c[k % 4] if k < 4 else 'G', L, 1.0)); t += L; k += 1
plan.append((end_s, 'A', 2.5, 0.9)); plan.append((end_s + 2.5, 'Dadd9', DUR - end_s - 2.5, 0.85))

mus_dry = np.zeros((N, 2)); pno = np.zeros((N, 2))
mel_rng = np.random.default_rng(7)
for (t0, ch, L, inten) in plan:
    notes = [nm(x) for x in CH[ch]]
    bright = 1200 + 1400 * inten
    place(mus_dry, t0, strings(notes, L + 0.3, gain=0.10 + 0.08 * inten, bright=bright, attack=1.2 if t0 > 0 else 3.5))
    if t0 >= finale: place(mus_dry, t0, strings([n + 12 for n in notes[-3:]], L + 0.3, gain=0.05 * inten, bright=3200, attack=0.8))
    b = nm(BASS[ch]); n = int((L + 1.2) * SR); tt = np.arange(n) / SR
    bass = (np.sin(2 * np.pi * midi(b) * tt) + 0.25 * np.sin(4 * np.pi * midi(b) * tt)) * env_adsr(n, 0.6, 1.0)
    place(mus_dry, t0, bass * (0.10 + 0.05 * inten))
    # piano / bell melody on chord tones
    if t0 >= OPEN - 0.01:
        tones = sorted(set([n % 12 for n in notes]))
        steps = [0.0, 1.0, 1.5, 2.5, 3.0] if inten >= 0.8 else [0.0, 1.5, 2.5]
        for s in steps:
            if s >= L: continue
            pc = tones[mel_rng.integers(len(tones))]
            octv = 6 if (inten >= 0.95 and mel_rng.random() < 0.5) else 5
            m = 12 * octv + pc
            if m > nm('D6'): m -= 12
            place(pno, t0 + s, piano(m, 4.0, 0.45 + 0.25 * inten), pan=float(mel_rng.uniform(-0.4, 0.4)))
# shimmering bells in the opening and finale
for i in range(int(OPEN / 0.5) + 2):
    place(pno, 0.6 + i * 0.5, bell(nm(['A5', 'D6', 'E6', 'F#6'][i % 4]) , 4, 0.25), pan=(-0.5 if i % 2 else 0.5))
for i in range(24):
    place(pno, mumbai + 1.0 + i * 0.33, bell(nm(['D6', 'F#6', 'A6', 'E6', 'B5', 'A5'][i % 6]), 4, 0.22), pan=float(np.sin(i)))
# cinematic hits
place(mus_dry, 0.9, np.stack([boom(4, vel=0.9)] * 2, 1))
for c in chap_starts: place(mus_dry, c + 0.2, np.stack([boom(3.5, vel=0.8)] * 2, 1))
for i, tt in enumerate([bom_land - 0.6, mumbai + 0.2, end_s + 0.2]):
    place(mus_dry, tt, np.stack([timpani(38, 0.9)] * 2, 1)); place(mus_dry, tt, np.stack([boom(4, vel=1.0)] * 2, 1))
for i in range(8): place(mus_dry, bom_land - 2.6 + i * 0.25, np.stack([timpani(38, 0.25 + i * 0.07)] * 2, 1))
# deep atmospheric sub-drone
tt = np.arange(N) / SR
drone = np.sin(2 * np.pi * 36.71 * tt) * (0.5 + 0.5 * np.sin(2 * np.pi * tt / 11)) + 0.4 * np.sin(2 * np.pi * 55 * tt + np.sin(tt * 0.3))
music += np.stack([drone, drone], 1) * 0.045
print('reverb music...'); IR = make_ir(3.4, 1.9)
music += reverb(mus_dry, IR, 0.55) + reverb(pno, IR, 0.75)

# ---------------------------------------------------------------- sound design
def chime(t0, gain=0.5):  # airport announcement-inspired three-tone chime (original)
    for i, m in enumerate(['A5', 'F#5', 'D5']): place(sfx, t0 + i * 0.42, bell(nm(m), 3.0, 0.9), gain, pan=-0.2 + 0.2 * i)
for s in shots:
    t0, d, p, ty = s['start'], s['end'] - s['start'], s['params'], s['type']
    if s['trans'] > 0:  # transition whoosh
        place(sfx, t0 - 0.15, noise_sweep(1.1 + s['trans'], 300, 4500, peak=0.55, gain=0.22), pan=0)
    if ty == 'globe':
        place(sfx, t0 + 0.24 * d, noise_sweep(0.62 * d, 180, 2200, peak=0.3, q=0.25, gain=0.12))
        place(sfx, t0 + 0.86 * d - 0.1, bell(nm('E6'), 3, 0.5), 0.7, pan=0.3)
        place(sfx, t0 + 0.12 * d, bell(nm('A5'), 3, 0.4), 0.6, pan=-0.3)
        if p.get('chapter'): chime(t0 + 0.4, 0.55)
        if p.get('longhaul'): place(amb, t0, jet(d, [0.2, 0.25, 0.25, 0.2], 0.25, 900, 1.0))
    if ty == 'airport':
        if p['action'] == 'takeoff':
            shape = [0.25, 0.45, 0.7, 0.95, 1.0, 0.85] if p['cam'] != 'crane' else [0.0, 0.05, 0.15, 0.5, 0.95, 1.0]
            place(sfx, t0, jet(d + 0.6, shape, 0.9, 2400, 1.35, doppler_t=d * 0.92))
            place(sfx, t0 + d * 0.6, noise_sweep(2.0, 200, 1400, peak=0.5, q=0.5, gain=0.35))  # lift-off whoosh
        else:
            tdAt = 5.0 if p.get('finale') else (3.7 if p['cam'] == 'threshold' else 3.0)
            place(sfx, t0, jet(d, [0.4, 0.55, 0.75, 1.0, 0.8, 0.9, 0.6], 0.75, 1900, 0.85, doppler_t=tdAt + 0.8))
            for k in range(2):  # tyre chirps
                n = int(0.22 * SR); x = bp(rng.standard_normal(n), 900, 2600) * np.exp(-np.arange(n) / SR * 18)
                place(sfx, t0 + tdAt + k * 0.09, x, 0.5, pan=-0.2 + 0.4 * k)
            place(sfx, t0 + tdAt + 0.5, noise_sweep(2.5, 400, 160, peak=0.25, q=0.8, gain=0.35))  # reverse thrust
        if p.get('connecting'): chime(t0 + 0.8, 0.5)
        if p['env'] in ('AGP', 'BOM') or p['tod'] in ('aurora',):
            pass
    if ty == 'cruise':
        place(amb, t0 - 0.3, jet(d + 0.8, [0.0, 0.6, 0.6, 0.6, 0.0], 0.45, 700, 1.0))
    if ty == 'mumbai':  # gentle sea ambience + distant departing jet
        n = int(d * SR); w = lp(rng.standard_normal((n, 2)), 700) * (0.5 + 0.5 * np.sin(2 * np.pi * np.arange(n)[:, None] / SR / 5.5 + np.array([0, 1.3]))) ** 2
        place(amb, t0, w * 0.18 * env_adsr(n, 1.5, 2.0)[:, None])
        place(amb, t0, jet(d, [0.0, 0.3, 0.4, 0.3, 0.1], 0.25, 1400, 1.1))
print('reverb sfx...'); IR2 = make_ir(1.8, 3.0)
sfx = reverb(sfx, IR2, 0.3); amb = reverb(amb, IR2, 0.2)

# ---------------------------------------------------------------- mix & master
# sound-design stem (no music) for alternative soundtracks such as the nasheed mix
os.makedirs(os.path.join(ROOT, 'audio', 'stems'), exist_ok=True)
wavfile.write(os.path.join(ROOT, 'audio', 'stems', 'fx.wav'), SR, ((sfx + amb) * 0.55)[:int(TL['DURATION'] * SR)].astype(np.float32))
env_sfx = lp(np.abs(sfx).mean(1), 3)
duck = 1 - 0.3 * np.clip(env_sfx / (env_sfx.max() + 1e-9) * 2.5, 0, 1)
mix = music * duck[:, None] * 1.15 + sfx * 0.55 + amb * 0.55
# fade in/out
fi, fo = int(0.8 * SR), int(3.0 * SR)
mix[:fi] *= np.linspace(0, 1, fi)[:, None]; end_i = int(TL['DURATION'] * SR)
mix[end_i - fo:end_i] *= np.linspace(1, 0, fo)[:, None] ** 1.5; mix[end_i:] = 0
mix = hp(mix, 25)
mix = np.tanh(mix / (np.abs(mix).max() * 0.85)) 
mix = mix / np.abs(mix).max() * 0.89
mix = mix[:end_i]
wavfile.write(os.path.join(ROOT, 'audio', 'soundtrack.wav'), SR, (mix * 32767).astype(np.int16))
print('wrote audio/soundtrack.wav', mix.shape[0] / SR, 's')
