"""Turns a piece into a lo-fi audio loop with numpy (no soundfont needed).

A piece looks like this (the LLM writes "melody" and "tempo"):

    {"tempo": 74,
     "chords": ["Fmaj7", "Em7", "Dm7", "Cmaj7"],          # one per bar, repeated
     "melody": [["E5", 1], ["G5", 0.5], ["R", 0.5], ...]}  # note + beats; R = rest

and `style` (from config.yaml) says how it should sound: which instruments,
how the chords are played, which groove, which bass line. That is what makes
the café sound like lo-fi hip hop and the beach like bossa nova.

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
DEFAULT_STYLE = {"lead": "rhodes", "chords": "rhodes", "comp": "lofi", "beat": "lofi",
                 "bass": "root", "swing": False, "octave": 0, "warmth": 0.55}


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


# ---------------- instruments ----------------
# Each one is a few sine waves (the base tone + overtones) with its own
# loudness curve. Different overtones and decay = a different instrument.
_cache = {}


def tone(m, dur, vel=1.0, kind="rhodes"):
    key = (m, round(dur, 2), kind)
    if key not in _cache:
        ring = {"pad": 1.2, "bell": 2.0, "grand": 1.0}.get(kind, 0.6)
        n = int(RATE * (dur + ring))
        t = np.arange(n) / RATE
        f = freq(m)
        s = lambda mult: np.sin(2 * np.pi * f * mult * t)
        if kind == "rhodes":       # soft electric piano with a gentle wobble
            w = (s(1) * np.exp(-t * 1.6) + 0.35 * s(2) * np.exp(-t * 3.5) + 0.12 * s(3) * np.exp(-t * 6))
            w *= 1 + 0.12 * np.sin(2 * np.pi * 4.5 * t)
            attack = 0.008
        elif kind == "grand":      # brighter, richer, rings longer
            w = (s(1) + 0.5 * s(2) * np.exp(-t * 1.5) + 0.25 * s(3) * np.exp(-t * 2.5)
                 + 0.12 * s(4) * np.exp(-t * 4) + 0.06 * s(5) * np.exp(-t * 6)) * np.exp(-t * 1.1)
            attack = 0.004
        elif kind == "pluck":      # nylon guitar: bright start, quick fade
            w = (s(1) + 0.6 * s(2) * np.exp(-t * 4) + 0.3 * s(3) * np.exp(-t * 7)) * np.exp(-t * 4.5)
            attack = 0.003
        elif kind == "marimba":    # wooden bar: base + a high "knock" overtone
            w = (s(1) * np.exp(-t * 5) + 0.35 * s(3.9) * np.exp(-t * 18) + 0.15 * s(9.2) * np.exp(-t * 30))
            attack = 0.002
        elif kind == "musicbox":   # tiny metal comb: hollow, high, sparkly
            w = (s(1) + 0.45 * s(3) * np.exp(-t * 3) + 0.2 * s(5.4) * np.exp(-t * 6)) * np.exp(-t * 2.6)
            attack = 0.002
        elif kind == "bell":       # bell: "out of tune" overtones that ring a long time
            w = (s(1) * np.exp(-t * 0.9) + 0.5 * s(2.76) * np.exp(-t * 1.8) + 0.25 * s(5.4) * np.exp(-t * 3)
                 + 0.12 * s(8.9) * np.exp(-t * 5))
            attack = 0.003
        elif kind == "pad":        # slow, soft, slightly detuned "choir" of sines
            w = sum(np.sin(2 * np.pi * f * d * t) for d in (1, 1.004, 0.996)) / 3
            w = w + 0.3 * s(2) + 0.12 * s(3)
            attack = 0.5
        else:
            raise ValueError(f"unknown instrument {kind!r}")
        env = np.minimum(1, t / attack) * np.clip((dur + ring - t) / ring, 0, 1)
        _cache[key] = (w * env).astype(np.float32)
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


# ---------------- drums ----------------
def kick():
    t = np.arange(int(RATE * 0.35)) / RATE
    f = 120 * np.exp(-t * 18) + 45                      # pitch drops: "boom"
    return (np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 9)).astype(np.float32)


def snare(rng, length=0.25, decay=18):
    t = np.arange(int(RATE * length)) / RATE
    noise = np.convolve(rng.uniform(-1, 1, len(t)), np.ones(4) / 4, "same")
    return ((0.6 * noise + 0.3 * np.sin(2 * np.pi * 190 * t)) * np.exp(-t * decay)).astype(np.float32)


def hat(rng, length=0.05, decay=90):
    t = np.arange(int(RATE * length)) / RATE
    noise = rng.uniform(-1, 1, len(t))
    noise = noise - np.convolve(noise, np.ones(3) / 3, "same")   # keep only the hiss
    return (noise * np.exp(-t * decay)).astype(np.float32)


def rim():
    t = np.arange(int(RATE * 0.04)) / RATE
    return (np.sin(2 * np.pi * 1700 * t) * np.exp(-t * 120)).astype(np.float32)


def lowpass(x, amount):
    """Simple one-pole low-pass filter: 'amount' 0..1, higher = darker/warmer."""
    if amount <= 0:
        return x
    y = np.empty_like(x)
    acc = 0.0
    a = 1 - amount
    for i in range(len(x)):          # plain loop; ~0.5 s for a 25 s loop
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def ambience(kind, n, rng):
    """Background layer: rain, birds, waves, wind (+ waves), vinyl only, or nothing."""
    t = np.arange(n) / RATE
    if kind in ("waves", "wind"):
        out = np.zeros(n, np.float32)
        for k, width, period, level in ([("waves", 60, 6.0, 0.06)] if kind == "waves"
                                        else [("wind", 260, 9.0, 0.05), ("waves", 60, 7.0, 0.035)]):
            noise = rng.normal(0, 1, n).astype(np.float32)
            soft = np.convolve(noise, np.ones(width) / width, "same") * np.sqrt(width)
            p = n / RATE / max(1, round(n / RATE / period))            # whole swells per loop
            swell = (0.5 - 0.5 * np.cos(2 * np.pi * t / p)) ** 2
            out += level * soft * (0.15 + swell)
        return out
    if kind == "rain":
        noise = rng.normal(0, 1, n).astype(np.float32)
        drops = np.zeros(n, np.float32)
        for i in rng.integers(0, n, int(n / RATE * 25)):              # single drops on the window
            drops[i] = rng.uniform(0.1, 0.3)
        return 0.06 * (noise - np.convolve(noise, np.ones(30) / 30, "same")) + np.convolve(drops, np.exp(-np.arange(80) / 12), "same")
    if kind == "birds":
        out = np.zeros(n, np.float32)
        for _ in range(int(n / RATE / 2.5)):                # a little bird song every ~2.5 s
            start = int(rng.integers(0, n))
            base = rng.uniform(2600, 4200)
            for j in range(int(rng.integers(2, 5))):        # 2-4 chirps in a row
                tt = np.arange(int(RATE * 0.09)) / RATE
                f = base + 900 * np.sin(np.pi * tt / 0.09) * (1 if j % 2 else -0.5)
                chirp = 0.06 * np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.sin(np.pi * tt / 0.09)
                add(out, chirp.astype(np.float32), start + j * int(RATE * 0.12))
        return out
    return np.zeros(n, np.float32)


# ---------------- the arrangement ----------------
def render(piece, ambient=None, seed=0, style=None):
    """Piece dict -> stereo int16 array (samples x 2) of one seamless loop."""
    st = dict(DEFAULT_STYLE, **(style or {}))
    rng = np.random.default_rng(seed)
    beat = 60.0 / piece["tempo"]
    n = int(RATE * beat * BEATS * BARS)
    chords_l = np.zeros(n, np.float32)
    lead = np.zeros(n, np.float32)
    bass = np.zeros(n, np.float32)
    drums = np.zeros(n, np.float32)

    def s(beats):
        """Beats -> samples, with swing: off-beat eighths come a little late."""
        if st["swing"] and abs(beats % 1 - 0.5) < 1e-6:
            beats += 1 / 6
        return int(beats * beat * RATE)

    # Chords: how they are played depends on the island.
    ci = st["chords"]
    for bar in range(BARS):
        notes = [m + 12 for m in chord_notes(piece["chords"][bar % len(piece["chords"])], octave=3)]
        b0 = bar * 4
        if st["comp"] == "lofi":            # soft strum on 1, again on "3-and"
            for j, m in enumerate(notes):
                add(chords_l, tone(m, beat * 2.4, 0.22, ci), s(b0) + int(0.025 * j * RATE))
                add(chords_l, tone(m, beat * 1.4, 0.13, ci), s(b0 + 2.5) + int(0.02 * j * RATE))
        elif st["comp"] == "stabs":         # jazz: short chord on 1 and a push on "2-and"
            for m in notes:
                add(chords_l, tone(m, beat * 0.7, 0.18, ci), s(b0))
                add(chords_l, tone(m, beat * 0.5, 0.13, ci), s(b0 + 1.5))
                if bar % 2:
                    add(chords_l, tone(m, beat * 0.5, 0.11, ci), s(b0 + 3.5))
        elif st["comp"] == "bossa":         # guitar: syncopated bossa nova pattern
            for pos in (0, 1.5, 2.5, 3.5) if bar % 2 == 0 else (0.5, 1.5, 3):
                for j, m in enumerate(notes[1:]):
                    add(chords_l, tone(m, beat * 0.45, 0.16, ci), s(b0 + pos) + int(0.006 * j * RATE))
        elif st["comp"] == "arp":           # notes of the chord one by one, up and down
            order = notes + notes[-2:0:-1]
            for e in range(8):
                add(chords_l, tone(order[e % len(order)], beat * 0.9, 0.14, ci), s(b0 + e * 0.5))
        elif st["comp"] == "sustain":       # long, slow pad for the whole bar
            for m in notes:
                add(chords_l, tone(m, beat * 4.0, 0.14, ci), s(b0))

        root = notes[0] - 24
        fifth = root + 7
        if st["bass"] == "root":
            add(bass, tone(root, beat * 1.8, 0.45, "rhodes"), s(b0))
            add(bass, tone(root, beat * 1.2, 0.30, "rhodes"), s(b0 + 2.5))
        elif st["bass"] == "walking":       # a note on every beat, walking to the next chord
            nxt = chord_notes(piece["chords"][(bar + 1) % len(piece["chords"])], octave=3)[0] - 12
            for k, m in enumerate([root, root + (3 if 3 in [x - notes[0] for x in notes] else 4), fifth, nxt - 1]):
                add(bass, tone(m, beat * 0.9, 0.42, "pluck"), s(b0 + k))
        elif st["bass"] == "bossa":         # root and fifth, the bossa "heartbeat"
            for pos, m, d in ((0, root, 1.4), (1.5, fifth, 0.45), (2, root, 1.4), (3.5, fifth, 0.45)):
                add(bass, tone(m, beat * d, 0.42, "pluck"), s(b0 + pos))
        elif st["bass"] == "drone":         # one long low note per bar
            add(bass, tone(root, beat * 4.0, 0.30, "pad"), s(b0))

    # Melody: notes one after another; "R" is a rest.
    pos = 0.0
    shift = 12 * st["octave"]
    for note, beats in piece["melody"]:
        if note != "R":
            add(lead, tone(midi(note) + shift, beat * beats * 0.95, 0.32, st["lead"]), s(pos))
        pos += beats

    # Drums
    k, hats = kick(), [hat(rng) for _ in range(4)]
    for bar in range(BARS):
        b0 = bar * 4
        if st["beat"] == "lofi":            # lazy boom-bap
            add(drums, 0.55 * k, s(b0)); add(drums, 0.45 * k, s(b0 + 2.5))
            add(drums, 0.30 * snare(rng), s(b0 + 1)); add(drums, 0.30 * snare(rng), s(b0 + 3))
            for e in range(8):
                add(drums, (0.10 if e % 2 else 0.14) * hats[e % 4], s(b0 + e * 0.5) + (int(0.04 * beat * RATE) if e % 2 else 0))
        elif st["beat"] == "swing":         # brushes + ride cymbal, swung
            ride = hat(rng, 0.25, 14)
            for e in range(4):
                add(drums, 0.10 * ride, s(b0 + e))
                if e % 2:
                    add(drums, 0.07 * ride, s(b0 + e + 0.5))
            add(drums, 0.22 * k, s(b0)); add(drums, 0.18 * k, s(b0 + 2))
            add(drums, 0.16 * snare(rng, 0.4, 7), s(b0 + 1)); add(drums, 0.16 * snare(rng, 0.4, 7), s(b0 + 3))
        elif st["beat"] == "bossa":         # surdo kick, clave on the rim, shaker
            for pos_ in (0, 1.5, 2, 3.5):
                add(drums, 0.35 * k, s(b0 + pos_))
            clave = (0, 1.5, 3) if bar % 2 == 0 else (1, 2)
            for pos_ in clave:
                add(drums, 0.22 * rim(), s(b0 + pos_))
            for e in range(16):
                add(drums, (0.06 if e % 2 else 0.09) * hats[e % 4], s(b0 + e * 0.25))
        elif st["beat"] == "light":         # just a shaker and a soft heartbeat
            add(drums, 0.25 * k, s(b0))
            for e in range(8):
                add(drums, 0.07 * hats[e % 4], s(b0 + e * 0.5))

    # Vinyl crackle: tiny random clicks and a soft hiss.
    vinyl = rng.normal(0, 0.004, n).astype(np.float32)
    for i in rng.integers(0, n, int(n / RATE * 6)):
        vinyl[i] += rng.uniform(-0.15, 0.15)

    amb = ambience(ambient, n, rng)
    left = chords_l * 1.0 + lead * 0.75 + bass + drums + vinyl + amb
    right = chords_l * 0.75 + lead * 1.0 + bass + drums + vinyl + amb
    left, right = lowpass(left, st["warmth"]), lowpass(right, st["warmth"])
    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-6)
    stereo = np.stack([left, right], axis=1) / peak * 0.8
    return (stereo * 32767).astype(np.int16)


def write_wav(path, stereo):
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(RATE)
        wf.writeframes(stereo.tobytes())
