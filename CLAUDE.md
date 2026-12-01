# Crescendo Island – notes for Claude Code

This is a university project (AI course, final project) by Elsa. Explain the
code you write in simple terms; JavaScript and 3D are new to her. One file per job.

- Run: `.venv\Scripts\python server\api.py` → http://127.0.0.1:8000 (the server also serves `web/`).
- Tests: `.venv\Scripts\python tests\test_island.py`. The 3D game: test in Chrome; `window.crescendo` has `travelTo(i)`, `levels()`, `toggleNight()` for checks.
- Settings in `config.yaml`; secrets in `.env` (never commit).
- LLM: Ollama `gemma3:4b` by default (`build/common.py`). Every LLM call has a fallback.
- Three.js r160 from jsDelivr via import map. Watch out: `group.add(x)` returns the group, not x (use `put()` in islands.js).
- Keep `PLAN.md` ticked and add prompts / mistakes to `notes.md`.
- Windows git: refresh PATH in a new shell; push with `git -c credential.interactive=always push`.
