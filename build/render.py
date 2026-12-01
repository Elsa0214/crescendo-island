"""Turns a piece (tempo, 4 chords, an 8-bar melody) into a lo-fi audio loop.

No soundfont needed (the proposal's fallback for the fluidsynth risk): the
piano, bass and drums are made with numpy. A piece looks like this:

    {"tempo": 74,
     "chords": ["Fmaj7", "Em7", "Dm7", "Cmaj7"],          # one per bar, repeated
     "melody": [["E5", 1], ["G5", 0.5], ["R", 0.5], ...]}  # note + beats; R = rest

The loop is 8 bars of 4 beats. Sounds that ring past the end wrap around to
the start, so the loop plays seamlessly.
"""

import wave

import numpy as np

RATE = 22050                      # samples per second (enough for lo-fi, small files)
NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
QUALITIES = {"maj7": [0, 4, 7, 11], "m7": [0, 3, 7, 10], "7": [0, 4, 7, 10],
             "maj9": [0, 4, 7, 11, 14], "m9": [0, 3, 7, 10, 14], "add9": [0, 4, 7, 14],
             "6": [0, 4, 7, 9], "m6": [0, 3, 7, 9], "sus2": [0, 2, 7], "sus4": [0, 5, 7],
             "m": [0, 3, 7], "": [0, 4, 7]}
BARS, BEATS = 8, 4


def midi(note):
    """'A4' -> 69 (MIDI number). Accepts sharps/flats: 'F#4', 'Bb3'."""
    name, octave = note[:-1], int(note[-1])
    return 12 * (octave + 1) + NAMES[name[0].upper()] + name.count("#") - name.count("b")


def chord_notes(name, octave=3):
    """'Am7' -> MIDI notes of A minor 7 starting in the given octave."""
    root = name[0].upper()
    rest = name[1:]
    if rest[:1] in ("#", "b"):
        root, rest = root + rest[0], rest[1:]
    if rest not in QUALITIES:
        raise ValueError(f"unknown chord {name!r}")
    base = midi(f"{root}{octave}")
    return [base + i for i in QUALITIES[rest]]


def freq(m):
    return 440.0 * 2 ** ((m - 69) / 12)


_cache = {}


def piano(m, dur, vel=1.0):
    """A soft electric-piano-like note (base tone + quieter overtones that fade)."""
    key = (m, round(dur, 2))
    if key not in _cache:
        n = int(RATE * (dur + 0.6))              # +0.6 s of ring after the note ends
        t = np.arange(n) / RATE
        f = freq(m)
        w = (np.sin(2 * np.pi * f * t) * np.exp(-t * 1.6)
             + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 3.5)
             + 0.12 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 6.0))
        attack = np.minimum(1, t / 0.008)
        release = np.clip((dur + 0.6 - t) / 0.6, 0, 1)          # fade out at the end
        _cache[key] = (w * attack * release).astype(np.float32)
    return _cache[key] * vel


def add(buf, sound, start):
    """Mix `sound` into `buf` at sample `start`, wrapping around the loop end."""
    n = len(buf)
    start %= n
    end = start + len(sound)
    if end <= n:
        buf[start:end] += sound
    else:
        first = n - start
        buf[start:] += sound[:first]
        rest = sound[first:]
        while len(rest):                      # very long sounds can wrap more than once
            k = min(len(rest), n)
            buf[:k] += rest[:k]
            rest = rest[k:]


def kick():
    t = np.arange(int(RATE * 0.35)) / RATE
    f = 120 * np.exp(-t * 18) + 45                      # pitch drops: "boom"
    return (np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 9)).astype(np.float32)


def snare(rng):
    t = np.arange(int(RATE * 0.25)) / RATE
    noise = rng.uniform(-1, 1, len(t))
    noise = np.convolve(noise, np.ones(4) / 4, "same")  # soften the noise a bit
    return ((0.6 * noise + 0.3 * np.sin(2 * np.pi * 190 * t)) * np.exp(-t * 18)).astype(np.float32)


def hat(rng):
    t = np.arange(int(RATE * 0.05)) / RATE
    noise = rng.uniform(-1, 1, len(t))
    noise = noise - np.convolve(noise, np.ones(3) / 3, "same")   # keep only the hiss
    return (noise * np.exp(-t * 90)).astype(np.float32)


