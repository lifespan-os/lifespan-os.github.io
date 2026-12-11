// LIFESPAN OS Mobil – Training → Auswertung, ganz oben: „Letztes Training“ (1.289.0, wie PC
// 1.0.349 `LastWorkoutCard.tsx`, Entwurf A „Zeitstrahl“). Rechnung in pcdomain.js
// (`workoutAnalysis`): Pausen aus dem Abhaken und der geschätzten Satzdauer, Puls, Leistung gegenüber
// letztem Mal, Dichte, Muskeln und Wochenstand, Kontext, Fazit. Wird bei jedem Anzeigen neu
// berechnet – später ankommende Pulswerte fließen also automatisch ein. Der iCoach-Text ist
// gespeichert (am PC als `ui.workout_coach.<id>`, am Handy zusätzlich lokal) und meldet geänderte Daten.

import * as D from "./pcdomain.js";
import * as P from "./pcdb.js";
import * as store from "./store.js";
import { workoutHeartOf } from "./heart.js";
import { esc } from "./appbase.js";

const EX_COLORS = ["#2B59C3", "#F39A22", "#1E7A72", "#A8415F", "#5446B8", "#14A3C7"];
const STATUS_COLOR = { ok: "#1D7048", long: "#D9480F", short: "#2F86B8", switch: "#C3CEDC" };
const LOCAL_KEY = "lwCoach";

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const pct = (v) => (v === null || v === undefined ? "–" : `${v > 0 ? "+" : ""}${String(v).replace(".", ",")} %`);
const tone = (v) => (v === null || v === undefined ? "" : v > 0.5 ? "up" : v < -0.5 ? "down" : "");

/** Lokal gespeicherte Kommentare (einmal aus dem Speicher laden, danach im Zustand) */
function localCoach(S, rerender) {
  if (S.lwCoach === undefined) {
    S.lwCoach = {};
    store
      .get(LOCAL_KEY)
      .then((v) => {
        if (v && typeof v === "object") {
          S.lwCoach = { ...v, ...S.lwCoach };
          rerender?.();
        }
      })
      .catch(() => undefined);
  }
  return S.lwCoach;
}

/** Kontext: letzte Mahlzeit vor dem Training (aus den Tagesdaten) */
function contextOf(db, w) {
  const ctx = {};
  try {
    if (!w.startTime) return ctx;
    const start = Number(w.startTime.slice(0, 2)) * 60 + Number(w.startTime.slice(3, 5));
    const meals = (db.mealsByDate?.get(w.date) ?? [])
      .filter((m) => m.time)
      .map((m) => ({ m, min: Number(m.time.slice(0, 2)) * 60 + Number(m.time.slice(3, 5)) }))
      .filter((x) => x.min <= start)
      .sort((a, b) => b.min - a.min);
    const last = meals[0];
    if (last) ctx.meal = { name: last.m.name ?? "Mahlzeit", minutesBefore: start - last.min, kcal: null, proteinG: null, carbsG: null };
  } catch {
    // ohne Mahlzeit
  }
  return ctx;
}

