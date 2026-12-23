"""Every one-shot in the show. Pitched ones are recorded on an A, and the page tunes them from there."""

from dsp import *

IR = room(0.7, 0.13, 7000, 0.004)
HALL = room(1.6, 0.42, 6000, 0.018)


def lay(d, *parts):
    """Layers at their own times: (at, sound)."""
    n = int(d * SR)
    two = any(x.ndim == 2 for _, x in parts)
    y = np.zeros((n, 2) if two else n)
    for at, x in parts:
        i = int(at * SR)
        x = (stereo(x) if two else x)[: n - i]
        y[i : i + len(x)] += x
    return y


def air(d, lo, hi, q=1.6, peak=0.5, side=0.0):
    """A whoosh: noise pushed through a moving gap, passing from one ear to the other."""
    t = secs(d) / d
    f = lo * (hi / lo) ** t
    e = np.where(t < peak, (t / peak) ** 2, ((1 - t) / (1 - peak)) ** 1.6)
    x = svf(noise(d), f, q, "band") * e
    pan = (t * 2 - 1) * side
    return np.stack([x * (1 - pan) * 0.8, x * (1 + pan) * 0.8], 1)


def thump(f0, f1, d=0.22, tau=0.06):
    return drive(sine(glide([(0, f0), (0.03, f1 * 1.2), (d, f1)], d), d) * fall(d, tau) * 1.3, 1.6) * shape(d, 0.0008, 0.03)


def crunch(d=0.09):
    x = np.zeros(int(d * SR))
    for at in np.sort(rng.uniform(0, d * 0.75, 11)):
        g = band(noise(0.012), 1100, 6500) * fall(0.012, 0.003) * rng.uniform(0.4, 1)
        i = int(at * SR)
        x[i : i + len(g)] += g[: len(x) - i]
    return x


def spring(f, d, wob, depth, tau):
    t = secs(d)
    return sine(f * (1 + depth * np.exp(-t / tau) * np.sin(2 * np.pi * wob * t)) * (1 + 0.5 * t), d) * np.exp(-t / tau) * shape(d, 0.002, 0.03)


def metal(d, f, tau, seed=0.0):
    return partials(f, d, [(1, 1, tau), (1.51 + seed, 0.7, tau * 0.8), (2.33, 0.6, tau * 0.6), (3.17 + seed, 0.45, tau * 0.45), (4.71, 0.3, tau * 0.3), (6.9, 0.2, tau * 0.2)])


def click(f=2600, d=0.02):
    return band(noise(d), f * 0.6, min(18000, f * 2.4)) * fall(d, 0.0025) + partials(f, d, [(1, 0.4, 0.004)])


def fire():
    """Three seconds that loop: a low roar and a lot of small accidents."""
    d, tail = 3.0, 0.4
    n = int(d * SR)
    x = band(noise(d + tail), 60, 420, 1) * 1.2 + band(noise(d + tail), 400, 1500, 1) * 0.22
    x *= 1 + 0.35 * np.interp(secs(d + tail), np.linspace(0, d + tail, 24), rng.uniform(-1, 1, 24))
    k = np.linspace(0, 1, int(tail * SR))
    y = x[:n].copy()
    y[: len(k)] = x[: len(k)] * np.sqrt(k) + x[n : n + len(k)] * np.sqrt(1 - k)
    for _ in range(95):
        c = band(noise(0.02), 1200, 9000) * fall(0.02, rng.uniform(0.0008, 0.004)) * rng.uniform(0.3, 1) ** 2 * 3
        idx = (rng.integers(0, n) + np.arange(len(c))) % n
        y[idx] += c
    return y


def applause():
    d = 3.4
    n = int(d * SR)
    y = np.zeros((n, 2))
    for _ in range(44):
        rate, off, g = rng.uniform(4.6, 7.4), rng.uniform(0, 0.4), rng.uniform(0.25, 1)
        pan, tone = rng.uniform(-0.9, 0.9), rng.uniform(900, 1700)
        at = off
        while at < d - 0.1:
            c = band(noise(0.03), tone * 0.7, tone * 2.6, 1) * fall(0.03, 0.007) * g * rng.uniform(0.7, 1)
            i = int(at * SR)
            y[i : i + len(c)] += stereo(c, pan)
            at += 1 / rate * rng.uniform(0.86, 1.14)
    for at, a, b in ((0.35, 1500, 2700), (0.95, 1300, 2300), (1.5, 1700, 2900)):
        w = sine(glide([(0, a), (0.12, b), (0.3, a * 0.9)], 0.3), 0.3) * shape(0.3, 0.04, 0.12) * 0.32
        i = int(at * SR)
        y[i : i + len(w)] += stereo(w, rng.uniform(-0.6, 0.6))
    return wet(y * np.interp(secs(d), [0, 0.18, 2.0, d], [0.2, 1, 0.8, 0])[:, None], HALL, 0.5, 0.3)


