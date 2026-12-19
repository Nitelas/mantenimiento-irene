// Mantenimiento Irene — app
// Si config.js no está rellenado, funciona en "modo demostración" (todo en memoria, no se guarda nada).

const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
const CFG = self.FIREBASE_CONFIG;
const DEMO = !CFG || String(CFG.apiKey || "").startsWith("PEGA");

/* ================= utilidades ================= */
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const today = () => ymd(new Date());
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const fmtLong = (s) => parse(s).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
const fmtShort = (s) => parse(s).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
const money = (n) => (+n || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const num = (n, d = 2) => (+n).toLocaleString("es-ES", { maximumFractionDigits: d });
const wdOf = (d) => ((d.getDay() + 6) % 7) + 1;
const WD = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const COLORS = { Rosa: "#d6336c", Coral: "#e8590c", Ámbar: "#c27c0e", Verde: "#2b8a3e", Turquesa: "#0c8599", Azul: "#3b5bdb", Lila: "#7048e8", Gris: "#5c5f66" };
const col = (k) => COLORS[k] || COLORS.Gris;
const other = (w) => (w === "Irene" ? "David" : "Irene");
const blank = (v) => v === "" || v == null;
const toNum = (v) => (blank(v) ? "" : +String(v).replace(",", "."));
const plural = (n, a, b) => (n === 1 ? a : b);
const ICON = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/></svg>',
};

/* ================= estado ================= */
const S = { me: null, uid: null, email: "", events: [], subjects: [], classes: [], attend: {}, exams: [], expenses: [], periods: [], roles: {} };
const COLS = ["events", "subjects", "classes", "attend", "exams", "expenses", "periods"];
const ui = { route: "inicio", uniTab: "horario", agSel: today(), agMonth: null, cyMonth: null, wk: null };
{ const n = new Date(); ui.agMonth = new Date(n.getFullYear(), n.getMonth(), 1); ui.cyMonth = new Date(n.getFullYear(), n.getMonth(), 1); ui.wk = addDays(n, -(wdOf(n) - 1)); }
let FB = null; // { app, auth, db, fs, authFns, msgFns }
let notice = "";

/* ================= datos ================= */
function newId() { return FB ? FB.fs.doc(FB.fs.collection(FB.db, "events")).id : Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function applyLocal(c, id, data) {
  if (c === "attend") { if (data) S.attend[id] = data; else delete S.attend[id]; return; }
  const arr = S[c].filter((x) => x.id !== id); if (data) arr.push({ id, ...data }); S[c] = arr;
}
async function save(c, id, data, quiet) {
  if (!FB) { applyLocal(c, id, data); render(); if (!quiet) toast("Guardado"); return true; }
  try { await FB.fs.setDoc(FB.fs.doc(FB.db, c, id), data); if (!quiet) toast("Guardado"); return true; }
  catch (e) { toast("No se ha podido guardar", e && e.code === "permission-denied" ? "No tienes permiso para cambiar esto." : "Revisa la conexión y vuelve a intentarlo."); return false; }
}
async function del(c, id) {
  if (!FB) { applyLocal(c, id, null); render(); toast("Borrado"); return; }
  try { await FB.fs.deleteDoc(FB.fs.doc(FB.db, c, id)); toast("Borrado"); }
  catch { toast("No se ha podido borrar", "Vuelve a intentarlo."); }
}

/* ================= avisos flotantes ================= */
function toast(title, text = "", ms = 4000) {
  const h = $("#toastHost");
  h.innerHTML = `<div class="toast">${ICON.bell.replace("<svg", '<svg width="26" height="26" style="flex:none"')}<div><b>${esc(title)}</b>${text ? `<div style="font-size:.95rem;opacity:.9">${esc(text)}</div>` : ""}</div><button type="button" data-act="closeToast">Vale</button></div>`;
  clearTimeout(toast.t); toast.t = setTimeout(() => (h.innerHTML = ""), ms);
}

/* ================= ventana de formularios ================= */
const dlg = $("#dlg");
let dlgCfg = null;
function openDlg(cfg) {
  dlgCfg = cfg;
  $("#dlgTitle").textContent = cfg.title;
  $("#dlgHelp").textContent = cfg.help || ""; $("#dlgHelp").hidden = !cfg.help;
  $("#dlgBody").innerHTML = cfg.body;
  $("#dlgErr").textContent = "";
  $("#dlgActions").innerHTML =
    (cfg.readOnly ? "" : `<button type="submit" class="btn">${esc(cfg.submit || "Guardar")}</button>`) +
    `<button type="button" class="btn line" data-act="closeDlg">${cfg.readOnly ? "Cerrar" : "Cancelar"}</button>` +
    (cfg.onDelete ? `<button type="button" class="btn danger" data-act="askDelete">Borrar</button>` : "");
  if (!dlg.open) dlg.showModal();
  const first = $("#dlgBody").querySelector("input:not([type=radio]),select,textarea");
  if (first && !cfg.readOnly) first.focus(); else $("#dlgActions .btn").focus();
}
function closeDlg() { if (dlg.open) dlg.close(); dlgCfg = null; }
function confirmDlg(title, text, okLabel, fn) {
  openDlg({ title, body: `<p>${esc(text)}</p>`, submit: okLabel, onSubmit: () => { fn(); } });
}
$("#dlgForm").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!dlgCfg || !dlgCfg.onSubmit) return closeDlg();
  const fd = Object.fromEntries(new FormData(e.target).entries());
  const r = dlgCfg.onSubmit(fd);
  if (typeof r === "string") { $("#dlgErr").textContent = r; return; }
  closeDlg();
});
dlg.addEventListener("close", () => { dlgCfg = null; });

const input = (label, name, val = "", type = "text", extra = "", hint = "") =>
  `<div class="f"><label for="f_${name}">${label}</label>${hint ? `<span class="hint" id="h_${name}">${hint}</span>` : ""}<input id="f_${name}" name="${name}" type="${type}" value="${esc(val)}" ${hint ? `aria-describedby="h_${name}"` : ""} ${extra}></div>`;
const area = (label, name, val = "", hint = "", extra = "") =>
  `<div class="f"><label for="f_${name}">${label}</label>${hint ? `<span class="hint">${hint}</span>` : ""}<textarea id="f_${name}" name="${name}" ${extra}>${esc(val)}</textarea></div>`;
const choose = (label, name, opts, val, extra = "") =>
  `<div class="f"><label for="f_${name}">${label}</label><select id="f_${name}" name="${name}" ${extra}>${opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>`;
const radios = (label, name, opts, val, extra = "") =>
  `<fieldset class="f"><legend>${label}</legend><div class="pick">${opts.map(([v, t]) => `<label><input type="radio" name="${name}" value="${esc(v)}"${String(v) === String(val) ? " checked" : ""} ${extra}>${esc(t)}</label>`).join("")}</div></fieldset>`;

/* ================= calendario ================= */
const monthName = (d) => d.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
function monthGrid(first, info, act) {
  const start = addDays(first, -(wdOf(first) - 1));
  let h = ["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<div class="wd" aria-hidden="true" title="${WD[i + 1]}">${d}</div>`).join("");
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), k = ymd(d);
    if (i === 35 && d.getMonth() !== first.getMonth()) break;
    const o = info(k) || {};
    const cls = [d.getMonth() !== first.getMonth() ? "out" : "", k === today() ? "today" : "", o.cls || ""].join(" ");
    h += `<button type="button" class="${cls}" data-act="${act}" data-d="${k}" ${o.pressed != null ? `aria-pressed="${o.pressed}"` : ""} aria-label="${esc(fmtLong(k))}${k === today() ? ", hoy" : ""}${o.label ? ", " + esc(o.label) : ""}">${d.getDate()}<span class="dots" aria-hidden="true">${(o.dots || []).slice(0, 3).map((c) => `<span style="background:${c}"></span>`).join("")}</span></button>`;
  }
  return `<div class="cal">${h}</div>`;
}
const calHead = (title, prev, next) =>
  `<div class="cal-h"><button class="round" type="button" data-act="${prev}" aria-label="Mes anterior">${ICON.prev}</button><h3 aria-live="polite">${esc(title)}</h3><button class="round" type="button" data-act="${next}" aria-label="Mes siguiente">${ICON.next}</button></div>`;

