"""One piece of music per slide. Same key, same tempo, same hook, so any of them can cut to any other."""

from dsp import *

# F, G, Am, Em. The pentatonic on A sits on all four, which is why every tuned effect does too.
ROOTS = [29, 31, 33, 28]
CHORDS = [(57, 60, 64, 67), (59, 62, 64, 69), (60, 64, 67, 71), (59, 62, 67, 71)]

# (sixteenth, note, length, vowels)
HOOK = [
    [(0, 69, 2.4, "ua"), (3, 72, 2.4, "ua"), (6, 74, 1.7, "oe"), (8, 76, 3.4, "uae"), (12, 79, 1.7, "ua"), (14, 76, 1.7, "ae")],
    [(0, 74, 3.2, "uao"), (4, 76, 1.4, "e"), (6, 74, 1.7, "ao"), (8, 72, 2.4, "ua"), (11, 69, 3.4, "uao")],
    [(0, 69, 2.4, "ua"), (3, 72, 2.4, "ua"), (6, 74, 1.7, "oe"), (8, 76, 2.4, "ua"), (11, 79, 2.4, "ua"), (14, 81, 2.0, "ai")],
    [(0, 79, 3.2, "iao"), (4, 76, 2.2, "ae"), (7, 74, 2.2, "oa"), (10, 72, 1.4, "u"), (12, 74, 3.0, "uao")],
]
BASS = [(0, 0, 1.6), (3, 0, 0.9), (4, 12, 0.8), (6, 12, 1.0), (8, 0, 1.4), (10, 7, 0.9), (11, 10, 0.8), (12, 12, 1.2), (14, 7, 0.9)]


def line(m, row, hit, bars=None, **kw):
    """'x..x' plays the hit on each x, a digit plays it at that many tenths."""
    for b in range(m.bars) if bars is None else bars:
        for i, c in enumerate(row):
            if c != ".":
                m.put("drums", hit(), b * 16 + i, (1.0 if c == "x" else int(c) / 10) * kw.get("gain", 1), kw.get("pan", 0), kw.get("send", 0))


def beat4(m, bars=None, gain=1.0, clap_gain=0.62, hats=True, open_hats=True):
    for b in range(m.bars) if bars is None else bars:
        for q in range(4):
            m.kick(b * 16 + q * 4, gain)
        for q in (4, 12):
            m.put("drums", clap(), b * 16 + q, clap_gain, 0.04, 0.3)
        for i in range(16):
            if hats and i % 4 != 2:
                m.put("drums", hat(), b * 16 + i, (0.16, 0.1)[i % 2], 0.22)
            if open_hats and i % 4 == 2:
                m.put("drums", hat(0.17, 0.06), b * 16 + i, 0.23, -0.16)


def groove(m, bars=None, bite=1.0, gain=0.8, riff=BASS):
    for b in range(m.bars) if bars is None else bars:
        root = ROOTS[b % 4]
        for at, up, long in riff:
            # Em takes its seventh where the others take a fifth's neighbour. Same shape, no wrong notes.
            m.put("bass", bass(root + up, long * STEP, bite), b * 16 + at, gain)


def chop(m, bars=None, gain=0.24, row="..x.x..x..x.x.xx"):
    """The guitar player who is only ever asked for one thing."""
    for b in range(m.bars) if bars is None else bars:
        for i, c in enumerate(row):
            if c == ".":
                continue
            for k, n in enumerate(CHORDS[b % 4]):
                x = band(string(n + 12, 0.075, 0.2, 0.22, 8000), 700, 7000, 1)
                m.put("keys", x, b * 16 + i + k * 0.035, gain * (1 if i % 4 else 0.8), 0.42, 0.12)


def chords(m, play, hits, bars=None, gain=0.2, up=0, pan=0.0, send=0.25, bus="keys"):
    for b in range(m.bars) if bars is None else bars:
        for at, long in hits:
            for k, n in enumerate(CHORDS[b % 4]):
                m.put(bus, play(n + up, long * STEP), b * 16 + at, gain, pan + (k - 1.5) * 0.12, send)


def sing(m, voice=talk, bars=None, gain=0.5, up=0, echo=0.24, pan=0.0):
    for b in range(m.bars) if bars is None else bars:
        last = None
        for at, n, long, word in HOOK[b % 4]:
            x = voice(n + up, long * STEP, word, last) if voice is talk else voice(n + up, long * STEP, last) if voice is whistle else voice(n + up, max(0.3, long * STEP))
            m.put("lead", x, b * 16 + at, gain, pan, 0.22, echo)
            last = n + up


