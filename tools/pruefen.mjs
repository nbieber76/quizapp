// Prüft alle Testpakete gegen Schema 1. Aufruf: node tools/pruefen.mjs
import { readFileSync, readdirSync } from "node:fs";
import { check } from "../schema.js";
const dir = new URL("../tests/", import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, dir), "utf8")), err = [], seen = new Map();
const list = read("index.json").tests;
for (const f of readdirSync(dir)) if (f !== "index.json" && !list.some(t => t.file === f)) err.push(`${f}: fehlt in index.json`);
if (new Set(list.map(t => t.id)).size !== list.length) err.push("index.json: Test doppelt eingetragen");
for (const t of list) {
  const d = read(t.file);
  if (d.id !== t.id || t.file !== t.id + ".json") err.push(`${t.id}: id oder Dateiname passt nicht`);
  if (d.questions.length !== t.count) err.push(`${t.id}: ${d.questions.length} Fragen statt ${t.count}`);
  for (const e of check(d)) err.push(`${t.id}${e.q < 0 ? "" : "/" + d.questions[e.q].id}: ${e.text}`);
  for (const q of d.questions) { const k = q.prompt.toLowerCase(), at = `${t.id}/${q.id}`; if (seen.has(k) && !seen.get(k).startsWith(t.id + "/")) err.push(`${at}: gleiche Frage wie ${seen.get(k)}`); seen.set(k, at); }
}
console.log(err.length ? err.join("\n") : `${list.length} Test(s), ${seen.size} Fragen: in Ordnung`); process.exit(err.length ? 1 : 0);
