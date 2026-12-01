"""Photos -> anime-style island cards, all on your own computer (no image leaves it).

Two kinds of style:
  "anime"      - a cel-shading filter with OpenCV: smooth the photo, reduce it
                 to a few flat colours (k-means), add soft dark outlines and
                 brighter, pastel colours. Then a colour grade for the mood.
  painting styles ("candy", "rain-princess", "udnie", "mosaic") - fast neural
                 style transfer networks (ONNX, from my Unit 9 Vision Studio
                 project), followed by the same mood colour grade.

The proposal named TensorFlow Hub's arbitrary stylization; that needs
TensorFlow (~600 MB). These ONNX models run in onnxruntime (~15 MB) on any
laptop in about a second, which is why I switched (see notes.md).

Run:  python -m build.stylize photos/cafe.jpg cafe anime cozy
"""

import os
import sys

import cv2
import numpy as np

from build.common import path

STYLES = ["anime", "candy", "rain-princess", "udnie", "mosaic"]
# Mood colour grades: multiply B, G, R channels, then lift shadows a bit.
MOODS = {
    "cozy":    (0.86, 0.97, 1.12),     # warm, orange-ish
    "sunset":  (0.80, 0.92, 1.18),
    "night":   (1.18, 0.92, 0.84),     # blue / purple
    "morning": (0.98, 1.06, 1.04),     # fresh, a little green
    "rainy":   (1.08, 1.0, 0.92),      # cool grey-blue
    "none":    (1.0, 1.0, 1.0),
}
MAX_SIDE = 900          # work size: big enough for a card, fast on a laptop
_sessions = {}


def load(photo):
    img = cv2.imdecode(np.fromfile(photo, np.uint8), cv2.IMREAD_COLOR)   # works with any path
    if img is None:
        raise ValueError(f"can't read image {photo}")
    scale = MAX_SIDE / max(img.shape[:2])
    if scale < 1:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return img


def anime(img, colours=10):
    """Cel-shading: flat colour areas + thin dark lines."""
    smooth = img
    for _ in range(4):                                   # smooth but keep edges
        smooth = cv2.bilateralFilter(smooth, 9, 60, 60)
    # Fewer colours = flat "painted" areas (k-means on a small copy, fast).
    small = cv2.resize(smooth, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    data = small.reshape(-1, 3).astype(np.float32)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0)
    _, _, centers = cv2.kmeans(data, colours, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    dist = ((smooth.reshape(-1, 1, 3).astype(np.float32) - centers[None]) ** 2).sum(axis=2)
    flat = centers[dist.argmin(axis=1)].reshape(smooth.shape).astype(np.uint8)
    flat = cv2.medianBlur(flat, 5)
    # Brighter, softer colours, like anime backgrounds.
    hsv = cv2.cvtColor(flat, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 1] *= 1.25
    hsv[..., 2] = hsv[..., 2] * 0.85 + 45
    flat = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    # Outlines from the edges of the smoothed photo.
    gray = cv2.cvtColor(cv2.medianBlur(img, 7), cv2.COLOR_BGR2GRAY)
    edges = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 6)
    edges = cv2.GaussianBlur(edges, (3, 3), 0).astype(np.float32) / 255
    lines = flat.astype(np.float32) * (0.45 + 0.55 * edges[..., None])
    return np.clip(lines, 0, 255).astype(np.uint8)


def neural(img, style):
    """Fast neural style transfer (input/output: 1x3xHxW, values 0-255)."""
    model = path("models", f"{style}-9.onnx")
    if style not in _sessions:
        import onnxruntime
        _sessions[style] = onnxruntime.InferenceSession(model, providers=["CPUExecutionProvider"])
    sess = _sessions[style]
    h, w = img.shape[:2]
    small = cv2.resize(img, (w // 4 * 2, h // 4 * 2))          # half size: ~1 s on a laptop
    x = cv2.cvtColor(small, cv2.COLOR_BGR2RGB).astype(np.float32).transpose(2, 0, 1)[None]
    y = sess.run(None, {sess.get_inputs()[0].name: x})[0][0]
    out = cv2.cvtColor(np.clip(y.transpose(1, 2, 0), 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
    return cv2.resize(out, (w, h), interpolation=cv2.INTER_CUBIC)


def crop_43(img, focus=0.5):
    """Cut the photo to 4:3, the shape of an island card. `focus` says which part
    to keep: 0 = left (or top), 0.5 = middle, 1 = right (or bottom)."""
    h, w = img.shape[:2]
    if w / h > 4 / 3:
        nw = int(h * 4 / 3)
        x = int((w - nw) * focus)
        return img[:, x:x + nw]
    nh = int(w * 3 / 4)
    y = int((h - nh) * focus)
    return img[y:y + nh]


def grade(img, mood):
    b, g, r = MOODS.get(mood, MOODS["none"])
    out = img.astype(np.float32) * np.array([b, g, r], np.float32)
    out = out * 0.92 + 18                                          # soft, slightly faded look
    return np.clip(out, 0, 255).astype(np.uint8)


def stylize(photo, place_id, style="anime", mood="cozy", focus=0.5):
    """Make web/cards/<place_id>.jpg (a 4:3 card). Returns the output path."""
    img = crop_43(load(photo), focus)
    out = anime(img) if style == "anime" else neural(img, style)
    out = grade(out, mood)
    out = cv2.resize(out, (800, 600), interpolation=cv2.INTER_AREA)
    os.makedirs(path("web", "cards"), exist_ok=True)
    dest = path("web", "cards", f"{place_id}.jpg")
    ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 88])
    buf.tofile(dest)
    return dest


if __name__ == "__main__":
    photo, pid = sys.argv[1], sys.argv[2]
    style = sys.argv[3] if len(sys.argv) > 3 else "anime"
    mood = sys.argv[4] if len(sys.argv) > 4 else "cozy"
    print(stylize(photo, pid, style, mood))
