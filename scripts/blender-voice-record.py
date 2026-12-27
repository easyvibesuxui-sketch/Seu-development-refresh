#!/usr/bin/env python3
"""Records Mariam's sentences for /assistant-g-blender/ (AIL-342) with ElevenLabs eleven_v3, premade
voice "Jessica" (the voice of G's recorded answers), through the team's Composio connection.

    python3 scripts/blender-voice-record.py <corpus.json> [--max N] [--lang ka|en] [--engine eleven|edge]

corpus.json comes from scripts/blender-voice-corpus.ts. One mp3 per sentence goes to
public/assistant-g-blender/voice/<lang>-<fnv>.mp3 (the browser computes the same name, see
src/components/assistant-g-blender/voice.ts); src/data/blender-voice.json lists the recorded names.
Finished files are skipped, so a cut-off run just continues. Needs the ai-voiceover skill's scripts
(mcpcall.py, tts.py) on AIVO_SCRIPTS. Numbers are spoken as Georgian words (displayed text unchanged).

--engine edge: free Microsoft neural voices through edge-tts (ka-GE-EkaNeural, a native Georgian woman,
and en-US-AvaNeural), used when the free ElevenLabs quota is spent; EDGE_TTS points at the binary.
"""
import json, os, re, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.environ.get("AIVO_SCRIPTS", os.path.expanduser("~/.hermes/profiles/ceo/skills/media/ai-voiceover/scripts")))
import mcpcall as m  # noqa: E402
from tts import tts  # noqa: E402

