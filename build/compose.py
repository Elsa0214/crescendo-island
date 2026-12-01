"""LLM composer: asks the LLM for a lo-fi piece per island as JSON, checks it,
and renders it to web/music/<island>.wav (see render.py).

Run:  python -m build.compose            (all islands, with the LLM)
      python -m build.compose cafe       (one island)
      python -m build.compose --offline  (built-in pieces, no LLM: placeholders)

The risk "LLM melodies sound messy" is handled like the proposal says: the
LLM picks one of a few known lo-fi chord progressions and only writes the
melody, and every melody note must be in the key's scale. Broken JSON ->
one retry -> the built-in piece for that place.
"""

import json
import os
import sys

from build import render
from build.common import CFG, ask, path

# Known lo-fi progressions (one chord per bar, repeated). The LLM picks one.
PROGRESSIONS = {
    "classic": ["Fmaj7", "Em7", "Dm7", "Cmaj7"],
    "dreamy": ["Cmaj7", "Am7", "Dm7", "G7"],
    "jazzy": ["Dm9", "G7", "Cmaj9", "Am7"],
    "melancholic": ["Am7", "Fmaj7", "Cmaj7", "G6"],
    "warm": ["Fmaj9", "Cmaj7", "Am7", "Em7"],
    "floating": ["Dm7", "Am7", "Em7", "Fmaj7"],
}
SCALE = {"C", "D", "E", "F", "G", "A", "B"}     # all progressions are in C major / A minor
AMBIENT = {pid: d.get("ambient") for pid, d in CFG["islands"].items()}   # extra layer per island

# Built-in pieces: the game works before any AI runs, and they are the fallback.
DEFAULT = {
    "cafe": {"title": "Steam on the Window", "tempo": 72, "progression": "classic",
             "melody": [["E5", 1.5], ["D5", 0.5], ["C5", 1], ["R", 1], ["D5", 1], ["E5", 1], ["G5", 2],
                        ["A5", 1], ["G5", 1], ["E5", 1], ["D5", 1], ["C5", 3], ["R", 1],
                        ["E5", 1.5], ["D5", 0.5], ["C5", 1], ["A4", 1], ["C5", 2], ["D5", 2],
                        ["E5", 1], ["D5", 1], ["C5", 1], ["B4", 1], ["C5", 3], ["R", 1]]},
    "beach": {"title": "Orange Hour", "tempo": 78, "progression": "dreamy",
                "melody": [["G5", 2], ["E5", 1], ["C5", 1], ["A5", 2], ["G5", 2],
                           ["F5", 1], ["E5", 1], ["D5", 1], ["E5", 1], ["G5", 4],
                           ["E5", 1], ["G5", 1], ["C6", 2], ["B5", 1], ["A5", 1], ["G5", 2],
                           ["F5", 1], ["E5", 1], ["D5", 2], ["C5", 3], ["R", 1]]},
    "pianobar": {"title": "Last Call at Midnight", "tempo": 68, "progression": "jazzy",
                 "melody": [["A4", 1], ["C5", 1], ["E5", 1], ["D5", 1], ["R", 1], ["B4", 1], ["D5", 2],
                            ["G5", 1.5], ["E5", 0.5], ["D5", 1], ["C5", 1], ["E5", 4],
                            ["F5", 1], ["E5", 1], ["C5", 1], ["A4", 1], ["B4", 2], ["G4", 2],
                            ["A4", 1], ["C5", 1], ["E5", 1], ["G5", 1], ["E5", 3], ["R", 1]]},
    "hill": {"title": "Petals in the Breeze", "tempo": 84, "progression": "warm",
             "melody": [["C5", 1], ["E5", 1], ["G5", 1], ["A5", 1], ["G5", 2], ["E5", 2],
                        ["G5", 1], ["E5", 1], ["C5", 1], ["E5", 1], ["D5", 4],
                        ["C5", 1], ["E5", 1], ["G5", 1], ["C6", 1], ["B5", 2], ["G5", 2],
                        ["A5", 1], ["G5", 1], ["E5", 1], ["D5", 1], ["C5", 3], ["R", 1]]},
    "lighthouse": {"title": "Keeper of the Light", "tempo": 70, "progression": "floating",
                "melody": [["D5", 2], ["F5", 2], ["E5", 2], ["C5", 2],
                           ["A4", 1], ["C5", 1], ["E5", 2], ["D5", 4],
                           ["F5", 2], ["A5", 2], ["G5", 1], ["E5", 1], ["C5", 2],
                           ["D5", 1], ["E5", 1], ["C5", 1], ["A4", 1], ["D5", 3], ["R", 1]]},
}

