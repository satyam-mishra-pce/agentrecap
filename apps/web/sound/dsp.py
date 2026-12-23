"""Oscillators, filters, instruments and a circular mixer. Everything AgentRecap plays is made here."""

import numpy as np
from numba import njit
from scipy.signal import butter, sosfilt

SR = 48000
BPM = 125
BEAT = 60 / BPM
STEP = BEAT / 4
BAR = BEAT * 4

rng = np.random.default_rng(2026)


def hz(note):
    return 440.0 * 2 ** ((np.asarray(note, dtype=float) - 69) / 12)


def secs(d):
    return np.arange(int(d * SR)) / SR


def noise(d):
    return rng.uniform(-1, 1, int(d * SR))


def fall(d, tau):
    return np.exp(-secs(d) / tau)


def shape(d, attack=0.003, release=0.01):
    """Click-free edges."""
    n = int(d * SR)
    e = np.ones(n)
    a, r = min(n, max(1, int(attack * SR))), min(n, max(1, int(release * SR)))
    e[:a] *= np.linspace(0, 1, a)
    e[-r:] *= np.linspace(1, 0, r)
    return e


def glide(points, d):
    """Exponential-ish line through (time, value) points."""
    t = secs(d)
    xs, ys = zip(*points)
    return np.exp(np.interp(t, xs, np.log(np.maximum(1e-6, ys))))


def phase(f, d):
    f = np.broadcast_to(f, (int(d * SR),))
    return np.cumsum(f) / SR


def sine(f, d, start=0.0):
    return np.sin(2 * np.pi * (phase(f, d) + start))


def saw(f, d, start=0.0):
    f = np.broadcast_to(f, (int(d * SR),))
    dt = f / SR
    p = (np.cumsum(dt) + start) % 1.0
    y = 2 * p - 1
    lo, hi = p < dt, p > 1 - dt
    x = p[lo] / dt[lo]
    y[lo] -= x + x - x * x - 1
    x = (p[hi] - 1) / dt[hi]
    y[hi] -= x * x + x + x + 1
    return y


def pulse(f, d, width=0.5, start=0.0):
    return (saw(f, d, start) - saw(f, d, start + width)) * 0.5


def drive(x, k=2.0):
    return np.tanh(x * k) / np.tanh(k)


def band(x, lo=None, hi=None, order=2):
    if lo and hi:
        sos = butter(order, [lo, hi], "bandpass", fs=SR, output="sos")
    elif lo:
        sos = butter(order, lo, "highpass", fs=SR, output="sos")
    else:
        sos = butter(order, hi, "lowpass", fs=SR, output="sos")
    return sosfilt(sos, x, axis=0)


@njit(cache=True)
def _svf(x, fc, q, mode, sr):
    a = b = 0.0
    out = np.empty_like(x)
    k = 1.0 / q
    for i in range(len(x)):
        g = np.tan(np.pi * min(fc[i], sr * 0.45) / sr)
        h = 1.0 / (1.0 + g * (g + k))
        v3 = x[i] - b
        v1 = h * a + g * h * v3
        v2 = b + g * h * a + g * g * h * v3
        a = 2 * v1 - a
        b = 2 * v2 - b
        out[i] = v2 if mode == 0 else (v1 * k if mode == 1 else x[i] - k * v1 - v2)
    return out


def svf(x, fc, q=0.8, mode="low"):
    """A filter whose cutoff can move every sample."""
    fc = np.ascontiguousarray(np.broadcast_to(np.asarray(fc, dtype=float), x.shape))
    return _svf(np.ascontiguousarray(x), fc, q, {"low": 0, "band": 1, "high": 2}[mode], SR)


@njit(cache=True)
def _string(burst, n, delay, damp, keep):
    size = int(delay)
    frac = delay - size
    line = np.zeros(size + 2)
    out = np.empty(n)
    last = 0.0
    w = 0
    m = size + 2
    for i in range(n):
        r0 = line[(w - size) % m]
        r1 = line[(w - size - 1) % m]
        y = r0 * (1 - frac) + r1 * frac
        last = y * (1 - damp) + last * damp
        v = last * keep + (burst[i] if i < len(burst) else 0.0)
        line[w] = v
        w = (w + 1) % m
        out[i] = v
    return out


def string(note, d, damp=0.4, ring=0.9, bright=5000):
    """Karplus-Strong pluck. `ring` is roughly how many seconds it sounds for."""
    f = float(hz(note))
    burst = band(noise(1 / f), hi=min(bright, SR * 0.4), order=1)
    keep = 10 ** (-3 / (f * ring))
    y = _string(burst - burst.mean(), int(d * SR), SR / f - damp / (1 - damp) * 0.9, damp, min(0.9999, keep))
    return y / (np.abs(y).max() + 1e-9) * shape(d, 0.0005, min(0.04, d / 3))


