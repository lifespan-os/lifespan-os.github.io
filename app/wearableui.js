// LIFESPAN OS Mobil – Import/Export → „Werte von Uhr, Ring oder Waage“ (1.194.0, APP eigenständig).
// Exportdateien von Apple Health, Garmin, Samsung Health, Huawei, Xiaomi, Fitbit, Withings, Oura, WHOOP oder
// eine eigene CSV direkt am Handy lesen (dieselben Leser wie am PC, pcdomain.js) und übernehmen
// (wearableimport.js). Die Dateien werden nur auf dem Handy gelesen, nichts verlässt das Gerät.

import * as D from "./pcdomain.js";
import * as WI from "./wearableimport.js";
import { X, buildDb } from "./diary.js";
import { refreshCatalog } from "./appbase.js";

const esc = (v) => X.esc(v);
const F = (v) => Number(v).toLocaleString("de-DE");

/** Karte unter Import/Export. Zustand in `S.wearImport` = { busy, progress, result, errors, unknown, done }. */
export function wearableImportHtml() {
  const st = X.S.wearImport ?? {};
  const rows = (st.result?.vendors ?? [])
    .map((v, i) => {
      const c = D.countValues(v.days);
      const parts = [
        c.sleep ? `${F(c.sleep)} Nächte` : null,
        c.restingHr ? `${F(c.restingHr)}× Ruhepuls` : null,
        c.hrv ? `${F(c.hrv)}× HRV` : null,
        c.steps ? `${F(c.steps)} Tage Schritte` : null,
        c.weight ? `${F(c.weight)}× Gewicht` : null,
        (v.body ?? []).length ? `${F(v.body.length)} Körperwerte` : null,
        (v.glucose ?? []).length ? `${F(v.glucose.length)} Blutzuckerwerte` : null,
      ].filter(Boolean);
      const from = v.days[0]?.date;
      const to = v.days[v.days.length - 1]?.date;
      const range = from ? `${new Date(`${from}T12:00:00`).toLocaleDateString("de-DE")} – ${new Date(`${to}T12:00:00`).toLocaleDateString("de-DE")}` : "";
      const done = st.done?.[i];
      return `<tr><td>${esc(D.VENDOR_LABELS[v.vendor] ?? v.vendor)}<span class="sub">${esc(range)}</span></td><td class="tnum"><span class="sub">${esc(parts.join(" · ") || "keine Werte")}</span>${done ? `<span class="sub"><b>${esc(done)}</b></span>` : ""}</td></tr>`;
    })
    .join("");
  const open = (st.result?.vendors ?? []).some((_, i) => !st.done?.[i]);
  const notes = [...(st.result?.vendors ?? []).flatMap((v) => v.notes ?? []), ...(st.errors ?? [])];
  return `<section class="card" id="wear-card">
    <h3>Werte von Uhr, Ring oder Waage</h3>
    <p class="muted small card-info">Exportdatei des Herstellers wählen – auch als ZIP: Apple Health (export.zip), Garmin, Samsung Health, Huawei, Xiaomi, Fitbit/Google, Withings, Oura, WHOOP oder eine CSV mit Datum und Werten. Übernommen werden Nächte, Ruhepuls, HRV, Schritte, Gewicht, Blutdruck, Körperfett und Blutzucker; vorhandene Einträge bleiben unverändert. Die Dateien werden nur auf dem Handy gelesen. Trainings als FIT/TCX liest die Karte „Aktivitäten“.</p>
    <label class="btn block" for="wearable-in">${st.busy ? esc(st.progress || "Wird gelesen …") : "Exportdatei wählen …"}</label>
    <input id="wearable-in" type="file" multiple hidden ${st.busy ? "disabled" : ""}>
    ${rows ? `<table class="data-table insights-table"><tbody>${rows}</tbody></table>` : ""}
    ${st.result && !rows && !st.busy ? `<p class="small">In den Dateien wurden keine bekannten Werte gefunden.</p>` : ""}
    ${(st.unknown ?? []).length ? `<p class="muted small">Nicht erkannt: ${esc(st.unknown.join(", "))}</p>` : ""}
    ${notes.length ? `<p class="muted small">${esc(notes.slice(0, 6).join(" · "))}</p>` : ""}
    ${open && !st.busy ? `<button class="btn primary block" data-act="wear-apply">Werte übernehmen</button>` : ""}
  </section>`;
}

/** Dateien gewählt: lesen und als Vorschau zeigen. */
export async function readWearableFiles(files) {
  const st = (X.S.wearImport = { busy: true, progress: "Dateien werden gelesen …" });
  X.rerender();
  try {
    const res = await D.parseWearableFiles(
      files.map((f) => ({ name: f.name, blob: f })),
      (text) => {
        st.progress = text;
        const lbl = document.querySelector('label[for="wearable-in"]');
        if (lbl) lbl.textContent = text;
      },
    );
    st.result = res;
    st.unknown = res.unknown;
    st.errors = res.errors;
    st.done = {};
  } catch (e) {
    X.toast(`Die Datei konnte nicht gelesen werden: ${e.message ?? e}`, true);
    X.S.wearImport = null;
    return X.rerender();
  }
  st.busy = false;
  X.rerender();
  requestAnimationFrame(() => document.getElementById("wear-card")?.scrollIntoView({ block: "start", behavior: "smooth" }));
}

export const wearableActions = {
  "wear-apply": async () => {
    const S = X.S;
    const st = S.wearImport;
    if (!st?.result) return;
    const texts = [];
    try {
      st.result.vendors.forEach((v, i) => {
        if (st.done[i]) return;
        // je Hersteller frischer Stand (ein zweiter Hersteller sieht, was der erste schon eingetragen hat)
        const ctx = { db: buildDb(), catalog: S.catalog, raw: S.catalogRaw, body: S.body.local, logs: S.logs, train: S.train, glucose: S.glucose };
        const rep = WI.applyVendor(ctx, v, D.VENDOR_METHOD[v.vendor] ?? "Import", { uuid: X.uuid, now: new Date() });
        st.done[i] = WI.reportText(rep);
        texts.push(`${D.VENDOR_LABELS[v.vendor]}: ${st.done[i]}`);
        if (rep.problems.length) st.errors = [...(st.errors ?? []), ...rep.problems.slice(0, 5)];
      });
      await X.store.set("body", S.body.local);
      await X.store.set("logs", S.logs);
      await X.store.set("train", S.train);
      if (S.glucose) await X.store.set("glucose", S.glucose);
    } catch (e) {
      X.toast(`Übernahme fehlgeschlagen: ${e.message ?? e}`, true);
    }
    refreshCatalog();
    X.toast(texts.join(" ") || "Nichts übernommen.");
    X.rerender();
  },
};
