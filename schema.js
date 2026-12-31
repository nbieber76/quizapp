// Regeln für Testpakete (Schema 1). Genutzt vom Editor und von tools/pruefen.mjs.
export const RESERVED = ["training", "lernstand", "fehler", "index"];
export const TYPES = { single: "Eine richtige Antwort", multi: "Mehrere richtige Antworten", truefalse: "Richtig oder falsch", match: "Zuordnung", order: "Reihenfolge", number: "Zahl", text: "Texteingabe" };
const full = a => Array.isArray(a) && a.every(s => typeof s === "string" && s.trim());
const uniq = a => new Set(a).size === a.length;
const idx = (a, n) => Array.isArray(a) && a.length > 0 && uniq(a) && a.every(i => Number.isInteger(i) && i >= 0 && i < n);
const options = (q, min) => !full(q.options) || q.options.length < min ? `mindestens ${min} ausgefüllte Antworten nötig` : q.options.length > 8 ? "höchstens 8 Antworten möglich" : !uniq(q.options) ? "zwei Antworten sind gleich" : !idx(q.answer, q.options.length) ? "richtige Antwort markieren" : "";
const rules = {
  single: q => options(q, 2) || (q.answer.length !== 1 ? "genau eine Antwort muss richtig sein" : ""),
  multi: q => options(q, 3),
  truefalse: q => typeof q.answer === "boolean" ? "" : "Richtig oder Falsch wählen",
  match: q => !Array.isArray(q.pairs) || q.pairs.length < 2 || !q.pairs.every(p => p.length === 2 && full(p)) ? "mindestens 2 ausgefüllte Paare nötig" : !uniq(q.pairs.map(p => p[0])) ? "zwei Begriffe sind gleich" : "",
  order: q => !full(q.items) || q.items.length < 3 ? "mindestens 3 ausgefüllte Einträge nötig" : !uniq(q.items) ? "zwei Einträge sind gleich" : "",
  number: q => !Number.isFinite(q.answer) ? "Zahl als Lösung nötig" : q.tolerance != null && !(q.tolerance >= 0) ? "Toleranz darf nicht negativ sein" : "",
  text: q => full(q.accept) && q.accept.length ? "" : "mindestens eine zulässige Antwort nötig"
};
/** Liefert Fehler als [{ q: Index der Frage oder -1, text }]. */
export function check(t) {
  const err = [], add = (q, text) => err.push({ q, text }), has = s => typeof s === "string" && s.trim();
  if (!/^[a-z0-9-]+$/i.test(t.id || "") || RESERVED.includes(t.id)) add(-1, "Kennung: nur Buchstaben, Ziffern und Bindestriche, kein reserviertes Wort");
  if (!has(t.title)) add(-1, "Titel fehlt");
  if (!/^\d{4}-\d\d-\d\d$/.test(t.date || "")) add(-1, "Datum fehlt");
  if (!Array.isArray(t.questions) || !t.questions.length) { add(-1, "Der Test enthält keine Fragen"); return err; }
  if (!uniq(t.questions.map(q => q.id))) add(-1, "Zwei Fragen haben dieselbe Kennung");
  const seen = new Map();
  t.questions.forEach((q, i) => {
    if (!/^[\w-]+$/.test(q.id || "")) add(i, "Kennung fehlt");
    if (!has(q.prompt)) add(i, "Fragetext fehlt");
    if (!has(q.explanation)) add(i, "Erklärung fehlt");
    if (!has(q.area)) add(i, "Thema fehlt");
    if (![1, 2, 3].includes(q.level)) add(i, "Schwierigkeit fehlt");
    if (!has(q.source?.title) || !/^https:\/\/\S+$/.test(q.source?.url || "")) add(i, "Quelle braucht Titel und https-Adresse");
    const e = rules[q.type] ? rules[q.type](q) : "unbekannter Fragetyp"; if (e) add(i, e);
    const k = (q.prompt || "").toLowerCase().trim(); if (k && seen.has(k)) add(i, `gleiche Frage wie Nummer ${seen.get(k) + 1}`); else seen.set(k, i);
  });
  return err;
}
