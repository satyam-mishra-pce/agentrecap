import type { SlideId } from "./mix";
import map from "./sound-map.json";

export type Sfx = keyof typeof map.sfx;
export type Section = keyof typeof map.bars;

/** `waiting`: the browser wants a tap first. `off`: the visitor does not want any. */
export type SoundStatus = "on" | "off" | "waiting";

export const BEAT = 60 / map.bpm;
const HALF_BAR = BEAT * 2;
const EIGHTH = BEAT / 2;
const SIXTEENTH = BEAT / 4;

/** The quickest the lids may shut, and how long before a bar line the show starts to shut them. */
const LIDS = 0.26;
const CALL = 0.36;
/** Closer to the beat than this and nobody can see a sound has been moved onto it. */
const NEAR = 0.028;
/** These have a pitch, so they are part of the tune: always on a sixteenth, and one to a sixteenth. */
const TUNED = new Set<Sfx>(["wood", "drop", "ball", "honk", "scan", "yes", "squeak", "message", "typing", "paper", "gallop", "tick", "click"]);
/** More than this many starting on one sixteenth is a pile, not a sound. */
const CROWD = 2;
const MUSIC = 0.45;
const EFFECTS = 0.32;
const OPEN = 20_000;
const KEY = "ar_sound";
const FOLDER = "/sound/";

export interface How {
  gain?: number;
  /** Semitones up from where it was recorded. */
  semi?: number;
  pan?: number;
  /** Seconds from now. */
  in?: number;
  /** 0 to 1: how far the music steps back for it. */
  duck?: number;
}

/** Steps of A minor pentatonic, in semitones. It fits every chord in the score. */
export function scale(step: number): number {
  const notes = [0, 3, 5, 7, 10];
  return notes[((step % 5) + 5) % 5]! + 12 * Math.floor(step / 5);
}

/** How long to hold a scene so that the one after it opens on the beat. Never much shorter than asked for, never a bar longer. */
export function holdFor(seconds: number): number {
  return Math.ceil((seconds + CALL - 0.2) / HALF_BAR) * HALF_BAR - CALL;
}

/** Seconds until the next eighth note that leaves the lids time to shut. `played` is how far into the music we are. */
export function cutIn(played: number): number {
  return Math.ceil((played + LIDS) / EIGHTH - 1e-6) * EIGHTH - played;
}

/** Moves a sound onto the nearest sixteenth if it is all but there already. */
export function snap(played: number, always = false): number {
  const grid = Math.round(played / SIXTEENTH) * SIXTEENTH;
  return always || Math.abs(grid - played) <= NEAR ? grid : played;
}

interface Clip {
  buffer: AudioBuffer;
  /** Where the sound starts, once the decoder's own silence is counted. */
  lead: number;
}

interface Deck {
  section: Section;
  /** Audio time at which its first bar line was, or would have been. */
  from: number;
  lead: number;
  length: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export interface Held {
  level: (gain: number) => void;
  stop: () => void;
}

class Sound {
  private ctx: AudioContext | null = null;
  private music!: GainNode;
  private tone!: BiquadFilterNode;
  private duck!: GainNode;
  private effects!: GainNode;
  private out!: GainNode;
  private brake!: BiquadFilterNode;

  private deck: Deck | null = null;
  /** What should be playing, and since when by the page's clock. The files may still be on their way. */
  private want: { section: Section; born: number; done: boolean } | null = null;
  private bytes = new Map<Section | "sfx", Promise<ArrayBuffer>>();
  private clips = new Map<Section | "sfx", Promise<Clip | null>>();
  private sprite: Clip | null = null;
  private lastHit = new Map<Sfx, number>();
  private voices = 0;
  private slot = { at: -1, tuned: false, hits: 0 };

  private muted: boolean | null = null;
  private showing = false;
  private frozen: { at: number } | null = null;
  private nap = 0;
  private asked = -1e9;
  private woke = -1e9;
  private listeners = new Set<() => void>();
  private wired = false;
  private shown: SoundStatus = "on";
  private settled = false;

  // --- What the page can see ------------------------------------------------

  subscribe = (tell: () => void) => {
    this.listeners.add(tell);
    return () => void this.listeners.delete(tell);
  };

