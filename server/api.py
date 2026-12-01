"""Character server (FastAPI). Start everything with:  python server/api.py
then open http://127.0.0.1:8000

It does two jobs:
  1. serves the game (the web/ folder), so one command runs it all;
  2. sits between the browser and the LLM / n8n, so the API key and the
     webhook URL stay in .env and never end up in the web page.

Endpoints:
  GET  /api/health    -> is the server / LLM there?
  POST /api/dj        -> {"island": "beach"}            -> a short radio intro
  POST /api/chat      -> {"message": "...", "history"}  -> Mochi the cat answers
  POST /api/postcard  -> form: image + island + track   -> caption, sent to n8n
Every LLM call has a built-in fallback line, so the game always gets an answer.
"""

import json
import os
import random
import sys

import requests
import uvicorn
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from build.common import CFG, ask, llm_available, path  # noqa: E402

app = FastAPI(title="Crescendo Island character server")
# The game may also run on GitHub Pages and call this server on your laptop.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def private_network(request, call_next):
    """Chrome asks before a public page (GitHub Pages) may talk to localhost."""
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    # Always send the newest files (music, cards, code), never an old saved copy.
    response.headers["Cache-Control"] = "no-cache"
    return response


def track_info(island):
    f = path("web", "music", f"{island}.json")
    return json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {}


def clean(text, limit):
    text = text.strip().strip('"').replace("*", "")
    return text[:limit].rsplit(" ", 1)[0] + "..." if len(text) > limit else text


# ---------------- radio DJ ----------------
DJ_NAME = "DJ Kumo"
DJ_SYSTEM = (f"You are {DJ_NAME}, the gentle radio host of Crescendo Island, five cozy floating "
             "islands in a pastel sky. A little travelling musician called Lumi is listening. "
             "You speak warmly and softly, like a lo-fi radio host. No emojis, no hashtags, "
             "no stage directions.")
DJ_FALLBACK = [
    "You're listening to Crescendo FM, floating somewhere above the clouds. Slow down, Lumi, and let this one carry you.",
    "Here on Crescendo FM the sky is soft and nobody is in a hurry. This next one is for you.",
    "Welcome back to Crescendo FM. The islands are quiet tonight, and the keys are gentle.",
]


class DJRequest(BaseModel):
    island: str


@app.post("/api/dj")
def dj(req: DJRequest):
    isl = CFG["islands"].get(req.island, {"name": req.island, "mood": "cozy"})
    track = track_info(req.island)
    title = track.get("title", "this one")
    prompt = (f"Introduce the next track in 2 short sentences (max 45 words). Lumi just arrived "
              f"on the island: {isl['name']}. Mood: {isl['mood']}. Track title: \"{title}\". "
              "Tell a tiny cozy story about this island, then name the track.")
    try:
        return {"text": clean(ask(prompt, system=DJ_SYSTEM), 320), "ai": True}
    except Exception:
        return {"text": random.choice(DJ_FALLBACK) + f" Here's \"{title}\".", "ai": False}


# ---------------- Mochi the cat ----------------
CAT_SYSTEM = ("You are Mochi, a round, sleepy, slightly sassy orange cat who lives in the café on "
              "Crescendo Island and follows Lumi, a little travelling musician, from island to "
              "island. You love naps, fish snacks, warm laps, rain on the window and piano music. "
              "Answer in character in 1-2 short sentences (max 35 words), sometimes with 'mrrp' "
              "or 'nya'. You are a fictional cat. No emojis.")
CAT_FALLBACK = ["Mrrp. Too sleepy to think. Ask me after my nap.",
                "Nya... this music is nice. Sit with me a while, Lumi.",
                "*yawns* So many questions. A fish snack first, then we talk."]


class ChatRequest(BaseModel):
    message: str
    history: list = []          # [{"who": "Lumi"|"Mochi", "text": "..."}], last few turns
    island: str = ""


@app.post("/api/chat")
def chat(req: ChatRequest):
    talk = "\n".join(f"{h.get('who', '?')}: {h.get('text', '')}" for h in req.history[-6:])
    where = CFG["islands"].get(req.island, {}).get("name", "")
    prompt = (f"(You are both on the island: {where}.)\n" if where else "") + \
             f"{talk}\nLumi: {req.message[:300]}\nMochi:"
    try:
        text = clean(ask(prompt, system=CAT_SYSTEM), 240)
        if text.lower().startswith("mochi:"):
            text = text[6:].strip()
        return {"text": text, "ai": True}
    except Exception:
        return {"text": random.choice(CAT_FALLBACK), "ai": False}


# ---------------- postcards ----------------
CAPTION_SYSTEM = ("You write one-line captions for postcards from Crescendo Island, five cozy "
                  "floating islands where the music changes as you travel. Warm, a little "
                  "poetic, max 20 words, no hashtags, no emojis.")


@app.post("/api/postcard")
async def postcard(image: UploadFile = File(...), island: str = Form(""), track: str = Form("")):
    name = CFG["islands"].get(island, {}).get("name", island or "Crescendo Island")
    try:
        caption = clean(ask(f"Postcard from the {name} on Crescendo Island. The music playing "
                            f"is \"{track}\". Write the caption.", system=CAPTION_SYSTEM), 160)
    except Exception:
        caption = f"Greetings from the {name} on Crescendo Island, where \"{track}\" is playing."
    data = await image.read()
    os.makedirs(path("postcards"), exist_ok=True)
    safe = "".join(c for c in island if c.isalnum()) or "island"
    from datetime import datetime
    file = path("postcards", f"{datetime.now():%Y%m%d_%H%M%S}_{safe}.png")
    with open(file, "wb") as f:
        f.write(data)
    url = os.environ.get("N8N_POSTCARD_URL", "")
    if not url:
        return {"caption": caption, "sent": False,
                "message": "Saved on the laptop (add N8N_POSTCARD_URL to .env to email it)"}
    try:
        r = requests.post(url, data={"caption": caption, "place": name, "track": track},
                          files={"postcard": (os.path.basename(file), data, "image/png")}, timeout=30)
        r.raise_for_status()
        return {"caption": caption, "sent": True, "message": "Postcard sent!"}
    except Exception as e:
        return {"caption": caption, "sent": False, "message": f"Saved, but sending failed ({type(e).__name__})"}


@app.get("/api/health")
def health():
    return {"ok": True, "llm": llm_available(), "provider": CFG["llm"]["provider"]}


# The game itself. Mounted last, so the /api routes above win.
app.mount("/", StaticFiles(directory=path("web"), html=True), name="web")

if __name__ == "__main__":
    port = CFG["server"]["port"]
    print(f"Crescendo Island is running: open http://127.0.0.1:{port}")
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
