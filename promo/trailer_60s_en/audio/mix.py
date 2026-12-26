"""60秒英語版の音。BGMは既存の006（本編曲）と、003の旋律（既存MIDI）をオルゴール風に鳴らしたもの。効果音は30秒版の自作SEを流用。
使い方: python3 mix.py <006.wav> <出力wav>   必要: numpy scipy mido soundfile pyloudnorm"""
import sys, glob, os, numpy as np, soundfile as sf, mido, pyloudnorm as pyln
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
from math import gcd
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(HERE + "/../../.."); SE = REPO + "/promo/trailer_30s_first_half/audio/se/"
SR = 48000; N = SR * 60; DROP = 12.0; BEAT = 60 / 156.015; BAR = 4 * BEAT; END = DROP + 26 * BAR; rng = np.random.default_rng(0)
B = lambda b, k=0: DROP + b * BAR + k * BEAT
music, sfx, amb = (np.zeros((N, 2)) for _ in range(3)); db = lambda x: 10 ** (x / 20)
def load(p):
    y, r = sf.read(p, always_2d=True); y = y if y.shape[1] == 2 else np.repeat(y, 2, 1); g = gcd(r, SR); return resample_poly(y, SR // g, r // g, axis=0) if r != SR else y
def put(bus, y, t, gain=0, fi=0, fo=0, dur=None, pan=0):
    y = np.array(y if y.ndim == 2 else np.repeat(y[:, None], 2, 1), float)
    if dur: y = np.tile(y, (int(np.ceil(dur * SR / len(y))), 1))[: int(dur * SR)]
    if fi: n = min(len(y), int(fi * SR)); y[:n] *= np.linspace(0, 1, n)[:, None]
    if fo: n = min(len(y), int(fo * SR)); y[-n:] *= np.linspace(1, 0, n)[:, None]
    y = y * [1 - max(0, pan), 1 + min(0, pan)]; i = int(round(t * SR)); j = 0
    if i < 0: j = -i; i = 0
    e = min(N, i + len(y) - j); bus[i:e] += y[j:j + e - i] * db(gain)
se = {os.path.basename(f)[:-4]: load(f) for f in glob.glob(SE + "*.wav")}
def S(n, t, g=0, **k): put(sfx, se[n], t, g, **k)
filt = lambda y, f, k: sosfilt(butter(2, f, k, fs=SR, output="sos"), y, axis=0)
def reverb(y, sec=3.2, wet=.35):
    n = int(sec * SR); ir = rng.normal(size=(n, 2)) * np.exp(-np.arange(n) / SR * 5.5 / sec)[:, None]; ir = filt(ir, [250, 5200], "band"); ir /= np.sqrt((ir ** 2).sum(0)); return y + wet * np.stack([fftconvolve(y[:, c], ir[:, c])[: len(y)] for c in (0, 1)], 1)

# --- オルゴール（003の旋律。ハ短調で006と同じ調） ---
def box(m, dur=2.8, v=1.0):
    t = np.arange(int(dur * SR)) / SR; f = 440 * 2 ** ((m - 69) / 12)
    y = sum(a * np.sin(2 * np.pi * f * h * t) * np.exp(-t * d) for h, a, d in [(1, 1, 1.6), (2, .22, 2.6), (3.01, .16, 4.5), (5.4, .09, 9)]); y[:96] *= np.linspace(0, 1, 96); return y * v
theme = np.zeros((N, 2)); pos = 0; notes = []
for x in mido.MidiFile(glob.glob(REPO + "/assets/audio/source/midi/*midi_003_*")[0]):
    pos += x.time
    if x.type == "note_on" and x.velocity: notes.append((pos, x.note))
bar3 = 4 * .652173
for t, m in notes:
    b = t / bar3
    if b < 3.98: put(theme, box(m + 0), 1.45 + t, -17, pan=.25 * np.sin(m)); put(theme, box(m - 12), 1.45 + t, -27)
    if 14 <= b < 15.98: put(theme, box(m), 54.05 + t - 14 * bar3, -15, pan=.25 * np.sin(m)); put(theme, box(m - 12), 54.05 + t - 14 * bar3, -24)
def pad(ms, t0, dur, g, fi, fo):
    t = np.arange(int(dur * SR)) / SR; y = sum(np.sin(2 * np.pi * 440 * 2 ** ((m - 69) / 12) * d * t + p) / (h + 1) for m in ms for d, p in ((1, 0), (1.003, 1), (.997, 2)) for h in (0,)); put(theme, y / len(ms) / 3, t0, g, fi, fo)
pad([36, 43, 48], 5.6, 6.35, -13, 3.5, .15); pad([48, 51, 55], 8.7, 3.25, -18, 1.5, .1); pad([36, 43, 48, 51, 55], 53.4, 6.6, -14, .3, 4)
music += reverb(theme)

# --- BGM 006: 小節単位の編集（0-15 → 32-35 → 24-29） ---
bgm = load(sys.argv[1]); OFF = .045
for dst, src, n, g in [(0, 0, 16, 0), (16, 32, 4, 1.0), (20, 24, 6, .5)]:
    a = int((OFF + src * BAR - .006) * SR); seg = bgm[max(0, a): a + int((n * BAR + .012) * SR)]
    if a < 0: seg = np.vstack([np.zeros((-a, 2)), seg])
    put(music, seg, B(dst) - .006, g - 2.5, .012 if dst else 0, .012 if dst != 20 else .03)

# --- 大太鼓（拍を補強） ---
def drum(v=1.0, f0=120, f1=44, d=.55):
    t = np.arange(int(d * 1.6 * SR)) / SR; f = f1 + (f0 - f1) * np.exp(-t * 28); y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / d * 5) + .35 * filt(rng.normal(size=len(t)), 1800, "low") * np.exp(-t * 60); return y * v