def partials(f, d, parts):
    """Struck things. Each part is (ratio, level, decay)."""
    t = secs(d)
    y = sum(g * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau) for r, g, tau in parts if f * r < SR * 0.45)
    return y * shape(d, 0.001, 0.02)


# --- Drums ----------------------------------------------------------------


def kick(punch=1.0, d=0.34):
    y = sine(glide([(0, 210), (0.022, 96), (0.09, 56), (d, 47)], d), d) * fall(d, 0.13)
    click = band(noise(0.012), 1800, 9000) * fall(0.012, 0.003)
    y[: len(click)] += click * 0.35 * punch
    return drive(y * 1.25, 1.7) * shape(d, 0.0006, 0.06)


def clap(d=0.24):
    y = np.zeros(int(d * SR))
    for at, g in ((0, 0.6), (0.0095, 0.75), (0.0195, 1.0)):
        hit = noise(d - at) * fall(d - at, 0.006 if at < 0.019 else 0.052) * g
        y[int(at * SR) : int(at * SR) + len(hit)] += hit
    y = band(y, 850, 7800, 1) + 0.6 * band(y, 1050, 1900)
    return y / np.abs(y).max() * shape(d, 0.0003, 0.05)


def snare(d=0.2, tone=190):
    y = 0.7 * sine(glide([(0, tone * 1.5), (0.02, tone), (d, tone * 0.93)], d), d) * fall(d, 0.05)
    y = y + 0.8 * band(noise(d), 1400, 11000) * fall(d, 0.055)
    return drive(y, 1.4) * shape(d, 0.0004, 0.04)


def hat(d=0.05, tau=0.016):
    metal = sum(pulse(f, d, 0.5, i * 0.17) for i, f in enumerate((3170, 4433, 5291, 6317, 7411, 8231)))
    y = band(metal * 0.22 + noise(d) * 0.8, 7600, None, 3) * fall(d, tau)
    return y / np.abs(y).max() * shape(d, 0.0004, min(0.02, d / 3))


def shaker(d=0.075):
    e = np.interp(secs(d), [0, 0.022, d], [0, 1, 0]) ** 1.6
    return band(noise(d), 5200, 13000) * e * 1.5


def rim(d=0.06):
    y = partials(1720, d, [(1, 1, 0.007), (0.47, 0.7, 0.011), (2.7, 0.35, 0.003)])
    return y / np.abs(y).max()


def snap(d=0.16):
    y = band(noise(d), 1500, 3400, 2) * fall(d, 0.012) * 2.2 + band(noise(d), 2300, 7000) * fall(d, 0.03) * 0.35
    y += partials(2050, d, [(1, 0.5, 0.012)])
    return y / np.abs(y).max() * shape(d, 0.0003, 0.05)


def conga(note=57, d=0.3, slap=0.2):
    f = float(hz(note))
    y = sine(glide([(0, f * 1.22), (0.025, f), (d, f * 0.98)], d), d) * fall(d, 0.085)
    y += slap * band(noise(d), 900, 5200) * fall(d, 0.012)
    return drive(y, 1.3) * shape(d, 0.0005, 0.05)


def cowbell(d=0.24, note=80):
    f = float(hz(note))
    y = band(pulse(f, d) + pulse(f * 1.482, d, 0.5, 0.3), 520, 5200, 1) * (0.7 * fall(d, 0.018) + 0.3 * fall(d, 0.075))
    return y / np.abs(y).max() * shape(d, 0.0004, 0.05)


def crash(d=1.9):
    y = band(noise(d), 3200, 15000, 1) * (0.75 * fall(d, 0.42) + 0.25 * fall(d, 0.06))
    y += 0.12 * band(sum(pulse(f, d, 0.5, i * 0.2) for i, f in enumerate((2411, 3533, 4877, 6101))), 4000, None) * fall(d, 0.6)
    return y / np.abs(y).max() * shape(d, 0.001, 0.4)


def timpani(note=45, d=0.9):
    f = float(hz(note))
    y = partials(f, d, [(1, 1, 0.32), (1.5, 0.55, 0.24), (1.99, 0.32, 0.17), (2.44, 0.18, 0.12)])
    y += band(noise(d), 90, 700) * fall(d, 0.022) * 0.8
    return drive(y * 0.8, 1.2) * shape(d, 0.001, 0.15)