def swell(m, bars, frm, to, top=0.4):
    """Air going up, from one sixteenth to another."""
    d = (to - frm) * STEP
    t = secs(d) / d
    x = svf(noise(d), 300 * (28**t), 2.2, "band") * t**2.2
    m.put("hits", stereo(x) * np.stack([np.cos(t * 9) * 0.3 + 0.8, np.sin(t * 9) * 0.3 + 0.8], 1), frm, top)


def title():
    m = Desk(4)
    m.put("hits", crash(), 0, 0.3, 0, 0.2)
    beat4(m)
    groove(m)
    chop(m)
    chords(m, brass, [(0, 1.6), (3, 1.1)], [0], 0.19, 0, -0.1, 0.35, "hits")
    chords(m, brass, [(6, 1.0), (11, 1.4)], [3], 0.15, 0, -0.1, 0.35, "hits")
    chords(m, strings, [(0, 15.6)], None, 0.12, 12)
    sing(m, bars=[2, 3], gain=0.4)
    sing(m, marimba, [0, 1], 0.34, 0, 0.2, 0.15)
    return m.mix({"lead": -1}, 0.55)


def intake():
    """Something small and round, marching off to eat."""
    m = Desk(4)
    for b in range(4):
        root = ROOTS[b]
        for q in range(4):
            m.kick(b * 16 + q * 4, 0.82, 0.6)
            m.put("bass", upright(root + 12 + (7 if q % 2 else 0), 0.26), b * 16 + q * 4, 0.95)
        for i in (2, 6, 10, 14):
            for k, n in enumerate(CHORDS[b]):
                m.put("keys", string(n + 12, 0.2, 0.5, 0.35, 3800), b * 16 + i, 0.2, (k - 1.5) * 0.3, 0.25)
    line(m, "....x.......x...", snap, gain=0.5, send=0.35, pan=-0.12)
    line(m, "x.5.x.5.x.5.x.55", shaker, gain=0.28, pan=0.3)
    line(m, "...6..4....6..5.", lambda: conga(62), gain=0.4, pan=-0.35, send=0.12)
    line(m, "......6.......7.", lambda: conga(57), gain=0.4, pan=-0.25, send=0.12)
    sing(m, marimba, None, 0.55, 0, 0.16)
    sing(m, whistle, [2, 3], 0.17, 12, 0.24, 0.2)
    return m.mix({"kick": -1.5, "keys": -1}, 0.32)


def damage():
    """Seven beats of climbing, one beat of nothing, then the floor."""
    m = Desk(4)
    for i in range(28):
        up = i / 27
        m.put("bass", bass(33 + (12 if i % 4 == 2 else 0), STEP * 0.8, 0.25 + 1.2 * up), i, 0.5 + 0.35 * up)
        if i >= 16 or i % 2 == 0:
            m.put("drums", snare(0.13, 185 + 70 * up), i, 0.1 + 0.42 * up**1.7, 0, 0.22)
        for k, n in enumerate((57, 60, 64, 69)):
            m.put("keys", clav(n + (12 if up > 0.5 else 0), STEP * 0.7), i, 0.05 + 0.09 * up, (k - 1.5) * 0.3, 0.2)
    for q in range(7):
        m.kick(q * 4, 0.75 + 0.03 * q)
    for i, n in enumerate((57, 60, 62, 64, 67, 69, 72)):
        m.put("keys", strings(n + 12, BEAT * 1.02, 0.02), i * 4, 0.1 + 0.03 * i, 0, 0.3)
    swell(m, 2, 4, 28, 0.42)
    chords(m, brass, [(28, 1.5)], [0], 0.24, 0, 0, 0.5, "hits")
    m.put("hits", timpani(33, 1.0), 28, 0.8, 0, 0.3)
    m.put("hits", crash(1.6), 28, 0.3, 0, 0.3)
    beat4(m, [2, 3])
    groove(m, [2, 3], 1.15)
    chop(m, [2, 3])
    chords(m, strings, [(0, 15.6)], [2, 3], 0.13, 12)
    chords(m, brass, [(0, 2.2), (6, 1.2), (11, 1.2)], [2, 3], 0.17, 0, -0.1, 0.35, "hits")
    return m.mix(None, 0.55)


