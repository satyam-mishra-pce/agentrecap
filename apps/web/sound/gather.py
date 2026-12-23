"""Where the recordings come from. They are fetched into raw/, which git ignores: the packs may be used but not passed on."""

import json
import subprocess
import urllib.request
import zipfile
from functools import cache
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
RAW = HERE / "raw"
SOURCES = json.loads((HERE / "sources.json").read_text())
SR = 48000
AGENT = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36"}
HANDS = {"clap": [860150, 463688, 384174], "snap": [674301, 332604, 860147], "roll": [165523]}


def fetch(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=600) as r:
            path.write_bytes(r.read())
    return path


@cache
def shelf():
    for name, pack in SOURCES["packs"].items():
        home = RAW / "packs" / name
        if not home.exists():
            with zipfile.ZipFile(fetch(pack["url"], RAW / "packs" / f"{name}.zip")) as z:
                z.extractall(home)
    return {p.stem: p for p in (RAW / "packs").rglob("*.wav") if "__MACOSX" not in p.parts}


def loop(name):
    return shelf()[name]


@cache
def recording(number):
    path = fetch(SOURCES["recordings"][str(number)]["url"], RAW / "freesound" / f"{number}.mp3")
    out = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(out, "<f4").astype(float)


def take(name):
    from foley import trim

    return [recording(n) if name == "roll" else trim(recording(n), 0, 0.3) for n in HANDS[name]]
