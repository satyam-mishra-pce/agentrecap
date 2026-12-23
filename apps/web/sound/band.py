"""The score, played by people. Every part is a studio recording; this file only decides who plays when.

The band was recorded at 120 BPM and the show runs at 125, so the whole mix is sped up like tape. Nothing is
time-stretched, tuned or quantised: whatever the players did is still there.
"""

import numpy as np
import pyloudnorm
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

from gather import loop, take

SR = 48000
BPM = 125
BAR = 60 / BPM * 4
TAPE = 120  # what the players heard in their headphones

DISCO = "FlorianGouello_CBE_Disco2_120_full_loop_09"
ROOM = "FlorianGouello_CBE_Magnetic2_120_loop_18_reverb"
STRAIGHT = "FlorianGouello_CBE_Disco1_125_full_loop_11"
HATS = "FlorianGouello_CBE_Disco1_125_hihat_kick_loop_05"
MID, NECK, GRETSCH = (f"FSG_{g}_Pedals_120-" for g in ("StratMid", "StratNeck", "Gretsch"))

# Each part: level in dB, pan, and what it plays in each pair of bars. None sits out.
# A drum loop four bars long is listed once and covers both.
D, B, G, K = -17.0, -17.5, -22.5, -25.0
SECTIONS = {
    "title": (-16, [(D, 0, [DISCO]), (B, 0, ["BassC_120E-03", "BassC_120E-02"]), (G, 0.6, [MID + "E", NECK + "E"]), (K, -0.6, ["OrganC_120E-02"] * 2)]),
    "intake": (-16.5, [(D, 0, ["DF_BeatA_120-01", "DF_BeatA_120-02"]), (B, 0, ["DF_RayMutron_120-E"] * 2), (G, 0.6, [MID + "E"] * 2), (K, -0.6, [None, "EPianoC_120E-01"])]),
    "damage": (-15.5, [(D, 0, ["DF_BeatB_120-02", "DF_BeatB_120-04"]), (B + 0.5, 0, ["BassC_120E-02", "BassC_120E-03"]), (G + 1, 0.6, ["GuitarC_120E-02", GRETSCH + "E"]), (K, -0.6, ["OrganC_120E-02", "OrganC_120E-04"])]),
    "affair": (-17, [(D - 1.5, 0, ["DF_BeatD_120-03", "DF_BeatD_120-01"]), (B, 0, ["DF_JaBass_120-A"] * 2), (G - 1, 0.6, ["DF_70sStrat_120-A"] * 2), (K + 2, -0.6, ["EPianoB_120A-01"] * 2)]),
    "voice": (-16, [(D, 0, [ROOM]), (B, 0, ["DF_PegBass_120-E"] * 2), (G, 0.6, [NECK + "E", "GuitarC_120E-02"]), (K, -0.6, ["OrganC_120E-02"] * 2)]),
    "trust": (-16, [(D, 0, ["DF_BeatC_120-03", "DF_BeatC_120-04"]), (B, 0, ["BassB_120A-01", "BassB_120A-03"]), (G, 0.6, ["DF_70sStrat_120-A", GRETSCH + "A"]), (K + 1, -0.6, ["ClavB_120A-02", "ClavB_120A-01"])]),
    "hours": (-18, [(D - 4, 0, ["DF_BeatD_120-01", "DF_BeatD_120-02"]), (B - 1, 0, ["DF_RayMutron_120-E"] * 2), (G, 0.6, ["DF_BPupTele_120-E"] * 2), (K + 3, -0.6, ["EPianoC_120E-02", "EPianoC_120E-04"])]),
    "manners": (-16.5, [(D - 1, 0, ["DF_BeatD_120-03", "DF_BeatD_120-04"]), (B, 0, ["DF_PegBass_120-E"] * 2), (G - 1, 0.6, [None, "GuitarC_120E-02"]), (K + 4, -0.15, ["OrganC_120E-02"] * 2)]),
    "exhibit": (-20, [(D - 5, 0, [HATS]), (B, 0, ["DF_PegBass_120-A", "DF_RayMutron_120-A"])]),
    "bill": (-16.5, [(D, 0, ["DF_BeatA_120-03", "DF_BeatA_120-04"]), (B, 0, ["DF_RayMutron_120-A"] * 2), (G, 0.6, ["DF_70sStrat_120-A"] * 2), (K + 2, -0.6, ["ClavB_120A-01", "ClavB_120A-02"])]),
    "report": (-16, [(D, 0, [STRAIGHT]), (B, 0, ["BassC_120E-03", "BassC_120E-04"]), (G, 0.6, [GRETSCH + "E", NECK + "E"]), (K, -0.6, ["OrganC_120E-04", "OrganC_120E-02"])]),
    "finale": (-14.5, [
        (D + 0.5, 0, [DISCO, STRAIGHT]),
        (B + 0.5, 0, ["BassC_120E-03", "BassC_120E-02"] * 2),
        (G + 0.5, 0.6, [MID + "E", NECK + "E"] * 2),
        (G - 3, -0.6, [None, None, GRETSCH + "E", GRETSCH + "E"]),
        (K + 1.5, -0.6, ["OrganC_120E-02", "OrganC_120E-02", "OrganC_120E-04", "OrganC_120E-02"]),
    ]),
}
# Who claps, and where. Four people, never quite together.
CLAPS = {"title": -27, "report": -28, "finale": -24}
SNAPS = {"exhibit": -23, "hours": -27}


