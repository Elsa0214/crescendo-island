# Prompt log and reflection (Unit 15)

## How the project got here (2026-12-01)

1. **Crescendo Duet (Air Piano):** a webcam tracks your hands and you play a piano on screen. With Claude Code I tried four ways of playing (fingertip below a line, finger bending, 10 fingers, pinch). All passed the tests, but live it never felt like a real piano: one webcam can't judge depth in the air, and there is nothing to touch. Lesson: passing tests is not the same as a good experience for the user.
2. **Crescendo Town:** a 2D pygame town where the music changes per place. Claude Code built it from my first proposal in one evening.
3. **Crescendo Island (this project):** I updated the proposal to a 3D browser game, so it can be published as a link. The Python AI parts (composer, audio renderer, style transfer) were reused from Crescendo Town, which saved most of a day.

## Build log

Prompt: *"build this for me"* + the proposal "Crescendo Island – Project Proposal & Build Plan".

- **Islands (day 1):** Claude started from my Unit 3.5 island page (same Three.js version from a CDN, pastel sky shader, clouds, jittered rock cones), as the proposal suggested. Five islands with their own objects: café with awning and steaming cup, piano bar with a grand piano and floating notes, beach with water, umbrella and palm, cherry trees with falling petals, lighthouse with a turning light beam.
- **Travel + music (day 2):** click an island → camera glides, Lumi hops over in an arc and Mochi follows 0.3 s later. All five loops play at once in the Web Audio API; only the volumes ramp (2 s), so every loop stays in time. Checked in Chrome: café 1 → beach 1, others 0.
- **Composer (day 3):** reused. The LLM picks a known progression and writes only the melody. Notes the LLM wrote one octave too low (A3) are moved up instead of throwing the piece away.
- **Cards (day 4):** photos → 4:3 anime cards (OpenCV cel-shading or ONNX style transfer, 0.5 s per photo) instead of TensorFlow Hub (~600 MB install).
- **Characters + postcards (day 5):** FastAPI server with /dj, /chat, /postcard. Real answers in the test: DJ Kumo: *"Welcome, Lumi, to Beach – a place where seashells whisper secrets…"*; Mochi: *"Mmm, it's alright, but a good nap is much better, nya."* The postcard puts the 3D view in a cream frame with "Greetings from the Beach!".

## Mistakes Claude Code made (for the presentation)

- **`group.add(x)` returns the group, not x.** Claude wrote `g.add(scarf).rotation.x = …` for Lumi's scarf and Mochi's face, which would have rotated or squashed the whole character. It noticed when re-reading before the first test and added a small `put()` helper.
- In Crescendo Town its first test walked for fixed times and missed the doors; another test got stuck in a wall until a 2-minute timeout. Lesson: tests need exact targets and time limits.
- Island labels slid under the top bar on some camera angles: found in the Chrome screenshot, fixed by keeping labels below the bar.

## Island cards (2026-12-01)

- I made the 5 island pictures with an AI image generator (café with iced mocha in the rain, piano lounge at night, rowboat at sunset, cherry blossom park, harbour with a lighthouse). This is a change from the first proposal ("your own photos"): AI pictures avoid privacy issues (no real people) and fit the dreamy look better.
- The Island Builder turns them into anime-style cards (OpenCV cel-shading, ~0.5 s each). Claude noticed the 4:3 crop cut the lighthouse off, so it added a "which part of the picture" slider, and dropped the extra sunset colour on already-orange pictures.
