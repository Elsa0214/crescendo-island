"""Crescendo Island Builder (Streamlit):  streamlit run builder.py

For each island: type a mood -> the LLM composes its music, and upload your
AI-generated picture -> an anime-style island card that pops up when Lumi arrives.
Reload the game page to hear and see the results.
"""

import glob
import json
import os

import streamlit as st

from build import compose, stylize
from build.common import CFG, llm_available, path

st.set_page_config(page_title="Crescendo Island Builder", page_icon="🎹", layout="wide")
st.title("🎹 Crescendo Island Builder")
st.caption("Pick a mood and upload an AI-generated picture for each island (no real people). "
           "Pictures are styled on this computer; only text goes to the LLM.")

provider = CFG["llm"]["provider"]
model = CFG["llm"]["ollama_model"] if provider == "ollama" else CFG["llm"]["gemini_model"]
if llm_available():
    st.success(f"LLM ready: {provider} ({model})")
else:
    st.warning(f"LLM not reachable ({provider}). Composing will use the built-in pieces. "
               "Start Ollama, or set GEMINI_API_KEY in .env.")

with st.sidebar:
    st.header("All islands")
    if st.button("🎼 Compose music for all 5 islands", use_container_width=True):
        bar = st.progress(0.0)
        for i, (pid, isl) in enumerate(CFG["islands"].items()):
            with st.spinner(f"Composing {isl['name']}..."):
                piece, msg = compose.compose(pid)
            st.write(f"**{isl['name']}**: {piece['title']} ({msg})")
            bar.progress((i + 1) / len(CFG["islands"]))
    if st.button("↩️ Back to the built-in music", use_container_width=True):
        for pid in CFG["islands"]:
            compose.compose(pid, offline=True)
        st.write("Done.")
    st.divider()
    st.markdown("**Then:** reload the game page (`python server/api.py` → http://127.0.0.1:8000).")


def photo_of(pid):
    found = [f for f in glob.glob(path("photos", f"{pid}.*")) if not f.endswith(".gitkeep")]
    return found[0] if found else None


tabs = st.tabs([f"{isl['name']}" for isl in CFG["islands"].values()])
for tab, (pid, isl) in zip(tabs, CFG["islands"].items()):
    with tab:
        left, right = st.columns(2, gap="large")

        # ---------- music ----------
        with left:
            st.subheader("🎵 Music")
            info_file = path("web", "music", f"{pid}.json")
            info = json.load(open(info_file, encoding="utf-8")) if os.path.exists(info_file) else {}
            mood = st.text_input("Mood for the composer", isl["mood"], key=f"mood_{pid}")
            if st.button("🎼 Compose with AI", key=f"comp_{pid}"):
                with st.spinner("The LLM is composing (up to a minute with Ollama)..."):
                    info, msg = compose.compose(pid, mood)
                (st.success if msg.startswith("composed") else st.warning)(msg)
            wav = path("web", "music", f"{pid}.wav")
            if os.path.exists(wav):
                with open(wav, "rb") as f:
                    st.audio(f.read(), format="audio/wav")
            if info:
                st.markdown(f"**{info.get('title', '')}** · {info.get('tempo', 0):.0f} bpm · "
                            f"chords {' → '.join(info.get('chords', []))}")
                st.caption(f"Source: {info.get('source', 'built-in piece')}")
                with st.expander("The LLM's JSON (what became this music)"):
                    st.json({k: info[k] for k in ("title", "tempo", "progression", "melody") if k in info})

        # ---------- island card ----------
        with right:
            st.subheader("🖼️ Island card")
            up = st.file_uploader("AI-generated picture of this island", type=["jpg", "jpeg", "png"], key=f"up_{pid}")
            if up is not None:
                for old in glob.glob(path("photos", f"{pid}.*")):
                    os.remove(old)
                with open(path("photos", f"{pid}{os.path.splitext(up.name)[1].lower()}"), "wb") as f:
                    f.write(up.getbuffer())
            photo = photo_of(pid)
            c1, c2 = st.columns(2)
            style = c1.selectbox("Style", stylize.STYLES, key=f"style_{pid}",
                                 help="anime = cel-shading filter; the others are neural style transfer")
            grade = c2.selectbox("Colour mood", list(stylize.MOODS), key=f"grade_{pid}")
            focus = st.slider("Which part of the photo (left ← middle → right)", 0.0, 1.0, 0.5, 0.05, key=f"focus_{pid}")
            if st.button("✨ Make island card", key=f"card_{pid}", disabled=photo is None):
                with st.spinner("Styling on your computer..."):
                    stylize.stylize(photo, pid, style, grade, focus)
            card = path("web", "cards", f"{pid}.jpg")
            p1, p2 = st.columns(2)
            if photo:
                p1.image(photo, caption="AI-generated picture", use_container_width=True)
            else:
                p1.info("No picture yet: the game shows a pastel placeholder card.")
            if os.path.exists(card):
                p2.image(card, caption="Island card in the game", use_container_width=True)
                if st.button("🗑️ Remove card", key=f"rm_{pid}"):
                    os.remove(card)
                    st.rerun()