def affair():
    """Tiptoe. Collar up. Upright bass that knows something."""
    m = Desk(4)
    walk = [33, 36, 38, 39, 40, 43, 40, 38, 33, 36, 38, 39, 40, 39, 38, 36]
    for i, n in enumerate(walk):
        m.put("bass", upright(n, 0.4), i * 4, 1.0)
        if i % 4 == 3:
            m.put("bass", upright(n, 0.13), i * 4 + 3, 0.5)
    line(m, "....x.......x...", snap, gain=0.85, send=0.5, pan=0.1)
    line(m, "x..5x..5x..5x..5", lambda: hat(0.07, 0.025), gain=0.2, pan=0.3)
    line(m, "x.......7.......", lambda: kick(0.3), gain=0.55)
    line(m, "..........4..6..", rim, gain=0.4, pan=-0.3, send=0.3)
    for b in range(4):
        for at, notes in ((6, (60, 64, 66)), (14, (59, 64, 67))):
            for k, n in enumerate(notes):
                m.put("keys", vibes(n + 12, 0.8), b * 16 + at, 0.24, (k - 1) * 0.35, 0.4, 0.12)
    tip = [(0, 69), (3, 72), (4, 71), (7, 69), (16, 69), (19, 72), (20, 74), (23, 76), (26, 74), (32, 69), (35, 72), (36, 71), (39, 69), (48, 76), (51, 74), (54, 72), (58, 69)]
    for at, n in tip:
        m.put("lead", string(n, 0.24, 0.45, 0.4, 4200), at, 0.5, -0.2, 0.35, 0.2)
        m.put("lead", talk(n - 12, 0.11, "ua"), at, 0.16, 0.25, 0.2)
    return m.mix({"kick": -4, "bass": 1.5, "keys": -1.5, "lead": -1}, 0.2)


def voice():
    """The hook, sung by somebody who only knows the hook."""
    m = Desk(4)
    m.put("hits", crash(), 0, 0.24, 0, 0.2)
    beat4(m)
    groove(m)
    chop(m, gain=0.2)
    chords(m, ep, [(0, 3), (6, 2), (10, 4)], None, 0.15, 0, -0.1)
    sing(m, gain=0.6)
    sing(m, bars=[2, 3], gain=0.24, up=-12, pan=-0.3)
    # Somebody leaned on the sampler.
    for i in range(6):
        m.put("lead", talk(76, STEP * 0.8, "ae"), 58 + i, 0.2 + i * 0.05, (-1) ** i * 0.4, 0.2)
    return m.mix({"lead": 1.5, "keys": -1}, 0.5)


def trust():
    """Two bars of saying yes a little faster, then nobody is reading the prompts any more."""
    m = Desk(4)
    riff = [(0, 45), (2, 57), (3, 60), (5, 57), (6, 62), (8, 45), (9, 57), (11, 63), (12, 62), (14, 60), (15, 57)]
    for b in range(4):
        for at, n in riff:
            m.put("keys", clav(n, STEP * 1.1), b * 16 + at, 0.3 + 0.05 * b, -0.18, 0.14)
        for at, up, long in [(0, 0, 1.3), (2, 0, 0.6), (3, 12, 0.8), (6, 10, 0.9), (8, 0, 1.3), (10, 0, 0.6), (11, 12, 0.8), (14, 7, 0.9), (15, 10, 0.7)]:
            m.put("bass", bass(33 + up, long * STEP, 0.5 + 0.25 * b), b * 16 + at, 0.8)
    beat4(m, [0, 1], 0.95, 0.4, True, False)
    beat4(m, [2, 3])
    line(m, "x.....x...x.....", cowbell, gain=0.16, pan=0.32, send=0.15)
    for i in range(16, 32):
        m.put("drums", snare(0.1, 210), i, 0.06 + 0.32 * ((i - 16) / 15) ** 2, 0, 0.2)
    swell(m, 2, 8, 32, 0.4)
    m.put("hits", crash(), 32, 0.32, 0, 0.2)
    for b, notes in ((2, (69, 72, 76)), (3, (67, 71, 74))):
        for k, n in enumerate(notes):
            m.put("keys", strings(n, BAR * 0.97), b * 16, 0.15, 0, 0.3)
            m.put("hits", brass(n - 12, STEP * 1.5), b * 16, 0.2, (k - 1) * 0.3, 0.35)
            m.put("hits", brass(n - 12, STEP * 1.2), b * 16 + 6, 0.16, (k - 1) * 0.3, 0.35)
    return m.mix({"keys": 0.5, "hits": -1}, 0.5)