/** Karte „Letztes Training“ */
export function lastWorkoutHtml(S, db, log, exercises, machines, focus, rerender = null) {
  const A = D.workoutAnalysis;
  if (!A) return "";
  const done = [...db.workouts]
    .filter((w) => (w.status ?? "done") === "done")
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.start_time ?? "").localeCompare(String(a.start_time ?? "")))
    .filter((w) => log.some((s) => s.workoutId === w.id))
    .slice(0, 20);
  if (!done.length) return "";
  const row = done.find((w) => w.id === S.lwSel) ?? done[0];
  const w = P.workoutOf(db, row);
  let heart = null;
  try {
    const h = workoutHeartOf(S.catalog, w);
    if (h) heart = { kind: h.kind === "day" ? "day" : "exercise", start: h.start, points: h.points ?? [], hrAvg: h.hrAvg ?? null, hrMax: h.hrMax ?? null };
  } catch {
    heart = null;
  }
  const targets = D.parseMuscleMapSettings(db.settings.get(D.MUSCLE_MAP_SETTINGS_KEY) ?? null).targets;
  const a = A.analyzeWorkout({
    workout: {
      id: w.id,
      date: w.date,
      title: w.title,
      startTime: w.startTime,
      durationMin: w.durationMin,
      perceivedExertion: w.perceivedExertion,
      exercises: w.exercises.map((e) => ({ exerciseId: e.exerciseId, name: e.exerciseName, restSeconds: e.restSeconds ?? null, timing: e.timing ?? null })),
    },
    log,
    heart,
    exercises,
    machines,
    focus,
    targets,
    context: contextOf(db, w),
  });
  const stored = localCoach(S, rerender)[w.id] ?? A.parseCoachText(db.settings.get(A.COACH_TEXT_KEY(w.id)) ?? null);
  const stale = stored && stored.fingerprint !== a.fingerprint;
  const kpi = (l, v, sub = "") => `<div class="lw-kpi"><span class="muted small">${l}</span><b>${v}</b>${sub ? `<span class="muted small">${sub}</span>` : ""}</div>`;
  return `<section class="card card--training last-workout" id="last-workout">
    <div class="lw-head"><h3>Letztes Training</h3>
      <select aria-label="Einheit wählen" data-schange="lwSel">${done.map((x) => `<option value="${esc(x.id)}"${x.id === row.id ? " selected" : ""}>${esc(D.formatDate(x.date))} · ${esc(x.title || "Einheit")}</option>`).join("")}</select></div>
    <div class="lw-kpis">
      ${kpi("Dauer", mmss(a.totalSeconds))}
      ${kpi("Dichte", a.noTimes ? "–" : `${Math.round(a.density * 100)} %`)}
      ${kpi("Volumen", `${a.volumeKg.toLocaleString("de-DE")} kg`)}
      ${kpi("Satzzeit", mmss(a.workSeconds))}
      ${kpi("Pausen", mmss(a.pauseSeconds))}
      ${kpi("Puls Ø/max", a.heart?.avg ? `${a.heart.avg}/${a.heart.max ?? "–"}` : "–", a.heart?.coarse ? "5-Min.-Werte" : "")}
    </div>
    ${a.noTimes ? "" : timelineSvg(a)}
    ${a.pauses.some((p) => p.status !== "switch") ? pauseSvg(a) : ""}
    <h4>Leistung gegenüber letztem Mal</h4>
    <table class="lw-perf"><thead><tr><th>Übung</th><th>Δ e1RM</th><th>Δ Vol.</th><th>Verlauf</th><th>Ø Pause</th></tr></thead><tbody>
      ${a.exercises.map((e) => `<tr><td>${esc(e.name)}</td><td class="${tone(e.e1rmDeltaPct)}">${pct(e.e1rmDeltaPct)}</td><td class="${tone(e.volumeDeltaPct)}">${pct(e.volumeDeltaPct)}</td><td>${spark(e.trend.map((t) => t.value))}</td><td>${e.avgPause === null ? "–" : mmss(e.avgPause)}${e.targetPause ? `/${mmss(e.targetPause)}` : ""}</td></tr>`).join("")}
    </tbody></table>
    <h4>Muskeln und Wochenstand</h4>
    ${muscleBars(a)}
    <h4>Vor dem Training</h4>
    <p class="small">${a.context.meal ? `Letzte Mahlzeit: ${esc(a.context.meal.name)}, ${Math.floor(a.context.meal.minutesBefore / 60)}:${String(a.context.meal.minutesBefore % 60).padStart(2, "0")} h vorher` : "Keine Mahlzeit mit Uhrzeit vor dem Training erfasst."}</p>
    <h4>Fazit</h4>
    <ul class="lw-fazit">${a.fazit.map((f) => `<li class="${f.tone}">${esc(f.text)}</li>`).join("")}</ul>
    <div class="lw-coach"><b>iCoach</b>
      ${stored ? `<p>${esc(stored.text)}</p>` : `<p class="muted">Noch kein Kommentar zu dieser Einheit.</p>`}
      ${stale ? `<p class="muted small">Daten seit dem Kommentar geändert – neu erstellen.</p>` : ""}
      <button class="btn sm" data-act="lw-coach" data-arg="${esc(w.id)}">${stored ? "Neu erstellen" : "Kommentar erstellen"}</button>
    </div>
  </section>`;
}

