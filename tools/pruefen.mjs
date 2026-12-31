// Prüft alle Testpakete gegen Schema 1. Aufruf: node tools/pruefen.mjs
import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("../tests/", import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, dir), "utf8")), err = [], seen = new Map();
const list = read("index.json").tests, idx = (a, n) => Array.isArray(a) && a.length && new Set(a).size === a.length && a.every(i => Number.isInteger(i) && i >= 0 && i < n), uniq = a => new Set(a).size === a.length;
const rules = {
  single: q => q.options?.length >= 2 && uniq(q.options) && idx(q.answer, q.options.length) && q.answer.length === 1,
  multi: q => q.options?.length >= 3 && uniq(q.options) && idx(q.answer, q.options.length), truefalse: q => typeof q.answer === "boolean",
  match: q => q.pairs?.length >= 2 && q.pairs.every(p => p.length === 2) && uniq(q.pairs.map(p => p[0])), order: q => q.items?.length >= 3 && uniq(q.items),
  number: q => Number.isFinite(q.answer), text: q => q.accept?.length > 0 };
for (const f of readdirSync(dir)) if (f !== "index.json" && !list.some(t => t.file === f)) err.push(`${f}: fehlt in index.json`);
for (const t of list) {
  const d = read(t.file), at = q => `${t.id}/${q.id}`;
  if (!/^[a-z0-9-]+$/i.test(t.id) || ["training", "lernstand"].includes(t.id) || d.id !== t.id || t.file !== t.id + ".json") err.push(`${t.id}: id oder Dateiname passt nicht`);
  if (d.questions.length !== t.count) err.push(`${t.id}: ${d.questions.length} Fragen statt ${t.count}`);
  if (!uniq(d.questions.map(q => q.id))) err.push(`${t.id}: doppelte Fragen-id`);
  for (const q of d.questions) {
    if (!q.prompt || !q.explanation || !q.area || ![1, 2, 3].includes(q.level)) err.push(`${at(q)}: Pflichtfeld fehlt`);
    if (!/^https:\/\//.test(q.source?.url || "") || !q.source.title) err.push(`${at(q)}: Quelle fehlt`);
    if (!rules[q.type]?.(q)) err.push(`${at(q)}: Aufbau für „${q.type}“ ungültig`);
    const k = q.prompt.toLowerCase(); if (seen.has(k)) err.push(`${at(q)}: gleiche Frage wie ${seen.get(k)}`); seen.set(k, at(q));
  }
}
console.log(err.length ? err.join("\n") : `${list.length} Test(s), ${seen.size} Fragen: in Ordnung`); process.exit(err.length ? 1 : 0);