def hours():
    """Half as fast and twice as tired. It wakes up at bar three, like you did."""
    m = Desk(4)
    line(m, "x...4...x...4...", lambda: rim(), gain=0.3, pan=0.35, send=0.25)
    line(m, "..x...x...x...x.", lambda: partials(1180, 0.06, [(1, 1, 0.012), (2.4, 0.3, 0.005)]), gain=0.24, pan=-0.35, send=0.25)
    for b in range(4):
        root = ROOTS[b] + 12
        m.kick(b * 16, 0.85, 0.3)
        m.kick(b * 16 + 10, 0.65, 0.3)
        m.put("drums", snare(0.24, 160), b * 16 + 8, 0.42, 0, 0.55)
        for at, up, long in ((0, 0, 5), (7, 7, 1.5), (10, 0, 4)):
            m.put("bass", band(bass(root - (12 if root > 40 else 0) + up, long * STEP, 0.12), hi=700, order=1), b * 16 + at, 0.95)
        for at, long, g in ((0, 9, 0.26), (10, 5.5, 0.18)):
            for k, n in enumerate(CHORDS[b]):
                m.put("keys", ep(n, long * STEP, 0.35), b * 16 + at + k * 0.16, g, (k - 1.5) * 0.35, 0.5)
    line(m, "x.4.x.4.x.4.x.44", shaker, [2, 3], gain=0.24, pan=0.25)
    for at, n in ((4, 76), (11, 74), (20, 72), (27, 69), (32, 76), (36, 79), (40, 81), (46, 79), (52, 76), (56, 74), (59, 72)):
        m.put("lead", vibes(n, 1.1), at, 0.3, 0.2, 0.5, 0.3)
    chords(m, strings, [(0, 15.6)], [2, 3], 0.09, 12)
    crackle = np.zeros(m.n)
    crackle[rng.integers(0, m.n, 130)] = rng.uniform(-1, 1, 130)
    m.put("lead", band(crackle, 1500, 7000, 1), 0, 0.5)
    return m.mix({"kick": -2, "drums": -3.5, "lead": -2}, 0.35, -17.5)


def manners():
    """A choir and a chainsaw take turns. Then the ruling, and everybody claps."""
    m = Desk(4)
    for half in range(4):
        at = half * 8
        if half % 2 == 0:
            for k, n in enumerate((60, 64, 69, 72)):
                m.put("keys", choir(n, 7.6 * STEP), at, 0.36, (k - 1.5) * 0.3, 0.6)
            for i in range(8):
                m.put("lead", bell((81, 84, 88, 91, 88, 84, 81, 84)[i], 0.7), at + i, 0.13, 0.3 - i * 0.08, 0.5)
        else:
            for i in range(0, 8):
                m.put("bass", bass(33 + (0, 0, 12, 0, 3, 0, 1, 0)[i], STEP * 0.92, 1.1, 0.9), at + i, 0.62)
            m.kick(at, 1.0)
            m.kick(at + 3, 0.8)
            m.kick(at + 6, 0.9)
            m.put("drums", snare(), at + 4, 0.65, 0, 0.3)
            for n in (45, 52, 57):
                m.put("keys", drive(saw(hz(n), 3.6 * STEP), 5) * shape(3.6 * STEP, 0.003, 0.03), at, 0.09, 0.3, 0.1)
    m.put("hits", crash(), 32, 0.3, 0, 0.3)
    beat4(m, [2, 3], 1, 0.75, True, False)
    line(m, "..x...x...x...x.", lambda: band(hat(0.1, 0.03) + shaker(0.1), 5000), [2, 3], gain=0.28, pan=0.3)
    groove(m, [2, 3])
    for b in (2, 3):
        for at, long in ((0, 3), (4, 1.5), (7, 3), (12, 2)):
            for k, n in enumerate(CHORDS[b]):
                d = long * STEP
                t = secs(d)
                organ = sum(g * np.sin(2 * np.pi * hz(n) * r * t) for r, g in ((0.5, 0.6), (1, 1), (1.5, 0.5), (2, 0.7), (4, 0.3))) * shape(d, 0.004, 0.02)
                m.put("keys", drive(organ * (1 + 0.14 * np.sin(2 * np.pi * 6.6 * t)) * 0.5, 1.5), b * 16 + at, 0.13, (k - 1.5) * 0.3, 0.3)
                m.put("keys", piano(n + 12, d), b * 16 + at, 0.2, (k - 1.5) * 0.3, 0.2)
        for k, n in enumerate(CHORDS[b]):
            m.put("keys", choir(n, BAR * 0.9), b * 16, 0.2, (k - 1.5) * 0.3, 0.5)
    return m.mix({"lead": -4}, 0.45)