def zipper(d, slow, fast):
    """Teeth, one after another, faster and faster."""
    n = int(d * SR)
    y = np.zeros(n)
    at = 0.0
    while at < d - 0.012:
        up = at / d
        c = click(2300 + 2400 * up, 0.01) * (0.6 + 0.4 * up)
        i = int(at * SR)
        y[i : i + len(c)] += c[: n - i]
        at += 1 / (slow + (fast - slow) * up**1.4)
    rasp = svf(noise(d), glide([(0, 1500), (d, 5200)], d), 2.0, "band") * np.linspace(0.1, 0.55, n)
    return (y + rasp * shape(d, 0.02, 0.02)) * shape(d, 0.002, 0.01)


def shutter():
    whirr = band(pulse(glide([(0, 210), (0.16, 330)], 0.16), 0.16), 500, 3800) * shape(0.16, 0.02, 0.05) * 0.22
    return lay(0.3, (0, click(3400) * 1.2), (0.008, thump(420, 190, 0.05, 0.012) * 0.6), (0.052, click(2300) * 1.4), (0.058, thump(300, 150, 0.05, 0.014) * 0.7), (0.09, whirr))


def kaching():
    bells = sum(partials(f, 0.95, [(1, 0.8, 0.34), (2.76, 0.4, 0.16), (5.4, 0.2, 0.07)]) for f in (float(hz(93)), float(hz(100))))
    coins = [(0.14 + 0.035 * i, metal(0.2, 3300 + 420 * ((i * 7) % 5), 0.03, 0.05 * i) * 0.16) for i in range(6)]
    return wet(lay(1.1, (0, thump(260, 120, 0.09, 0.02) * 0.6), (0, click(1800) * 0.8), (0.055, bells * 0.5), *coins), IR, 0.35, 0.2)


def bark():
    d = 0.17
    f = glide([(0, 330), (0.035, 640), (d, 260)], d)
    src = drive(saw(f, d) + noise(d) * 0.35, 2.2)
    t = secs(d)
    y = svf(src, np.interp(t, [0, 0.05, d], [600, 1250, 620]), 3.2, "band") + 0.6 * svf(src, np.interp(t, [0, 0.05, d], [1500, 2300, 1400]), 4, "band")
    return y * shape(d, 0.008, 0.07)


def reward():
    """What copying the command sounds like."""
    notes = [(0, 69), (0.055, 72), (0.11, 76), (0.165, 79), (0.22, 81)]
    parts = [(at, marimba(n, 0.6) * 0.75) for at, n in notes] + [(at + 0.01, bell(n + 12, 1.2) * 0.3) for at, n in notes]
    parts += [(0.22, marimba(57, 0.6) * 0.8), (0.22, thump(180, 82, 0.25, 0.08) * 0.8), (0.24, bell(100, 1.2) * 0.2)]
    return wet(lay(1.5, *parts), HALL, 0.4, 0.3)


def tada():
    """The poster lands."""
    d = 1.5
    hits = [(0, brass(n, 0.13)) for n in (57, 64, 69, 72)] + [(0.24, brass(n, 0.9)) for n in (57, 64, 69, 72, 76)]
    return wet(lay(d, *[(a, x * 0.28) for a, x in hits], (0, kick() * 0.6), (0.24, kick() * 0.8), (0.24, crash(1.2) * 0.3)), HALL, 0.35, 0.4)


def sparkle():
    parts = [(0.038 * i, bell(n, 0.7) * (0.35 + 0.05 * i)) for i, n in enumerate((81, 84, 86, 88, 91, 93, 96))]
    return wet(lay(1.0, *parts), HALL, 0.5, 0.3)