# --- Pitched --------------------------------------------------------------


def bass(note, d, bite=1.0, growl=0.0):
    f = hz(note)
    t = secs(d)
    y = 0.62 * saw(f, d) + 0.38 * pulse(f * 1.003, d, 0.42)
    y = svf(y, 130 + (1500 * bite) * np.exp(-t / 0.055) + 280 * bite, 1.5)
    if growl:
        y = drive(svf(y, 500 + 420 * np.sin(2 * np.pi * t / (STEP * 2)), 2.4) + y * 0.5, 2 + 4 * growl)
    y = drive(y * 1.1, 1.5) * 0.74 + sine(f, d) * 0.52
    y[: int(0.004 * SR)] += band(noise(0.004), 1500, 6000) * 0.12 * bite
    return y * shape(d, 0.002, min(0.03, d / 3)) * (0.55 + 0.45 * np.exp(-t / 0.16))


def upright(note, d):
    y = string(note, d, 0.62, 1.4, 1500) * 0.8 + sine(hz(note), d) * fall(d, 0.22) * 0.55
    return drive(band(y, hi=1700, order=1), 1.4) * shape(d, 0.003, min(0.05, d / 3))


def ep(note, d, hard=0.6):
    t = secs(d)
    f = float(hz(note))
    tine = np.sin(2 * np.pi * f * 14 * t) * np.exp(-t / 0.045) * 0.32 * hard if f * 14 < SR * 0.4 else 0
    body = np.sin(2 * np.pi * f * t + (0.35 + 1.1 * hard * np.exp(-t / 0.28)) * np.sin(2 * np.pi * f * t) + tine)
    return body * (0.35 * np.exp(-t / 0.2) + 0.65 * np.exp(-t / 1.1)) * shape(d, 0.002, min(0.09, d / 3))


def piano(note, d, hard=0.8):
    f = float(hz(note))
    parts = [(k * np.sqrt(1 + 0.00035 * k * k), hard ** (k * 0.42) / k**0.82, 0.95 / (1 + 0.42 * k) * (60 / note)) for k in range(1, 13)]
    y = partials(f, d, parts) + partials(f * 1.0016, d, parts) * 0.6
    y += band(noise(d), 400, 3600) * fall(d, 0.005) * 0.35
    return y * 0.34 * shape(d, 0.001, min(0.07, d / 3))


def clav(note, d):
    y = band(string(note, d, 0.16, 0.5, 9000), 260, 6200, 1)
    t = secs(d)
    return drive(svf(y, 900 + 3000 * np.exp(-t / 0.05), 2.4) + y * 0.4, 1.8) * shape(d, 0.0005, min(0.02, d / 3))


def marimba(note, d=0.5):
    y = partials(float(hz(note)), d, [(1, 1, 0.17), (3.93, 0.24, 0.045), (9.2, 0.09, 0.014)])
    y += band(noise(d), 700, 3200) * fall(d, 0.004) * 0.3
    return y * 0.75


def vibes(note, d=1.2):
    t = secs(d)
    y = partials(float(hz(note)), d, [(1, 1, 0.75), (3.98, 0.24, 0.24), (10.5, 0.05, 0.05)])
    return y * (1 - 0.22 * (0.5 + 0.5 * np.sin(2 * np.pi * 5.2 * t))) * 0.7


def bell(note, d=1.4):
    f = float(hz(note))
    return partials(f, d, [(1, 0.8, 0.5), (2.0, 0.5, 0.42), (3.01, 0.32, 0.3), (4.18, 0.2, 0.2), (5.43, 0.13, 0.14), (8.2, 0.07, 0.06)]) * 0.55


def brass(note, d):
    t = secs(d)
    f = hz(note) * (1 - 0.028 * np.exp(-t / 0.022))
    y = sum(saw(f * (1 + c), d, i * 0.31) for i, c in enumerate((-0.0045, 0, 0.005))) / 2.4
    y = svf(y, 420 + 4300 * np.minimum(1, t / 0.026) * np.exp(-t / 0.17) + 700, 0.9)
    return drive(y, 1.6) * shape(d, 0.006, min(0.05, d / 3)) * (0.55 + 0.45 * np.exp(-t / 0.16))


def strings(note, d, attack=0.05, bright=5200):
    """Two channels, because width is the point of strings."""
    t = secs(d)
    out = []
    for side in (0, 1):
        y = np.zeros(len(t))
        for i, c in enumerate((-0.0085, -0.003, 0.0025, 0.0078)):
            vib = 1 + 0.0028 * np.sin(2 * np.pi * (5.1 + i * 0.23) * t + i + side * 2)
            y += saw(hz(note) * (1 + c * (1 if side else -0.93)) * vib, d, rng.random())
        out.append(band(y / 5, 280, bright, 1) * shape(d, min(attack, d / 2), min(0.12, d / 3)))
    return np.stack(out, 1)


