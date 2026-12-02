# 🎹 Crescendo Island

A cozy 3D web game where **the music changes as you travel**. Guide Lumi, a
little travelling musician, across five pastel floating islands: a café, a
piano bar, a beach, a cherry blossom hill and a lighthouse. Each island has
its own lo-fi piano track, and the music crossfades as you hop between them.

AI builds the content:

- **An LLM composes each island's music** as JSON (tempo and an 8-bar melody), and Python renders it in the island's own genre: lo-fi hip hop in the café, late-night jazz in the piano bar, bossa nova on the beach, a music box on Cherry Blossom Hill, ambient bells at the lighthouse.
- **A study companion:** a focus timer (25/5, 50/10 or 15/3 minutes). When a session ends a bell rings, Mochi tells you to rest and Lumi rolls a random island for the break.
- **Play along:** keys **A**–**K** play C D E F G A B C in the island's instrument, in the same key as the song.
- **AI-generated pictures become anime-style island cards** that pop up when Lumi arrives (style transfer on your own computer).
- **DJ Kumo** on the radio introduces each track, and **Mochi** the orange café cat chats with you in a speech bubble.
- **Postcards from the island:** press **P** and an n8n agent emails you the 3D view with an AI-written caption.

*Crescendo* is music growing louder, just like the music swelling as you arrive on each island.

![Crescendo Island](docs/screenshot.jpg)

## Play

```powershell
run.bat                      # or: .venv\Scripts\python server\api.py  → open http://127.0.0.1:8000
```

| Action | How |
| --- | --- |
| Travel | Click an island or its label, or press **1**–**5** |
| Look around | Drag to rotate, scroll to zoom; **Esc** / 🗺️ = all islands |
| Talk to Mochi | Click Mochi (or press **C**), type, Enter |
| DJ intro | Click the radio, or "Another DJ intro" on the card |
| Postcard | **P** or "Send postcard" |
| Random island | **R** or 🎲 Surprise me |
| Play notes | **A S D F G H J K** = C D E F G A B C |
| Study timer | **T** or ▶ (bottom left) · ↺ reset · ⏭ skip |
| Day / night | **N** or 🌙 · Background music on/off: **M** or 🎵 (your notes still play) |

## Setup (Windows)

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env      # n8n webhook URL (and Gemini key, if you use Gemini)
```

The LLM is [Ollama](https://ollama.com) by default (local, free): `ollama pull gemma3:4b`.
For Gemini, set `provider: gemini` in `config.yaml` and `GEMINI_API_KEY` in `.env`.
Without a server or LLM the game still works: built-in DJ and Mochi lines, and
postcards are downloaded instead of emailed.

```powershell
.venv\Scripts\streamlit run builder.py        # Island Builder: moods, music, photos → cards
.venv\Scripts\python -m build.compose         # compose all 5 islands with the LLM
.venv\Scripts\python tests\test_island.py     # tests
```

## How it works

```
 BUILD STEP (Python, once)             GAME (browser, Three.js)          AGENT (n8n)
 ┌───────────────────────┐   files   ┌──────────────────────────┐
 │ builder.py  Streamlit │──────────▶│ web/  islands · Lumi ·   │
 │ compose.py  LLM→JSON→ │ music/    │ Web Audio crossfades     │
 │   render.py → .wav    │ cards/    └──────────┬───────────────┘
 │ stylize.py  photo →   │                      │ fetch
 │   anime card          │           ┌──────────▼───────────────┐  POST  ┌─────────────────┐
 └───────────────────────┘           │ server/api.py  FastAPI   │──────▶│ Webhook → Gmail │
                                     │ /dj /chat /postcard → LLM│        └─────────────────┘
                                     └──────────────────────────┘
```

- **The game** (`web/`) is plain HTML + JavaScript with Three.js from a CDN: no build step. Islands, Lumi and Mochi are made from basic shapes (`islands.js`).
- **Music** (`web/music.js`): all five loops start together and keep playing; arriving on an island ramps its volume up over 2 s and the others down. The browser only allows sound after a click, hence the "Tap to start" screen.
- **Composer** (`build/compose.py`): the LLM picks one of six known lo-fi progressions and writes only the melody, in C major. The JSON is checked (notes, lengths, 32 beats); broken JSON gets one retry, then a built-in piece.
- **Renderer** (`build/render.py`): numpy makes piano, bass, drums, vinyl and ambience: no soundfont needed.
- **Cards** (`build/stylize.py`): `anime` = OpenCV cel-shading (smoothing, k-means flat colours, soft outlines); painting styles = fast neural style transfer (ONNX).
- **Character server** (`server/api.py`): keeps the API key and webhook URL in `.env`, out of the web page. It also serves the game.

## GitHub Pages

The `web/` folder is a complete static site, so it can be published on GitHub
Pages. Online, the game looks for the character server on your laptop
(`http://127.0.0.1:8000`); if it isn't running, it uses the built-in lines.

## Course units

| Unit | Where |
| --- | --- |
| 1 Python, personal webpage | Game published on GitHub Pages, project page |
| 7 Streamlit | Island Builder |
| 8 Ollama | DJ, Mochi, composer and captions on a local LLM |
| 9 Neural style transfer | AI-generated pictures → island cards |
| 12 LLM APIs | Music as JSON, DJ lines, captions |
| 13 n8n agents | Postcard webhook → email |
| 15 AI coding agents | Built with Claude Code, see `notes.md` |

## Ethics, privacy, copyright

The island pictures are AI-generated (no real people, no copyrighted
places or anime frames) and are styled into cards on this computer; only text
goes to an LLM. The source pictures stay out of the repo (`photos/` is in
`.gitignore`); only the finished cards are published. Lumi, Mochi and DJ Kumo are original, fictional
characters. All music is composed by the AI or written for this project; the
style models are the open-source fast neural style models (ONNX Model Zoo).