def exhibit():
    """Reading somebody's own words back to them. Stay out of the way."""
    m = Desk(4)
    for b in range(4):
        for q in (0, 8):
            m.kick(b * 16 + q, 0.8, 0.1)
            m.kick(b * 16 + q + 2.4, 0.5, 0.1)
        m.put("bass", band(bass((33, 33, 29, 28)[b], BAR * 0.96, 0.05), hi=420, order=1), b * 16, 0.85)
        for k, n in enumerate(((57, 60, 64, 71), (57, 60, 66, 71), (57, 60, 64, 65), (56, 59, 62, 68))[b]):
            t = secs(BAR * 0.95)
            m.put("keys", ep(n, BAR * 0.95, 0.3) * (0.72 + 0.28 * np.sin(2 * np.pi * t / (STEP * 2))), b * 16 + 1, 0.2, (k - 1.5) * 0.4, 0.6)
    line(m, "x.3.x.3.x.3.x.35", hat, gain=0.13, pan=0.25)
    line(m, "............x...", snap, gain=0.42, send=0.8, pan=-0.2)
    for at, n in ((6, 76), (22, 75), (38, 72), (54, 71)):
        m.put("lead", vibes(n, 1.3), at, 0.26, 0.25, 0.7, 0.4)
    return m.mix({"kick": -2, "drums": -8, "keys": -1, "lead": -5}, 0.2, -20.5)


def bill():
    """The most cheerful a person has ever been about an invoice."""
    m = Desk(4)
    for b in range(4):
        root = ROOTS[b] + 12
        root -= 12 if root > 42 else 0
        for q in range(4):
            m.kick(b * 16 + q * 4, 0.9)
        for at, up, long in ((0, 0, 2.2), (6, 7, 1.8), (12, 12, 2.4)):
            m.put("bass", bass(root + up, long * STEP, 0.6), b * 16 + at, 0.9)
        a, c, d, e = CHORDS[b]
        for at, notes in ((0, (a, a + 12)), (2, (c, d)), (3, (e,)), (5, (c, d)), (6, (a, a + 12)), (8, (c, d)), (10, (e, e + 12)), (11, (c, d)), (13, (a, a + 12)), (14, (d, e))):
            for n in notes:
                m.put("keys", piano(n + 12, STEP * 1.5, 0.9), b * 16 + at, 0.34, -0.15, 0.22)
    line(m, "....x.......x...", clap, gain=0.5, send=0.3)
    line(m, "x...x...x...x...", cowbell, gain=0.13, pan=0.3, send=0.1)
    line(m, "x..x..x...x.x...", lambda: partials(2450, 0.08, [(1, 1, 0.018), (2.1, 0.2, 0.008)]), gain=0.24, pan=-0.4, send=0.3)
    line(m, "x.5.x.5.x.5.x.5.", shaker, gain=0.26, pan=0.4)
    line(m, "..5...x...5....x", lambda: conga(64, slap=0.6), gain=0.42, pan=-0.3, send=0.15)
    line(m, ".......7.......7", lambda: conga(57), gain=0.45, pan=-0.2, send=0.15)
    chords(m, brass, [(10, 1), (12, 1), (14, 1.6)], [1, 3], 0.16, 0, 0.1, 0.35, "hits")
    sing(m, whistle, [0, 1, 2, 3], 0.22, 12, 0.2, 0.15)
    return m.mix({"keys": 0.5, "lead": -2.5}, 0.4)