EXAMPLE = json.dumps(DEFAULT["cafe"])

PROMPT = """You compose short lo-fi piano loops for a cozy game.
Place: {name}. Mood: {mood}.

Answer with JSON only, exactly in this form:
{example}

Rules:
- "progression": one of {progressions}. Pick the one that fits the mood.
- "tempo": a number from 60 to 90.
- "melody": a list of [note, beats]. Notes only from C D E F G A B (no sharps or
  flats), octaves 4 or 5 (C6 allowed), or "R" for a rest. Beats: 0.5, 1, 1.5, 2, 3 or 4.
  The beats must add up to exactly 32 (8 bars of 4 beats). Simple, singable,
  with some rests; end on C, E or A.
- "title": a short, cozy title (2-5 words)."""


def check(piece):
    """Raise ValueError if the piece isn't usable; return a cleaned copy."""
    if piece.get("progression") not in PROGRESSIONS:
        raise ValueError(f"unknown progression {piece.get('progression')!r}")
    tempo = float(piece["tempo"])
    if not 55 <= tempo <= 100:
        raise ValueError(f"tempo {tempo} out of range")
    melody, total = [], 0.0
    for item in piece["melody"]:
        note, beats = str(item[0]), float(item[1])
        if note != "R":
            if len(note) == 2 and note[1] in "37":
                # One octave too low/high (LLMs often write A3): move it into range.
                note = note[0] + ("4" if note[1] == "3" else "6")
            if note[0].upper() not in SCALE or len(note) != 2 or note[1] not in "456":
                raise ValueError(f"note {note!r} not allowed")
            note = note[0].upper() + note[1]
        if not 0.25 <= beats <= 4:
            raise ValueError(f"note length {beats} not allowed")
        melody.append([note, beats])
        total += beats
    if abs(total - 32) > 0.01:
        # Small fix instead of failing: cut the end or fill it with a rest.
        if total > 32:
            while melody and total - melody[-1][1] >= 32:
                total -= melody.pop()[1]
            melody[-1][1] -= total - 32
        else:
            melody.append(["R", 32 - total])
    return {"title": str(piece.get("title", "Untitled"))[:40], "tempo": tempo,
            "progression": piece["progression"], "melody": melody}


def ask_llm(pid, mood=None):
    place = CFG["islands"][pid]
    prompt = PROMPT.format(name=place["name"], mood=mood or place["mood"], example=EXAMPLE,
                           progressions=", ".join(PROGRESSIONS))
    last_error = None
    for attempt in range(2):               # one retry, like the proposal says
        try:
            text = ask(prompt, json_mode=True, temperature=0.9)
            return check(json.loads(text)), None
        except Exception as e:             # broken JSON, wrong notes, no connection...
            last_error = f"attempt {attempt + 1}: {e}"
    return None, last_error


def compose(pid, mood=None, offline=False):
    """Make one place's loop. Returns (piece, message)."""
    piece, err = (None, "offline") if offline else ask_llm(pid, mood)
    msg = "composed by the LLM"
    if piece is None:
        piece = check(DEFAULT[pid])
        msg = f"built-in piece ({err})"
    full = dict(piece, chords=PROGRESSIONS[piece["progression"]], source=msg)
    audio = render.render(full, AMBIENT.get(pid))
    os.makedirs(path("web", "music"), exist_ok=True)
    render.write_wav(path("web", "music", f"{pid}.wav"), audio)
    with open(path("web", "music", f"{pid}.json"), "w", encoding="utf-8") as f:
        json.dump(full, f, indent=2)
    write_index()
    return full, msg


def write_index():
    """web/music/index.json: every island's name, mood and track title, for the game."""
    index = {}
    for pid, isl in CFG["islands"].items():
        f = path("web", "music", f"{pid}.json")
        info = json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {}
        index[pid] = {"name": isl["name"], "mood": isl["mood"], "title": info.get("title", ""),
                      "tempo": info.get("tempo", 0), "chords": info.get("chords", []),
                      "source": info.get("source", "")}
    with open(path("web", "music", "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, indent=2, ensure_ascii=False)


def ensure_music():
    """Make placeholder loops for islands that have none yet."""
    for pid in CFG["islands"]:
        if not os.path.exists(path("web", "music", f"{pid}.wav")):
            compose(pid, offline=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    offline = "--offline" in args
    places = [a for a in args if not a.startswith("--")] or list(CFG["islands"])
    for pid in places:
        piece, msg = compose(pid, offline=offline)
        print(f"{pid:9s} {piece['title']!r:28s} {piece['tempo']:.0f} bpm  {piece['progression']:12s} {msg}")
