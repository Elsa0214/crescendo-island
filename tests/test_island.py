"""Tests for the Python parts of Crescendo Island. Run:  python tests/test_island.py
(The 3D game is tested in the browser: see notes.md.)"""

import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

import numpy as np  # noqa: E402

from build import compose, render, stylize  # noqa: E402
from build.common import CFG  # noqa: E402


def test_islands_match():
    assert list(CFG["islands"]) == ["cafe", "pianobar", "beach", "hill", "lighthouse"]
    assert set(compose.DEFAULT) == set(CFG["islands"])
    js = open(os.path.join(ROOT, "web", "music.js"), encoding="utf-8").read()
    for pid in CFG["islands"]:
        assert f"'{pid}'" in js, f"{pid} missing in music.js"


def test_chords_and_progressions():
    assert render.chord_notes("Am7", 3) == [57, 60, 64, 67]
    for chords in compose.PROGRESSIONS.values():
        for c in chords:
            render.chord_notes(c)


def test_check_fixes_and_rejects():
    p = compose.check({"tempo": 70, "progression": "classic", "melody": [["a3", 4]] * 7 + [["E5", 2]]})
    assert p["melody"][0][0] == "A4" and sum(b for _, b in p["melody"]) == 32
    for bad in [{"tempo": 70, "progression": "nope", "melody": []},
                {"tempo": 200, "progression": "classic", "melody": []},
                {"tempo": 70, "progression": "classic", "melody": [["C#5", 1]]}]:
        try:
            compose.check(bad)
        except (ValueError, KeyError):
            continue
        raise AssertionError(f"accepted {bad}")


def test_render_all_ambiences():
    piece = dict(compose.DEFAULT["beach"], chords=compose.PROGRESSIONS["dreamy"])
    for amb in ["rain", "vinyl", "waves", "birds", "wind", None]:
        a = render.render(piece, amb)
        assert a.shape[1] == 2 and a.std() > 1000, amb


def test_llm_fallback():
    real = compose.ask
    compose.ask = lambda *a, **k: "not json"
    try:
        piece, err = compose.ask_llm("hill")
        assert piece is None and "attempt 2" in err
    finally:
        compose.ask = real


def test_card_shape():
    img = (np.random.default_rng(0).random((500, 900, 3)) * 255).astype(np.uint8)
    out = stylize.crop_43(img)
    assert abs(out.shape[1] / out.shape[0] - 4 / 3) < 0.01
    assert stylize.anime(out).shape == out.shape


def test_server_endpoints():
    from fastapi.testclient import TestClient
    from server import api
    api.ask = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("offline"))   # force fallbacks
    c = TestClient(api.app)
    assert c.get("/api/health").json()["ok"]
    assert "Crescendo FM" in c.post("/api/dj", json={"island": "beach"}).json()["text"]
    assert c.post("/api/chat", json={"message": "hi", "history": []}).json()["text"]
    assert c.get("/").status_code == 200 and "Crescendo Island" in c.get("/").text
    os.environ.pop("N8N_POSTCARD_URL", None)
    r = c.post("/api/postcard", files={"image": ("p.png", b"\x89PNG test", "image/png")},
               data={"island": "testisland", "track": "x"}).json()
    assert r["sent"] is False and r["caption"]
    os.remove(max((os.path.join(ROOT, "postcards", f) for f in os.listdir(os.path.join(ROOT, "postcards"))
                   if "testisland" in f), key=os.path.getmtime))


def test_builder_page():
    from streamlit.testing.v1 import AppTest
    at = AppTest.from_file(os.path.join(ROOT, "builder.py"), default_timeout=60).run()
    assert not at.exception, at.exception
    assert len(at.tabs) == 5


if __name__ == "__main__":
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_")]
    for name, fn in tests:
        fn()
        print("ok  ", name)
    print(f"All {len(tests)} tests passed.")