VOICE = "cgSgspJ2msm6clMCkdW9"  # Jessica (premade)
ENGINE = sys.argv[sys.argv.index("--engine") + 1] if "--engine" in sys.argv else "eleven"
EDGE = os.environ.get("EDGE_TTS", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/venv-tts/bin/edge-tts"))
EDGE_VOICE = {"ka": "ka-GE-EkaNeural", "en": "en-US-AvaNeural"}
FF = os.environ.get("FFMPEG", "/home/paperclip/.hermes/tools/ffmpeg-9.0.1-linux-x64/bin/ffmpeg")
OUT = os.path.join(ROOT, "public", "assistant-g-blender", "voice")
LIST = os.path.join(ROOT, "src", "data", "blender-voice.json")
TARGET_LUFS = -17.0
os.makedirs(OUT, exist_ok=True)


def key(lang, s):
    """FNV-1a 32 over UTF-16 code units of 'lang|sentence', base 36 (as voice.ts)."""
    h = 0x811C9DC5
    data = f"{lang}|{s}".encode("utf-16-le")
    for i in range(0, len(data), 2):
        h ^= data[i] | (data[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    b = ""
    while True:
        h, r = divmod(h, 36)
        b = digits[r] + b
        if not h:
            break
    return f"{lang}-{b}"


# Dynamic sentences (counts of search results, lit models) are not pre-recorded.
DYNAMIC = re.compile(r"^(?:ვიპოვე \d|I found \d|პირველი \d+ მაკეტ|I've lit the first \d)")

U = ["", "ერთი", "ორი", "სამი", "ოთხი", "ხუთი", "ექვსი", "შვიდი", "რვა", "ცხრა", "ათი", "თერთმეტი",
     "თორმეტი", "ცამეტი", "თოთხმეტი", "თხუთმეტი", "თექვსმეტი", "ჩვიდმეტი", "თვრამეტი", "ცხრამეტი"]
T = {1: "ოც", 2: "ორმოც", 3: "სამოც", 4: "ოთხმოც"}
H = {1: "ას", 2: "ორას", 3: "სამას", 4: "ოთხას", 5: "ხუთას", 6: "ექვსას", 7: "შვიდას", 8: "რვაას", 9: "ცხრაას"}


def w(n):
    n = int(n)
    if n == 0:
        return "ნული"
    if n < 20:
        return U[n]
    if n < 100:
        t, r = divmod(n, 20)
        return T[t] + ("ი" if r == 0 else "და" + U[r])
    if n < 1000:
        h, r = divmod(n, 100)
        return H[h] + ("ი" if r == 0 else " " + w(r))
    th, r = divmod(n, 1000)
    head = "ათას" if th == 1 else w(th) + " ათას"
    return head + ("ი" if r == 0 else " " + w(r))


def stem(word):
    return word[:-1] if word.endswith("ი") else word


KA = [
    ("+995 596 70 70 70", "ხუთას ოთხმოცდათექვსმეტი, სამოცდაათი, სამოცდაათი, სამოცდაათი"),
    ("info@seudevelopment.ge", "info ეთ seudevelopment წერტილი ge"),
    ("109-ვე", "ას ცხრავე"),
    (" (2019) და ვასილისკო (2021)", ", ორი ათას ცხრამეტი, და ვასილისკო, ორი ათას ოცდაერთი,"),
    ("2019 წელს", "ორი ათას ცხრამეტ წელს"), ("2023 წელს", "ორი ათას ოცდასამ წელს"), ("2026 წელს", "ორი ათას ოცდაექვს წელს"),
    ("800 მეტრშია, ფეხით 7 წუთში", "რვაას მეტრშია, ფეხით შვიდ წუთში"),
    ("0.7 კმ-ში", "შვიდას მეტრში"), ("1.4 კმ-ში", "ათას ოთხას მეტრში"), ("3.1 კმ-ში", "სამი ათას ას მეტრში"), ("2.3 კმ-ში", "ორი ათას სამას მეტრში"),
    ("2 ჰექტარამდე", "ორ ჰექტარამდე"),
    ("№139, №176 და №90 და საბავშვო ბაღები №37 და №163", "ნომერი ას ოცდაცხრამეტი, ას სამოცდათექვსმეტი და ოთხმოცდაათი, და საბავშვო ბაღები ნომერი ოცდაჩვიდმეტი და ას სამოცდასამი"),
    ("31.5 მ² სტუდიოდან 183 მ² ოთხსაძინებლიან", "ოცდათერთმეტნახევარი კვადრატული მეტრის სტუდიოდან ას ოთხმოცდასამი კვადრატული მეტრის ოთხსაძინებლიან"),
    ("3.0 მ ჭერით", "სამმეტრიანი ჭერით"),
    ("24-საათიანი", "ოცდაოთხსაათიანი"),
    ("5, 8 და 12 სართულით, 116 ბინით", "ხუთი, რვა და თორმეტი სართულით, ას თექვსმეტი ბინით"),
    ("1 კილომეტრშია", "ერთ კილომეტრშია"), ("4 კილომეტრშია", "ოთხ კილომეტრშია"), ("20–30 წუთში", "ოციდან ოცდაათ წუთამდე"),
    ("ავტობუსები 101, 303, 309 და 346", "ავტობუსები ას ერთი, სამას სამი, სამას ცხრა და სამას ორმოცდაექვსი"),
    ("10%-მდე", "ათ პროცენტამდე"),
    ("12.9-დან 343.4 მ²-მდე", "დაახლოებით ცამეტიდან სამას ორმოცდასამ კვადრატულ მეტრამდე"),
    ("1.5–2 კილომეტრშია, ფეხით დაახლოებით 15 წუთში", "ერთნახევრიდან ორ კილომეტრამდეა, ფეხით დაახლოებით თხუთმეტ წუთში"),
    (" II და III", " ორი და სამი"),
    ("მე-2", "მეორე"), ("მე-3", "მესამე"), ("მე-4", "მეოთხე"), ("მე-5", "მეხუთე"), ("მე-6", "მეექვსე"), ("მე-7", "მეშვიდე"),
    ("მე-8", "მერვე"), ("მე-9", "მეცხრე"), ("მე-10", "მეათე"),
    ("SEU", "სეუ"), ("სეუ-ს", "სეუს"), ("სეუ-სთან", "სეუსთან"),
    (" — ", ", "), ("„", ""), ("“", ""), (" (", ", "), (")", ""),
]

EN = [
    ("+995 596 70 70 70", "plus nine nine five, five nine six, seventy, seventy, seventy"),
    ("info@seudevelopment.ge", "info at seudevelopment dot g e"),
    ("Q1 2027", "the first quarter of 2027"), ("Q2 2026", "the second quarter of 2026"),
    (" m²", " square metres"), ("m²", " square metres"), ("3.0 m ", "three-metre "), (" km", " kilometres"),
    ("Nos.", "numbers"), ("No.", "number"), ("№", "number "), ("24/7", "twenty-four seven"), ("%", " percent"),
    ("SEU", "S E U"), (" — ", ", "), ("“", ""), ("”", ""), (" (", ", "), (")", ""),
]


def spoken(lang, s):
    if lang == "en":
        for a, b in EN:
            s = s.replace(a, b)
        return s
    for a, b in KA:
        s = s.replace(a, b)
    s = re.sub(r"(?<![-\w.])(\d{4}) (წლ\w*)", lambda g: f"{w(g.group(1))} {g.group(2)}", s)
    s = re.sub(r"(?<![-\w])(\d+)-(\w+)", lambda g: stem(w(g.group(1))) + g.group(2), s)
    s = re.sub(r"(?<![-\w])(\d+)(?!\d|[.,]\d)", lambda g: w(g.group(1)), s)
    return s


def chunks(t, limit):
    parts = [p.strip() for p in re.findall(r".+?(?:[.!?;:](?=\s|$)|$)\s*", t) if p.strip()]
    out = []
    for p in parts:
        if len(p) <= limit:
            out.append(p)
            continue
        cur = ""
        for s in re.findall(r".+?(?:,(?=\s)|$)\s*", p):
            if cur and len(cur) + len(s) > limit:
                out.append(cur.strip())
                cur = ""
            cur += s
        if cur.strip():
            out.append(cur.strip())
    merged = []
    for c in out:
        if merged and len(merged[-1]) + len(c) + 1 <= limit and (len(c) < 18 or len(merged[-1]) < 18):
            merged[-1] += " " + c
        else:
            merged.append(c)
    return merged


def lufs(path):
    r = subprocess.run([FF, "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    vals = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(vals[-1]) if vals else None


def record(lang, sentence, out):
    tmp = tempfile.mkdtemp(dir=os.environ.get("TMPDIR"))
    files = []

    def rec(c, depth=0):
        f = os.path.join(tmp, f"{len(files):02d}.mp3")
        cost, how = tts(VOICE, c, f, fmt="mp3_22050_32")
        if how == "inline":
            files.append(f)
            return
        if depth > 2:
            raise RuntimeError(f"too long even split: {c[:40]}")
        mid = len(c) // 2
        sp = min((i for i, ch in enumerate(c) if ch == " "), key=lambda i: abs(i - mid))
        rec(c[:sp].strip(), depth + 1)
        rec(c[sp:].strip(), depth + 1)

    if ENGINE == "edge":
        f = os.path.join(tmp, "00.mp3")
        subprocess.run([EDGE, "-v", EDGE_VOICE[lang], "-t", spoken(lang, sentence), "--write-media", f], check=True, capture_output=True, timeout=120)
        files.append(f)
    else:
        for c in chunks(spoken(lang, sentence), 55 if lang == "ka" else 80):
            rec(c)
    lst = os.path.join(tmp, "list.txt")
    open(lst, "w").write("".join(f"file '{f}'\n" for f in files))
    joined = os.path.join(tmp, "joined.wav")
    subprocess.run([FF, "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-ac", "1", "-ar", "22050", joined], check=True)
    L = lufs(joined) or TARGET_LUFS
    gain = max(-12.0, min(12.0, TARGET_LUFS - L))
    subprocess.run([FF, "-loglevel", "error", "-y", "-i", joined, "-af", f"volume={gain:.2f}dB,alimiter=limit=0.95",
                    "-ac", "1", "-b:a", "48k", out], check=True)


def main():
    corpus = json.load(open(sys.argv[1]))
    mx = int(sys.argv[sys.argv.index("--max") + 1]) if "--max" in sys.argv else 10 ** 9
    langs = [sys.argv[sys.argv.index("--lang") + 1]] if "--lang" in sys.argv else ["ka", "en"]
    if ENGINE != "edge":
        m.init()
    done = 0
    chars = 0
    for lang in langs:
        for s in corpus[lang]:
            if DYNAMIC.search(s):
                continue
            k = key(lang, s)
            out = os.path.join(OUT, k + ".mp3")
            if os.path.exists(out):
                continue
            if done >= mx:
                break
            for attempt in range(3):
                try:
                    record(lang, s, out)
                    break
                except Exception as e:  # noqa: BLE001
                    print("RETRY", k, attempt, str(e)[:200], flush=True)
                    if "quota" in str(e).lower() or "limit" in str(e).lower():
                        raise
            done += 1
            chars += len(s)
            print("OK", k, len(s), s[:60], flush=True)
            names = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith(".mp3"))
            json.dump(names, open(LIST, "w"), indent=0)
    names = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith(".mp3"))
    json.dump(names, open(LIST, "w"), indent=0)
    print("DONE", done, "chars", chars, "total files", len(names), flush=True)


if __name__ == "__main__":
    main()
