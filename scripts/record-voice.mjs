// Records Mariam's missing Georgian lines and chat answers with ElevenLabs, once, into
// public/assistant/voice/ (committed; the site never calls ElevenLabs and holds no key).
//
//   ELEVENLABS_API_KEY=… ELEVENLABS_VOICE_ID=… node scripts/record-voice.mjs [--dry-run]
//
// Scripted lines (LINES) without a recording become <line>-ka.mp3 and are marked "local" in
// src/data/voice.json. Chat answers (SPOKEN_ANSWERS) become t-<hash>.mp3, listed in
// src/data/voice-answers.json; an answer whose words change later gets a new hash and stays
// silent until this script runs again. Files that already exist are kept, so a rerun only pays
// for what is new.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { createJiti } from "jiti";

const root = new URL("../", import.meta.url);
const jiti = createJiti(import.meta.url, { alias: { "@": new URL("src", root).pathname } });
const { LINES, textVoiceId } = await jiti.import("../src/data/assistant.ts");
const { SPOKEN_ANSWERS } = await jiti.import("../src/data/chat.ts");

const dry = process.argv.includes("--dry-run");
const key = process.env.ELEVENLABS_API_KEY;
const voiceId = process.env.ELEVENLABS_VOICE_ID;
// Eleven v3 is the ElevenLabs model that speaks Georgian.
const model = process.env.ELEVENLABS_MODEL || "eleven_v3";
if (!dry && (!key || !voiceId)) {
  console.error("Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID (or pass --dry-run).");
  process.exit(1);
}

const dir = new URL("public/assistant/voice/", root);
await mkdir(dir, { recursive: true });
const voicePath = new URL("src/data/voice.json", root);
const answersPath = new URL("src/data/voice-answers.json", root);
const voice = JSON.parse(await readFile(voicePath, "utf8"));
const exists = (name) =>
  access(new URL(`${name}.mp3`, dir)).then(
    () => true,
    () => false,
  );

const jobs = [];
for (const [id, line] of Object.entries(LINES)) if (!(`${id}-ka` in voice)) jobs.push({ name: `${id}-ka`, text: line.ka, line: id });
const answers = [...new Set(SPOKEN_ANSWERS.map((l) => l.ka))];
for (const text of answers) jobs.push({ name: textVoiceId(text), text, answer: true });

let chars = 0;
const recorded = [];
for (const job of jobs) {
  if (await exists(job.name)) {
    recorded.push(job);
    continue;
  }
  chars += job.text.length;
  if (dry) {
    console.log(`would record ${job.name} (${job.text.length} chars): ${job.text}`);
    continue;
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text: job.text, model_id: model }),
  });
  if (!res.ok) {
    console.error(`${job.name}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    continue;
  }
  await writeFile(new URL(`${job.name}.mp3`, dir), Buffer.from(await res.arrayBuffer()));
  console.log(`recorded ${job.name} (${job.text.length} chars)`);
  recorded.push(job);
}

if (!dry) {
  for (const job of recorded) if (job.line) voice[job.name] = "local";
  await writeFile(voicePath, JSON.stringify(voice, null, 2) + "\n");
  const ids = recorded.filter((j) => j.answer).map((j) => j.name);
  await writeFile(answersPath, JSON.stringify([...new Set(ids)].sort(), null, 2) + "\n");
}
console.log(`${dry ? "to record" : "recorded"}: ${chars} characters; ${recorded.filter((j) => j.answer).length}/${answers.length} answers have a voice`);