/* ================= notas ================= */
const eff = (e) => (!blank(e.retake) ? +e.retake : !blank(e.grade) ? +e.grade : null);
function stats(sid) {
  const ex = S.exams.filter((e) => e.subjectId === sid);
  let w = 0, acc = 0; const rec = [];
  for (const e of ex) { const wt = +e.weight || 0, g = eff(e); if (g != null) { w += wt; acc += (g * wt) / 100; const min = blank(e.min) ? 5 : +e.min; if (g < min) rec.push(e); } }
  const media = w > 0 ? acc / (w / 100) : null, rest = Math.max(0, 100 - w);
  const need = acc >= 5 ? 0 : rest > 0 ? (5 - acc) / (rest / 100) : null;
  let st = "curso";
  if (w >= 100) st = acc >= 5 && !rec.length ? "aprobada" : "suspensa";
  else if (rec.length) st = "recuperar";
  else if (need != null && need > 10) st = "riesgo";
  else if (acc >= 5) st = "asegurada";
  return { ex, w, acc, media, rest, need, rec, st };
}
const ST = { curso: ["En curso", ""], aprobada: ["Aprobada", "ok"], suspensa: ["Suspensa", "bad"], recuperar: ["Tiene algo que recuperar", "bad"], riesgo: ["En riesgo", "bad"], asegurada: ["Aprobado asegurado", "ok"] };
const subj = (id) => S.subjects.find((s) => s.id === id) || { name: "Sin asignatura", color: "Gris" };

/* ================= regla ================= */
function cycle() {
  const ps = S.periods.filter((p) => isDate(p.start)).sort((a, b) => (a.start < b.start ? -1 : 1));
  const lens = []; for (let i = 1; i < ps.length; i++) { const l = diff(ps[i - 1].start, ps[i].start); if (l >= 15 && l <= 60) lens.push(l); }
  const durs = ps.filter((p) => isDate(p.end)).map((p) => diff(p.start, p.end) + 1).filter((n) => n > 0 && n < 15);
  const avgC = lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : 28;
  const avgD = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 5;
  const days = new Set(), pred = new Set(), t = today();
  for (const p of ps) { const end = isDate(p.end) ? p.end : p.start <= t ? t : p.start; for (let d = parse(p.start), i = 0; ymd(d) <= end && i < 20; d = addDays(d, 1), i++) days.add(ymd(d)); }
  const last = ps[ps.length - 1];
  const ongoing = !!(last && !isDate(last.end) && last.start <= t && diff(last.start, t) < 15);
  let next = null;
  if (last) for (let k = 1; k <= 4; k++) {
    const s = addDays(parse(last.start), avgC * k);
    if (ymd(addDays(s, avgD - 1)) < t) continue;
    if (!next) next = ymd(s);
    for (let i = 0; i < avgD; i++) { const k2 = ymd(addDays(s, i)); if (!days.has(k2)) pred.add(k2); }
  }
  return { ps, avgC, avgD, days, pred, last, ongoing, next, lens };
}

/* ================= cuentas ================= */
function balance() {
  let toI = 0, toD = 0;
  for (const x of S.expenses) { if (x.settled) continue; const a = +x.amount || 0, owed = x.split === "full" ? a : a / 2; if (x.paidBy === "Irene") toI += owed; else toD += owed; }
  const net = toI - toD;
  return { amt: Math.abs(net), debtor: net > 0 ? "David" : "Irene", creditor: net > 0 ? "Irene" : "David" };
}