for b in range(26):
    if 16 <= b < 20: continue
    hits = [(0, -9), (2.5, -14)] if b < 16 else [(0, -7), (1, -14), (2, -9), (3, -13), (3.5, -13)] if b < 24 else [(0, -6), (2, -10)]
    for k, g in hits: put(sfx, drum(), B(b, k), g)
for k in range(8): put(sfx, drum(f0=170, f1=70, d=.3), B(19, 2 + k / 4), -20 + k * 1.3)
def slash():
    t = np.arange(int(.22 * SR)) / SR; return filt(rng.normal(size=len(t)), [1800, 9000], "band") * np.exp(-t * 22) * np.minimum(1, t * 120) + .4 * drum(d=.18)[: len(t)]

# --- 環境音・効果音 ---
put(amb, se["campfire"], 1, -4, 2.5, 2.2, dur=10.6); put(amb, se["wind"], 1, -8, 3, 1.5, dur=10.6); put(amb, se["campfire"], END, -3, .05, 4, dur=60 - END); put(amb, se["wind"], END, -12, .4, 3, dur=60 - END)
put(amb, se["wind"], B(16), -9, .8, .6, dur=4 * BAR); put(amb, se["water"], B(16), -14, .5, .8, dur=2 * BAR)
S("digital_noise", .3, -10, fo=.05)
for t0, cps, n, g in [(2.0, 26, 56, -21), (55.2, 24, 18, -24)]:
    for i in range(0, n, 2): S("type", t0 + i / cps, g)
S("riser", DROP - len(se["riser"]) / SR, -7); S("whoosh", 11.3, -5); S("boom", DROP, -1); S("impact", DROP, -7)
for i in range(4): S("whoosh", B(2, 2 * i) - .06, -13); S("snap", B(2, 2 * i), -13); S("snap", B(4, 2 * i), -13); put(sfx, slash(), B(4, 2 * i + 1), -7)
S("whoosh", B(6) - .1, -9); S("bow", B(6), -6); S("sparkle", B(8), -8); S("boom", B(8), -9)
S("whoosh", B(10) - .1, -10); S("impact", B(11, 2), -4); S("bow", B(12), -9); S("snap", B(12, 1), -12); S("snap", B(12, 2), -12); S("rumble", B(13), -4); S("explosion", B(13), -6)
S("whoosh", B(14) - .1, -7); S("whoosh", B(15) - .1, -7); S("sparkle", B(16), -14); S("riser", B(20) - len(se["riser"]) / SR, -9)
for b in (20, 21): S("boom", B(b), -2); S("impact", B(b), -7); S("whoosh", B(b, 2) - .1, -8)
for i in range(8): S("snap", B(22, i), -11); S("whoosh", B(22, i) - .05, -16)
S("bow", B(22), -9); put(sfx, slash(), B(22, 1.2), -7); S("explosion", B(22, 2), -9); put(sfx, slash(), B(22, 6.2), -7)
S("boom", B(24), -1); S("sparkle", B(24), -11); S("impact", END, -4); S("whoosh", 53.1, -10); S("impact_logo", 53.4, 1); S("sparkle", 54.5, -13)

duck = np.ones(N)
for t in (DROP, B(11, 2), B(13), B(20), B(21), B(24)): i = int(t * SR); n = int(.35 * SR); duck[i:i + n] = np.minimum(duck[i:i + n], np.linspace(.62, 1, n))
mixd = music * duck[:, None] + sfx * db(-1.5) + amb
# 静かな部分の相対音量を保ったまま -14 LUFS へ。先読みリミッターで -1.5dB に抑える
meter = pyln.Meter(SR); from scipy.ndimage import minimum_filter1d, uniform_filter1d
g = 0
for _ in range(4):
    y = mixd * db(g); pk = np.abs(y).max(1); gr = np.minimum(1, db(-1.6) / np.maximum(pk, 1e-9)); gr = uniform_filter1d(minimum_filter1d(gr, 480), 480); z = y * gr[:, None]; L = meter.integrated_loudness(z); g += -14 - L
z[-int(.05 * SR):] *= np.linspace(1, 0, int(.05 * SR))[:, None]; sf.write(sys.argv[2], z, SR, subtype="PCM_24")
print("LUFS", round(L, 2), "max gain reduction dB", round(20 * np.log10(gr.min()), 1)); print("1秒ごとRMS", " ".join("%d" % (20 * np.log10(np.sqrt((z[i * SR:(i + 1) * SR] ** 2).mean()) + 1e-6)) for i in range(60)))