VOWELS = {"a": (780, 1250, 2600), "o": (460, 830, 2500), "e": (480, 1900, 2600), "i": (300, 2250, 3000), "u": (330, 760, 2300)}


def talk(note, d, word="ua", slide=None):
    """A talkbox: a saw that has been given a mouth. `word` is the vowels it moves through."""
    t = secs(d)
    f = hz(note) * np.ones(len(t))
    if slide is not None:
        k = np.minimum(1, t / 0.055)
        f = hz(slide) * (1 - k) + f * k
    f = f * (1 + 0.0065 * np.minimum(1, t / 0.25) * np.sin(2 * np.pi * 5.6 * t))
    src = drive(0.7 * saw(f, d) + 0.5 * pulse(f, d, 0.3), 1.6)
    keys = np.linspace(0, min(d, 0.17), len(word))
    y = np.zeros(len(t))
    for k, (gain, q) in enumerate(((1.0, 7), (0.72, 9), (0.3, 9))):
        y += svf(src, np.interp(t, keys, [VOWELS[v][k] for v in word]), q, "band") * gain
    y = y * 1.5 + svf(src, 900, 0.7) * 0.2
    return drive(y, 1.7) * shape(d, 0.007, min(0.04, d / 3))


def choir(note, d):
    t = secs(d)
    out = []
    for side in (0, 1):
        src = sum(saw(hz(note) * (1 + c + 0.004 * np.sin(2 * np.pi * (4.6 + i * 0.4) * t + i * 2 + side)), d, rng.random()) for i, c in enumerate((-0.006, 0.001, 0.007)))
        src = src * 0.3 + noise(d) * 0.05
        y = sum(band(src, fc * 0.88, fc * 1.13, 1) * g for fc, g in ((800, 1), (1180, 0.6), (2850, 0.28), (3700, 0.13)))
        out.append(y * shape(d, min(0.12, d / 3), min(0.2, d / 3)))
    return np.stack(out, 1) * 1.5


def whistle(note, d, slide=None):
    t = secs(d)
    f = hz(note) * np.ones(len(t))
    if slide is not None:
        k = np.minimum(1, t / 0.07)
        f = hz(slide) * (1 - k) + f * k
    f = f * (1 + 0.008 * np.minimum(1, t / 0.2) * np.sin(2 * np.pi * 5.8 * t))
    y = sine(f, d) + 0.07 * sine(f * 2, d) + 0.12 * svf(noise(d), f, 9, "band")
    return y * shape(d, 0.02, min(0.05, d / 3)) * 0.7


# --- Room and desk --------------------------------------------------------


def room(length=1.3, tau=0.3, bright=6500, pre=0.012):
    n = int(length * SR)
    ir = rng.normal(size=(n, 2)) * np.exp(-np.arange(n) / SR / tau)[:, None]
    ir = band(ir, 260, bright, 1)
    ir = np.concatenate([np.zeros((int(pre * SR), 2)), ir])
    return ir / np.sqrt((ir**2).sum(0))


