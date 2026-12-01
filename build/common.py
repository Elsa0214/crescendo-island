"""Shared by the Python parts: settings from config.yaml/.env, and one ask() for the LLM.

LLM provider is set in config.yaml: "ollama" (local, free, no key) or
"gemini" (GEMINI_API_KEY in .env). ask() raises if the LLM can't be reached;
callers catch it and use a fallback, so nothing crashes because of AI.
"""

import os

import requests
import yaml
from dotenv import load_dotenv

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(ROOT, ".env"))

with open(os.path.join(ROOT, "config.yaml"), encoding="utf-8") as f:
    CFG = yaml.safe_load(f)
L = CFG["llm"]


def path(*parts):
    """A path relative to the project folder."""
    return os.path.join(ROOT, *parts)


def ask(prompt, system="", json_mode=False, temperature=0.8):
    if L["provider"] == "gemini":
        return _gemini(prompt, system, json_mode, temperature)
    return _ollama(prompt, system, json_mode, temperature)


def _ollama(prompt, system, json_mode, temperature):
    body = {"model": L["ollama_model"], "prompt": prompt, "system": system, "stream": False,
            "options": {"temperature": temperature}}
    if json_mode:
        body["format"] = "json"
    r = requests.post(f"{L['ollama_url']}/api/generate", json=body, timeout=L["timeout"])
    r.raise_for_status()
    return r.json()["response"].strip()


def _gemini(prompt, system, json_mode, temperature):
    key = os.environ.get("GEMINI_API_KEY", "")
    if not key:
        raise RuntimeError("GEMINI_API_KEY is missing in .env")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{L['gemini_model']}:generateContent"
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": temperature}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if json_mode:
        body["generationConfig"]["responseMimeType"] = "application/json"
    r = requests.post(url, json=body, headers={"x-goog-api-key": key}, timeout=L["timeout"])
    r.raise_for_status()
    return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()


def llm_available():
    """Quick check (1 s) whether the LLM can be reached."""
    if L["provider"] == "gemini":
        return bool(os.environ.get("GEMINI_API_KEY"))
    try:
        return requests.get(f"{L['ollama_url']}/api/tags", timeout=1).ok
    except requests.RequestException:
        return False
