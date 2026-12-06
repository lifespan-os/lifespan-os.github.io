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

function tileHtml(m, section) {
  const t = m.tile;
  const d = m.decimals ?? 1;
  return `<button type="button" class="dash-tile ${t.outOfRange ? "dash-tile--old" : ""}" data-go="body-metric" data-arg="${esc(m.id)}">
    <span class="dash-tile__cat">${esc(D.softHyphenate(section))}</span>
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
  // eine durchgehende Fläche (Reihenfolge wie die Bereiche), der Bereich steht klein in der Kachel
  const tiles = sections.flatMap((sec) => sec.groups.flatMap((g) => g.metrics).map((m) => tileHtml(m, sec.label)));
  return `<section class="card card--body"><div class="card__head"><h3>${esc(title)}</h3></div>
    <p class="card__note">Veränderung, Min/Max und Verlauf beziehen sich auf den gewählten Zeitraum. Gibt es darin keinen
      Wert, zeigt die Kachel grau den letzten bekannten. Tippen öffnet den Verlauf mit allen Werten.</p>
    <span class="segmented dash-range" role="group" aria-label="Zeitraum">${seg}</span>
    ${tiles.length ? `<div class="dash-grid">${tiles.join("")}</div>` : `<p class="empty">Noch keine Werte. Unter „Erfassen“ trägst du sie ein.</p>`}
  </section>`;
}

export const dashActions = {
  "body-dash-range": (el) => {
    X.S.bodyDashRange = D.parseDashRange(el.dataset.arg);
    X.rerender();
  },
};