function timelineSvg(a) {
  const W = 360;
  const hasHr = a.heart && a.heart.points.length > 1;
  const H = hasHr ? 130 : 56;
  const top = H - 46;
  const x = (s) => (Math.max(0, s) / Math.max(1, a.totalSeconds)) * W;
  const pts = (a.heart?.points ?? []).filter(([s]) => s >= 0 && s <= a.totalSeconds);
  const lo = pts.length ? Math.min(...pts.map((p) => p[1])) - 5 : 0;
  const hi = pts.length ? Math.max(...pts.map((p) => p[1])) + 5 : 1;
  const y = (b) => 6 + (1 - (b - lo) / Math.max(1, hi - lo)) * (top - 14);
  const legend = [...new Map(a.sets.map((s) => [s.exerciseIndex, s.exerciseName])).entries()]
    .map(([i, n]) => `<span><i style="background:${EX_COLORS[i % EX_COLORS.length]}"></i>${esc(n)}</span>`)
    .join("");
  return `<svg class="lw-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Zeitstrahl mit Puls, Sätzen und Pausen">
    ${pts.length > 1 ? `<polyline fill="none" stroke="#D9480F" stroke-width="1.5" points="${pts.map(([s, b]) => `${x(s).toFixed(1)},${y(b).toFixed(1)}`).join(" ")}"/><text x="2" y="10">Puls ${lo + 5}–${hi - 5}</text>` : ""}
    ${a.pauses.map((p) => `<rect x="${x(p.start).toFixed(1)}" y="${top + 24}" width="${Math.max(1, x(p.end) - x(p.start)).toFixed(1)}" height="8" rx="2" fill="${STATUS_COLOR[p.status]}"/>`).join("")}
    ${a.sets.map((s) => `<rect x="${x(s.start).toFixed(1)}" y="${top + 6}" width="${Math.max(2, x(s.end) - x(s.start)).toFixed(1)}" height="15" rx="3" fill="${EX_COLORS[s.exerciseIndex % EX_COLORS.length]}" opacity="${s.isWarmup ? 0.45 : 1}"/>`).join("")}
    <text x="2" y="${H - 2}">0′</text><text x="${W - 24}" y="${H - 2}">${Math.round(a.totalSeconds / 60)}′</text>
  </svg>
  <div class="lw-legend">${legend}<span><i style="background:${STATUS_COLOR.ok}"></i>passt</span><span><i style="background:${STATUS_COLOR.long}"></i>zu lang</span><span><i style="background:${STATUS_COLOR.short}"></i>zu kurz</span></div>`;
}

function pauseSvg(a) {
  const list = a.pauses.filter((p) => p.status !== "switch");
  const max = Math.max(60, ...list.map((p) => Math.max(p.seconds, p.target ?? 0))) * 1.1;
  const W = 360;
  const H = 80;
  const bw = W / Math.max(list.length, 1);
  return `<h4>Echte Pausen gegenüber der Satzpause</h4><svg class="lw-svg" viewBox="0 0 ${W} ${H + 12}" role="img" aria-label="Pausen je Satz">
    ${list
      .map((p, i) => {
        const h = (p.seconds / max) * H;
        const t = p.target ? H - (p.target / max) * H : null;
        return `<rect x="${(i * bw + bw * 0.2).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw * 0.6).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${STATUS_COLOR[p.status]}"/>${
          t !== null ? `<line x1="${(i * bw + bw * 0.1).toFixed(1)}" x2="${(i * bw + bw * 0.9).toFixed(1)}" y1="${t.toFixed(1)}" y2="${t.toFixed(1)}" stroke="#14233B" stroke-dasharray="3 2"/>` : ""
        }${p.hrDrop60 !== null ? `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H + 10}" text-anchor="middle">−${p.hrDrop60}</text>` : ""}`;
      })
      .join("")}
  </svg><p class="muted small">Strich = Satzpause · Zahl = Pulsabfall in 60 s</p>`;
}

