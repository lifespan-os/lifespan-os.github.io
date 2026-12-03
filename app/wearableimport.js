// LIFESPAN OS Mobil – Werte von Uhr, Ring oder Waage aus Exportdateien übernehmen (1.194.0, APP eigenständig).
//
// Wunsch des Nutzers 30.11.2026: Uhr-Daten ohne PC. Die Leser der Herstellerdateien sind dieselben wie am PC
// (`src/domain/wearables`, im geteilten Rechenkern pcdomain.js). Die Übernahme folgt `repo/wearable.rs::run` und
// `ui/wearableApply.ts`: je Tag Schlaf (Nacht = Tag des Aufwachens), Ruhepuls, HRV, Gewicht und Schritte;
// dazu Blutdruck und Körperfettanteil (Withings) und Blutzucker. Vorhandene Einträge bleiben unverändert
// (wie am PC ohne „Überschreiben“). Ungültige Werte werden mit Grund übersprungen, der Rest wird übernommen.
// Alles landet in den Speichern des Handys und geht wie gewohnt mit „An den PC senden“ an den PC.

import * as BD from "./bodydata.js";
import * as LG from "./logsdata.js";
import * as TR from "./trainingdata.js";
import * as GLD from "./glucosedata.js";

export const MAX_DAYS = 4000;
const MAX_PROBLEMS = 20;

export const RESTING_HR_METRIC_ID = BD.builtinMetricId(18);
export const HRV_METRIC_ID = BD.builtinMetricId(19);
const BODY_METRIC = { systolic: 14, diastolic: 15, fatPct: 2 };

const count = () => ({ new: 0, existing: 0, skipped: 0 });

/** Leerer Bericht (Zählung je Bereich wie `WearableReport`). */
export function emptyReport() {
  return { sleep: count(), restingHr: count(), hrv: count(), weight: count(), steps: count(), body: count(), glucose: count(), problems: [] };
}

function problem(rep, text) {
  if (rep.problems.length < MAX_PROBLEMS) rep.problems.push(text);
}

const str = (v) => (v === null || v === undefined ? "" : String(v));

/**
 * Tageswerte eines Herstellers übernehmen. `ctx` = { db (makeDb), catalog, raw (catalogRaw), body, logs,
 * train, glucose } – die Speicher des Handys werden direkt geändert. `vendor` = Ergebnis von
 * `parseWearableFiles` (ein Eintrag aus `vendors`), `source` = Herkunft (z. B. „Garmin“).
 */