/* ================= avisos al móvil ================= */
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function pushState() {
  if (isIOS() && !standalone()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "granted" && localStorage.getItem("mi-push") === "1") return "on";
  return "off";
}
const PUSH_TXT = {
  "ios-install": "En iPhone, los avisos solo funcionan si añades la app a la pantalla de inicio: pulsa el botón Compartir de Safari y elige «Añadir a pantalla de inicio». Luego abre la app desde ese icono y vuelve aquí.",
  unsupported: "Este navegador no permite avisos. En Android usa Chrome; en iPhone, Safari con la app añadida a la pantalla de inicio.",
  denied: "Has bloqueado los avisos para esta app. Actívalos en los ajustes del navegador o del móvil y vuelve a intentarlo.",
  on: "Los avisos están activados en este móvil.",
  off: "Activa los avisos para que te llegue un mensaje al móvil la mañana de cada cita y cuando el otro te apunte algo, aunque no tengas la app abierta.",
};
async function enablePush() {
  const st = pushState();
  if (st === "ios-install" || st === "unsupported" || st === "denied") { toast("No se pueden activar aquí", PUSH_TXT[st], 9000); return; }
  if (DEMO) { toast("Modo demostración", "Los avisos funcionarán cuando conectes la app con Firebase."); return; }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { toast("Avisos sin activar", "No has dado permiso. Puedes intentarlo otra vez cuando quieras."); render(); return; }
    await registerToken();
    localStorage.setItem("mi-push", "1");
    toast("¡Avisos activados!", "Te llegarán al móvil aunque la app esté cerrada.");
  } catch (e) { console.error(e); toast("No se han podido activar", "Revisa que config.js tenga la clave VAPID y vuelve a intentarlo."); }
  render();
}
async function registerToken() {
  if (!FB || !S.uid) return;
  const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
  const m = await import(SDK + "firebase-messaging.js");
  if (!(await m.isSupported())) throw new Error("no soportado");
  const messaging = m.getMessaging(FB.app);
  const token = await m.getToken(messaging, { vapidKey: self.VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error("sin token");
  await FB.fs.setDoc(FB.fs.doc(FB.db, "members", S.uid, "tokens", token), { at: Date.now(), device: navigator.userAgent.slice(0, 140) });
  if (!registerToken.listening) {
    registerToken.listening = true;
    m.onMessage(messaging, (p) => toast(p.notification?.title || "Aviso", p.notification?.body || "", 10000));
  }
}

/* ================= vistas ================= */
const isIrene = () => S.me === "Irene";
const chip = (w) => `<span class="chip ${w === "Irene" ? "irene" : "david"}">${w === "Irene" ? "Irene" : "David"}</span>`;
const sortEv = (a, b) => ((a.date + (a.time || "00:00")) < (b.date + (b.time || "00:00")) ? -1 : 1);
const sec = (title, help, btn = "") => `<div class="sec"><h2>${title}</h2>${btn}</div>${help ? `<p class="help">${help}</p>` : ""}`;
const addBtn = (act, label, extra = "") => `<button class="btn" type="button" data-act="${act}" ${extra}>${ICON.plus}${label}</button>`;
const readOnlyNote = (what) => (isIrene() ? "" : `<p class="notice" style="margin-top:0">Solo Irene puede cambiar ${what}. Tú lo puedes ver todo.</p>`);

function evItem(e, showDate) {
  return `<li><button type="button" class="item" data-act="editEvent" data-id="${esc(e.id)}"><span class="bar-side" style="background:var(--${e.who === "David" ? "david" : "irene"})"></span><span class="grow"><b>${esc(e.title)}</b><small>${showDate ? esc(fmtShort(e.date)) + " · " : ""}${e.time ? esc(e.time) : "Sin hora"}${e.place ? " · " + esc(e.place) : ""}</small></span>${chip(e.who)}</button></li>`;
}
const evList = (arr, showDate, empty) => (arr.length ? `<ul class="list">${arr.map((e) => evItem(e, showDate)).join("")}</ul>` : `<p class="empty">${empty}</p>`);
function uniDay(k) {
  const w = wdOf(parse(k));
  return { a: S.attend[k], cls: S.classes.filter((c) => +c.weekday === w).sort((x, y) => (x.start < y.start ? -1 : 1)), ex: S.exams.filter((e) => e.date === k) };
}
const ATT = { va: ["Va a clase", "ok"], no: ["No va", "bad"], libre: ["Día libre", "sun"] };

function vInicio() {
  const t = today(), tm = ymd(addDays(new Date(), 1));
  const evT = S.events.filter((e) => e.date === t).sort(sortEv);
  const evM = S.events.filter((e) => e.date === tm).sort(sortEv);
  const ud = uniDay(t), b = balance(), cy = cycle(), ps = pushState();
  const nextEx = S.exams.filter((e) => isDate(e.date) && e.date >= t && eff(e) == null).sort((a, c) => (a.date < c.date ? -1 : 1))[0];
  let cyTxt = "Irene aún no ha apuntado ninguna regla.";
  if (cy.ongoing) cyTxt = `Irene tiene la regla. Hoy es el día ${diff(cy.last.start, t) + 1}.`;
  else if (cy.next) { const n = diff(t, cy.next); cyTxt = n <= 0 ? "La regla podría llegar hoy." : `La próxima regla llegaría en unos ${n} ${plural(n, "día", "días")}.`; }
  const uniTxt = ud.a && ud.a.status !== "va" ? `<p><span class="chip ${ATT[ud.a.status][1]}">${ATT[ud.a.status][0]}</span></p>`
    : ud.cls.length ? ud.cls.map((c) => `<div class="cls"><span class="dot" style="background:${col(subj(c.subjectId).color)}"></span><time>${esc(c.start)} a ${esc(c.end)}</time><span>${esc(subj(c.subjectId).name)}</span></div>`).join("")
    : `<p class="empty">Hoy no tiene clases.</p>`;
  return `
  ${ps !== "on" ? `<div class="card" style="margin-top:1.2rem;border-color:var(--cherry)"><h2 style="font-size:1.4rem">Avisos en el móvil</h2><p>${esc(PUSH_TXT[ps])}</p>${ps === "off" ? `<button class="btn full" type="button" data-act="enablePush">${ICON.bell}Activar avisos</button>` : ""}</div>` : ""}
  ${sec("Hoy", "", addBtn("newEvent", "Apuntar cita", `data-d="${t}"`))}
  <div class="card">${evList(evT, false, "No hay nada apuntado para hoy.")}
    ${evM.length ? `<h3 style="font-size:1.2rem;margin-top:1rem">Mañana</h3>${evList(evM, false, "")}` : ""}</div>
  <div class="grid g2" style="margin-top:.9rem">
    <section class="card" aria-labelledby="hUni"><h3 id="hUni" style="font-size:1.3rem">Uni de Irene hoy</h3>${uniTxt}${ud.ex.map((e) => `<p><span class="chip bad">Examen de ${esc(subj(e.subjectId).name)}</span></p>`).join("")}</section>
    <section class="card" aria-labelledby="hEx"><h3 id="hEx" style="font-size:1.3rem">Próximo examen</h3>
      ${nextEx ? `<p style="font-size:1.15rem;font-weight:700;margin-top:.5rem">${esc(subj(nextEx.subjectId).name)}</p><p>${esc(fmtLong(nextEx.date))}${nextEx.time ? " a las " + esc(nextEx.time) : ""}</p><p><span class="chip sun">Faltan ${diff(t, nextEx.date)} ${plural(diff(t, nextEx.date), "día", "días")}</span></p>` : `<p class="empty">No hay exámenes a la vista.</p>`}</section>
    <a class="card" href="#cuentas" style="text-decoration:none;color:inherit"><h3 style="font-size:1.3rem">Gastos</h3><p class="big" style="font-size:2rem">${b.amt > 0.004 ? money(b.amt) : "En paz"}</p><p>${b.amt > 0.004 ? `${esc(b.debtor)} le debe a ${esc(b.creditor)}` : "Nadie le debe nada a nadie."}</p></a>
    <a class="card" href="#ciclo" style="text-decoration:none;color:inherit"><h3 style="font-size:1.3rem">Regla</h3><p style="font-size:1.1rem">${esc(cyTxt)}</p></a>
  </div>`;
}

function vAgenda() {
  const info = (k) => { const es = S.events.filter((e) => e.date === k); return { pressed: k === ui.agSel, dots: es.map((e) => (e.who === "David" ? "var(--david)" : "var(--irene)")), label: es.length ? es.length + " " + plural(es.length, "cita", "citas") : "" }; };
  const dayEv = S.events.filter((e) => e.date === ui.agSel).sort(sortEv);
  const up = S.events.filter((e) => e.date >= today()).sort(sortEv).slice(0, 10);
  return `
  ${sec("Citas", "Apuntad aquí las citas y planes del otro. A quien sea la cita le llega un aviso al momento y otro la mañana de ese día.", addBtn("newEvent", "Apuntar cita"))}
  <div class="grid g2">
    <div class="card">${calHead(monthName(ui.agMonth), "agPrev", "agNext")}${monthGrid(ui.agMonth, info, "agPick")}
      <div class="legend"><span><span class="sw" style="background:var(--irene)"></span>Citas de Irene</span><span><span class="sw" style="background:var(--david)"></span>Citas de David</span></div></div>
    <section class="card" aria-labelledby="hDay"><h3 id="hDay" style="font-size:1.3rem;text-transform:capitalize">${esc(fmtLong(ui.agSel))}</h3>
      ${evList(dayEv, false, "Nada apuntado este día.")}
      <button class="btn soft full" type="button" data-act="newEvent" data-d="${ui.agSel}" style="margin-top:.8rem">${ICON.plus}Apuntar en este día</button></section>
  </div>
  ${sec("Próximas citas")}
  <div class="card">${evList(up, true, "No hay citas futuras.")}</div>`;
}

function eventForm(e = {}) {
  const isNew = !e.id;
  openDlg({
    title: isNew ? "Apuntar cita" : "Cita", help: isNew ? "Solo hace falta qué es y el día. Lo demás es opcional." : "",
    body: input("¿Qué es?", "title", e.title || "", "text", 'required autocomplete="off"', "Por ejemplo: dentista, cena con amigos…") +
      radios("¿Para quién es?", "who", [["Irene", "Irene"], ["David", "David"]], e.who || other(S.me) || "Irene") +
      `<div class="f2">${input("Día", "date", e.date || ui.agSel, "date", "required")}${input("Hora (opcional)", "time", e.time || "", "time")}</div>` +
      input("Sitio (opcional)", "place", e.place || "", "text", 'autocomplete="off"') + area("Notas (opcional)", "notes", e.notes || ""),
    onSubmit: (d) => {
      if (!d.title.trim()) return "Escribe qué es la cita.";
      if (!isDate(d.date)) return "Elige el día.";
      save("events", e.id || newId(), { title: d.title.trim(), who: d.who === "David" ? "David" : "Irene", date: d.date, time: d.time || "", place: d.place.trim(), notes: d.notes.trim(), by: e.by || S.me || "", notified: e.id ? (e.notified ?? true) : false, createdAt: e.createdAt || Date.now() });
      ui.agSel = d.date;
    },
    onDelete: isNew ? null : () => confirmDlg("¿Borrar esta cita?", `Se borrará «${e.title}».`, "Sí, borrar", () => del("events", e.id)),
  });
}

function vUni() {
  const subs = S.subjects.map((s) => stats(s.id));
  const graded = subs.filter((x) => x.media != null);
  const gen = graded.length ? graded.reduce((a, x) => a + x.media, 0) / graded.length : null;
  const recN = subs.reduce((a, x) => a + x.rec.length, 0);
  const tabs = [["horario", "Horario"], ["examenes", "Exámenes y notas"], ["asignaturas", "Asignaturas"]];
  return `
  ${sec("Uni de Irene", "Aquí Irene organiza su semana, sus exámenes y sus notas. La app calcula sola las medias.")}
  ${readOnlyNote("la uni")}
  <div class="grid g2">
    <div class="card"><p class="lab">Media general</p><p class="big">${gen == null ? "—" : num(gen)}</p><p class="help" style="margin:0">De ${graded.length} ${plural(graded.length, "asignatura con nota", "asignaturas con nota")}</p></div>
    <div class="card"><p class="lab">Exámenes por recuperar</p><p class="big" style="color:${recN ? "var(--bad)" : "var(--ok)"}">${recN}</p><p class="help" style="margin:0">${recN ? "Están por debajo de la nota mínima" : "Todo bien por ahora"}</p></div>
  </div>
  <div class="tabs2" role="tablist" aria-label="Partes de la uni">${tabs.map(([k, t]) => `<button type="button" role="tab" id="tab-${k}" aria-selected="${ui.uniTab === k}" aria-controls="uniPanel" data-act="uniTab" data-k="${k}">${t}</button>`).join("")}</div>
  <div id="uniPanel" role="tabpanel" aria-labelledby="tab-${ui.uniTab}">${ui.uniTab === "horario" ? vHorario() : ui.uniTab === "examenes" ? vExamenes() : vAsig()}</div>`;
}
function vHorario() {
  const days = [...Array(7)].map((_, i) => ymd(addDays(ui.wk, i)));
  const lbl = "Semana del " + parse(days[0]).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
  if (!S.subjects.length) return `<div class="card" style="margin-top:.8rem"><p class="empty">${isIrene() ? "Primero crea tus asignaturas y añade sus clases. Así aparecerá aquí tu horario cada semana." : "Irene todavía no ha creado su horario."}</p>${isIrene() ? `<button class="btn full" type="button" data-act="goAsig">Crear asignaturas</button>` : ""}</div>`;
  return `<div class="card" style="margin-top:.8rem">
    <div class="cal-h"><button class="round" type="button" data-act="wkPrev" aria-label="Semana anterior">${ICON.prev}</button><h3 aria-live="polite" style="text-transform:none">${esc(lbl)}</h3><button class="round" type="button" data-act="wkNext" aria-label="Semana siguiente">${ICON.next}</button></div>
    ${isIrene() ? `<p class="help">Marca cada día si vas, si no vas o si es día libre.</p>` : ""}
    ${days.map((k, i) => {
      const u = uniDay(k), st = u.a?.status;
      if (i > 4 && !u.cls.length && !u.ex.length && !u.a) return "";
      return `<section class="day ${k === today() ? "is-today" : ""}" aria-label="${esc(fmtLong(k))}"><h3>${WD[i + 1]} ${parse(k).getDate()}${k === today() ? ' <span class="chip">Hoy</span>' : ""} ${st ? `<span class="chip ${ATT[st][1]}">${ATT[st][0]}</span>` : ""}</h3>
        ${isIrene() ? `<div class="seg" role="group" aria-label="¿Vas el ${esc(fmtLong(k))}?">${[["va", "Voy"], ["no", "No voy"], ["libre", "Día libre"]].map(([v, t]) => `<button type="button" aria-pressed="${st === v}" data-act="att" data-d="${k}" data-v="${v}">${t}</button>`).join("")}</div>` : ""}
        ${st === "no" || st === "libre" ? "" : u.cls.map((c) => { const s = subj(c.subjectId); return `<div class="cls"><span class="dot" style="background:${col(s.color)}"></span><time>${esc(c.start)} a ${esc(c.end)}</time><span style="flex:1">${esc(s.name)}${c.kind ? ` · ${esc(c.kind)}` : ""}</span>${c.room ? `<span class="help" style="margin:0">Aula ${esc(c.room)}</span>` : ""}</div>`; }).join("")}
        ${!u.cls.length && !u.ex.length ? '<p class="empty" style="padding:0">Sin clases</p>' : ""}
        ${u.ex.map((e) => `<div class="cls exam"><b style="color:var(--bad)">Examen</b><span style="flex:1">${esc(subj(e.subjectId).name)}${e.title ? " · " + esc(e.title) : ""}</span>${e.time ? `<time>${esc(e.time)}</time>` : ""}</div>`).join("")}
      </section>`;
    }).join("")}</div>`;
}
function examItem(e) {
  const s = subj(e.subjectId), g = eff(e), min = blank(e.min) ? 5 : +e.min;
  const verdict = g == null ? "Sin nota todavía" : g >= min ? "Aprobado" : "Suspendido, a recuperar";
  return `<li><button type="button" class="item" data-act="editExam" data-id="${esc(e.id)}"><span class="bar-side" style="background:${col(s.color)}"></span><span class="grow"><b>${esc(s.name)}${e.title ? " · " + esc(e.title) : ""}</b><small>${isDate(e.date) ? esc(fmtShort(e.date)) : "Sin fecha"}${e.time ? " · " + esc(e.time) : ""} · vale el ${num(+e.weight || 0)}% · ${verdict}</small></span><span class="grade ${g == null ? "" : g >= min ? "ok" : "bad"}" aria-label="Nota ${g == null ? "sin poner" : num(g)}">${g == null ? "—" : num(g)}</span></button></li>`;
}
const exList = (arr, empty) => (arr.length ? `<ul class="list">${arr.map(examItem).join("")}</ul>` : `<p class="empty">${empty}</p>`);
function vExamenes() {
  const t = today();
  const pend = S.exams.filter((e) => eff(e) == null).sort((a, b) => ((a.date || "9") < (b.date || "9") ? -1 : 1));
  const done = S.exams.filter((e) => eff(e) != null).sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : -1));
  return `${sec("Pendientes", isIrene() ? "Cuando sepas la nota, pulsa en el examen y escríbela." : "", isIrene() ? addBtn("newExam", "Añadir examen") : "")}
  <div class="card">${exList(pend, "No hay exámenes pendientes.")}</div>
  ${sec("Con nota")}
  <div class="card">${exList(done, "Todavía no hay notas.")}</div>`;
}
function vAsig() {
  return `${sec("Asignaturas", "", isIrene() ? addBtn("newSubject", "Nueva asignatura") : "")}
  ${S.subjects.length ? "" : `<div class="card"><p class="empty">${isIrene() ? "Crea tu primera asignatura. Luego podrás añadirle clases y exámenes." : "Irene todavía no ha creado asignaturas."}</p></div>`}
  <div class="grid g2">${[...S.subjects].sort((a, b) => String(a.name).localeCompare(b.name)).map((s) => {
    const x = stats(s.id), c = col(s.color), [stT, stC] = ST[x.st];
    const cls = S.classes.filter((k) => k.subjectId === s.id).sort((a, b) => a.weekday - b.weekday || (a.start < b.start ? -1 : 1));
    let needTxt = "";
    if (x.ex.length) {
      if (x.acc >= 5) needTxt = "Con lo que lleva ya tiene el aprobado.";
      else if (x.need != null && x.need > 10) needTxt = `Con lo que queda (${num(x.rest)}%) ya no llega al 5. Le toca recuperar.`;
      else if (x.need != null) needTxt = `Necesita sacar de media un ${num(x.need)} en lo que queda (${num(x.rest)}% de la nota) para aprobar.`;
    }
    return `<section class="card" style="border-top:8px solid ${c}" aria-labelledby="s-${esc(s.id)}">
      <div style="display:flex;justify-content:space-between;gap:.6rem;align-items:flex-start;flex-wrap:wrap"><div><h3 id="s-${esc(s.id)}" style="font-size:1.6rem">${esc(s.name)}</h3>${s.teacher ? `<p class="help" style="margin:0">${esc(s.teacher)}</p>` : ""}</div><span class="chip ${stC}">${stT}</span></div>
      <div style="display:flex;gap:1.4rem;margin:.8rem 0 0;flex-wrap:wrap">
        <div><p class="lab">Media actual</p><p class="big" style="color:${x.media == null ? "inherit" : x.media >= 5 ? "var(--ok)" : "var(--bad)"}">${x.media == null ? "—" : num(x.media)}</p></div>
        <div><p class="lab">Lleva sobre 10</p><p class="big" style="font-size:1.8rem">${num(x.acc)}</p></div>
      </div>
      <div class="meter" role="img" aria-label="Evaluado el ${num(x.w)}% de la nota final"><i style="width:${Math.min(100, x.w)}%;background:${c}"></i></div>
      <p class="help" style="margin:.3rem 0 0">Evaluado: ${num(x.w)}% de la nota final</p>
      ${needTxt ? `<p style="font-weight:700;margin-top:.6rem">${esc(needTxt)}</p>` : ""}
      ${x.rec.length ? `<p style="font-weight:700;color:var(--bad)">A recuperar: ${x.rec.map((e) => esc(e.title || "examen") + " (" + num(eff(e)) + ")").join(", ")}</p>` : ""}
      ${x.ex.length ? `<details><summary>Ver exámenes (${x.ex.length})</summary>${exList([...x.ex].sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : 1)), "")}</details>` : ""}
      <details><summary>Horario (${cls.length} ${plural(cls.length, "clase", "clases")})</summary>
        ${cls.length ? `<ul class="list">${cls.map((k) => `<li>${isIrene() ? `<button type="button" class="item" data-act="editClass" data-id="${esc(k.id)}">` : '<div class="item">'}<span class="grow"><b>${WD[k.weekday] || ""}, ${esc(k.start)} a ${esc(k.end)}</b><small>${esc(k.kind || "")}${k.room ? " · Aula " + esc(k.room) : ""}</small></span>${isIrene() ? "</button>" : "</div>"}</li>`).join("")}</ul>` : '<p class="empty">Sin clases todavía.</p>'}
      </details>
      ${isIrene() ? `<div class="actions" style="margin-top:.9rem"><button class="btn soft sm" type="button" data-act="newClass" data-id="${esc(s.id)}">${ICON.plus}Clase</button><button class="btn soft sm" type="button" data-act="newExam" data-id="${esc(s.id)}">${ICON.plus}Examen</button><button class="btn line sm" type="button" data-act="editSubject" data-id="${esc(s.id)}">Editar</button></div>` : ""}
    </section>`;
  }).join("")}</div>
  <details class="card" style="margin-top:.9rem"><summary>¿Cómo se calcula la media?</summary>
    <p>Cada examen vale un porcentaje de la nota final. La <b>media actual</b> es la nota que lleva solo contando lo que ya está evaluado. <b>Lleva sobre 10</b> son los puntos que ya tiene asegurados de la nota final. Si una nota está por debajo de la nota mínima del examen (normalmente 5), sale como <b>a recuperar</b>. Si pones la nota de la recuperación, cuenta esa.</p></details>`;
}
const colorPick = (v) => `<fieldset class="f"><legend>Color</legend><div class="colors">${Object.entries(COLORS).map(([k, c]) => `<label style="background:${c}" title="${k}"><input type="radio" name="color" value="${k}" ${k === (COLORS[v] ? v : "Rosa") ? "checked" : ""}><span class="sr">${k}</span></label>`).join("")}</div></fieldset>`;
function subjectForm(s = {}) {
  openDlg({
    title: s.id ? "Editar asignatura" : "Nueva asignatura",
    body: input("Nombre", "name", s.name || "", "text", 'required autocomplete="off"', "Por ejemplo: Anatomía") + input("Profesor o profesora (opcional)", "teacher", s.teacher || "", "text", 'autocomplete="off"') + colorPick(s.color),
    onSubmit: (d) => { if (!d.name.trim()) return "Escribe el nombre de la asignatura."; save("subjects", s.id || newId(), { name: d.name.trim(), teacher: d.teacher.trim(), color: COLORS[d.color] ? d.color : "Rosa" }); },
    onDelete: s.id ? () => confirmDlg("¿Borrar asignatura?", `Se borrará «${s.name}» junto con sus clases y exámenes.`, "Sí, borrar todo", async () => {
      for (const c of S.classes.filter((k) => k.subjectId === s.id)) await del("classes", c.id);
      for (const e of S.exams.filter((k) => k.subjectId === s.id)) await del("exams", e.id);
      del("subjects", s.id);
    }) : null,
  });
}
const subjOpts = () => S.subjects.map((s) => [s.id, s.name]);
function needSubject() { if (!S.subjects.length) { toast("Primero crea una asignatura", "Ve a la pestaña Asignaturas."); return true; } return false; }
function classForm(c = {}) {
  if (needSubject()) return;
  openDlg({
    title: c.id ? "Editar clase" : "Añadir clase", help: "Se repetirá cada semana ese día.",
    body: choose("Asignatura", "subjectId", subjOpts(), c.subjectId) + choose("Día de la semana", "weekday", [1, 2, 3, 4, 5, 6, 7].map((n) => [n, WD[n]]), c.weekday || 1) +
      `<div class="f2">${input("Empieza", "start", c.start || "09:00", "time", "required")}${input("Termina", "end", c.end || "11:00", "time", "required")}</div>` +
      `<div class="f2">${choose("Tipo de clase", "kind", ["Teoría", "Práctica", "Laboratorio", "Seminario", "Tutoría"].map((x) => [x, x]), c.kind || "Teoría")}${input("Aula (opcional)", "room", c.room || "", "text", 'autocomplete="off"')}</div>`,
    onSubmit: (d) => { if (!d.start || !d.end) return "Pon la hora de inicio y de fin."; if (d.end <= d.start) return "La hora de fin tiene que ser después del inicio."; save("classes", c.id || newId(), { subjectId: d.subjectId, weekday: +d.weekday, start: d.start, end: d.end, kind: d.kind, room: d.room.trim() }); },
    onDelete: c.id ? () => confirmDlg("¿Quitar esta clase?", "Dejará de salir en el horario.", "Sí, quitar", () => del("classes", c.id)) : null,
  });
}
function examForm(e = {}) {
  if (needSubject()) return;
  const ro = !isIrene(), dis = ro ? "disabled" : "";
  openDlg({
    title: ro ? "Examen" : e.id ? "Editar examen" : "Añadir examen", readOnly: ro,
    help: ro ? "" : "La nota puedes dejarla vacía hasta que la sepas.",
    body: choose("Asignatura", "subjectId", subjOpts(), e.subjectId, dis) +
      input("¿De qué es?", "title", e.title || "", "text", `autocomplete="off" ${dis}`, "Por ejemplo: Parcial 1, temas 1 a 4") +
      `<div class="f2">${input("Día", "date", e.date || "", "date", dis)}${input("Hora (opcional)", "time", e.time || "", "time", dis)}</div>` +
      input("¿Cuánto vale de la nota final? (%)", "weight", e.weight ?? "", "number", `min="0" max="100" step="0.5" inputmode="decimal" ${dis}`, "Por ejemplo: 30 si vale un 30%") +
      `<div class="f2">${input("Nota (sobre 10)", "grade", e.grade ?? "", "number", `min="0" max="10" step="0.01" inputmode="decimal" ${dis}`)}${input("Nota mínima para aprobarlo", "min", e.min ?? 5, "number", `min="0" max="10" step="0.1" inputmode="decimal" ${dis}`)}</div>` +
      input("Nota de la recuperación (si la hubo)", "retake", e.retake ?? "", "number", `min="0" max="10" step="0.01" inputmode="decimal" ${dis}`) +
      area("Notas (opcional)", "notes", e.notes || "", "", dis),
    onSubmit: (d) => {
      const g = toNum(d.grade), r = toNum(d.retake), m = toNum(d.min), w = toNum(d.weight);
      for (const v of [g, r, m]) if (v !== "" && !(v >= 0 && v <= 10)) return "Las notas tienen que estar entre 0 y 10.";
      if (w !== "" && !(w >= 0 && w <= 100)) return "El porcentaje tiene que estar entre 0 y 100.";
      save("exams", e.id || newId(), { subjectId: d.subjectId, title: d.title.trim(), date: d.date || "", time: d.time || "", weight: w === "" ? 0 : w, min: m === "" ? 5 : m, grade: g, retake: r, notes: d.notes.trim() });
    },
    onDelete: e.id && !ro ? () => confirmDlg("¿Borrar este examen?", "Se borrará el examen y su nota.", "Sí, borrar", () => del("exams", e.id)) : null,
  });
}

