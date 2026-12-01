@echo off
rem Start Crescendo Island: the character server also serves the game.
cd /d "%~dp0"
start "" http://127.0.0.1:8000
.venv\Scripts\python server\api.py