export function applyVendor(ctx, vendor, source, { uuid, now = new Date() }) {
  const rep = emptyReport();
  const days = vendor.days.length > MAX_DAYS ? vendor.days.slice(vendor.days.length - MAX_DAYS) : vendor.days;
  const sleepDates = new Set((ctx.db?.sleep ?? []).map((s) => s.date));
  const values = BD.allValues(ctx.catalog, ctx.body);
  const hasValue = (metricId, date) => (values.get(metricId) ?? []).some((v) => v.row.date === date);
  const saveMetric = (metricId, date, value, extra, counter, label) => {
    if (hasValue(metricId, date)) {
      counter.existing += 1;
      return;
    }
    try {
      const metric = (ctx.catalog?.body?.metrics ?? []).find((m) => m.id === metricId);
      if (!metric) throw new Error("Messgröße nicht vorhanden.");
      const f = 10 ** (metric.decimals ?? 1);
      BD.saveValue(ctx.catalog, ctx.body, { metricId, date, value: Math.round(value * f) / f, method: source, ...extra }, { uuid, now });
      const list = values.get(metricId) ?? [];
      list.push({ row: { date } });
      values.set(metricId, list);
      counter.new += 1;
    } catch (e) {
      counter.skipped += 1;
      problem(rep, `${date} ${label}: ${e.message}`);
    }
  };
  for (const d of days) {
    if (d.sleep) {
      if (sleepDates.has(d.date)) rep.sleep.existing += 1;
      else {
        const s = d.sleep;
        const res = LG.saveSleep(
          ctx.db,
          ctx.logs,
          {
            date: d.date,
            bedTime: s.bedTime,
            wakeTime: s.wakeTime,
            awakeMin: str(s.awakeMin),
            lightMin: str(s.lightMin),
            deepMin: str(s.deepMin),
            remMin: str(s.remMin),
            efficiencyPct: str(s.efficiencyPct),
            quality: str(s.quality),
            method: source,
          },
          { uuid, now },
        );
        if (res.errors) {
          rep.sleep.skipped += 1;
          problem(rep, `${d.date} Schlaf: ${Object.values(res.errors)[0]}`);
        } else {
          sleepDates.add(d.date);
          rep.sleep.new += 1;
        }
      }
    }
    if (d.restingHr != null) saveMetric(RESTING_HR_METRIC_ID, d.date, d.restingHr, { condition: "night" }, rep.restingHr, "Ruhepuls");
    if (d.hrvMs != null) saveMetric(HRV_METRIC_ID, d.date, d.hrvMs, { condition: "night" }, rep.hrv, "HRV");
    if (d.weightKg != null) saveMetric(BD.WEIGHT_METRIC_ID, d.date, d.weightKg, {}, rep.weight, "Gewicht");
    if (d.steps != null) {
      const old = TR.rowsOf(ctx.raw, ctx.train, "neat_day").find((x) => x.date === d.date) ?? null;
      if (old?.steps != null) rep.steps.existing += 1;
      else {
        try {
          const day = old ? TR.neatDayOf(old) : {};
          TR.saveNeat(ctx.raw, ctx.train, { ...day, date: d.date, steps: d.steps }, { uuid, now });
          rep.steps.new += 1;
        } catch (e) {
          rep.steps.skipped += 1;
          problem(rep, `${d.date} Schritte: ${e.message}`);
        }
      }
    }
  }
  // Körperwerte (Withings: Blutdruck, Körperfettanteil)
  for (const b of vendor.body ?? []) {
    const n = BODY_METRIC[b.metric];
    if (!n) continue;
    saveMetric(BD.builtinMetricId(n), b.date, b.value, b.time ? { time: b.time } : {}, rep.body, "Körperwert");
  }
  // Blutzucker (z. B. Apple Health)
  if ((vendor.glucose ?? []).length && ctx.glucose) {
    const g = GLD.importReadings(ctx.catalog, ctx.glucose, vendor.glucose, { uuid, now });
    rep.glucose.new += g.new + (g.updated ?? 0);
    rep.glucose.skipped += g.skipped;
    for (const p of g.problems ?? []) problem(rep, `Blutzucker ${p}`);
  }
  return rep;
}

/** Kurztext des Berichts (wie `applyVendorAll` am PC). */
export function reportText(rep) {
  const parts = [];
  const add = (label, c) => {
    if (c.new) parts.push(`${c.new} ${label}`);
  };
  add("Nächte", rep.sleep);
  add("× Ruhepuls", rep.restingHr);
  add("× HRV", rep.hrv);
  add("× Gewicht", rep.weight);
  add("Tage Schritte", rep.steps);
  add("Körperwerte", rep.body);
  add("Blutzuckerwerte", rep.glucose);
  const existing = rep.sleep.existing + rep.restingHr.existing + rep.hrv.existing + rep.weight.existing + rep.steps.existing + rep.body.existing;
  const skipped = rep.sleep.skipped + rep.restingHr.skipped + rep.hrv.skipped + rep.weight.skipped + rep.steps.skipped + rep.body.skipped + rep.glucose.skipped;
  let t = parts.length ? `Neu: ${parts.join(", ")}.` : "Keine neuen Werte.";
  if (existing) t += ` ${existing} schon vorhanden (bleiben unverändert).`;
  if (skipped) t += ` ${skipped} übersprungen.`;
  return t;
}