function vCuentas() {
  const b = balance();
  const open = S.expenses.filter((x) => !x.settled).sort((a, c) => (a.date < c.date ? 1 : -1));
  const done = S.expenses.filter((x) => x.settled).sort((a, c) => (a.date < c.date ? 1 : -1)).slice(0, 30);
  const item = (x) => `<li><button type="button" class="item" data-act="editExp" data-id="${esc(x.id)}"><span class="bar-side" style="background:var(--${x.paidBy === "David" ? "david" : "irene"})"></span><span class="grow"><b>${esc(x.desc)}</b><small>${esc(fmtShort(x.date))} · pagó ${esc(x.paidBy)} · ${x.split === "full" ? "lo debe entero " + esc(other(x.paidBy)) : "a medias"}</small></span><span style="text-align:end"><b>${money(x.amount)}</b><small>${x.settled ? "saldado" : esc(other(x.paidBy)) + " debe " + money(x.split === "full" ? x.amount : x.amount / 2)}</small></span></button></li>`;
  return `
  ${sec("Gastos", "Apuntad lo que paga cada uno. La app calcula sola quién le debe a quién.", addBtn("newExp", "Apuntar gasto"))}
  <div class="balance"><p style="margin:0;font-size:1.1rem">${b.amt > 0.004 ? `${esc(b.debtor)} le debe a ${esc(b.creditor)}` : "Estáis en paz"}</p><p class="big">${money(b.amt)}</p>
    ${b.amt > 0.004 ? `<button class="btn" type="button" data-act="settleAll" style="background:#fff;color:#22070f">Ya está pagado: saldar todo</button>` : ""}</div>
  ${sec("Pendientes")}<div class="card">${open.length ? `<ul class="list">${open.map(item).join("")}</ul>` : '<p class="empty">No hay gastos pendientes.</p>'}</div>
  ${done.length ? `${sec("Ya saldados")}<div class="card">${`<ul class="list">${done.map(item).join("")}</ul>`}</div>` : ""}`;
}
function expForm(x = {}) {
  openDlg({
    title: x.id ? "Gasto" : "Apuntar gasto",
    body: input("¿Qué se ha pagado?", "desc", x.desc || "", "text", 'required autocomplete="off"', "Por ejemplo: compra del súper") +
      input("Importe en euros", "amount", x.amount ?? "", "number", 'required min="0" step="0.01" inputmode="decimal"') +
      radios("¿Quién lo ha pagado?", "paidBy", [["Irene", "Irene"], ["David", "David"]], x.paidBy || S.me || "David") +
      radios("¿Cómo se reparte?", "split", [["half", "A medias"], ["full", "Lo debe entero el otro"]], x.split || "half") +
      input("Fecha", "date", x.date || today(), "date") +
      (x.id ? radios("Estado", "settled", [["0", "Pendiente"], ["1", "Ya saldado"]], x.settled ? "1" : "0") : ""),
    onSubmit: (d) => {
      const a = toNum(d.amount);
      if (!d.desc.trim()) return "Escribe qué se ha pagado.";
      if (!(a > 0)) return "Escribe un importe mayor que 0.";
      save("expenses", x.id || newId(), { desc: d.desc.trim(), amount: Math.round(a * 100) / 100, date: isDate(d.date) ? d.date : today(), paidBy: d.paidBy === "Irene" ? "Irene" : "David", split: d.split === "full" ? "full" : "half", settled: d.settled === "1" });
    },
    onDelete: x.id ? () => confirmDlg("¿Borrar este gasto?", `Se borrará «${x.desc}».`, "Sí, borrar", () => del("expenses", x.id)) : null,
  });
}