def lowpass(x, amount):
    """Simple one-pole low-pass filter: 'amount' 0..1, higher = darker/warmer."""
    y = np.empty_like(x)
    acc = 0.0
    a = 1 - amount
    for i in range(len(x)):          # plain loop; ~0.5 s for a 25 s loop
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def ambience(kind, n, rng):
    """Background layer: rain, birds, waves, wind, a hum, or nothing."""
    if kind in ("waves", "wind"):
        # Soft noise that swells and fades like waves (every ~6 s) or gusts.
        noise = rng.normal(0, 1, n).astype(np.float32)
        width = 60 if kind == "waves" else 200                  # wider = deeper, rounder
        soft = np.convolve(noise, np.ones(width) / width, "same") * np.sqrt(width)
        t = np.arange(n) / RATE
        period = n / RATE / round(n / RATE / (6.0 if kind == "waves" else 9.0))   # whole swells per loop
        swell = (0.5 - 0.5 * np.cos(2 * np.pi * t / period)) ** 2
        return (0.05 if kind == "waves" else 0.035) * soft * (0.15 + swell)
    if kind == "rain":
        noise = rng.normal(0, 1, n).astype(np.float32)
        return 0.05 * (noise - np.convolve(noise, np.ones(30) / 30, "same"))
    if kind == "birds":
        out = np.zeros(n, np.float32)
        for _ in range(int(n / RATE / 3)):                  # a chirp every ~3 s
            start = rng.integers(0, n)
            t = np.arange(int(RATE * 0.12)) / RATE
            f = 3000 + 1500 * np.sin(np.pi * t / 0.12)
            add(out, (0.05 * np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.sin(np.pi * t / 0.12)).astype(np.float32), start)
        return out
    if kind == "hum":
        t = np.arange(n) / RATE
        return (0.02 * np.sin(2 * np.pi * 55 * t) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.1 * t))).astype(np.float32)
    return np.zeros(n, np.float32)


def render(piece, ambient=None, seed=0):
    """Piece dict -> stereo int16 array (samples x 2) of one seamless loop."""
    rng = np.random.default_rng(seed)
    beat = 60.0 / piece["tempo"]
    n = int(RATE * beat * BEATS * BARS)
    chords_l = np.zeros(n, np.float32)
    melody_r = np.zeros(n, np.float32)
    bass = np.zeros(n, np.float32)
    drums = np.zeros(n, np.float32)
    s = lambda beats: int(beats * beat * RATE)            # beats -> samples

    # Chords: one per bar, strummed softly on beat 1 and again on "3-and".
    for bar in range(BARS):
        notes = chord_notes(piece["chords"][bar % len(piece["chords"])], octave=3)
        for j, m in enumerate(notes):
            add(chords_l, piano(m + 12, beat * 2.4, 0.22), s(bar * 4) + int(0.025 * j * RATE))
            add(chords_l, piano(m + 12, beat * 1.4, 0.13), s(bar * 4 + 2.5) + int(0.02 * j * RATE))
        root = notes[0] - 12                                   # bass: chord root, low
        add(bass, piano(root, beat * 1.8, 0.45), s(bar * 4))
        add(bass, piano(root, beat * 1.2, 0.30), s(bar * 4 + 2.5))

    # Melody: notes one after another; "R" is a rest.
    pos = 0.0
    for note, beats in piece["melody"]:
        if note != "R":
            add(melody_r, piano(midi(note), beat * beats * 0.95, 0.30), s(pos))
        pos += beats

    # Drums: a lazy lo-fi beat with a little swing on the hi-hats.
    k, hats = kick(), [hat(rng) for _ in range(4)]
    for bar in range(BARS):
        b0 = bar * 4
        add(drums, 0.55 * k, s(b0))
        add(drums, 0.45 * k, s(b0 + 2.5))
        add(drums, 0.30 * snare(rng), s(b0 + 1))
        add(drums, 0.30 * snare(rng), s(b0 + 3))
        for e in range(8):
            swing = 0.08 if e % 2 else 0.0
            add(drums, (0.10 if e % 2 else 0.14) * hats[e % 4], s(b0 + e * 0.5 + swing))

    # Vinyl crackle: tiny random clicks and a soft hiss.
    vinyl = rng.normal(0, 0.004, n).astype(np.float32)
    for i in rng.integers(0, n, int(n / RATE * 6)):
        vinyl[i] += rng.uniform(-0.15, 0.15)

    amb = ambience(ambient, n, rng)
    left = chords_l * 1.0 + melody_r * 0.7 + bass + drums + vinyl + amb
    right = chords_l * 0.7 + melody_r * 1.0 + bass + drums + vinyl + amb
    left, right = lowpass(left, 0.55), lowpass(right, 0.55)    # warm, "lo-fi" sound
    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-6)
    stereo = np.stack([left, right], axis=1) / peak * 0.8
    return (stereo * 32767).astype(np.int16)


def write_wav(path, stereo):
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(RATE)
        wf.writeframes(stereo.tobytes())