  status = (): SoundStatus => this.shown;

  private tell() {
    // A context takes a moment to start even when it is allowed to, so do not ask for a tap too early.
    const next: SoundStatus = this.isMuted() ? "off" : this.showing && this.settled && this.ctx?.state !== "running" && !this.frozen && !document.hidden ? "waiting" : "on";
    if (next === this.shown) return;
    this.shown = next;
    for (const l of this.listeners) l();
  }

  private isMuted(): boolean {
    if (this.muted === null) {
      const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
      this.muted = Boolean(saver);
      try {
        const kept = window.localStorage.getItem(KEY);
        if (kept) this.muted = kept === "off";
      } catch {
        // Private mode. It will not be remembered.
      }
    }
    return this.muted;
  }

  /** The speaker button. Returns true if this press is what let the sound out. */
  toggle(): boolean {
    // The press itself may already have woken the context, a moment before the click arrived.
    const waking = !this.isMuted() && (this.shown === "waiting" || performance.now() - this.woke < 900);
    this.wake();
    if (waking) {
      this.woke = -1e9;
      return true;
    }
    this.muted = !this.isMuted();
    try {
      window.localStorage.setItem(KEY, this.muted ? "off" : "on");
    } catch {
      // Private mode.
    }
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03);
    if (!this.muted) {
      void this.load("sfx");
      this.wake();
      this.sync();
    }
    this.tell();
    return false;
  }

  // --- Getting going --------------------------------------------------------

  /** Fetches the effects before anyone needs them. Free if sound is off. */
  warm() {
    this.wire();
    if (!this.isMuted()) void this.load("sfx");
  }

  private wire() {
    if (this.wired) return;
    this.wired = true;
    for (const e of ["pointerdown", "pointerup", "keydown", "click"]) window.addEventListener(e, () => this.wake(true), { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (!this.frozen) void this.ctx.resume();
    });
  }