function vCiclo() {
  const c = cycle(), t = today();
  const info = (k) => ({ cls: c.days.has(k) ? "per" : c.pred.has(k) ? "pred" : "", label: c.days.has(k) ? "regla" : c.pred.has(k) ? "regla prevista" : "" });
  const nd = c.next ? diff(t, c.next) : null;
  let head = "—", sub = "Cuando Irene apunte su primera regla, aquí saldrá cuándo le toca la siguiente.";
  if (c.ongoing) { head = `Día ${diff(c.last.start, t) + 1}`; sub = "Irene tiene la regla ahora."; }
  else if (c.next) { head = nd <= 0 ? "Hoy" : `${nd} ${plural(nd, "día", "días")}`; sub = nd <= 0 ? "Podría llegar hoy o en cualquier momento." : `para la próxima regla, sobre el ${fmtLong(c.next)}.`; }
  return `
  ${sec("Regla", "Irene apunta aquí cuándo le baja y cuándo se le va. La app calcula cuándo le tocará la siguiente.")}
  ${readOnlyNote("la regla")}
  <div class="grid g2">
    <div class="card" style="background:var(--blush);border-color:transparent"><p class="lab">${c.ongoing ? "Ahora mismo" : "Faltan"}</p><p class="big" style="color:var(--irene)">${esc(head)}</p><p style="font-weight:700">${esc(sub)}</p>
      ${isIrene() ? `<div class="actions" style="margin-top:.8rem">${c.ongoing ? `<button class="btn" type="button" data-act="perEnd">Se me ha ido hoy</button>` : `<button class="btn" type="button" data-act="perStart">Me ha bajado hoy</button>`}<button class="btn line" type="button" data-act="newPeriod">Apuntar otras fechas</button></div>` : ""}</div>
    <div class="card"><div style="display:flex;gap:1.6rem;flex-wrap:wrap"><div><p class="lab">Cada cuánto viene</p><p class="big" style="font-size:2.2rem">${c.avgC} <small style="font-size:1rem">días</small></p></div><div><p class="lab">Cuánto le dura</p><p class="big" style="font-size:2.2rem">${c.avgD} <small style="font-size:1rem">días</small></p></div></div>
      <p class="help" style="margin-top:.6rem">${c.lens.length ? `Calculado con ${c.lens.length} ${plural(c.lens.length, "ciclo apuntado", "ciclos apuntados")}.` : "Hasta tener dos reglas apuntadas, se usa un ciclo típico de 28 días."} Es solo una estimación.</p></div>
  </div>
  <div class="card" style="margin-top:.9rem">${calHead(monthName(ui.cyMonth), "cyPrev", "cyNext")}${monthGrid(ui.cyMonth, info, "cyPick")}
    <div class="legend"><span><span class="sw" style="background:var(--irene)"></span>Días de regla</span><span><span class="sw" style="background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--irene) 35%,transparent) 0 3px,transparent 3px 6px);box-shadow:inset 0 0 0 2px var(--irene)"></span>Regla prevista</span></div>
    ${isIrene() ? '<p class="help" style="margin-top:.5rem">Pulsa un día para apuntar o cambiar una regla.</p>' : ""}</div>
  ${sec("Historial")}
  <div class="card">${c.ps.length ? `<ul class="list">${[...c.ps].reverse().map((p) => `<li>${isIrene() ? `<button type="button" class="item" data-act="editPeriod" data-id="${esc(p.id)}">` : '<div class="item">'}<span class="bar-side" style="background:var(--irene)"></span><span class="grow"><b style="text-transform:capitalize">${esc(fmtLong(p.start))}</b><small>${isDate(p.end) ? "Hasta el " + esc(fmtShort(p.end)) + " · " + (diff(p.start, p.end) + 1) + " días" : "Todavía en curso"}${p.notes ? " · " + esc(p.notes) : ""}</small></span>${isIrene() ? "</button>" : "</div>"}</li>`).join("")}</ul>` : '<p class="empty">Todavía no hay ninguna regla apuntada.</p>'}</div>`;
}
function periodForm(p = {}) {
  openDlg({
    title: p.id ? "Editar regla" : "Apuntar regla",
    body: `<div class="f2">${input("Empezó el", "start", p.start || today(), "date", "required")}${input("Terminó el (si ya se fue)", "end", p.end || "", "date")}</div>` + area("Notas (opcional)", "notes", p.notes || "", "Por ejemplo: dolor, cómo te has sentido…"),
    onSubmit: (d) => {
      if (!isDate(d.start)) return "Elige el día en que empezó.";
      if (isDate(d.end) && d.end < d.start) return "El final no puede ser antes del principio.";
      save("periods", p.id || newId(), { start: d.start, end: isDate(d.end) ? d.end : "", notes: d.notes.trim() });
    },
    onDelete: p.id ? () => confirmDlg("¿Borrar esta regla?", "Se quitará del historial.", "Sí, borrar", () => del("periods", p.id)) : null,
  });
}

