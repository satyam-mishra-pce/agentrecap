# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy", "scipy", "numba"]
# ///
"""Makes everything in public/sound and the map the page reads it by.

    uv run apps/web/sound/render.py            all of it
    uv run apps/web/sound/render.py finale     one section
    uv run apps/web/sound/render.py sfx        the effects

Needs ffmpeg. WAVs for listening go to sound/out, which git ignores.

Each file starts with a single click, because every browser's MP3 decoder adds its own few
milliseconds of silence. The page finds the click and counts from there.
"""

import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from dsp import BAR, BPM, SR  # noqa: E402

OUT = HERE / "out"
PUBLIC = HERE.parent / "public" / "sound"
MAP = HERE.parent / "lib" / "sound-map.json"
CLICK = 0.05
LEAD = 0.2
# Enough of the loop's beginning after its end for the decoder to smear without anybody hearing it.
PAST = 0.12


def save(name, x, rate):
    OUT.mkdir(exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    head = np.zeros((int(LEAD * SR), 2))
    head[int(CLICK * SR)] = 0.9
    pcm = (np.clip(np.concatenate([head, x]), -1, 1) * 32767).astype("<i2")
    path = OUT / f"{name}.wav"
    with wave.open(str(path), "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes(pcm.tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-c:a", "libmp3lame", "-b:a", rate, "-map_metadata", "-1", PUBLIC / f"{name}.mp3"], check=True)


def main(wanted):
    # The two halves are imported late, so one can be worked on while the other is broken.
    book = json.loads(MAP.read_text()) if MAP.exists() else {}
    book |= {"bpm": BPM, "click": CLICK, "lead": LEAD}
    if not wanted or wanted - {"sfx"}:
        import dsp
        from music import SECTIONS

        book.setdefault("bars", {})
        for name, make in SECTIONS.items():
            if wanted and name not in wanted:
                continue
            dsp.rng = np.random.default_rng(sum(map(ord, name)))
            loop = make()
            book["bars"][name] = round(len(loop) / SR / BAR)
            save(name, np.concatenate([loop, loop[: int(PAST * SR)]]), "128k")
            print(f"{name:10} {len(loop) / SR:6.2f}s")
    if not wanted or "sfx" in wanted:
        from dsp import soften, stereo
        from sfx import SOUNDS

        parts, at, book["sfx"] = [], 0.0, {}
        for name, (level, make) in SOUNDS.items():
            x = stereo(make())
            x = soften(x / np.abs(x).max() * level)
            book["sfx"][name] = [round(at, 4), round(len(x) / SR, 4)]
            gap = np.zeros((int(0.08 * SR), 2))
            parts += [x, gap]
            at += (len(x) + len(gap)) / SR
        save("sfx", np.concatenate(parts), "112k")
        print(f"{'sfx':10} {at:6.2f}s, {len(SOUNDS)} sounds")
    MAP.write_text(json.dumps(book, indent=1) + "\n")


if __name__ == "__main__":
    main(set(sys.argv[1:]))
