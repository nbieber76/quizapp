/* Fünfzig – themenneutrale Test-App. Inhalte kommen ausschließlich aus tests/*.json. */
"use strict";
{
const $ = s => document.querySelector(s), main = $("#main"), top_ = $("#top");
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// Fachbegriffe wie `tool_use` bleiben reiner Text; Links nur mit https
const href = u => /^https:\/\//.test(u) ? esc(u) : "#";
const store = {
  mem: {},
  get(k, d) { try { const v = localStorage.getItem("f50:" + k); return v ? JSON.parse(v) : d; } catch { return this.mem[k] ?? d; } },
  set(k, v) { this.mem[k] = v; try { localStorage.setItem("f50:" + k, JSON.stringify(v)); } catch {} },
  del(k) { delete this.mem[k]; try { localStorage.removeItem("f50:" + k); } catch {} }
};
const shuffle = a => { a = [...a]; for (let i = a.length; i > 1;) { const j = Math.floor(Math.random() * i--); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const range = n => [...Array(n).keys()];
const embedded = window.self !== window.top;   // z. B. Vorschau in Claude: dort gibt es keinen teilbaren Link
const dateDe = d => d.split("-").reverse().map(Number).join(".");
let index = [], test = null, run = null, tick = 0;

const load = async f => { const r = await fetch("tests/" + f); if (!r.ok) throw Error(r.status); return r.json(); };

/* ---------- Auswertung je Fragetyp ---------- */
const norm = s => String(s).toLowerCase().trim().replace(/[„“"'`.]+$|^[„“"'`]+/g, "").replace(/\s*([+\-_])\s*/g, "$1").replace(/\s+/g, " ");
const toNum = s => { s = String(s).trim().replace(/\s/g, ""); if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); s = s.replace(",", "."); return /^-?\d+(\.\d+)?$/.test(s) ? +s : NaN; };
const same = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const blank = (q, v) => v == null || v === "" || (Array.isArray(v) && (q.type === "match" ? v.length < q.pairs.length || [...v].some(x => x == null) : !v.length));
const correct = (q, v) => !blank(q, v) && ({
  single: () => v[0] === q.answer[0], multi: () => same(v, q.answer), truefalse: () => v[0] === (q.answer ? 0 : 1),
  match: () => q.pairs.every((p, i) => p[1] === q.pairs[v[i]][1]), order: () => v.every((x, i) => x === i),
  number: () => Math.abs(toNum(v) - q.answer) <= (q.tolerance || 0) + 1e-9, text: () => q.accept.some(a => norm(a) === norm(v))
}[q.type])();
const hint = { single: "Eine Antwort ist richtig.", multi: "Mehrere Antworten können richtig sein. Es zählt nur die vollständige Auswahl.", truefalse: "Stimmt die Aussage?", match: "Wähle zu jedem Begriff die passende Beschreibung.", order: "Bringe die Einträge mit den Pfeilen in die richtige Reihenfolge.", number: "Gib eine Zahl ein.", text: "Gib den Begriff ein. Groß- und Kleinschreibung spielt keine Rolle." };
const byId = id => test.questions.find(q => q.id === id);
const save = () => store.set("run:" + test.id, run);

function newRun(mode, ids) {
  run = { mode, order: shuffle(ids || test.questions.map(q => q.id)), opts: {}, ans: {}, shown: {}, pos: 0, sec: 0, finished: false, repeat: !!ids };
  for (const q of test.questions) setOpts(q);
  save();
}
const size = q => q.type === "match" ? q.pairs.length : (q.items || q.options || []).length;
const sig = q => { let h = 5381; for (const c of JSON.stringify([q.type, q.options || q.pairs || q.items || 0])) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h; };
function setOpts(q) {
  let o = shuffle(range(size(q)));
  if (q.type === "order") while (o.every((x, i) => x === i)) o = shuffle(o);
  run.opts[q.id] = o; (run.sig ??= {})[q.id] = sig(q);
}
function reconcile() {   // gespeicherten Lauf an einen inzwischen bearbeiteten Test anpassen
  if (!run) return;
  const was = run.sig, changed = test.questions.filter(q => was ? was[q.id] !== sig(q) : (run.opts[q.id] || []).length !== size(q) || !run.opts[q.id]);
  const gone = run.order.some(id => !byId(id));
  if (run.finished) { if (gone || changed.some(q => run.order.includes(q.id))) { run = null; store.del("run:" + test.id); } return; }
  if (!was) for (const q of test.questions) if (!changed.includes(q)) (run.sig ??= {})[q.id] = sig(q);
  for (const q of changed) { delete run.ans[q.id]; delete run.shown[q.id]; setOpts(q); }
  run.order = run.order.filter(byId); if (!run.repeat) run.order.push(...test.questions.map(q => q.id).filter(id => !run.order.includes(id)));
  if (!run.order.length) { run = null; store.del("run:" + test.id); return; }
  run.pos = Math.min(run.pos, run.order.length - 1); save();
}

/* ---------- Fehlerkartei: falsch beantwortete Fragen aller Tests, mit wachsenden Abständen ---------- */
const STEPS = [0, 1, 3, 7, 21], LEARNED = STEPS.length, TRAIN = 20;   // Tage bis zur nächsten Wiederholung je Stufe
const day = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-"); };
const key = q => q.id.includes("/") ? q.id : test.id + "/" + q.id;
const cards = () => store.get("cards", {});
const dueCards = () => Object.entries(cards()).filter(([, c]) => c.box < LEARNED && c.due <= day()).sort((a, b) => a[1].due.localeCompare(b[1].due) || a[1].box - b[1].box);
function grade(q, v) {
  const all = cards(), k = key(q), c = all[k], ok = correct(q, v);
  if (ok && (!c || c.box >= LEARNED || c.due > day())) return;         // nie falsch gewesen oder heute schon gewertet
  const box = ok ? c.box + 1 : 0;
  const last = ok ? { v: c.v, skip: c.skip } : { v: v ?? null, skip: blank(q, v) };   // letzte falsche Antwort für die Übersicht
  all[k] = { box, due: day(STEPS[box] || 0), at: Date.now(), q: { ...q, id: k }, ...last };
  store.set("cards", all);
}
function refreshCards(t) {   // korrigierte Fragen in die Kartei übernehmen, gestrichene entfernen
  const all = cards(), now = new Map(t.questions.map(q => [t.id + "/" + q.id, q])); let n = 0;
  for (const k of Object.keys(all)) {
    if (!k.startsWith(t.id + "/")) continue;
    n++; const q = now.get(k); if (!q) { delete all[k]; continue; }
    if (sig(q) !== sig(all[k].q)) all[k].v = null;
    all[k].q = { ...q, id: k };
  }
  if (n) store.set("cards", all);
}
const testOf = k => k.slice(0, k.lastIndexOf("/"));
const missed = id => Object.entries(cards()).filter(([k, c]) => c.box < LEARNED && (!id || testOf(k) === id));
async function refreshAll() {
  const ids = new Set(Object.keys(cards()).map(testOf));
  await Promise.all(index.filter(t => ids.has(t.id)).map(t => load(t.file).then(refreshCards).catch(() => {})));
}
function training() {
  const saved = store.get("trainingTest", null), old = store.get("run:training", null), due = dueCards();
  if (saved && old && !old.finished) { test = saved; run = old; return question(true); }
  if (!due.length) { location.hash = ""; return; }
  test = { id: "training", title: "Fehlertraining", questions: due.slice(0, TRAIN).map(([, c]) => c.q) };
  store.set("trainingTest", test); newRun("now"); question(true);
}

/* ---------- Übersicht: falsche und übersprungene Fragen ---------- */
let missedKeys = [];
async function missedView(id) {
  test = run = null; document.title = "Falsche und übersprungene Fragen";
  top_.innerHTML = `<button class="link" data-home>Alle Tests</button><h1>Falsche und übersprungene Fragen</h1>`;
  main.innerHTML = "<p>Fragen werden geladen …</p>"; const here = location.hash;
  await refreshAll(); if (location.hash !== here) return;
  const all = cards(), ids = [...new Set([...index.map(t => t.id), ...Object.keys(all).map(testOf)])];
  const name = i => (index.find(t => t.id === i) || {}).title || "Entfernter Test (" + i + ")";
  main.innerHTML = `<div class="filter"><label>Test<select id="f-test"><option value="">Alle Tests</option>${ids.map(i => `<option value="${esc(i)}" ${i === id ? "selected" : ""}>${esc(name(i))}</option>`).join("")}</select></label>
  <label>Anzeigen<select id="f-kind"><option value="open">Falsch und übersprungen</option><option value="wrong">Nur falsch beantwortet</option><option value="skip">Nur übersprungen</option><option value="done">Inzwischen gelernt</option></select></label></div><div id="missed"></div>`;
  $("#f-test").onchange = e => { history.replaceState(null, "", "#fehler" + (e.target.value ? "/" + e.target.value : "")); missedList(name); };
  $("#f-kind").onchange = () => missedList(name);
  missedList(name);
}
function given(k, c) {   // Karten aus älteren App-Versionen kennen die gegebene Antwort noch nicht
  if ("skip" in c && c.skip !== undefined) return [c.v, c.skip];
  const r = store.get("run:" + testOf(k)), v = r && r.finished ? r.ans[k.slice(k.lastIndexOf("/") + 1)] : undefined;
  return r && r.finished ? [correct(c.q, v) ? null : v, blank(c.q, v)] : [null, false];
}
function missedList(name) {
  const id = $("#f-test").value, kind = $("#f-kind").value, all = cards();
  const rows = Object.entries(all).filter(([k]) => !id || testOf(k) === id).map(([k, c]) => { const [v, skip] = given(k, c); return { k, c, v, skip, done: c.box >= LEARNED }; })
    .filter(x => kind === "done" ? x.done : !x.done && (kind === "open" || (kind === "skip") === x.skip));
  missedKeys = rows.map(x => x.k);
  const groups = [...new Set(rows.map(x => testOf(x.k)))];
  $("#missed").innerHTML = rows.length ? `<p role="status">${rows.length === 1 ? "Eine Frage" : rows.length + " Fragen"}. Tippe auf eine Frage, um Antwort und Erklärung zu sehen.</p><div class="row"><button class="btn main" data-act="trainThese">${rows.length === 1 ? "Diese Frage" : "Diese " + rows.length + " Fragen"} üben</button></div>`
    + groups.map(g => `${id ? "" : `<h2>${esc(name(g))}</h2>`}${rows.filter(x => testOf(x.k) === g).map(({ c, v, skip, done }) => `<details><summary><span class="${done ? "fix" : "bad"}">${done ? "Gelernt" : skip ? "Übersprungen" : "Falsch"}:</span> ${esc(c.q.prompt)}</summary>${optHtml(c.q, v, true, range(size(c.q)))}${explainText(c.q)}</details>`).join("")}`).join("")
    : `<p role="status">${kind === "done" ? "Noch keine Frage gelernt. Dafür musst du sie nach 0, 1, 3, 7 und 21 Tagen richtig beantworten." : "Hier ist nichts offen. Falsche Fragen erscheinen sofort, übersprungene nach der Auswertung eines Tests."}</p>`;
}

/* ---------- Ansichten ---------- */
const sheet = (big) => `<div class="sheet ${big ? "big" : ""}" role="group" aria-label="Alle Fragen">` + run.order.map((id, i) => {
  const q = byId(id), v = run.ans[id], open = run.finished || run.shown[id];
  const c = open ? (correct(q, v) ? "ok" : "no") : blank(q, v) || (q.type === "order" && !v) ? "" : "done";
  const t = open ? (c === "ok" ? "richtig" : "falsch") : c ? "beantwortet" : "offen";
  return `<button data-go="${i}" class="${c} ${!run.finished && i === run.pos ? "now" : ""}" aria-label="Frage ${i + 1}, ${t}">${i + 1}</button>`; }).join("") + "</div>";

function home() {
  test = run = null; document.title = "Fünfzig";
  const hist = store.get("hist", []);
  top_.innerHTML = `<h1>Fünfzig</h1><p>Jeden Tag ein Test mit 50 Fragen. Einmal geladen, läuft er auch ohne Netz.</p>`;
  const list = [...index].sort((a, b) => b.date.localeCompare(a.date));
  const all = Object.values(cards()), openC = all.filter(c => c.box < LEARNED), due = dueCards().length, tr = store.get("run:training"), going = tr && !tr.finished;
  const nextDue = openC.map(c => c.due).sort()[0];
  main.innerHTML = (all.length ? `<section class="train"><h2>Fehlertraining</h2><p>${openC.length ? `${openC.length === 1 ? "Eine Frage" : openC.length + " Fragen"} in der Kartei, ${due ? due + " heute fällig" : "die nächste ist am " + dateDe(nextDue) + " fällig"}.` : "Alle Fragen aus der Kartei sitzen."} ${all.length - openC.length ? (all.length - openC.length) + " gelernt." : ""}</p><div class="row">${going || due ? `<button class="btn main" data-act="train">${going ? `Weiter mit Frage ${tr.pos + 1} von ${tr.order.length}` : due === 1 ? "Eine Frage üben" : Math.min(due, TRAIN) + " Fragen üben"}</button> ` : ""}<a class="btn" href="#fehler">Fragen ansehen</a></div></section>` : "") + (list.length ? list.map(t => {
    const r = store.get("run:" + t.id), best = hist.filter(h => h.id === t.id && !h.repeat).map(h => h.ok / h.n);
    const st = r && !r.finished ? `Frage ${r.pos + 1} von ${r.order.length}` : best.length ? Math.round(100 * Math.max(...best)) + " %" : "Neu";
    return `<a class="test" href="#${esc(t.id)}"><b>${esc(t.title)}</b><em>${st}</em><span>${dateDe(t.date)}, ${+t.count} Fragen</span></a>${miss(t.id)}`; }).join("")
    : "<p>Noch kein Test vorhanden. Öffne die App einmal mit Internetverbindung, dann werden die Tests geladen.</p>") + `<div class="row"><a class="link" href="#fehler">Falsche und übersprungene Fragen</a><button class="link" data-act="data">Lernstand sichern oder übertragen</button>${embedded ? "" : `<a class="link" href="editor.html">Tests bearbeiten</a>`}</div>`;
}
const miss = id => { const n = missed(id).length; return n ? `<a class="link miss" href="#fehler/${esc(id)}">${n === 1 ? "Eine Frage" : n + " Fragen"} falsch oder übersprungen</a>` : ""; };

function start() {
  document.title = test.title;
  top_.innerHTML = `<button class="link" data-home>Alle Tests</button><h1>${esc(test.title)}</h1><p>${test.questions.length} Fragen, Stand der Inhalte: ${esc(test.asOf || dateDe(test.date))}</p>`;
  const areas = [...new Set(test.questions.map(q => q.area))], going = run && !run.finished;
  main.innerHTML = `<p>${areas.map(esc).join(", ")}</p>
  <fieldset class="seg"><legend><h2 style="margin-top:8px">Wann willst du die Lösung sehen?</h2></legend>
  <label><input type="radio" name="mode" value="now" ${run && run.mode === "end" ? "" : "checked"}>Nach jeder Frage</label>
  <label><input type="radio" name="mode" value="end" ${run && run.mode === "end" ? "checked" : ""}>Erst in der Auswertung</label></fieldset>
  <div class="row">${going ? `<button class="btn main" data-act="resume">Weiter mit Frage ${run.pos + 1}</button><button class="btn" data-act="new">Neu beginnen</button>` : `<button class="btn main" data-act="new">Test starten</button>`}
  ${run && run.finished ? `<button class="btn" data-act="result">Letzte Auswertung</button>` : ""}</div>${miss(test.id)}<br>
  ${embedded ? "" : `<button class="link" data-act="share">Test weitergeben</button> <span id="msg" role="status"></span>`}`;
}

function optHtml(q, v, open, o = run.opts[q.id]) {
  if (q.type === "truefalse" || q.type === "single" || q.type === "multi") {
    const tf = q.type === "truefalse", texts = tf ? ["Richtig", "Falsch"] : q.options, right = tf ? [q.answer ? 0 : 1] : q.answer, sel = v || [], multi = q.type === "multi";
    return `<fieldset class="${multi ? "multi" : ""}" role="${multi ? "group" : "radiogroup"}" aria-label="Antworten">` + (tf ? [0, 1] : o).map((x, i) => {
      const on = sel.includes(x), ok = right.includes(x), cls = open ? (ok ? "ok" : on ? "no" : "") : "";
      const tag = open ? (ok && on ? "Richtig gewählt" : ok ? "Wäre richtig gewesen" : on ? "Falsch gewählt" : "") : "";
      return `<button class="opt ${cls}" role="${multi ? "checkbox" : "radio"}" aria-checked="${on}" data-opt="${x}" ${open ? "disabled" : ""}><i>${"ABCDEFGH"[i]}</i><span>${esc(texts[x])}${tag ? `<span class="tag">${tag}</span>` : ""}</span></button>`; }).join("") + "</fieldset>";
  }
  if (q.type === "match") return "<fieldset>" + q.pairs.map((p, i) => {
    const c = v && v[i] != null ? v[i] : null;
    if (open) { const ok = c != null && q.pairs[c][1] === p[1]; return `<div class="pair"><label>${esc(p[0])}</label>${ok ? "" : `<div class="bad">${c == null ? "Keine Angabe" : "Falsch: " + esc(q.pairs[c][1])}</div>`}<div class="fix">${esc(p[1])}</div></div>`; }
    return `<div class="pair"><label for="m${i}">${esc(p[0])}</label><div class="pick"><select id="m${i}" data-m="${i}"><option value="">Bitte wählen</option>${o.map(x => `<option value="${x}" ${c === x ? "selected" : ""}>${esc(q.pairs[x][1])}</option>`).join("")}</select><span aria-hidden="true">${c == null ? "Bitte wählen" : esc(q.pairs[c][1])}</span></div></div>`; }).join("") + "</fieldset>";
  if (q.type === "order") { const cur = v || o; return "<fieldset>" + cur.map((x, i) => open
      ? `<div class="ord"><b>${i + 1}.</b><span class="${x === i ? "fix" : "bad"}">${esc(q.items[x])}${x === i ? "" : `<span class="tag">Gehört auf Platz ${x + 1}</span>`}</span></div>`
      : `<div class="ord"><b>${i + 1}.</b><span>${esc(q.items[x])}</span><button data-mv="${i},-1" aria-label="${esc(q.items[x])} nach oben" ${i ? "" : "disabled"}>↑</button><button data-mv="${i},1" aria-label="${esc(q.items[x])} nach unten" ${i < cur.length - 1 ? "" : "disabled"}>↓</button></div>`).join("") + "</fieldset>"; }
  const num = q.type === "number";
  if (open) return `<fieldset><p class="${correct(q, v) ? "fix" : "bad"}">Deine Antwort: ${blank(q, v) ? "keine" : esc(v)}</p>${correct(q, v) ? "" : `<p class="fix">Richtig: ${esc(num ? String(q.answer).replace(".", ",") + " " + (q.unit || "") : q.accept[0])}</p>`}</fieldset>`;
  return `<fieldset class="field"><input id="inp" aria-label="Deine Antwort" inputmode="${num ? "decimal" : "text"}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(v ?? "")}">${num ? `<span>${esc(q.unit || "")}</span>` : ""}</fieldset>`;
}
const explain = (q, ok) => `<div class="expl" role="status"><p><strong>${ok ? "Richtig" : "Falsch"}</strong></p><p>${esc(q.explanation)}</p><p><small>Quelle: <a href="${href(q.source.url)}" target="_blank" rel="noopener">${esc(q.source.title)}</a></small></p></div>`;
const explainText = q => `<div class="expl"><p>${esc(q.explanation)}</p><p><small>Quelle: <a href="${href(q.source.url)}" target="_blank" rel="noopener">${esc(q.source.title)}</a></small></p></div>`;
const flagged = q => store.get("flags", []).includes(key(q));

function question(focus) {
  const id = run.order[run.pos], q = byId(id), v = run.ans[id], open = !!run.shown[id], last = run.pos === run.order.length - 1;
  top_.innerHTML = `<div class="bar"><button class="link" data-act="pause">Pause</button><b>Frage ${run.pos + 1} von ${run.order.length}</b></div>${sheet(false)}`;
  const y = scrollY;
  main.innerHTML = `<small>${esc(q.area)}, ${["", "leicht", "mittel", "schwer"][q.level] || ""}</small><h1 class="q">${esc(q.prompt)}</h1><small>${hint[q.type]}</small>${optHtml(q, v, open)}${open ? explain(q, correct(q, v)) + `<button class="link" data-act="flag">${flagged(q) ? "Als fehlerhaft gemeldet" : "Frage ist fehlerhaft"}</button>` : ""}
  <div class="foot"><div>${run.pos ? `<button class="btn" data-act="back">Zurück</button>` : ""}<button class="btn main" id="next" data-act="next">${label(q, v, open, last)}</button></div></div>`;
  if (focus) { scrollTo(0, 0); main.focus({ preventScroll: true }); } else scrollTo(0, y);
}
const label = (q, v, open, last) => open ? (last ? "Zur Auswertung" : "Weiter") : blank(q, v) && q.type !== "order" ? "Überspringen" : run.mode === "now" ? "Prüfen" : last ? "Zur Auswertung" : "Weiter";
const relabel = () => { const id = run.order[run.pos], q = byId(id); $("#next").textContent = label(q, run.ans[id], run.shown[id], run.pos === run.order.length - 1); };

function next() {
  const id = run.order[run.pos], q = byId(id);
  if (!run.shown[id] && q.type === "order" && !run.ans[id]) run.ans[id] = [...run.opts[id]];
  if (run.mode === "now" && !run.shown[id] && !blank(q, run.ans[id])) { run.shown[id] = 1; grade(q, run.ans[id]); save(); question(); $("#next").focus({ preventScroll: true }); const e = $(".expl"), r = e.getBoundingClientRect(); if (r.bottom > innerHeight - 90) e.scrollIntoView({ block: "center" }); return; }
  if (run.pos < run.order.length - 1) { run.pos++; save(); question(true); } else check();
}
const openIdx = () => run.order.findIndex(id => blank(byId(id), run.ans[id]));
function check() {
  save(); const n = run.order.filter(id => blank(byId(id), run.ans[id])).length;
  if (!n) return finish();
  top_.innerHTML = `<h1>${n === 1 ? "Eine Frage ist" : n + " Fragen sind"} noch offen</h1>${sheet(true)}`;
  main.innerHTML = `<p>Offene Fragen zählen in der Auswertung als falsch.</p><div class="row"><button class="btn main" data-act="open">Offene beantworten</button><button class="btn" data-act="finish">Trotzdem auswerten</button></div>`; scrollTo(0, 0);
}
function finish() {
  for (const id of run.order) if (!run.shown[id]) grade(byId(id), run.ans[id]);
  run.finished = true; save();
  const h = store.get("hist", []); h.push({ id: test.id, ok: run.order.filter(id => correct(byId(id), run.ans[id])).length, n: run.order.length, sec: run.sec, at: Date.now(), repeat: run.repeat }); store.set("hist", h.slice(-500));
  result();
}
const isTr = () => test.id === "training";
function result() {
  const qs = run.order.map(byId), ok = qs.filter(q => correct(q, run.ans[q.id])), wrong = qs.filter(q => !ok.includes(q));
  const areas = [...new Set(test.questions.map(q => q.area))].map(a => { const all = qs.filter(q => q.area === a); return [a, all.filter(q => ok.includes(q)).length, all.length]; }).filter(a => a[2]).sort((a, b) => a[1] / a[2] - b[1] / b[2]);
  top_.innerHTML = `<button class="link" data-home>Alle Tests</button><h1>${ok.length} von ${qs.length} richtig</h1><p>Bearbeitungszeit: ${Math.max(1, Math.round(run.sec / 60))} min. Tippe auf eine Nummer, um die Frage nachzulesen.</p>${sheet(true)}`;
  const flags = store.get("flags", []).filter(f => qs.some(q => key(q) === f));
  main.innerHTML = `<div class="row">${wrong.length ? `<button class="btn main" data-act="repeat">${wrong.length === 1 ? "Falsche Frage" : wrong.length + " falsche Fragen"} wiederholen</button>` : ""}${isTr() ? "" : `<button class="btn" data-act="new">Ganzen Test neu starten</button>`}</div>${wrong.length ? `<p>Falsche und übersprungene Fragen liegen jetzt in der Fehlerkartei. <a href="#fehler${isTr() ? "" : "/" + esc(test.id)}">Fragen ansehen</a></p>` : ""}
  ${isTr() || run.repeat ? `<span id="msg" role="status"></span>` : `<h2>Ergebnis posten</h2><textarea id="post" rows="6" aria-label="Text für den Beitrag">${esc(postText(ok.length, qs.length))}</textarea>
  <div class="row">${embedded ? "" : `${navigator.share ? `<button class="btn main" data-act="postShare">Teilen</button>` : ""}<button class="btn" data-act="postLinkedin">LinkedIn</button><button class="btn" data-act="postWhatsapp">WhatsApp</button><button class="btn" data-act="postMail">E-Mail</button>`}<button class="btn" data-act="postCopy">Text kopieren</button></div><p id="msg" role="status"></p>`}
  <h2>Ergebnis nach Themen, schwächste zuerst</h2>${areas.map(([a, r, n]) => `<div class="area"><span>${esc(a)}</span><b>${r} von ${n}</b><div><i style="width:${100 * r / n}%"></i></div></div>`).join("")}
  ${flags.length ? `<h2>Gemeldete Fragen</h2><p>${flags.map(f => esc(f.split("/")[1])).join(", ")} <button class="link" data-act="copyflags">Liste kopieren</button></p>` : ""}
  <h2>Alle Fragen</h2>${qs.map((q, i) => `<details id="d${i}"><summary><span class="${ok.includes(q) ? "fix" : "bad"}">${ok.includes(q) ? "Richtig" : "Falsch"}:</span> ${i + 1}. ${esc(q.prompt)}</summary>${optHtml(q, run.ans[q.id], true)}${explainText(q)}</details>`).join("")}`;
  scrollTo(0, 0);
}

/* ---------- Ergebnis posten ---------- */
const testUrl = () => location.href.split("#")[0] + "#" + test.id;
const postText = (ok, n) => `Ich habe ${ok} von ${n} Fragen richtig beantwortet: „${test.title}“. Schaffst du mehr?` + (embedded ? "" : "\n" + testUrl());
const post = () => $("#post").value.trim(), openTab = u => window.open(u, "_blank", "noopener");
const say = t => { const m = $("#msg"); if (m) m.textContent = t; };
const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); say(ok); } catch { say(t); } };
async function share() {
  const url = testUrl(), t = `Test: ${test.title}`;
  if (navigator.share) { try { await navigator.share({ title: test.title, text: t, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  copy(t + " " + url, "Link kopiert.");
}

/* ---------- Lernstand sichern und übertragen ---------- */
const obj = x => x && typeof x === "object" && !Array.isArray(x);
function snapshot() {
  const runs = {}; for (const t of index) { const v = store.get("run:" + t.id); if (v) runs[t.id] = v; }
  return JSON.stringify({ app: "fuenfzig", v: 1, at: new Date().toISOString(), cards: cards(), hist: store.get("hist", []), flags: store.get("flags", []), runs });
}
function restore(text) {
  let d; try { d = JSON.parse(text); } catch { return "Das ist keine Sicherung aus dieser App. Wähle die Datei „fuenfzig-lernstand.json“."; }
  if (!obj(d) || d.app !== "fuenfzig" || d.v !== 1 || !obj(d.cards)) return "Das ist keine Sicherung aus dieser App. Wähle die Datei „fuenfzig-lernstand.json“.";
  const all = cards(); let n = 0;
  for (const [k, c] of Object.entries(d.cards)) {
    const q = c && c.q; if (!obj(q) || !hint[q.type] || !q.source || !(c.box >= 0) || !/^\d{4}-\d\d-\d\d$/.test(c.due)) continue;
    if (!Object.hasOwn(all, k) || all[k].at < c.at) { all[k] = c; n++; }           // je Frage gilt der neuere Stand
  }
  store.set("cards", all);
  const h = store.get("hist", []), seen = new Set(h.map(x => x.id + x.at));
  store.set("hist", [...h, ...(Array.isArray(d.hist) ? d.hist : []).filter(x => obj(x) && !seen.has(x.id + x.at))].sort((a, b) => a.at - b.at).slice(-500));
  store.set("flags", [...new Set([...store.get("flags", []), ...(Array.isArray(d.flags) ? d.flags.map(String) : [])])]);
  if (obj(d.runs)) for (const t of index) if (obj(d.runs[t.id]) && !store.get("run:" + t.id)) store.set("run:" + t.id, d.runs[t.id]);
  return `Übernommen. ${n === 1 ? "Eine Frage" : n + " Fragen"} in der Fehlerkartei aktualisiert.`;
}
function dataView() {
  test = run = null; document.title = "Lernstand";
  top_.innerHTML = `<button class="link" data-home>Alle Tests</button><h1>Lernstand</h1><p>Deine Antworten liegen nur auf diesem Gerät, in diesem Browser. Mit einer Sicherung überträgst du sie auf ein anderes.</p>`;
  main.innerHTML = `<h2 style="margin-top:0">Sichern</h2><div class="row"><button class="btn main" data-act="${embedded ? "copyback" : "backup"}">${embedded ? "Sicherung kopieren" : "Sicherung speichern"}</button></div>
  <h2>Einlesen</h2><p>Vorhandene Daten bleiben erhalten. Je Frage gilt der neuere Stand.</p><p><label for="file">Sicherungsdatei wählen</label><br><input type="file" id="file" accept=".json,application/json"></p>
  <p><label for="paste">Oder kopierte Sicherung einfügen</label><textarea id="paste" rows="4" spellcheck="false"></textarea></p><div class="row"><button class="btn" data-act="paste">Eingefügte Sicherung einlesen</button></div><p id="msg" role="status"></p>`;
}
async function backup() {
  const f = new File([snapshot()], "fuenfzig-lernstand.json", { type: "application/json" });
  if (matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); say("Sicherung übergeben."); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say("Sicherung gespeichert.");
}

/* ---------- Bedienung ---------- */
const mode = () => (document.querySelector("[name=mode]:checked") || {}).value || (run && run.mode) || "now";
const acts = {
  new() { newRun(mode()); question(true); }, resume() { run.mode = mode(); save(); question(true); }, result, share,
  pause() { save(); if (isTr()) { location.hash = ""; return; } start(); scrollTo(0, 0); }, back() { run.pos--; save(); question(true); }, next, finish, open() { run.pos = openIdx(); save(); question(true); },
  repeat() { newRun("now", run.order.filter(id => !correct(byId(id), run.ans[id]))); question(true); },
  flag() { const k = key(byId(run.order[run.pos])), f = store.get("flags", []); store.set("flags", f.includes(k) ? f.filter(x => x !== k) : [...f, k]); question(); },
  train() { location.hash = "training"; }, data() { location.hash = "lernstand"; }, backup, copyback() { copy(snapshot(), "Sicherung kopiert."); },
  paste() { say(restore($("#paste").value)); },
  trainThese() {
    const all = cards(), qs = missedKeys.filter(k => all[k]).map(k => all[k].q); if (!qs.length) return;
    test = { id: "training", title: "Fehlertraining", questions: qs }; store.set("trainingTest", test); newRun("now"); location.hash = "training";
  },
  async postShare() { try { await navigator.share({ text: post() }); } catch (e) { if (e.name !== "AbortError") copy(post(), "Text kopiert."); } },
  postLinkedin() { copy(post(), "Text kopiert. Füge ihn in LinkedIn in deinen Beitrag ein."); openTab("https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(testUrl())); },
  postWhatsapp() { openTab("https://wa.me/?text=" + encodeURIComponent(post())); },
  postMail() { location.href = "mailto:?subject=" + encodeURIComponent("Quiz: " + test.title) + "&body=" + encodeURIComponent(post()); },
  postCopy() { copy(post(), "Text kopiert."); },
  copyflags() { copy("Fehlerhafte Fragen: " + store.get("flags", []).join(", "), "Liste kopiert."); }
};
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if ("home" in b.dataset) { if (location.hash) location.hash = ""; else home(); return; }
  if (b.dataset.act) return acts[b.dataset.act]();
  if (b.dataset.go) { const i = +b.dataset.go; if (run.finished) { const d = $("#d" + i); d.open = true; d.scrollIntoView(); d.querySelector("summary").focus({ preventScroll: true }); } else { run.pos = i; save(); question(true); } return; }
  const id = run && run.order[run.pos], q = id && byId(id);
  if (b.dataset.opt) { const x = +b.dataset.opt, s = run.ans[id] || []; run.ans[id] = q.type === "multi" ? (s.includes(x) ? s.filter(y => y !== x) : [...s, x]) : [x]; save(); question(); const f = $(`[data-opt="${x}"]`); f && f.focus({ preventScroll: true }); }
  if (b.dataset.mv) { const [i, d] = b.dataset.mv.split(",").map(Number), a = [...(run.ans[id] || run.opts[id])]; [a[i], a[i + d]] = [a[i + d], a[i]]; run.ans[id] = a; save(); question(); const f = $(`[data-mv="${i + d},${d}"]`); f && !f.disabled && f.focus({ preventScroll: true }); }
});
document.addEventListener("change", async e => { if (e.target.id === "file" && e.target.files[0]) say(restore(await e.target.files[0].text())); });
document.addEventListener("input", e => {
  if (!run || run.finished) return; const id = run.order[run.pos], q = byId(id);
  if (e.target.id === "inp") run.ans[id] = e.target.value;
  else if (e.target.dataset.m) { const a = run.ans[id] || Array(q.pairs.length).fill(null); a[+e.target.dataset.m] = e.target.value === "" ? null : +e.target.value; run.ans[id] = a; e.target.nextElementSibling.textContent = e.target.selectedOptions[0].textContent; } else return;
  save(); relabel();
});
document.addEventListener("keydown", e => {
  if (!$("#next") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Enter" && !e.target.closest("button,a,select")) { e.preventDefault(); next(); }
  else if (/^[1-8a-h]$/i.test(e.key) && !e.target.closest("input,select")) { const o = document.querySelectorAll(".opt:not(:disabled)"), i = /\d/.test(e.key) ? e.key - 1 : e.key.toLowerCase().charCodeAt(0) - 97; if (o[i]) o[i].click(); }
});
setInterval(() => { if (run && !run.finished && $("#next") && !document.hidden) { run.sec++; if (++tick % 10 === 0) save(); } }, 1000);

async function route() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) { home(); return; }
  if (id === "training") return training();
  if (id === "fehler" || id.startsWith("fehler/")) { scrollTo(0, 0); return missedView(id.slice(7)); }
  if (id === "lernstand") { dataView(); scrollTo(0, 0); return; }
  const t = index.find(x => x.id === id);
  try { test = await load(t ? t.file : id.replace(/[^\w-]/g, "") + ".json"); run = store.get("run:" + test.id, null); reconcile(); refreshCards(test); start(); scrollTo(0, 0); }
  catch { test = run = null; top_.innerHTML = `<button class="link" data-home>Alle Tests</button><h1>Test nicht verfügbar</h1>`; main.innerHTML = "<p>Dieser Test ist auf dem Gerät nicht gespeichert. Stelle eine Internetverbindung her und lade die Seite neu.</p>"; }
}
(async () => {
  if ("serviceWorker" in navigator && !embedded) navigator.serviceWorker.register("sw.js").catch(() => {});
  try { index = (await load("index.json")).tests; } catch {}
  if (!store.get("cards")) {   // Tests aus der ersten App-Version nachträglich in die Kartei übernehmen
    for (const t of index) { const old = store.get("run:" + t.id); if (old && old.finished) try { test = await load(t.file); run = old; for (const id of old.order) grade(byId(id), old.ans[id]); } catch {} }
    test = run = null; if (!store.get("cards")) store.set("cards", {});
  }
  addEventListener("hashchange", route); await route();
  // Die neuesten Tests vorab laden, damit sie offline bereitstehen
  if (!embedded && "caches" in window && index.length) {
    const files = ["index.json", ...[...index].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14).map(t => t.file)];
    caches.open("tests").then(c => files.forEach(f => c.add("tests/" + f).catch(() => {}))).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
}