function settingsDlg() {
  const big = document.documentElement.classList.contains("big"), ps = pushState();
  openDlg({
    title: S.me ? `Hola, ${S.me}` : "Ajustes", readOnly: false, submit: "Hecho",
    body: `${S.email ? `<p class="help">Has entrado con ${esc(S.email)}</p>` : ""}
      ${radios("Tamaño de la letra", "size", [["normal", "Normal"], ["big", "Grande"]], big ? "big" : "normal", 'data-act="textSize"')}
      <div class="f"><span style="font-weight:700">Avisos en este móvil</span><p class="help" style="margin:0">${esc(PUSH_TXT[ps])}</p>${ps === "off" ? `<button class="btn soft" type="button" data-act="enablePush">${ICON.bell}Activar avisos</button>` : ""}</div>
      <details><summary>Cómo tener la app en el móvil</summary>
        <p><b>iPhone:</b> abre la app en Safari, pulsa el botón Compartir (el cuadrado con la flecha) y elige «Añadir a pantalla de inicio».</p>
        <p><b>Android:</b> abre la app en Chrome, pulsa los tres puntos de arriba y elige «Instalar aplicación» o «Añadir a pantalla de inicio».</p></details>
      ${!DEMO && S.uid ? `<button class="btn line full" type="button" data-act="logout" style="margin-top:1rem">Cerrar sesión</button>` : ""}`,
    onSubmit: () => {},
  });
}