def report():
    """Envelope, please."""
    m = Desk(4)
    for i in range(32):
        n = (57, 64, 60, 64, 57, 65, 60, 65, 57, 66, 60, 66, 57, 65, 60, 65)[i % 16]
        m.put("keys", string(n, 0.13, 0.5, 0.3, 3600), i, 0.34 + 0.01 * i, (-1) ** i * 0.3, 0.3)
        m.put("drums", hat(), i, 0.05 + 0.004 * i, 0.2)
        if i % 4 == 0:
            m.put("bass", timpani((33, 33, 36, 33, 38, 33, 39, 40)[i // 4], 0.5), i, 0.6 + 0.02 * i, 0, 0.3)
            m.kick(i, 0.5, 0.2)
    for k, n in enumerate((57, 60, 64)):
        t = secs(BAR * 1.96)
        trem = strings(n + 12, BAR * 1.96, 0.8) * (0.6 + 0.4 * np.sin(2 * np.pi * t / (STEP / 2)))[:, None] * (0.3 + 0.7 * t / t[-1])[:, None]
        m.put("keys", trem, 0, 0.17, 0, 0.4)
    swell(m, 2, 14, 32, 0.32)
    m.put("hits", crash(), 32, 0.3, 0, 0.3)
    beat4(m, [2, 3])
    groove(m, [2, 3])
    chop(m, [2, 3])
    chords(m, brass, [(0, 2.4), (6, 1.2), (8, 1.2), (12, 2.4)], [2, 3], 0.18, 0, 0, 0.4, "hits")
    return m.mix({"bass": -1}, 0.45)


def reveal():
    """A drum roll with somewhere to be. The last sample of it is where the drop starts."""
    m = Desk(3)
    n = 48
    for i in np.arange(0, n, 0.5):
        up = i / n
        if i == int(i) or up > 0.5:
            m.put("drums", snare(0.09, 200 + 60 * up), float(i), 0.09 + 0.36 * up**2, 0, 0.22)
    for q in range(12):
        m.put("bass", timpani(33 if q % 2 == 0 else 28, 0.45), q * 4, 0.45 + 0.03 * q, 0, 0.3)
        if q >= 8:
            m.put("bass", timpani(33, 0.3), q * 4 + 2, 0.7, 0, 0.3)
        m.kick(q * 4, 0.4 + 0.03 * q, 0.4)
    d = BAR * 3 * 0.985
    t = secs(d)
    up = t / t[-1]
    for note in (52, 57, 59, 64, 68):
        m.put("keys", strings(note + 12, d, 0.3, 7000) * ((0.55 + 0.45 * np.sin(2 * np.pi * t / (STEP / 2))) * (0.2 + 0.8 * up**1.4))[:, None], 0, 0.16, 0, 0.3)
    f = hz(45) * 4**up
    m.put("lead", svf(saw(f, d) + saw(f * 1.006, d), 300 + 5200 * up**2, 1.4) * up**2.2 * shape(d, 0.01, 0.01), 0, 0.3, 0, 0.3)
    swell(m, 3, 16, 48, 0.5)
    return m.mix({"kick": -3, "bass": -2}, 0.25, -17)


def finale():
    """Everybody."""
    m = Desk(8)
    m.put("hits", crash(), 0, 0.42, 0, 0.3)
    m.put("hits", crash(), 64, 0.3, 0, 0.3)
    m.put("hits", timpani(33, 1.0), 0, 0.7, 0, 0.3)
    beat4(m, None, 1.0, 0.72)
    line(m, "5.3.5.3.5.3.5.35", shaker, gain=0.36, pan=0.35)
    line(m, "...5..x....5..x.", lambda: conga(62, slap=0.5), gain=0.3, pan=-0.35, send=0.1)
    groove(m, None, 1.15, 0.85)
    chop(m, None, 0.24)
    chords(m, strings, [(0, 15.7)], None, 0.15, 12)
    chords(m, piano, [(0, 2.4), (3, 2.4), (6, 1.8), (10, 1.8), (12, 2.4)], [4, 5, 6, 7], 0.24, 12, 0.1, 0.2)
    chords(m, brass, [(0, 2.4), (3, 1.2)], [0, 4], 0.2, 0, -0.1, 0.4, "hits")
    chords(m, brass, [(6, 1.1), (8, 1.1), (11, 1.4), (14, 1.4)], [3, 7], 0.18, 0, -0.1, 0.4, "hits")
    sing(m, gain=0.56)
    sing(m, bars=[4, 5, 6, 7], gain=0.26, up=-12, pan=-0.3)
    sing(m, bell, [4, 5, 6, 7], 0.12, 12, 0.2, 0.3)
    # Strings answer in the gaps the hook leaves.
    for b, run in ((1, (81, 84, 86, 88)), (3, (88, 86, 84, 81)), (5, (81, 84, 86, 88)), (7, (84, 86, 88, 93))):
        for i, n in enumerate(run):
            m.put("keys", strings(n, STEP * 1.1, 0.006, 8000), b * 16 + 12 + i, 0.2, 0, 0.3)
    for i in range(8):
        m.put("drums", snare(0.1, 200), 120 + i, 0.15 + 0.06 * i, 0, 0.2)
    return m.mix({"lead": 0.5}, 0.58, -14.5)


SECTIONS = {f.__name__: f for f in (title, intake, damage, affair, voice, trust, hours, manners, exhibit, bill, report, reveal, finale)}