  private build() {
    if (this.ctx || typeof AudioContext === "undefined") return;
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    const limit = new DynamicsCompressorNode(ctx, { threshold: -7, knee: 4, ratio: 14, attack: 0.002, release: 0.14 });
    this.brake = new BiquadFilterNode(ctx, { type: "lowpass", frequency: OPEN, Q: 0.4 });
    this.out = new GainNode(ctx, { gain: this.isMuted() ? 0 : 1 });
    this.effects = new GainNode(ctx, { gain: EFFECTS });
    this.duck = new GainNode(ctx);
    this.tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: OPEN, Q: 0.6 });
    this.music = new GainNode(ctx, { gain: MUSIC });
    this.music.connect(this.tone).connect(this.duck).connect(this.out);
    this.effects.connect(this.out);
    this.out.connect(this.brake).connect(limit).connect(ctx.destination);
    ctx.addEventListener("statechange", () => {
      if (ctx.state === "running") this.sync();
      this.tell();
    });
  }

  /** Called from every tap and key. Only a real one can start sound that the browser is holding back. */
  private wake(gesture = false) {
    // Away from the show, sfx() does its own waking, and only when there is something to play.
    if (this.isMuted() || this.frozen || !this.showing) return;
    this.build();
    if (!this.ctx || this.ctx.state === "running") return;
    if (gesture) {
      this.asked = performance.now();
      if (this.shown === "waiting") this.woke = this.asked;
    }
    void this.ctx.resume().catch(() => {});
  }

  /** Running, or about to be: a tap has just asked for it. */
  private live(): AudioContext | null {
    if (!this.ctx || this.isMuted() || this.frozen) return null;
    return this.ctx.state === "running" || performance.now() - this.asked < 400 ? this.ctx : null;
  }

  private fetch(name: Section | "sfx") {
    let got = this.bytes.get(name);
    if (!got) {
      got = fetch(`${FOLDER}${name}.mp3`).then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))));
      got.catch(() => this.bytes.delete(name));
      this.bytes.set(name, got);
    }
    return got;
  }

  private load(name: Section | "sfx"): Promise<Clip | null> {
    let clip = this.clips.get(name);
    if (!clip) {
      clip = this.fetch(name)
        // Decoding needs no permission, playing does. The copy is because decoding empties what it is given.
        .then((bytes) => new OfflineAudioContext(2, 1, 48_000).decodeAudioData(bytes.slice(0)))
        .then((buffer) => {
          // Every decoder adds its own few milliseconds up front. The file opens with a click to measure them by.
          const wave = buffer.getChannelData(0).subarray(0, Math.round(0.15 * buffer.sampleRate));
          let peak = 0;
          for (let i = 1; i < wave.length; i++) if (Math.abs(wave[i]!) > Math.abs(wave[peak]!)) peak = i;
          const made = { buffer, lead: peak / buffer.sampleRate + map.lead - map.click };
          if (name === "sfx") this.sprite = made;
          return made;
        })
        .catch(() => {
          // No sound is a quieter show, not a broken one.
          this.clips.delete(name);
          return null;
        });
      this.clips.set(name, clip);
    }
    return clip;
  }

  // --- The show -------------------------------------------------------------

  /** A show is on. Returns what to call when it is over. */
  enter(sections: Section[]): () => void {
    this.wire();
    window.clearTimeout(this.nap);
    this.showing = true;
    this.settled = false;
    const settle = window.setTimeout(() => {
      this.settled = true;
      this.tell();
    }, 450);
    let here = true;
    if (!this.isMuted()) {
      this.build();
      void this.ctx?.resume().catch(() => {});
      void this.load("sfx");
      // One after another, in the order they will be needed.
      void (async () => {
        for (const s of sections) if (here) await this.fetch(s).catch(() => {});
      })();
    }
    this.tell();
    return () => {
      here = false;
      window.clearTimeout(settle);
      this.freeze(false);
      this.showing = false;
      this.want = null;
      this.leave(0.5);
      this.doze();
      for (const name of this.clips.keys()) if (name !== "sfx") this.clips.delete(name);
      this.tell();
    };
  }

  private leave(over: number, at = this.ctx?.currentTime ?? 0) {
    const { deck } = this;
    this.deck = null;
    if (!deck) return;
    deck.gain.gain.cancelScheduledValues(at);
    deck.gain.gain.setValueAtTime(1, at);
    deck.gain.gain.linearRampToValueAtTime(0, at + over);
    deck.source.stop(at + over + 0.02);
  }

  /** The music for the scene that is on now. `next` gets decoded ahead of time. */
  scene(section: Section | null, next: Section | null = null, wait = 0) {
    this.want = section ? { section, born: performance.now() / 1000 + wait, done: false } : null;
    for (const name of this.clips.keys()) if (name !== "sfx" && name !== section && name !== next) this.clips.delete(name);
    if (!section && this.ctx) this.leave(0.03, this.ctx.currentTime + wait);
    if (this.isMuted()) return;
    this.sync();
    if (next) void this.load(next);
  }

  /** Starts whatever should be playing, from wherever it should have got to by now. */
  private sync() {
    const { want } = this;
    if (!want || want.done || this.isMuted()) return;
    void this.load(want.section).then((clip) => {
      const ctx = this.live();
      if (!clip || !ctx || this.want !== want || want.done) return;
      want.done = true;
      this.spin(want.section, clip, ctx.currentTime + want.born - performance.now() / 1000);
    });
  }

  /** Puts a section on so that its first bar line falls at `from`, which may have been a while ago. */
  private spin(section: Section, clip: Clip, from: number, again = false) {
    const ctx = this.ctx!;
    const length = map.bars[section] * BEAT * 4;
    const when = Math.max(ctx.currentTime + 0.005, from);
    const late = when - from;
    this.leave(0.025, when);
    const source = new AudioBufferSourceNode(ctx, { buffer: clip.buffer, loop: true, loopStart: clip.lead, loopEnd: clip.lead + length });
    const gain = new GainNode(ctx, { gain: 1 });
    if (late > 0.03) {
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + 0.12);
    }
    source.connect(gain).connect(this.music);
    source.start(when, clip.lead + (late % length));
    this.deck = { section, from, lead: clip.lead, length, source, gain };
    // Picking up after a pause: whatever the scene had done to the music still stands.
    if (again) return;
    for (const [param, value] of [[this.tone.frequency, OPEN], [this.music.gain, MUSIC]] as const) {
      param.cancelScheduledValues(when);
      param.setValueAtTime(value, when);
    }
  }

  /** The lids are about to shut. Returns how long they should take, so the next scene opens on the beat. */
  cut(section: Section | null, next: Section | null): number {
    const ctx = this.live();
    if (!ctx) {
      this.scene(section, next, 0.34);
      return 340;
    }
    const wait = this.deck ? cutIn(ctx.currentTime - this.deck.from) : 0.34;
    this.sfx("whoosh", { gain: 0.8, semi: 12 * Math.log2(0.36 / wait) });
    this.sfx("slam", { gain: 0.85, in: wait, duck: 0.25 });
    this.scene(section, next, wait);
    return wait * 1000;
  }

  /** A drum roll that runs out exactly `seconds` from now, and what it was all for. */
  rollInto(seconds: number, section: Section) {
    const roll = map.bars.reveal * BEAT * 4;
    this.scene("reveal", section, seconds - roll);
    return () => this.scene(section, null, 0.1);
  }

  /** Shuts the music up to a murmur. `hz` of null opens it again. */
  muffle(hz: number | null, over = 0.3) {
    const ctx = this.live();
    if (!ctx) return;
    const f = this.tone.frequency;
    const now = ctx.currentTime;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    f.exponentialRampToValueAtTime(hz ?? OPEN, now + over);
  }

  /** Leaves the music on in the next room, and lets it go after a while if nobody comes back. */
  sink(after: number) {
    const ctx = this.live();
    if (!ctx) return;
    const at = ctx.currentTime + after;
    this.tone.frequency.setValueAtTime(OPEN, at);
    this.tone.frequency.exponentialRampToValueAtTime(520, at + 2.4);
    this.music.gain.setValueAtTime(MUSIC, at);
    this.music.gain.linearRampToValueAtTime(MUSIC * 0.62, at + 2.4);
    this.music.gain.setValueAtTime(MUSIC * 0.62, at + 60);
    this.music.gain.linearRampToValueAtTime(0, at + 68);
  }

  /** The beat comes back. Does nothing where there was none. */
  lift() {
    const ctx = this.live();
    const { deck } = this;
    if (!ctx || !deck || !this.showing) return;
    this.scene(deck.section, null, cutIn(ctx.currentTime - deck.from));
    this.sinkLater(BEAT * 32);
  }

  /** sink(), counted from the moment the current section starts. */
  sinkLater(after: number) {
    const { want } = this;
    if (!want) return;
    const poll = () => {
      if (this.want !== want) return;
      if (!want.done) return void window.setTimeout(poll, 120);
      this.sink(Math.max(0, want.born + after - performance.now() / 1000));
    };
    poll();
  }

  /** The record is stuck. Repeats the last `beats` until let go. */
  stick(beats: number | null) {
    const { deck, ctx } = this;
    if (!deck || !ctx) return;
    if (beats === null) {
      deck.source.loopStart = deck.lead;
      deck.source.loopEnd = deck.lead + deck.length;
      return;
    }
    const played = (ctx.currentTime - deck.from) % deck.length;
    const end = Math.max(beats * BEAT, Math.ceil((played + 0.012) / SIXTEENTH) * SIXTEENTH);
    deck.source.loopStart = deck.lead + end - beats * BEAT;
    deck.source.loopEnd = deck.lead + end;
  }

  /** Stops time along with the picture: the sound sinks and is held exactly there. */
  freeze(on: boolean) {
    const { ctx } = this;
    if (on === Boolean(this.frozen)) return;
    window.clearTimeout(this.nap);
    if (on) {
      this.frozen = { at: ctx?.currentTime ?? 0 };
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      this.brake.frequency.setValueAtTime(OPEN, now);
      this.brake.frequency.exponentialRampToValueAtTime(90, now + 0.16);
      this.nap = window.setTimeout(() => void ctx.suspend(), 190);
      return;
    }
    const { at } = this.frozen!;
    this.frozen = null;
    if (!ctx) return this.sync();
    void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    this.brake.frequency.cancelScheduledValues(now);
    this.brake.frequency.setValueAtTime(220, now);
    this.brake.frequency.exponentialRampToValueAtTime(OPEN, now + 0.2);
    // It ran on a little while it was sinking. The picture did not, so go back for it.
    const { deck } = this;
    const lost = now - at;
    if (deck && lost > 0.01) {
      const { section, from } = deck;
      if (this.want) this.want.born = performance.now() / 1000 - (at - from);
      void this.load(section).then((clip) => {
        if (clip && this.deck === deck && !this.frozen) this.spin(section, clip, from + lost + (ctx.currentTime - now), true);
      });
    } else this.sync();
  }

  // --- One-shots ------------------------------------------------------------

  /** Outside the show the context sleeps, and gets up for one sound at a time. */
  private stir() {
    if (this.isMuted()) return;
    this.build();
    this.asked = performance.now();
    void this.ctx?.resume().catch(() => {});
    this.doze();
  }

  private doze() {
    window.clearTimeout(this.nap);
    this.nap = window.setTimeout(() => {
      if (!this.showing) void this.ctx?.suspend();
    }, 4000);
  }

  sfx(name: Sfx, { gain = 1, semi = 0, pan = 0, in: wait = 0, duck = 0 }: How = {}) {
    if (!this.sprite || this.voices > 30) return;
    if (!this.showing) this.stir();
    const ctx = this.live();
    if (!ctx) return;
    let when = ctx.currentTime + Math.max(0, wait);
    const tuned = TUNED.has(name);
    if (this.deck) {
      const played = snap(when - this.deck.from, tuned);
      when = Math.max(ctx.currentTime, this.deck.from + played);
      const at = Math.round((this.deck.from + played) / SIXTEENTH);
      if (at !== this.slot.at) this.slot = { at, tuned: false, hits: 0 };
      if ((tuned && this.slot.tuned) || (!duck && this.slot.hits >= CROWD)) return;
      this.slot.tuned ||= tuned;
      this.slot.hits++;
    }
    // Two of the same at once is not twice as good, only louder.
    if (Math.abs(when - (this.lastHit.get(name) ?? -1)) < 0.016) return;
    this.lastHit.set(name, when);
    const { source, level } = this.voice(name, gain, pan);
    const [at, length] = map.sfx[name] as [number, number];
    source.playbackRate.value = 2 ** (semi / 12);
    source.start(when, this.sprite.lead + at, length);
    this.voices++;
    source.onended = () => {
      this.voices--;
      level.disconnect();
    };
    if (duck > 0) {
      const g = this.duck.gain;
      g.cancelScheduledValues(when);
      g.setValueAtTime(1, when);
      g.linearRampToValueAtTime(1 - duck, when + 0.015);
      g.setTargetAtTime(1, when + 0.09, 0.12);
    }
  }

  /** A sound that goes on until told otherwise, starting silent. */
  hold(name: Sfx): Held | null {
    const ctx = this.live();
    if (!ctx || !this.sprite) return null;
    const { source, level } = this.voice(name, 0, 0);
    const [at, length] = map.sfx[name] as [number, number];
    source.loop = true;
    source.loopStart = this.sprite.lead + at;
    source.loopEnd = source.loopStart + length;
    source.start(0, source.loopStart);
    return {
      level: (gain) => level.gain.setTargetAtTime(gain, ctx.currentTime, 0.05),
      stop: () => {
        level.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        source.stop(ctx.currentTime + 0.3);
        source.onended = () => level.disconnect();
      },
    };
  }

  private voice(name: Sfx, gain: number, pan: number) {
    const ctx = this.ctx!;
    const source = new AudioBufferSourceNode(ctx, { buffer: this.sprite!.buffer });
    const level = new GainNode(ctx, { gain });
    if (pan) source.connect(new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, pan)) })).connect(level);
    else source.connect(level);
    level.connect(this.effects);
    return { source, level };
  }
}

export const sound = new Sound();

/** Every slide has its own music. The finale has a drum roll first, if there is somebody to reveal. */
export function sectionFor(slide: SlideId, reveal = false): Section | null {
  return slide === "finale" && reveal ? null : slide;
}