def whistle_down(d=2.5):
    """Cartoon gravity."""
    f = glide([(0, 1760), (0.25, 1700), (d, 260)], d)
    t = secs(d)
    y = sine(f * (1 + 0.012 * np.sin(2 * np.pi * 7 * t)), d) * 0.6 + svf(noise(d), f, 7, "band") * 0.25
    return y * shape(d, 0.06, 0.03) * np.interp(t, [0, d * 0.7, d], [0.6, 1, 0.9])


def crowd(bright):
    """Everybody at once: a delighted 'ooh' or a disappointed one."""
    d = 0.95
    t = secs(d)
    y = np.zeros((len(t), 2))
    for i in range(14):
        base = float(hz(rng.uniform(50, 66)))
        bend = 1 + (0.24 if bright else -0.2) * np.clip(t / 0.5, 0, 1)
        src = saw(base * bend * (1 + 0.01 * np.sin(2 * np.pi * rng.uniform(4, 6) * t + i)), d, rng.random()) + noise(d) * 0.2
        f1, f2 = (420, 900) if bright else (620, 1050)
        v = band(src, f1 * 0.8, f1 * 1.25, 1) + 0.5 * band(src, f2 * 0.85, f2 * 1.2, 1)
        y += stereo(v * shape(d, rng.uniform(0.05, 0.14), 0.4), rng.uniform(-0.8, 0.8))
    return wet(y * 0.2, HALL, 0.6, 0.3)


def scratch():
    d = 0.26
    t = secs(d)
    f = 500 + 2600 * np.abs(np.sin(np.pi * t / 0.13)) ** 0.7
    y = svf(noise(d) + saw(f * 0.3, d) * 0.8, f, 3.5, "band") * (0.35 + np.abs(np.sin(np.pi * t / 0.13)))
    return drive(y, 2) * shape(d, 0.004, 0.02)


def servo(up):
    d = 0.4
    a, b = (150, 270) if up else (260, 150)
    f = glide([(0, a), (0.08, b * 0.9), (d, b)], d)
    y = band(pulse(f, d, 0.3) + 0.6 * saw(f * 2.02, d) + noise(d) * 0.25, 350, 4200, 1)
    return y * shape(d, 0.02, 0.05)


def printer():
    d = 0.15
    return (band(pulse(1480, d, 0.4) * (pulse(92, d) > 0), 900, 6500) * 0.6 + band(noise(d), 1800, 8000) * (0.4 + 0.6 * (pulse(92, d) > 0)) * 0.5) * shape(d, 0.003, 0.012)


def horn():
    return wet(lay(0.36, *[(at, (band(pulse(f, l, 0.4) + saw(f * 1.004, l), 330, 3600, 1)) * shape(l, 0.008, 0.03)) for at, l in ((0, 0.09), (0.14, 0.2)) for f in (415, 523)]), IR, 0.3, 0.15)


def shred():
    d = 0.6
    t = secs(d)
    y = band(noise(d) * (0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 64 * t))), 900, 8500) + band(saw(116, d), 90, 900) * 0.7
    return y * shape(d, 0.03, 0.12)


def hush():
    """The switch goes and so does the dark."""
    return lay(0.5, (0, click(1500) * 1.3), (0.004, thump(300, 130, 0.08, 0.018)), (0.03, click(900) * 0.7), (0.05, band(pulse(120, 0.4) + pulse(240, 0.4), 200, 2500, 1) * fall(0.4, 0.09) * 0.16))


def stamp():
    return wet(lay(0.5, (0, thump(230, 58, 0.36, 0.1) * 1.2), (0, band(noise(0.09), 500, 5200) * fall(0.09, 0.016)), (0.006, click(1300)), (0.02, band(noise(0.2), 250, 1300) * fall(0.2, 0.04) * 0.5)), IR, 0.4, 0.25)


def bang():
    return wet(lay(0.9, (0, thump(170, 41, 0.8, 0.24) * 1.4), (0, clap() * 0.5), (0, band(noise(0.5), 120, 2400, 1) * fall(0.5, 0.09) * 0.9), (0.012, crunch(0.2) * 0.4)), HALL, 0.45, 0.6)


def pop(d=0.09, a=360, b=980):
    return sine(glide([(0, a), (0.035, b), (d, b * 1.12)], d), d) * fall(d, 0.022) * shape(d, 0.002, 0.02) + click(2400, 0.01).sum() * 0


