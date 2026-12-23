"""The effects. Every one is a recording of the thing itself, and most have several takes so none repeats exactly."""

import numpy as np

from gather import recording

SR = 48000

# name: (level in dB, longest it may run, [(freesound id, which hit in the recording)])
# Which hit: a number counts the separate hits; None takes the recording from its first sound.
SOUNDS = {
    "whoosh": (-24, 0.6, [(802490, None), (496188, None), (855844, None)]),
    "swish": (-27, 0.45, [(393814, None), (352719, None), (422513, None), (393812, None)]),
    "slam": (-19, 0.9, [(136537, None), (571797, None), (402375, None)]),
    "thud": (-21, 0.5, [(653370, 0), (271241, 0), (342535, 0)]),
    "bang": (-17, 2.2, [(385011, None), (556452, None)]),
    "stamp": (-18, 0.6, [(362622, None), (683031, None)]),
    "chomp": (-20, 0.55, [(79241, None), (398756, None), (250106, None), (679879, None)]),
    "gulp": (-22, 0.9, [(614488, None), (534336, None)]),
    "pop": (-22, 0.35, [(573153, 0), (573152, 0), (785283, 0)]),
    "pour": (-24, 2.8, [(759542, None)]),
    "fall": (-26, 2.6, [(586529, None)]),
    "ignite": (-23, 1.7, [(237390, None), (237391, None)]),
    "fire": (-26, 6.0, [(434026, None)]),
    "shutter": (-21, 0.5, [(337231, 0), (579883, 0), (244968, 0)]),
    "message": (-25, 0.8, [(173562, 0), (83704, 0)]),
    "typing": (-24, 0.2, [(380137, 0), (160678, 0), (360602, 0)]),
    "carriage": (-23, 0.9, [(868291, None)]),
    "needle": (-23, 1.8, [(59287, None)]),
    "scratch": (-22, 0.7, [(527375, None), (527374, None)]),
    "latch": (-22, 0.4, [(457461, 0), (278205, 0), (481789, 0)]),
    "click": (-27, 0.2, [(639752, 0), (639752, 1), (687108, 0)]),
    "bark": (-21, 0.6, [(630648, 0), (372569, 0), (372569, 1), (118964, 0)]),
    "gallop": (-23, 2.0, [(461524, None)]),
    "twang": (-23, 0.9, [(708182, 0)]),
    "rustle": (-28, 0.9, [(106130, None), (551038, None)]),
    "ball": (-23, 0.3, [(269718, 0), (418556, 0)]),
    "honk": (-22, 0.6, [(564694, None), (564696, None), (468441, None), (700138, 0)]),
    "squeak": (-25, 0.5, [(483922, 0), (483921, 0), (468443, 0)]),
    "clank": (-24, 0.8, [(741357, None), (873858, None)]),
    "switch": (-19, 0.5, [(840874, 0), (764977, 0), (130152, 0)]),
    "paper": (-24, 0.4, [(682755, 0), (256307, 0), (140461, 0), (234221, 0)]),
    "slide": (-26, 0.6, [(487850, None), (459432, None)]),
    "shred": (-22, 1.5, [(707724, None)]),
    "print": (-24, 1.1, [(413838, None), (476011, None)]),
    "kaching": (-20, 1.8, [(209578, None)]),
    "horn": (-22, 0.7, [(436589, None), (719428, None)]),
    "flip": (-22, 0.35, [(84322, None), (554208, None)]),
    "good": (-25, 2.0, [(611113, None), (149268, None)]),
    "ooh": (-23, 1.8, [(870651, None)]),
    "aww": (-23, 1.8, [(752706, None)]),
    "zip": (-23, 0.9, [(555162, None), (51176, None)]),
    "stuck": (-23, 0.5, [(340578, None)]),
    "motor": (-28, 0.8, [(652729, None)]),
    "toys": (-23, 0.5, [(446731, None)]),
    "spring": (-24, 1.4, [(415502, None)]),
    "tada": (-20, 2.4, [(763947, None)]),
    "sparkle": (-27, 2.4, [(540295, None)]),
    "applause": (-24, 4.5, [(858309, None)]),
    "cork": (-18, 0.9, [(708201, None)]),
    "error": (-21, 0.7, [(629987, None)]),
}
LOOPS = {"fire", "gallop"}


def level(x, n=int(0.01 * SR)):
    from scipy.ndimage import uniform_filter1d

    return 20 * np.log10(np.sqrt(np.maximum(uniform_filter1d(x**2, n), 0)) + 1e-7)


def hits(x):
    """Where each separate hit peaks: loud, and clearly louder than the moment before it."""
    v, out, gap = level(x), [], int(0.13 * SR)
    top = v.max()
    i = 0
    while i < len(v):
        if v[i] > top - 13:
            peak = i + int(np.argmax(v[i : i + gap]))
            out.append(peak)
            i = peak + gap
            while i < len(v) and v[i] > v[peak] - 10:
                i += 1
        else:
            i += 1
    return out


def trim(x, which, longest):
    v = level(x)
    spots = hits(x)
    if which is None:
        begin = int(np.argmax(v > v.max() - 26))
        peak = spots[0]
    else:
        peak = spots[min(which, len(spots) - 1)]
        quiet = np.flatnonzero(v[max(0, peak - int(0.12 * SR)) : peak] < v[peak] - 24)
        begin = max(0, peak - int(0.12 * SR)) + (int(quiet[-1]) if len(quiet) else 0)
    begin = max(0, begin - int(0.003 * SR))
    end = min(len(x), begin + int(longest * SR))
    if which is not None:
        # Stop before the next hit in the same recording.
        after = [s for s in spots if s > peak]
        if after:
            end = min(end, after[0] - int(0.03 * SR))
    live = np.flatnonzero(v[begin:end] > v[peak] - 46)
    end = min(end, begin + int(live[-1]) + int(0.02 * SR))
    y = x[begin:end].copy()
    n = min(len(y) // 3, int((0.03 if longest < 0.7 else 0.25) * SR))
    y[-n:] *= np.cos(np.linspace(0, np.pi / 2, n))
    m = min(48, len(y))
    y[:m] *= np.linspace(0, 1, m)
    return y


def around(x):
    """The end of the recording fades into its beginning, so it can run for as long as it has to."""
    n = int(0.25 * SR)
    t = np.linspace(0, np.pi / 2, n)
    y = x[:-n].copy()
    y[:n] = y[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return y


def takes(name):
    want, longest, picks = SOUNDS[name]
    for number, which in picks:
        x = recording(number)
        if name in LOOPS:
            begin = int(np.argmax(level(x) > level(x).max() - 20))
            y = around(x[begin : begin + int(longest * SR)])
        else:
            y = trim(x, which, longest)
        # Matched by the loudest twentieth of a second: that is what the ear goes by with something this short.
        y = y * 10 ** ((want + 10 - level(y, int(0.05 * SR)).max()) / 20)
        peak = np.abs(y).max()
        yield y if peak < 0.9 else y / peak * 0.9