def samples(bars):
    return round(bars * BAR * SR)


def fit(name):
    """A loop at show speed, in stereo. The ends are wrapped before resampling, so the join stays the player's own."""
    x, rate = sf.read(loop(name), always_2d=True)
    x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    tempo = BPM if "_125_" in name else TAPE
    bars = max(1, round(len(x) / rate / (240 / tempo)))
    n, want = round(bars * 240 / tempo * rate), samples(bars)
    x = np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]
    wrap = rate // 10
    wide = np.concatenate([x[-wrap:], x, x[:wrap]])
    # rate * tempo -> SR * BPM, in whole numbers
    up, down = SR * tempo, rate * BPM
    d = np.gcd(up, down)
    y = resample_poly(wide, up // d, down // d, axis=0)
    head = round(wrap * up / down)
    return y[head : head + want]


def loud(x):
    return pyloudnorm.Meter(SR).integrated_loudness(x)


def cut(x, hz, kind):
    pad = SR // 2
    y = sosfiltfilt(butter(2, hz, kind, fs=SR, output="sos"), np.concatenate([x[-pad:], x, x[:pad]]), axis=0)
    return y[pad:-pad]


def hold(x, ceiling=0.84):
    """A slow hand on the fader for the few peaks that need it, going round the loop so the seam cannot tell."""
    over = np.maximum(1, np.abs(x).max(1) / ceiling)
    if over.max() <= 1:
        return x
    n = int(0.004 * SR)
    ring = np.concatenate([over[-SR:], over, over[: SR // 2]])
    from scipy.ndimage import maximum_filter1d, uniform_filter1d

    g = uniform_filter1d(maximum_filter1d(ring, 2 * n + 1), 2 * n + 1)
    return x / g[SR:-SR // 2][:, None]


def hands(mix, bars, name, level, crowd, rng):
    """Real claps or snaps on two and four, from a few people standing in different places."""
    takes = take(name)
    for beat in range(1, bars * 4, 2):
        for who in range(crowd):
            x = takes[rng.integers(len(takes))]
            at = beat * BAR / 4 + rng.normal(0.004, 0.006) + who * 0.004
            g = 10 ** ((level + rng.normal(0, 1.2)) / 20) / (np.sqrt((x**2).mean()) + 1e-9) / np.sqrt(crowd)
            pan = (who / max(1, crowd - 1) - 0.5) * 1.1 if crowd > 1 else 0.15
            y = x[:, None] * [np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)] * g
            i = (round(at * SR) + np.arange(len(y))) % len(mix)
            np.add.at(mix, i, y)


def play(name):
    target, parts = SECTIONS[name]
    bars = max(2 * len(p) if len(fit(p[0] or p[-1])) < samples(4) else 4 * len(p) for _, _, p in parts)
    mix = np.zeros((samples(bars), 2))
    for i, (level, pan, plays) in enumerate(parts):
        x = np.concatenate([np.zeros((samples(2), 2)) if p is None else fit(p) for p in plays])
        assert len(x) == len(mix), (name, plays, len(x) / SR, len(mix) / SR)
        on = np.concatenate([fit(p) for p in plays if p])
        x = x * 10 ** ((level - loud(on)) / 20)
        if i == 1:
            low = cut(x.mean(1, keepdims=True), 160, "low")
            x = low + cut(x, 160, "high")
        elif i > 1:
            x = cut(x, 110, "high")
        mix += x * [np.cos((pan + 1) * np.pi / 4) * 2**0.5, np.sin((pan + 1) * np.pi / 4) * 2**0.5]
    rng = np.random.default_rng(7)
    if name in CLAPS:
        hands(mix, bars, "clap", CLAPS[name], 4, rng)
    if name in SNAPS:
        hands(mix, bars, "snap", SNAPS[name], 1, rng)
    return hold(mix * 10 ** ((target - loud(mix)) / 20))


def roll():
    """Three bars of a drummer leaning in."""
    x = take("roll")[0]
    n = samples(3)
    x = x[int(0.6 * SR) :][:n]
    t = np.linspace(0, 1, n)
    y = np.repeat((x * (0.12 + 0.88 * t**1.8))[:, None], 2, 1)
    y *= 10 ** ((-17 - loud(y)) / 20)
    y[: int(0.03 * SR)] *= np.linspace(0, 1, int(0.03 * SR))[:, None]
    return hold(y)


SCORE = {**{n: (lambda n=n: play(n)) for n in SECTIONS if n != "finale"}, "reveal": roll, "finale": lambda: play("finale")}