SOUNDS = {
    # name: (level, sound)
    "whoosh": (0.5, lambda: air(0.36, 320, 3600, 1.3, 0.8, 0.5)),
    "swish": (0.42, lambda: air(0.24, 900, 5200, 1.5, 0.45, 0.7)),
    "slam": (0.8, lambda: wet(lay(0.4, (0, thump(190, 52, 0.32, 0.085)), (0, band(noise(0.05), 300, 3200) * fall(0.05, 0.01) * 0.6)), IR, 0.3, 0.2)),
    "wood": (0.5, lambda: marimba(69, 0.42)),
    "bell": (0.42, lambda: wet(bell(81, 1.1), HALL, 0.35, 0.2)),
    "pop": (0.6, lambda: pop()),
    "bubble": (0.6, lambda: wet(lay(0.3, (0, pop(0.1, 300, 880)), (0.075, pop(0.12, 520, 1500) * 0.8)), IR, 0.3, 0.1)),
    "tick": (0.35, lambda: click(3000, 0.018)),
    "boing": (0.5, lambda: spring(float(hz(57)), 0.5, 17, 0.32, 0.13) + 0.35 * spring(float(hz(69)), 0.5, 17, 0.32, 0.09)),
    "hop": (0.5, lambda: sine(glide([(0, 300), (0.09, 640), (0.13, 700)], 0.13), 0.13) * shape(0.13, 0.004, 0.06)),
    "thud": (0.72, lambda: lay(0.26, (0, thump(150, 62, 0.24, 0.055)), (0, band(noise(0.04), 200, 1800) * fall(0.04, 0.008) * 0.5))),
    "bang": (0.92, bang),
    "stamp": (0.85, stamp),
    "chomp": (0.7, lambda: lay(0.22, (0, crunch(0.1) * 0.8), (0.012, thump(330, 120, 0.09, 0.025) * 0.9), (0.09, crunch(0.07) * 0.35))),
    "gulp": (0.65, lambda: lay(0.34, (0, sine(glide([(0, 420), (0.12, 150), (0.16, 140)], 0.16), 0.16) * shape(0.16, 0.01, 0.03)), (0.19, pop(0.1, 190, 520) * 0.9))),
    "drop": (0.4, lambda: marimba(81, 0.2) * 0.8 + pop(0.2, 700, 1300) * 0.35),
    "fall": (0.36, whistle_down),
    "ignite": (0.6, lambda: lay(0.8, (0, air(0.7, 180, 1700, 0.8, 0.22) * 1.3), (0.02, thump(120, 50, 0.4, 0.12) * 0.7), (0.1, crunch(0.4) * 0.4))),
    "fire": (0.42, fire),
    "shutter": (0.62, shutter),
    "message": (0.5, lambda: wet(lay(0.4, (0, marimba(81, 0.3) * 0.7 + pop(0.3, 500, 1100) * 0.4), (0.07, marimba(88, 0.3) * 0.8)), IR, 0.3, 0.1)),
    "typing": (0.3, lambda: lay(0.1, (0, click(1900, 0.02)), (0.004, thump(500, 240, 0.03, 0.007) * 0.5))),
    "needle": (0.6, lambda: lay(0.7, (0, thump(130, 60, 0.2, 0.05)), (0, click(1500) * 0.8), (0.03, band(noise(0.65) * (rng.random(int(0.65 * SR)) > 0.985), 800, 7000) * fall(0.65, 0.3) * 3))),
    "scratch": (0.55, scratch),
    "lens": (0.6, lambda: wet(lay(0.16, (0, click(2700) * 1.1), (0.006, metal(0.14, 1650, 0.022) * 0.3), (0.034, thump(420, 210, 0.05, 0.012) * 0.6)), IR, 0.3, 0.1)),
    "click": (0.5, lambda: lay(0.09, (0, click(3300, 0.012)), (0.042, click(2500, 0.012) * 0.6))),
    "yes": (0.45, lambda: lay(0.24, (0, click(3300, 0.012) * 0.7), (0.005, marimba(81, 0.22) * 0.8))),
    "bark": (0.6, lambda: wet(bark(), IR, 0.3, 0.1)),
    "gallop": (0.45, lambda: lay(0.22, (0, thump(300, 140, 0.06, 0.016)), (0.075, thump(260, 120, 0.06, 0.016) * 0.75), (0, band(noise(0.03), 700, 3500) * fall(0.03, 0.006) * 0.4))),
    "twang": (0.6, lambda: string(45, 0.6, 0.2, 0.8, 7000) * (1 + 0.4 * np.sin(2 * np.pi * 9 * secs(0.6))) * 0.8),
    "rustle": (0.36, lambda: band(noise(0.5), 700, 5200, 1) * np.abs(np.interp(secs(0.5), np.linspace(0, 0.5, 15), rng.uniform(0.1, 1, 15))) * shape(0.5, 0.08, 0.2)),
    "ball": (0.45, lambda: marimba(76, 0.24) * 0.9 + pop(0.24, 500, 760) * 0.3),
    "honk": (0.42, lambda: band(pulse(glide([(0, 128), (0.1, 98)], 0.13), 0.13, 0.35), 120, 1500, 1) * shape(0.13, 0.004, 0.05)),
    "squeak": (0.4, lambda: sine(glide([(0, 620), (0.13, 1150)], 0.15) * (1 + 0.03 * np.sin(2 * np.pi * 70 * secs(0.15))), 0.15) * shape(0.15, 0.012, 0.05)),
    "clank": (0.6, lambda: wet(lay(0.5, (0, metal(0.45, 520, 0.12)), (0, click(2200))), IR, 0.4, 0.2)),
    "switch": (0.75, hush),
    "paper": (0.42, lambda: lay(0.09, (0, band(noise(0.05), 1600, 9000) * fall(0.05, 0.009)), (0.002, thump(260, 130, 0.05, 0.012) * 0.6))),
    "slide": (0.4, lambda: band(noise(0.55), 900, 6500, 1) * np.interp(secs(0.55), [0, 0.1, 0.55], [0, 1, 0]) ** 1.3),
    "shred": (0.55, shred),
    "print": (0.4, printer),
    "kaching": (0.7, kaching),
    "horn": (0.5, horn),
    "scan": (0.34, lambda: (sine(1760, 0.09) + 0.25 * sine(5280, 0.09)) * shape(0.09, 0.003, 0.012)),
    "magnet": (0.65, lambda: lay(0.16, (0, click(2100) * 1.2), (0.002, thump(380, 170, 0.09, 0.02)), (0.028, click(2900) * 0.35))),
    "flip": (0.5, lambda: lay(0.3, (0, air(0.16, 700, 4200, 1.4, 0.7) * 0.8), (0.13, band(noise(0.03), 900, 7000) * fall(0.03, 0.006)), (0.13, thump(300, 150, 0.06, 0.015) * 0.6))),
    "good": (0.5, lambda: wet(lay(0.7, (0, bell(81, 0.5)), (0.08, bell(88, 0.6))), IR, 0.4, 0.1)),
    "bad": (0.45, lambda: band(pulse(110, 0.34) + pulse(116.5, 0.34), 130, 1900, 1) * shape(0.34, 0.004, 0.05)),
    "ooh": (0.45, lambda: crowd(True)),
    "aww": (0.45, lambda: crowd(False)),
    "zip1": (0.6, lambda: zipper(0.55, 34, 120)),
    "zip2": (0.65, lambda: zipper(0.5, 60, 210)),
    "stuck": (0.5, lambda: lay(0.4, *[(0.1 * i, lay(0.09, (0, click(1700)), (0.01, scratch()[: int(0.05 * SR)] * 0.4))) for i in range(4)])),
    "lower": (0.34, lambda: servo(False)),
    "lift": (0.34, lambda: servo(True)),
    "clamp": (0.65, lambda: wet(lay(0.3, (0, metal(0.25, 760, 0.05)), (0, thump(260, 110, 0.1, 0.025)), (0.03, click(1900))), IR, 0.3, 0.1)),
    "toys": (0.5, lambda: lay(0.5, *[(0.03 * i + 0.006 * (i % 3), (sine(glide([(0, 700 + 160 * (i % 4)), (0.07, 1000 + 210 * (i % 3))], 0.09), 0.09) * shape(0.09, 0.006, 0.04) * 0.5 + 0)) for i in range(9)], (0, thump(200, 90, 0.16, 0.04)))),
    "tada": (0.85, tada),
    "sparkle": (0.45, sparkle),
    "applause": (0.6, applause),
    "reward": (0.75, reward),
    "error": (0.5, lambda: lay(0.3, (0, marimba(57, 0.14)), (0.11, marimba(51, 0.19)))),
}
