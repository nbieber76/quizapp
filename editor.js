/* Editor für Testpakete. Liest und schreibt tests/*.json über die GitHub-Schnittstelle. */
import { check, TYPES } from "./schema.js";
const REPO = "nbieber76/quizapp", BRANCH = "main", API = `https://api.github.com/repos/${REPO}/`;
const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new?name=Quiz-Editor&description=Tests+der+Quiz-App+bearbeiten&contents=write&expires_in=90";
const $ = s => document.querySelector(s), main = $("#main"), top_ = $("#top");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const json = x => JSON.stringify(x, null, 1), today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-"); };
const dateDe = d => d.split("-").reverse().map(Number).join(".");

/* ---------- Zugang und GitHub ---------- */
const TK = "f50ed:token";
const token = () => sessionStorage.getItem(TK) || localStorage.getItem(TK) || "";
const forget = () => { sessionStorage.removeItem(TK); localStorage.removeItem(TK); };
class ApiError extends Error { constructor(status, text) { super(text); this.status = status; } }
async function gh(path, method = "GET", body) {
  let r;
  try { r = await fetch(path ? API + path : API.slice(0, -1), { method, cache: "no-store", headers: { Accept: "application/vnd.github+json", ...(token() ? { Authorization: "Bearer " + token() } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw new ApiError(0, "GitHub ist nicht erreichbar. Prüfe die Internetverbindung."); }
  if (!r.ok) throw new ApiError(r.status, r.status === 401 ? "GitHub lehnt den Zugangsschlüssel ab. Er ist falsch oder abgelaufen." : r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0" ? "GitHub hat das Abruflimit erreicht. Mit Zugangsschlüssel ist es höher, sonst in einer Stunde erneut versuchen." : r.status === 403 || r.status === 404 ? "GitHub verweigert den Zugriff. Der Zugangsschlüssel braucht für dieses Repository das Recht „Contents: Read and write“." : `GitHub meldet einen Fehler (${r.status}).`);
  return r.json();
}
const decode = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, "")), c => c.charCodeAt(0)));
const blob = async sha => decode((await gh("git/blobs/" + sha)).content);
async function blobSha(text) {   // so berechnet Git die Kennung einer Datei
  const b = new TextEncoder().encode(text), h = new TextEncoder().encode(`blob ${b.length}\0`), all = new Uint8Array(h.length + b.length); all.set(h); all.set(b, h.length);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function head() {
  const commit = (await gh("git/ref/heads/" + BRANCH)).object.sha, tree = (await gh("git/commits/" + commit)).tree.sha;
  const files = Object.fromEntries((await gh(`git/trees/${tree}?recursive=1`)).tree.filter(f => f.type === "blob" && f.path.startsWith("tests/")).map(f => [f.path.slice(6), f.sha]));
  return { commit, tree, files };
}
/** Schreibt Test und Verzeichnis in einem einzigen Commit. test = null löscht. */
async function commit(id, test, baseSha, message) {
  const h = await head(), now = h.files[id + ".json"] || null;
  if (now !== (baseSha || null)) throw new ApiError(409, baseSha ? "Dieser Test wurde inzwischen an anderer Stelle geändert. Speichere deinen Stand als Datei, verwirf den Entwurf und übertrage die Änderungen in die neue Fassung." : "Ein Test mit dieser Kennung existiert schon. Wähle eine andere.");
  const idx = JSON.parse(await blob(h.files["index.json"])), i = idx.tests.findIndex(t => t.id === id), text = test && json(test);
  if (!test) idx.tests = idx.tests.filter(t => t.id !== id);
  else { const e = { id, title: test.title, topic: test.topic || test.title, date: test.date, count: test.questions.length, file: id + ".json" }; if (i < 0) idx.tests.push(e); else idx.tests[i] = e; }
  const file = (path, content) => ({ path: "tests/" + path, mode: "100644", type: "blob", ...(content === null ? { sha: null } : { content }) });
  const tree = await gh("git/trees", "POST", { base_tree: h.tree, tree: [file(id + ".json", text), file("index.json", json(idx))] });
  const c = await gh("git/commits", "POST", { message, tree: tree.sha, parents: [h.commit] });
  try { await gh("git/refs/heads/" + BRANCH, "PATCH", { sha: c.sha, force: false }); }
  catch (e) { throw e.status === 422 || e.status === 409 ? new ApiError(409, "Im selben Moment wurde etwas anderes gespeichert. Versuche es noch einmal.") : e; }
  return test ? blobSha(text) : null;
}

/* ---------- Entwürfe ---------- */
const DK = "f50ed:draft:";
const drafts = () => Object.keys(localStorage).filter(k => k.startsWith(DK)).map(k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }).filter(d => d && d.test);
const keep = () => { ed.dirty = true; const b = $("#discard"); if (b) b.hidden = false; try { localStorage.setItem(DK + ed.key, JSON.stringify(ed)); state("Entwurf auf diesem Gerät gespeichert, noch nicht veröffentlicht."); } catch { state("Der Entwurf passt nicht in den Browserspeicher. Speichere ihn als Datei."); } };
const drop = key => localStorage.removeItem(DK + key);
let ed = null, files = {}, list = [], openQ = new Set();

/* ---------- Übersicht ---------- */
const say = (t, bad) => { const m = $("#msg"); if (m) { m.textContent = t; m.className = bad ? "err" : ""; } };
const state = t => { const m = $("#state"); if (m) m.textContent = t; };
async function home(note = "") {
  ed = null; document.title = "Tests bearbeiten";
  top_.innerHTML = `<a class="link" href="./">Zur App</a><h1>Tests bearbeiten</h1><p>Änderungen gehen als Commit in dein GitHub-Repository. Nach etwa einer Minute sind sie in der App.</p>`;
  main.innerHTML = `<p>Tests werden geladen …</p>`;
  let warn = "";
  try { files = (await head()).files; list = JSON.parse(await blob(files["index.json"])).tests; }
  catch (e) { warn = e.message; files = {}; try { list = (await (await fetch("tests/index.json", { cache: "no-cache" })).json()).tests; } catch { list = []; } }
  const ds = drafts(), has = id => ds.some(d => d.key === id);
  main.innerHTML = `<p id="msg" role="status">${esc(note)}</p>${warn ? `<div class="warnbox">${esc(warn)}</div>` : ""}
  <div class="row"><button class="btn main" data-do="create">Neuer Test</button><label class="btn" style="display:inline-flex;align-items:center;cursor:pointer">Test aus Datei<input type="file" id="import" accept=".json,application/json" style="position:absolute;opacity:0;width:1px"></label></div>
  ${ds.filter(d => !d.sha).map(d => row(d.key, d.test.title || "Ohne Titel", "Entwurf, noch nicht veröffentlicht")).join("")}
  ${[...list].sort((a, b) => b.date.localeCompare(a.date)).map(t => row(t.id, t.title, `${dateDe(t.date)}, ${+t.count} Fragen${has(t.id) ? ", Entwurf vorhanden" : ""}`)).join("")}
  <h2>Zugang zu GitHub</h2>${token() ? `<p>Ein Zugangsschlüssel ist ${localStorage.getItem(TK) ? "auf diesem Gerät gespeichert" : "bis zum Schließen dieses Tabs hinterlegt"}.</p><div class="row"><button class="btn" data-do="forget">Zugangsschlüssel entfernen</button></div>`
    : `<p>Ansehen und Entwürfe schreiben geht ohne Zugang. Zum Veröffentlichen brauchst du einen Zugangsschlüssel, der nur für dieses Repository gilt:</p>
  <ol><li><a href="${TOKEN_URL}" target="_blank" rel="noopener">Schlüssel bei GitHub anlegen</a></li><li>Unter „Repository access“ „Only select repositories“ und dann „quizapp“ wählen.</li><li>Unter „Permissions“ prüfen, dass „Contents“ auf „Read and write“ steht, dann „Generate token“.</li></ol>
  <label class="f">Zugangsschlüssel<input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label><label class="check"><input type="checkbox" id="stay">Auf diesem Gerät speichern (nur auf eigenen Geräten)</label><div class="row"><button class="btn" data-do="connect">Verbinden</button></div>`}`;
}
const row = (id, title, sub) => `<div class="test"><b>${esc(title)}</b><button class="link" data-do="edit" data-id="${esc(id)}" aria-label="${esc(title)} bearbeiten">Bearbeiten</button><span>${esc(sub)}</span></div>`;

async function edit(id) {
  const d = drafts().find(x => x.key === id); openQ = new Set();
  if (d) { ed = d; return view(); }
  main.innerHTML = "<p>Test wird geladen …</p>";
  try { ed = files[id + ".json"] ? { key: id, sha: files[id + ".json"], test: JSON.parse(await blob(files[id + ".json"])) } : { key: id, sha: null, offline: true, test: await (await fetch(`tests/${id}.json`, { cache: "no-cache" })).json() }; view(); }
  catch (e) { home("Der Test ließ sich nicht laden. " + e.message); }
}
function create(test) {
  const key = "neu-" + Date.now();
  ed = { key, sha: null, test: test || { schema: 1, id: "", title: "", topic: "", date: today(), language: "de", asOf: dateDe(today()), questions: [] } }; openQ = new Set();
  if (!ed.test.questions.length) add(); keep(); view();
}

/* ---------- Bearbeiten ---------- */
const nextId = () => { const n = Math.max(0, ...ed.test.questions.map(q => +(/^q(\d+)$/.exec(q.id) || [])[1] || 0)) + 1; return "q" + String(n).padStart(2, "0"); };
const fresh = (type, old = {}) => ({ id: old.id || nextId(), type, area: old.area || "", level: old.level || 1, prompt: old.prompt || "",
  ...{ single: () => ({ options: old.options || ["", "", "", ""], answer: (old.options && Array.isArray(old.answer) ? old.answer.slice(0, 1) : [0]) }), multi: () => ({ options: old.options || ["", "", "", ""], answer: old.options && Array.isArray(old.answer) ? old.answer : [0] }),
    truefalse: () => ({ answer: true }), match: () => ({ pairs: [["", ""], ["", ""], ["", ""]] }), order: () => ({ items: ["", "", ""] }), number: () => ({ answer: null, unit: "", tolerance: 0 }), text: () => ({ accept: [""] }) }[type](),
  explanation: old.explanation || "", source: old.source || { title: "", url: "" } });
function add() { const l = ed.test.questions.at(-1), q = fresh("single"); if (l) { q.area = l.area; q.source = { ...l.source }; } ed.test.questions.push(q); openQ.add(q.id); return q; }
const field = (label, name, v, o = "") => `<label class="f">${label}<input data-f="${name}" value="${esc(v)}" ${o}></label>`;
const area = (label, name, v, rows = 2) => `<label class="f">${label}<textarea data-f="${name}" rows="${rows}">${esc(v)}</textarea></label>`;
const x = (what, i, name) => `<button data-del="${what}" data-i="${i}" aria-label="${name} ${i + 1} entfernen">×</button>`;

function body(q) {
  const plus = t => `<button class="link" data-plus>${t}</button>`;
  if (q.type === "single" || q.type === "multi") return `<p class="soft">Markiere ${q.type === "single" ? "die richtige Antwort" : "alle richtigen Antworten"}. Die App mischt die Reihenfolge selbst.</p>` + q.options.map((o, i) => `<div class="line"><input type="${q.type === "single" ? "radio" : "checkbox"}" name="r-${esc(q.id)}" data-right="${i}" ${q.answer.includes(i) ? "checked" : ""} aria-label="Antwort ${i + 1} ist richtig"><textarea rows="1" data-list="options" data-i="${i}" aria-label="Antwort ${i + 1}">${esc(o)}</textarea>${x("options", i, "Antwort")}</div>`).join("") + plus("Antwort hinzufügen");
  if (q.type === "truefalse") return `<label class="f">Die Aussage ist<select data-f="answer"><option value="true" ${q.answer ? "selected" : ""}>richtig</option><option value="false" ${q.answer ? "" : "selected"}>falsch</option></select></label>`;
  if (q.type === "match") return `<p class="soft">Links der Begriff, rechts die passende Beschreibung.</p>` + q.pairs.map((p, i) => `<div class="line two"><textarea rows="1" data-pair="0" data-i="${i}" aria-label="Begriff ${i + 1}">${esc(p[0])}</textarea><textarea rows="1" data-pair="1" data-i="${i}" aria-label="Beschreibung ${i + 1}">${esc(p[1])}</textarea>${x("pairs", i, "Paar")}</div>`).join("") + plus("Paar hinzufügen");
  if (q.type === "number") return `<div class="grid">${field("Richtige Zahl", "answer", q.answer == null ? "" : String(q.answer).replace(".", ","), 'inputmode="decimal"')}${field("Einheit", "unit", q.unit)}${field("Erlaubte Abweichung", "tolerance", String(q.tolerance ?? 0).replace(".", ","), 'inputmode="decimal"')}</div>`;
  const k = q.type === "order" ? "items" : "accept", n = k === "items" ? "Eintrag" : "Zulässige Antwort";
  return `<p class="soft">${k === "items" ? "Trage die Einträge in der richtigen Reihenfolge ein." : "Alle Schreibweisen, die als richtig gelten. Die erste wird als Lösung angezeigt."}</p>` + q[k].map((o, i) => `<div class="line"><b>${i + 1}.</b><textarea rows="1" data-list="${k}" data-i="${i}" aria-label="${n} ${i + 1}">${esc(o)}</textarea>${x(k, i, n)}</div>`).join("") + plus(k === "items" ? "Eintrag hinzufügen" : "Schreibweise hinzufügen");
}
const summary = (q, i) => `${i + 1}. ${esc(q.prompt || "Neue Frage")}`;
const form = (q, i) => `<div class="err" data-err></div>${area("Frage", "prompt", q.prompt)}
  <div class="grid"><label class="f">Fragetyp<select data-type>${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === q.type ? "selected" : ""}>${t}</option>`).join("")}</select></label>
  <label class="f">Schwierigkeit<select data-f="level">${["leicht", "mittel", "schwer"].map((t, l) => `<option value="${l + 1}" ${q.level === l + 1 ? "selected" : ""}>${t}</option>`).join("")}</select></label>${field("Thema", "area", q.area, 'list="areas"')}</div>
  ${body(q)}${area("Erklärung", "explanation", q.explanation, 3)}<div class="grid">${field("Quelle: Titel", "source.title", q.source?.title)}${field("Quelle: Adresse", "source.url", q.source?.url, 'inputmode="url" placeholder="https://…"')}</div>
  <div class="row"><button class="btn" data-q="up" ${i ? "" : "disabled"}>Nach oben</button><button class="btn" data-q="down" ${i < ed.test.questions.length - 1 ? "" : "disabled"}>Nach unten</button><button class="btn" data-q="copy">Duplizieren</button><button class="btn" data-q="del">Frage löschen</button></div>`;
function view(note = "") {
  const t = ed.test; document.title = t.title || "Neuer Test";
  top_.innerHTML = `<button class="link" data-do="home">Alle Tests</button><h1>${esc(t.title || "Neuer Test")}</h1><p id="state" role="status">${ed.dirty ? "Entwurf auf diesem Gerät gespeichert, noch nicht veröffentlicht." : "Keine offenen Änderungen."}</p>`;
  main.innerHTML = `${ed.offline ? `<div class="warnbox">Der Test stammt aus der App, weil GitHub nicht erreichbar war. Veröffentlichen geht erst nach erneutem Laden mit Verbindung.</div>` : ""}<div class="grid">${field("Titel", "t.title", t.title)}${field("Kennung in der Adresse", "t.id", t.id, ed.sha ? "disabled" : 'placeholder="z. B. egov-02" autocapitalize="off" spellcheck="false"')}${field("Thema", "t.topic", t.topic)}${field("Datum", "t.date", t.date, 'type="date"')}${field("Stand der Inhalte", "t.asOf", t.asOf)}</div>
  <h2 id="count"></h2><datalist id="areas"></datalist><div id="qs"></div><div class="row"><button class="btn" data-do="add">Frage hinzufügen</button></div>
  <h2>Datei und Löschen</h2><div class="row"><button class="btn" data-do="download">Als Datei speichern</button><button class="btn" id="discard" data-do="discard" ${ed.dirty ? "" : "hidden"}>Entwurf verwerfen</button>${ed.sha ? `<button class="btn" data-do="remove">Test löschen</button>` : ""}</div>
  <div id="ask"></div><div class="foot"><div><span id="msg" role="status" style="align-self:center">${esc(note)}</span><button class="btn main" data-do="publish">Veröffentlichen</button></div></div>`;
  questions();
}
function questions() {
  const qs = ed.test.questions; $("#count").textContent = qs.length === 1 ? "Eine Frage" : qs.length + " Fragen";
  $("#areas").innerHTML = [...new Set(qs.map(q => q.area).filter(Boolean))].map(a => `<option value="${esc(a)}">`).join("");
  $("#qs").innerHTML = qs.map((q, i) => `<details data-n="${i}" ${openQ.has(q.id) ? "open" : ""}><summary>${summary(q, i)}</summary><div data-form>${openQ.has(q.id) ? form(q, i) : ""}</div></details>`).join("");
}
const redraw = i => { const d = $(`details[data-n="${i}"]`); d.querySelector("[data-form]").innerHTML = form(ed.test.questions[i], i); };
const num = s => { s = String(s).trim().replace(/\s/g, "").replace(",", "."); return /^-?\d+(\.\d+)?$/.test(s) ? +s : null; };
function errors() {
  const e = check(ed.test); document.querySelectorAll("[data-err]").forEach(n => n.textContent = "");
  if (!e.length) return false;
  for (const { q } of e) if (q >= 0) openQ.add(ed.test.questions[q].id);
  questions(); for (const { q, text } of e) if (q >= 0) { const n = $(`details[data-n="${q}"] [data-err]`); n.textContent += (n.textContent ? ", " : "") + text; }
  const g = e.filter(z => z.q < 0).map(z => z.text); say(g.length ? g.join(". ") : `${e.length === 1 ? "Eine Angabe fehlt" : e.length + " Angaben fehlen"} noch, siehe rote Hinweise.`, true);
  const f = e.find(z => z.q >= 0); if (!g.length && f) $(`details[data-n="${f.q}"]`).scrollIntoView({ block: "start" }); else scrollTo(0, 0);
  return true;
}
function download() { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json(ed.test)], { type: "application/json" })); a.download = (ed.test.id || "test") + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
let busy = false;
async function publish() {
  if (busy || errors()) return;
  if (ed.offline) return say("Lade den Test zuerst mit Verbindung zu GitHub neu.", true);
  if (!token()) return say("Zum Veröffentlichen fehlt der Zugangsschlüssel. Du hinterlegst ihn unter „Alle Tests“, der Entwurf bleibt erhalten.", true);
  busy = true; say("Wird veröffentlicht …"); main.inert = true;
  try { const sha = await commit(ed.test.id, ed.test, ed.sha, `${ed.sha ? "Test bearbeitet" : "Neuer Test"}: ${ed.test.title}`); drop(ed.key); ed = { key: ed.test.id, sha, test: ed.test }; files[ed.key + ".json"] = sha; view("Veröffentlicht. In etwa einer Minute in der App."); }
  catch (e) { say(e.message, true); }
  finally { busy = false; main.inert = false; }
}
const ask = (text, yes, act) => { $("#ask").innerHTML = `<div class="warnbox"><p>${text}</p><div class="row"><button class="btn main" data-do="${act}">${yes}</button><button class="btn" data-do="noask">Abbrechen</button></div></div>`; $("#ask").scrollIntoView({ block: "center" }); };

const acts = {
  home: () => home(), create: () => create(), edit: b => edit(b.dataset.id), forget() { forget(); home("Zugangsschlüssel entfernt."); },
  async connect() {
    const v = $("#token").value.trim(), stay = $("#stay").checked; if (!v) return say("Füge zuerst den Zugangsschlüssel ein.", true);
    forget(); (stay ? localStorage : sessionStorage).setItem(TK, v);
    try { const r = await gh(""); if (!r.permissions?.push) throw new ApiError(403, "Mit diesem Schlüssel darfst du das Repository nicht ändern."); home("Verbunden. Du kannst jetzt veröffentlichen."); }
    catch (e) { forget(); scrollTo(0, 0); say(e.message, true); }
  },
  add() { add(); keep(); questions(); const d = $("#qs").lastElementChild; d.scrollIntoView(); d.querySelector("textarea").focus({ preventScroll: true }); },
  download, publish, discard: () => ask("Alle nicht veröffentlichten Änderungen an diesem Test gehen verloren.", "Entwurf verwerfen", "discardYes"),
  discardYes() { drop(ed.key); home("Entwurf verworfen."); },
  remove: () => ask("Der Test verschwindet aus der App. Im Verlauf des Repositorys bleibt er erhalten.", "Test löschen", "removeYes"), noask() { $("#ask").innerHTML = ""; },
  async removeYes() {
    if (busy) return; if (!token()) return say("Zum Löschen fehlt der Zugangsschlüssel.", true); busy = true; say("Wird gelöscht …");
    try { await commit(ed.key, null, ed.sha, `Test gelöscht: ${ed.test.title}`); drop(ed.key); await home("Test gelöscht."); } catch (e) { say(e.message, true); } finally { busy = false; }
  }
};
const qOf = n => { const d = n.closest("details[data-n]"); return d ? [ed.test.questions[+d.dataset.n], +d.dataset.n] : []; };
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.do) return acts[b.dataset.do](b);
  const [q, i] = qOf(b), qs = ed && ed.test.questions; if (!q) return;
  if ("plus" in b.dataset) { const k = { single: "options", multi: "options", match: "pairs", order: "items", text: "accept" }[q.type]; q[k].push(k === "pairs" ? ["", ""] : ""); keep(); redraw(i); return; }
  if (b.dataset.del) { const j = +b.dataset.i; q[b.dataset.del].splice(j, 1); if (b.dataset.del === "options") q.answer = q.answer.filter(a => a !== j).map(a => a > j ? a - 1 : a); keep(); redraw(i); return; }
  const a = b.dataset.q; if (!a) return;
  if (a === "del") { if (b.dataset.sure) { qs.splice(i, 1); keep(); questions(); } else { b.dataset.sure = 1; b.textContent = "Wirklich löschen?"; } return; }
  if (a === "copy") { const c = structuredClone(q); c.id = nextId(); qs.splice(i + 1, 0, c); openQ.add(c.id); }
  else { const j = a === "up" ? i - 1 : i + 1; [qs[i], qs[j]] = [qs[j], qs[i]]; }
  keep(); questions(); $(`details[data-n="${a === "up" ? i - 1 : i + 1}"]`).scrollIntoView({ block: "nearest" });
});
document.addEventListener("toggle", e => {
  const [q, i] = e.target.matches?.("details[data-n]") ? qOf(e.target) : []; if (!q) return;
  if (e.target.open) { openQ.add(q.id); if (!e.target.querySelector("[data-form]").innerHTML) redraw(i); } else openQ.delete(q.id);
}, true);
document.addEventListener("input", e => {
  const n = e.target, d = n.dataset; if (!ed || !(d.f || d.list || d.pair || d.right)) return;
  if (d.f && d.f.startsWith("t.")) { ed.test[d.f.slice(2)] = d.f === "t.id" ? n.value.trim() : n.value; keep(); return; }
  const [q, i] = qOf(n); if (!q) return;
  if (d.list) q[d.list][+d.i] = n.value; else if (d.pair) q.pairs[+d.i][+d.pair] = n.value;
  else if (d.right) { const r = +d.right; q.answer = q.type === "single" ? [r] : n.checked ? [...q.answer, r].sort((a, b) => a - b) : q.answer.filter(a => a !== r); }
  else if (d.f === "level") q.level = +n.value; else if (d.f === "answer") q.answer = q.type === "truefalse" ? n.value === "true" : num(n.value);
  else if (d.f === "tolerance") q.tolerance = num(n.value) ?? 0; else if (d.f.startsWith("source.")) (q.source ??= {})[d.f.slice(7)] = n.value.trim(); else q[d.f] = n.value;
  if (d.f === "prompt") n.closest("details").querySelector("summary").innerHTML = summary(q, i);
  keep();
});
document.addEventListener("change", async e => {
  const n = e.target;
  if (n.id === "import" && n.files[0]) {
    try { const t = JSON.parse(await n.files[0].text()); if (!Array.isArray(t.questions) || !t.questions.every(q => q && TYPES[q.type])) throw 0; t.questions = t.questions.map((q, i) => ({ ...fresh(q.type, { id: "x" }), ...q, id: q.id || "q" + String(i + 1).padStart(2, "0") })); create(t); }
    catch { ed = null; say("Diese Datei enthält keinen Test im passenden Format.", true); }
    return;
  }
  if (n.matches("[data-type]")) { const [q, i] = qOf(n); ed.test.questions[i] = fresh(n.value, q); keep(); redraw(i); }
});
home();