/* ================= pintar ================= */
const VIEWS = { inicio: vInicio, agenda: vAgenda, uni: vUni, cuentas: vCuentas, ciclo: vCiclo };
const TITLES = { inicio: "Inicio", agenda: "Citas", uni: "Uni", cuentas: "Gastos", ciclo: "Regla" };
function render() {
  const r = ui.route;
  document.querySelectorAll("nav.tabs a").forEach((a) => { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#meName").textContent = S.me || "Ajustes";
  const h = new Date().getHours();
  $("#heroTitle").textContent = (h < 13 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches") + (S.me ? ", " + S.me : "");
  $("#heroSub").textContent = fmtLong(today()).replace(/^./, (c) => c.toUpperCase());
  const n = S.events.filter((e) => e.date === today()).length;
  const b = $("#agBadge"); b.hidden = !n; b.textContent = n; b.setAttribute("aria-label", n + " " + plural(n, "cita hoy", "citas hoy"));
  $("#noticeHost").innerHTML = notice ? `<p class="notice">${esc(notice)}</p>` : "";
  // conserva el foco si el usuario estaba pulsando algo dentro de la vista
  const a = document.activeElement, key = a && view.contains(a) && a.dataset ? [a.dataset.act, a.dataset.id, a.dataset.d, a.dataset.v, a.dataset.k].join("|") : null;
  view.innerHTML = (VIEWS[r] || vInicio)();
  if (key) { const el = [...view.querySelectorAll("[data-act]")].find((e) => [e.dataset.act, e.dataset.id, e.dataset.d, e.dataset.v, e.dataset.k].join("|") === key); if (el) el.focus(); }
  document.title = TITLES[r] + " · Mantenimiento Irene";
}
const view = $("#view");
function route(focus) {
  const k = location.hash.slice(1);
  ui.route = VIEWS[k] ? k : "inicio";
  render();
  if (focus) { scrollTo({ top: 0 }); view.focus({ preventScroll: true }); }
}
addEventListener("hashchange", () => route(true));

/* ================= acciones ================= */
const find = (c, id) => S[c].find((x) => x.id === id);
const shiftMonth = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const acts = {
  closeToast: () => ($("#toastHost").innerHTML = ""),
  closeDlg,
  askDelete: () => { const f = dlgCfg && dlgCfg.onDelete; if (f) f(); },
  newEvent: (el) => eventForm({ date: el.dataset.d || ui.agSel }),
  editEvent: (el) => { const e = find("events", el.dataset.id); if (e) eventForm(e); },
  agPrev: () => { ui.agMonth = shiftMonth(ui.agMonth, -1); render(); },
  agNext: () => { ui.agMonth = shiftMonth(ui.agMonth, 1); render(); },
  agPick: (el) => { ui.agSel = el.dataset.d; const d = parse(ui.agSel); if (d.getMonth() !== ui.agMonth.getMonth()) ui.agMonth = new Date(d.getFullYear(), d.getMonth(), 1); render(); },
  enablePush,
  uniTab: (el) => { ui.uniTab = el.dataset.k; render(); },
  goAsig: () => { ui.uniTab = "asignaturas"; render(); },
  wkPrev: () => { ui.wk = addDays(ui.wk, -7); render(); },
  wkNext: () => { ui.wk = addDays(ui.wk, 7); render(); },
  att: (el) => { if (!isIrene()) return; const k = el.dataset.d, v = el.dataset.v, cur = S.attend[k]; if (cur && cur.status === v) del("attend", k); else save("attend", k, { status: v }, true); },
  newSubject: () => isIrene() && subjectForm(),
  editSubject: (el) => { const s = find("subjects", el.dataset.id); if (s && isIrene()) subjectForm(s); },
  newClass: (el) => isIrene() && classForm({ subjectId: el.dataset.id }),
  editClass: (el) => { const c = find("classes", el.dataset.id); if (c && isIrene()) classForm(c); },
  newExam: (el) => isIrene() && examForm({ subjectId: el.dataset.id }),
  editExam: (el) => { const e = find("exams", el.dataset.id); if (e) examForm(e); },
  newExp: () => expForm(),
  editExp: (el) => { const x = find("expenses", el.dataset.id); if (x) expForm(x); },
  settleAll: () => { const b = balance(); confirmDlg("¿Saldar todo?", `${b.debtor} le paga ${money(b.amt)} a ${b.creditor} y todos los gastos pendientes pasan a «ya saldados».`, "Sí, saldar", async () => { for (const x of S.expenses.filter((x) => !x.settled)) { const { id, ...rest } = x; await save("expenses", id, { ...rest, settled: true }, true); } toast("Cuentas saldadas"); }); },
  cyPrev: () => { ui.cyMonth = shiftMonth(ui.cyMonth, -1); render(); },
  cyNext: () => { ui.cyMonth = shiftMonth(ui.cyMonth, 1); render(); },
  cyPick: (el) => { if (!isIrene()) return; const k = el.dataset.d; const p = S.periods.find((p) => p.start <= k && (isDate(p.end) ? p.end : today()) >= k); periodForm(p || { start: k }); },
  perStart: () => isIrene() && save("periods", newId(), { start: today(), end: "", notes: "" }),
  perEnd: () => { const c = cycle(); if (isIrene() && c.last) { const { id, ...r } = c.last; save("periods", id, { ...r, end: today() }); } },
  newPeriod: () => isIrene() && periodForm(),
  editPeriod: (el) => { const p = find("periods", el.dataset.id); if (p && isIrene()) periodForm(p); },
  pickWho: (el) => pickWho(el.dataset.who),
  logout: async () => { closeDlg(); try { await FB.authFns.signOut(FB.auth); } catch {} location.reload(); },
};
document.addEventListener("click", (e) => { const el = e.target.closest("[data-act]"); if (!el || el.type === "radio") return; const f = acts[el.dataset.act]; if (f) f(el, e); });
document.addEventListener("change", (e) => {
  if (e.target.dataset.act === "textSize") {
    const big = e.target.value === "big";
    document.documentElement.classList.toggle("big", big);
    try { localStorage.setItem("mi-big", big ? "1" : "0"); } catch {}
  }
});
$("#settingsBtn").addEventListener("click", settingsDlg);

/* ================= quién eres ================= */
function showWho() {
  for (const w of ["Irene", "David"]) { const b = $("#pick" + w), taken = S.roles[w] && S.roles[w] !== S.uid; b.disabled = !!taken; b.querySelector("small").textContent = taken ? "Ya elegido" : ""; }
  $("#who").hidden = false; $("#pickIrene").disabled ? $("#pickDavid").focus() : $("#pickIrene").focus();
}
async function pickWho(w) {
  if (w !== "Irene" && w !== "David") return;
  $("#whoErr").textContent = "";
  if (!FB) { S.me = w; try { localStorage.setItem("mi-demo-who", w); } catch {} $("#who").hidden = true; render(); return; }
  try {
    const batch = FB.fs.writeBatch(FB.db);
    batch.set(FB.fs.doc(FB.db, "roles", w), { uid: S.uid, at: Date.now() });
    batch.set(FB.fs.doc(FB.db, "members", S.uid), { who: w, email: S.email });
    await batch.commit();
  } catch (e) { $("#whoErr").textContent = "Ese nombre ya lo ha elegido otra persona."; await loadRoles(); showWho(); }
}
async function loadRoles() {
  const snap = await FB.fs.getDocs(FB.fs.collection(FB.db, "roles"));
  S.roles = {}; snap.forEach((d) => (S.roles[d.id] = d.data().uid));
}

/* ================= inicio de sesión ================= */
function setupLogin() {
  let mode = "in";
  const f = $("#loginForm"), err = $("#loginErr");
  const msg = (code) => ({
    "auth/invalid-email": "Ese correo no es válido.",
    "auth/missing-password": "Escribe la contraseña.",
    "auth/weak-password": "La contraseña tiene que tener al menos 6 caracteres.",
    "auth/email-already-in-use": "Ya hay una cuenta con ese correo. Pulsa «Entrar».",
    "auth/invalid-credential": "El correo o la contraseña no son correctos.",
    "auth/wrong-password": "La contraseña no es correcta.",
    "auth/user-not-found": "No hay ninguna cuenta con ese correo.",
    "auth/too-many-requests": "Demasiados intentos. Espera un poco y vuelve a probar.",
    "auth/network-request-failed": "No hay conexión a internet.",
  }[code] || "Algo ha fallado. Vuelve a intentarlo.");
  $("#toggleMode").addEventListener("click", () => {
    mode = mode === "in" ? "up" : "in";
    $("#loginMode").textContent = mode === "in" ? "Entrar" : "Crear cuenta";
    $("#loginSubmit").textContent = mode === "in" ? "Entrar" : "Crear mi cuenta";
    $("#toggleMode").textContent = mode === "in" ? "¿Es la primera vez? Crea tu cuenta" : "Ya tengo cuenta: entrar";
    $("#lPass").autocomplete = mode === "in" ? "current-password" : "new-password";
    err.textContent = "";
  });
  $("#forgot").addEventListener("click", async () => {
    const email = $("#lEmail").value.trim();
    if (!email) { err.textContent = "Escribe tu correo arriba y vuelve a pulsar aquí."; $("#lEmail").focus(); return; }
    try { await FB.authFns.sendPasswordResetEmail(FB.auth, email); err.textContent = ""; toast("Correo enviado", "Mira tu bandeja de entrada para cambiar la contraseña.", 8000); }
    catch (e) { err.textContent = msg(e.code); }
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.textContent = "";
    const email = $("#lEmail").value.trim(), pass = $("#lPass").value;
    if (!email) { err.textContent = "Escribe tu correo."; $("#lEmail").focus(); return; }
    if (pass.length < 6) { err.textContent = "La contraseña tiene que tener al menos 6 caracteres."; $("#lPass").focus(); return; }
    $("#loginSubmit").disabled = true;
    try {
      if (mode === "in") await FB.authFns.signInWithEmailAndPassword(FB.auth, email, pass);
      else await FB.authFns.createUserWithEmailAndPassword(FB.auth, email, pass);
    } catch (e2) { err.textContent = msg(e2.code); }
    $("#loginSubmit").disabled = false;
  });
}

/* ================= arranque ================= */
let started = false;
function startData() {
  if (started) return; started = true;
  const timer = setTimeout(() => { notice = "Los datos están tardando en cargar. Revisa la conexión."; render(); }, 10000);
  for (const c of COLS) {
    FB.fs.onSnapshot(FB.fs.collection(FB.db, c), (snap) => {
      clearTimeout(timer); if (notice.startsWith("Los datos")) notice = "";
      if (c === "attend") { const o = {}; snap.forEach((d) => (o[d.id] = d.data())); S.attend = o; }
      else S[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      render();
    }, () => { notice = "No se pueden leer los datos. Cierra la app y vuelve a entrar."; render(); });
  }
  if (pushState() === "on") registerToken().catch(() => {});
}

async function boot() {
  route(false);
  if (DEMO) {
    notice = "Modo demostración: la app aún no está conectada a Firebase, así que nada se guarda. Rellena config.js para usarla de verdad.";
    try { const w = localStorage.getItem("mi-demo-who"); if (w === "Irene" || w === "David") S.me = w; } catch {}
    if (!S.me) showWho();
    render(); return;
  }
  const [appM, authM, fsM] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")]);
  const app = appM.initializeApp(CFG);
  const auth = authM.getAuth(app); auth.languageCode = "es";
  let db;
  try { db = fsM.initializeFirestore(app, { localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }) }); }
  catch { db = fsM.getFirestore(app); }
  FB = { app, auth, db, fs: fsM, authFns: authM };
  setupLogin();
  authM.onAuthStateChanged(auth, async (user) => {
    if (!user) { $("#login").hidden = false; $("#who").hidden = true; $("#lEmail").focus(); return; }
    $("#login").hidden = true;
    S.uid = user.uid; S.email = user.email || "";
    fsM.onSnapshot(fsM.doc(db, "members", user.uid), async (snap) => {
      if (snap.exists() && (snap.data().who === "Irene" || snap.data().who === "David")) {
        S.me = snap.data().who; $("#who").hidden = true; render(); startData();
      } else if (!snap.metadata.fromCache) { await loadRoles().catch(() => {}); showWho(); }
    });
  });
}
boot().catch((e) => { console.error(e); notice = "No se ha podido arrancar la app. Revisa config.js y la conexión."; render(); });
