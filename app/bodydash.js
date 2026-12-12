// LIFESPAN OS Mobil – Body & Longevity → Dashboard (1.191.0, wie am PC 1.0.258, Wunsch des Nutzers 29.11.2026):
// alle eingetragenen Körperwerte als Kacheln mit letztem Wert, Veränderung im Zeitraum und kleinem Verlauf.
// Tippen öffnet den Verlauf der Messgröße (bestehende Ansicht mit großem Diagramm und allen Werten).
// Rechenregeln aus src/domain/bodyDashboard.ts (über pcdomain.js), am PC dieselben.

import * as B from "./bodydata.js";
import * as D from "./pcdomain.js";
import { X, today } from "./diary.js";

const esc = (v) => X.esc(v);
const fmtNum = (v, d = 1) =>
  v === null || v === undefined ? "–" : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString("de-DE", { maximumFractionDigits: d });
const fmtDay = (iso) => {
  const [y, m, d] = String(iso).split("-");
  return `${d}.${m}.${y}`;
};
const ARROW = { up: "↗", down: "↘", flat: "→" };
const signed = (v, d) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmtNum(Math.abs(v), d)}`;

const W = 160;
const H = 40;

function sparkHtml(tile) {
  const s = D.sparkline(tile.points, W, H);
  if (!s) return `<span class="dash-tile__spark dash-tile__spark--empty">ein Wert</span>`;
  return `<svg class="dash-tile__spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${s.area}" class="dash-tile__area"/><path d="${s.line}" class="dash-tile__line" vector-effect="non-scaling-stroke"/>
    <circle cx="${s.last.x}" cy="${s.last.y}" r="2.5" class="dash-tile__dot"/></svg>`;
}

/** Kacheln je Bereich für die Messgrößen mit Werten (rein, für Tests). `only`: nur diese Messgrößen (Prime). */
export function dashSections(catalog, local, range, day, only = null) {
  const all = B.allValues(catalog, local);
  const withTile = (catalog?.body?.metrics ?? [])
    .filter((m) => !m.archived && (!only || only.includes(m.id)))
    .map((m) => ({
      ...m,
      tile: D.dashboardTile(m.decimals ?? 1, (all.get(m.id) ?? []).map((v) => ({ date: v.row.date, value: Number(v.row.value) })), {
        today: day,
        range,
      }),
    }))
    .filter((m) => m.tile);
  return B.metricSections(withTile);
}

const CORE_KEY = "lifespan.bodyDash.core";
const CLOSED_KEY = "lifespan.bodyDash.closed";
const readStore = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writeStore = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // ohne Speicher gilt die Wahl bis zum Neuladen
  }
};

function tileHtml(m, section, core = false) {
  const t = m.tile;
  const d = m.decimals ?? 1;
  return `<button type="button" class="dash-tile${core ? " dash-tile--core" : ""} ${t.outOfRange ? "dash-tile--old" : ""}" data-go="body-metric" data-arg="${esc(m.id)}">
    ${section ? `<span class="dash-tile__cat">${esc(D.softHyphenate(section))}</span>` : ""}
    <span class="dash-tile__name">${esc(D.softHyphenate(m.name))}</span>
    <span class="dash-tile__value">${fmtNum(t.latest.value, d)} ${esc(m.unit)}</span>
    <span class="dash-tile__meta">${
      t.change && t.trend ? `<span class="dash-tile__change dash-tile__change--${t.trend}">${ARROW[t.trend]} ${signed(t.change.delta, d)} ${esc(m.unit)}</span>` : ""
    }<span class="muted">${fmtDay(t.latest.date)}</span></span>
    ${sparkHtml(t)}
    ${t.count > 1 ? `<span class="dash-tile__range muted">Min ${fmtNum(t.min, d)} · Max ${fmtNum(t.max, d)} · ${t.count} Werte</span>` : ""}
  </button>`;
}

/**
 * Reiter „Dashboard“; in Prime (1.219.0, wie PC 1.0.285) als Überblick mit `only` = Gewicht, Körperfett und
 * Taille und eigenem Titel.
 */
export function dashboardTabHtml({ only = null, title = "Dashboard" } = {}) {
  const range = D.parseDashRange(X.S.bodyDashRange);
  const sections = dashSections(X.S.catalog, X.S.body?.local ?? B.emptyBodyLocal(), range, today(), only);
  const seg = D.DASHBOARD_RANGES.map(
    (r) => `<button class="${r.value === range ? "is-active" : ""}" data-act="body-dash-range" data-arg="${r.value}" aria-pressed="${r.value === range}">${esc(r.label)}</button>`,
  ).join("");
  let body;
  if (only) {
    // Prime: eine durchgehende Fläche, der Bereich steht klein in der Kachel
    const tiles = sections.flatMap((sec) => sec.groups.flatMap((g) => g.metrics).map((m) => tileHtml(m, sec.label)));
    body = tiles.length ? `<div class="dash-grid">${tiles.join("")}</div>` : "";
  } else {
    // 1.292.0 (wie PC 1.0.351): vier Kernwerte oben, darunter Sachgruppen zum Aufklappen
    const metrics = X.S.catalog?.body?.metrics ?? [];
    if (X.S.bodyDashCore === undefined) X.S.bodyDashCore = D.parseCoreIds(readStore(CORE_KEY));
    if (X.S.bodyDashClosed === undefined) X.S.bodyDashClosed = D.parseCoreIds(readStore(CLOSED_KEY)) ?? [];
    const layout = D.dashboardGroups(sections, X.S.bodyDashCore ?? D.defaultCoreIds(metrics));
    X.S.bodyDashCoreNow = layout.core.map((m) => m.id);
    const core = layout.core.length ? `<div class="dash-core">${layout.core.map((m) => tileHtml(m, null, true)).join("")}</div>` : "";
    const groups = layout.groups
      .map((g) => {
        const isClosed = X.S.bodyDashClosed.includes(g.key);
        return `<section class="dash-group"><button type="button" class="dash-group__head" data-act="body-dash-group" data-arg="${esc(g.key)}" aria-expanded="${!isClosed}">
          <span aria-hidden="true">${isClosed ? "▸" : "▾"}</span><span class="dash-group__label">${esc(g.label)}</span><span class="dash-group__count muted">${g.metrics.length}</span></button>
          ${isClosed ? "" : `<div class="dash-grid">${g.metrics.map((m) => tileHtml(m, null)).join("")}</div>`}</section>`;
      })
      .join("");
    body = core || groups ? `${core}${groups}` : "";
  }
  return `<section class="card card--body"><div class="card__head"><h3>${esc(title)}</h3></div>
    <p class="card__note">Veränderung, Min/Max und Verlauf beziehen sich auf den gewählten Zeitraum. Gibt es darin keinen
      Wert, zeigt die Kachel grau den letzten bekannten. Tippen öffnet den Verlauf mit allen Werten${only ? "" : "; dort lässt sich ein Wert oben als Kernwert zeigen"}.</p>
    <span class="segmented dash-range" role="group" aria-label="Zeitraum">${seg}</span>
    ${body || `<p class="empty">Noch keine Werte. Unter „Erfassen“ trägst du sie ein.</p>`}
  </section>`;
}

/** Knopf im Verlauf einer Messgröße: als Kernwert oben zeigen bzw. herausnehmen */
export function coreToggleHtml(metricId) {
  const ids = X.S.bodyDashCoreNow ?? X.S.bodyDashCore ?? D.defaultCoreIds(X.S.catalog?.body?.metrics ?? []);
  const isCore = ids.includes(metricId);
  return `<button type="button" class="linkbtn small" data-act="body-dash-core" data-arg="${esc(metricId)}">${isCore ? "Aus den Kernwerten nehmen" : "📌 Im Dashboard oben als Kernwert zeigen"}</button>`;
}

export const dashActions = {
  "body-dash-group": (el) => {
    const k = el.dataset.arg;
    const list = X.S.bodyDashClosed ?? [];
    X.S.bodyDashClosed = list.includes(k) ? list.filter((x) => x !== k) : [...list, k];
    writeStore(CLOSED_KEY, JSON.stringify(X.S.bodyDashClosed));
    X.rerender();
  },
  "body-dash-core": (el) => {
    const ids = X.S.bodyDashCoreNow ?? X.S.bodyDashCore ?? D.defaultCoreIds(X.S.catalog?.body?.metrics ?? []);
    X.S.bodyDashCore = D.toggleCore(ids, el.dataset.arg);
    X.S.bodyDashCoreNow = X.S.bodyDashCore;
    writeStore(CORE_KEY, JSON.stringify(X.S.bodyDashCore));
    X.rerender();
  },
  "body-dash-range": (el) => {
    X.S.bodyDashRange = D.parseDashRange(el.dataset.arg);
    X.rerender();
  },
};