function spark(values) {
  if (values.length < 2) return "–";
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 56).toFixed(1)},${(18 - ((v - lo) / Math.max(0.1, hi - lo)) * 14).toFixed(1)}`);
  return `<svg width="60" height="22" viewBox="-2 0 60 22" aria-hidden="true"><polyline fill="none" stroke="#2B59C3" stroke-width="1.5" points="${pts.join(" ")}"/></svg>`;
}

function muscleBars(a) {
  const rows = a.week.length ? a.week : a.muscles.map((m) => ({ ...m, target: 0 }));
  if (!rows.length) return `<p class="muted small">Keine Muskelgruppen zugeordnet.</p>`;
  const max = Math.max(...rows.map((r) => Math.max(r.sets, r.target)), 1);
  return `${rows
    .map((r) => {
      const today = a.muscles.find((m) => m.id === r.id)?.sets ?? 0;
      return `<div class="lw-muscle"><span>${esc(r.label)}</span><span class="lw-muscle__bar"><i class="lw-muscle__week" style="width:${(((r.sets - today) / max) * 100).toFixed(1)}%"></i><i class="lw-muscle__today" style="width:${((today / max) * 100).toFixed(1)}%"></i>${r.target > 0 ? `<b style="left:${((r.target / max) * 100).toFixed(1)}%"></b>` : ""}</span><span>${String(r.sets).replace(".", ",")}${r.target > 0 ? `/${r.target}` : ""}</span></div>`;
    })
    .join("")}<p class="muted small">Dunkel = diese Einheit, hell = übrige Woche, Strich = Wochenziel</p>`;
}

/** iCoach-Text erstellen und lokal speichern */
export function createCoach(S, db, log, exercises, machines, focus, workoutId) {
  const prev = S.lwSel;
  S.lwSel = workoutId;
  const A = D.workoutAnalysis;
  const row = db.workouts.find((w) => w.id === workoutId);
  if (!row || !A) return;
  const w = P.workoutOf(db, row);
  let heart = null;
  try {
    const h = workoutHeartOf(S.catalog, w);
    if (h) heart = { kind: h.kind === "day" ? "day" : "exercise", start: h.start, points: h.points ?? [], hrAvg: h.hrAvg ?? null, hrMax: h.hrMax ?? null };
  } catch {
    heart = null;
  }
  const a = A.analyzeWorkout({
    workout: {
      id: w.id,
      date: w.date,
      title: w.title,
      startTime: w.startTime,
      durationMin: w.durationMin,
      perceivedExertion: w.perceivedExertion,
      exercises: w.exercises.map((e) => ({ exerciseId: e.exerciseId, name: e.exerciseName, restSeconds: e.restSeconds ?? null, timing: e.timing ?? null })),
    },
    log,
    heart,
    exercises,
    machines,
    focus,
    targets: D.parseMuscleMapSettings(db.settings.get(D.MUSCLE_MAP_SETTINGS_KEY) ?? null).targets,
    context: contextOf(db, w),
  });
  const all = localCoach(S);
  all[workoutId] = { text: A.coachText(a), fingerprint: a.fingerprint, createdAt: new Date().toISOString() };
  store.set(LOCAL_KEY, all).catch(() => undefined);
  S.lwSel = prev ?? workoutId;
}