def stereo(x, pan=0.0):
    if x.ndim == 2:
        return x * np.array([min(1, 1 - pan), min(1, 1 + pan)])
    a = (pan + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.19


def wet(x, ir, amount, tail=0.6):
    """For one-shots: the sound and its room."""
    x = stereo(x)
    x = np.concatenate([x, np.zeros((int(tail * SR), 2))])
    n = len(x) + len(ir)
    y = np.fft.irfft(np.fft.rfft(x, n, axis=0) * np.fft.rfft(ir, n, axis=0), n, axis=0)[: len(x)]
    out = x + y * amount
    out[-int(0.05 * SR) :] *= np.linspace(1, 0, int(0.05 * SR))[:, None]
    return out


class Desk:
    """A mixer that runs in a circle. Whatever rings past the end comes back in at the start, so loops have no seam."""

    def __init__(self, bars):
        self.bars = bars
        self.n = int(round(bars * BAR * SR))
        self.bus = {}
        self.send = np.zeros((self.n, 2))
        self.echo = np.zeros((self.n, 2))
        self.kicks = []

    def put(self, bus, x, at, gain=1.0, pan=0.0, send=0.0, echo=0.0):
        """`at` is in sixteenths from the top. Odd ones sit a little late: that is the swing."""
        when = at * STEP + (0.011 if int(at) % 2 and at == int(at) else 0)
        x = stereo(x, pan) * gain
        if bus not in self.bus:
            self.bus[bus] = np.zeros((self.n, 2))
        idx = (int(round(when * SR)) + np.arange(len(x))) % self.n
        # Nothing here is longer than a loop, so every index is unique.
        assert len(x) <= self.n, "longer than the loop"
        self.bus[bus][idx] += x
        if send:
            self.send[idx] += x * send
        if echo:
            self.echo[idx] += x * echo

    def kick(self, at, gain=1.0, punch=1.0):
        self.kicks.append((at, gain))
        self.put("kick", kick(punch), at, gain)

    def ring(self, x, ir):
        k = np.zeros((self.n, 2))
        for i in range(0, len(ir), self.n):
            part = ir[i : i + self.n]
            k[: len(part)] += part
        return np.fft.irfft(np.fft.rfft(x, axis=0) * np.fft.rfft(k, axis=0), self.n, axis=0)

    def twice(self, x, f):
        """Filters have memory, so let them hear the loop once before keeping it."""
        return f(np.concatenate([x, x]))[self.n :]

    def duck(self, depth):
        """The breathing: everything held makes way for the kick."""
        e = np.ones(self.n)
        dip = 1 - depth * np.interp(secs(0.3), [0, 0.012, 0.05, 0.3], [0, 1, 0.9, 0]) ** 1.2
        for at, _ in self.kicks:
            idx = (int(at * STEP * SR) + np.arange(len(dip))) % self.n
            e[idx] = np.minimum(e[idx], dip)
        return e[:, None]

    def mix(self, levels=None, duck=0.5, loud=-16.0):
        """Every group is set to a loudness, not to a fader position. `levels` moves a group up or down in dB."""
        ir = room(1.5, 0.34)
        held, tight = self.duck(duck), self.duck(duck * 0.8)
        out = np.zeros((self.n, 2))
        for name, x in self.bus.items():
            g = 10 ** ((BALANCE[name] + (levels or {}).get(name, 0) - loudness(x)) / 20)
            # Low cuts keep the groups off each other's feet.
            if name in ("keys", "lead"):
                x = self.twice(x, lambda y: band(y, 190, None, 1))
            out += x * g * (1 if name in ("kick", "drums", "hits") else tight if name == "bass" else held)
        for x, level in ((self.ring(self.send, ir), -25), (self.taps(), -27)):
            if np.abs(x).max() > 1e-6:
                out += widen(x) * 10 ** ((level - loudness(x)) / 20) * held
        out = self.twice(out, lambda y: band(y, 32))
        # A tilt up, so it still sounds like music out of a phone.
        out += self.twice(out, lambda y: band(y, 2600, None, 1)) * 0.5
        # Bass in the middle, whatever the instruments did.
        low = self.twice(out, lambda y: band(y, hi=130, order=1))
        out = out - low + low.mean(1, keepdims=True)
        out *= 10 ** ((loud - loudness(out)) / 20)
        return soften(out)

    def taps(self):
        """Dotted eighths, bouncing from one side to the other."""
        d = int(round(STEP * 3 * SR))
        out, x = np.zeros((self.n, 2)), self.echo
        for _ in range(4):
            x = self.twice(np.roll(x, d, 0)[:, ::-1], lambda y: band(y, 350, 4200, 1)) * 0.5
            out += x
        return out


BALANCE = {"kick": -16.5, "drums": -20.0, "bass": -18.0, "keys": -17.0, "lead": -16.5, "hits": -19.0}


def loudness(x):
    """About what an ear makes of it, ignoring the parts where nothing is playing."""
    y = band(x, 60, None, 1)
    y = y + 0.58 * band(x, 1500, None, 1)
    size = int(0.1 * SR)
    power = (y[: len(y) // size * size] ** 2).mean(1).reshape(-1, size).mean(1)
    power = power[power > power.max() * 0.003] if power.max() > 0 else power
    return 10 * np.log10(power.mean() + 1e-12)


def widen(x, by=1.5):
    mid, side = (x[:, :1] + x[:, 1:]) / 2, (x[:, :1] - x[:, 1:]) / 2 * by
    return np.concatenate([mid + side, mid - side], 1)


def soften(x, knee=0.62, top=0.93):
    """Leaves everything under the knee alone and rounds off what is over it."""
    a = np.abs(x)
    over = a > knee
    y = x.copy()
    y[over] = np.sign(x[over]) * (knee + (top - knee) * np.tanh((a[over] - knee) / (top - knee)))
    return y
