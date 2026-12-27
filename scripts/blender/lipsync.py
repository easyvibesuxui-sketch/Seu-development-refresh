#!/usr/bin/env python3
"""Mouth timing for Mariam (assistant G, Blender version): runs Rhubarb Lip Sync (phonetic
recogniser, works for Georgian) on every recorded voice file and writes one compact JSON:
{ "<folder>/<name>": [[seconds, "A".."H"|"X"], ...] }. Usage: lipsync.py <out.json>"""
import json, os, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RHUBARB = os.path.expanduser("~/.local/Rhubarb-Lip-Sync-1.13.0-Linux/rhubarb")
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
DIRS = ["assistant-g/voice", "assistant/voice", "assistant-g-blender/voice"]

out_path = sys.argv[1]
result = {}
if os.path.exists(out_path):
    result = json.load(open(out_path))
tmp = tempfile.mkdtemp()
for d in DIRS:
    folder = os.path.join(ROOT, "public", d)
    if not os.path.isdir(folder):
        continue
    for name in sorted(os.listdir(folder)):
        if not name.endswith(".mp3"):
            continue
        key = f"{d.split('/')[0]}/{name[:-4]}"
        if key in result:
            continue
        wav = os.path.join(tmp, "a.wav")
        subprocess.run([FFMPEG, "-loglevel", "error", "-y", "-i", os.path.join(folder, name), "-ac", "1", "-ar", "16000", wav], check=True)
        js = subprocess.run(["nice", "-n", "12", RHUBARB, "-q", "-r", "phonetic", "-f", "json", wav], check=True, capture_output=True, text=True).stdout
        cues = json.loads(js)["mouthCues"]
        result[key] = [[round(c["start"], 2), c["value"]] for c in cues]
        json.dump(result, open(out_path, "w"), separators=(",", ":"))
        print(key, len(cues), flush=True)
print("done", len(result))
