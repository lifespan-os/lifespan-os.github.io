// LIFESPAN OS Mobil – Bildersuche für Maschinen (1.206.0, wie PC 1.0.273).
// Foto wählen bzw. aufnehmen → verkleinern → nur auf Tippen an Google Cloud Vision „Web Detection“
// (eigener Schlüssel des Nutzers, nur auf diesem Handy im Browser-Speicher, nie in einer Exportdatei)
// → Begriffe und passende Maschinen aus der eigenen Datenbank. Auswertung in pcdomain `imageSearch`.
// Seit 1.207.0 zwei Orte (wie PC 1.0.274): globale Suche („search“) und Gym → Maschine hinzufügen
// („gym“). Im Gym zeigt die Trefferliste des Gyms die Vorschläge mit Bild und „Zum Gym“.
import * as D from "./pcdomain.js";
import { X } from "./diary.js";

const esc = (v) => X.esc(v);
const IS = () => D.imageSearch;
/** Schlüssel nur auf diesem Gerät (nicht in IndexedDB-Sicherungen, nicht in Rückgabedateien) */
const KEY_STORE = "lifespan.vision.key";

export function visionKey() {
  try {
    return localStorage.getItem(KEY_STORE) ?? "";
  } catch {
    return "";
  }
}

function setVisionKey(v) {
  try {
    if (v) localStorage.setItem(KEY_STORE, v);
    else localStorage.removeItem(KEY_STORE);
    return true;
  } catch {
    return false;
  }
}

const blank = () => ({ open: false, image: null, busy: false, error: null, result: null });
/** Zustand je Ort: „search“ (globale Suche) oder „gym“ (Maschine hinzufügen) */
const state = (ctx = "search") => {
  X.S.imgSearchBy ??= {};
  if (ctx === "search") return (X.S.imgSearch ??= blank());
  return (X.S.imgSearchBy[ctx] ??= blank());
};
const BOX = { search: "gs-image", gym: "gym-image" };
/** Rückruf je Ort, wenn ein Ergebnis kommt (das Gym zeichnet seine Trefferliste neu) */
export const imageSearchHooks = { gym: null };

/** Kennungen der Vorschläge im Gym (beste zuerst), null = keine Bildersuche gelaufen */
export function imageSearchIds(ctx) {
  const st = state(ctx);
  if (!st.open || !st.result) return null;
  return IS().matchMachines(st.result, matchList()).map((h) => h.machine.id);
}

/** Maschinen des Katalogs für den Abgleich */
function matchList() {
  return (X.S.catalog?.machines ?? [])
    .filter((m) => !m.archived)
    .map((m) => ({ id: m.id, manufacturer: m.manufacturer ?? "", series: m.series ?? "", name: m.name ?? "", displayName: m.display_name ?? "", articleNumber: m.article_number ?? null }));
}

/** Foto verkleinern (längere Seite höchstens 1024 px) → JPEG-data:-Adresse */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Das Bild konnte nicht geöffnet werden."));
      i.src = url;
    });
    const { width, height } = IS().scaledSize(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", IS().IMAGE_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Bildersuche unter dem Suchfeld (nur wenn aufgeklappt); `ctx` = Ort */
export function imageSearchHtml(ctx = "search") {
  const st = state(ctx);
  const c = `data-ctx="${ctx}"`;
  const toggle = `<button class="btn sm${st.open ? " is-on" : ""} gs-camera" data-act="is-toggle" ${c} aria-expanded="${st.open}" aria-label="Bildersuche: Maschine per Foto finden">📷 Bildersuche</button>`;
  if (!st.open) return toggle;
  const key = visionKey();
  const res = st.result;
  let results = "";
  if (res) {
    const terms = IS().searchTerms(res);
    const hits = ctx === "search" ? IS().matchMachines(res, matchList()) : [];
    const I = D.searchInfo;
    results = `<div class="is-result" aria-live="polite">
      ${terms.length ? `<p class="small">Google vermutet: <b>${esc(res.bestGuess[0] ?? terms[0])}</b></p><div class="is-terms">${terms.map((t) => `<button class="chip" data-act="is-term" ${c} data-arg="${esc(t)}">${esc(t)}</button>`).join("")}</div>` : `<p class="muted small">Google hat zu diesem Foto keine Begriffe gefunden.</p>`}
      ${
        ctx !== "search"
          ? `<p class="muted small">Passende Maschinen stehen unten mit Bild – „Zum Gym“ nimmt sie sofort auf.</p>`
          : hits.length
          ? `<b class="small">Passende Maschinen in deiner Datenbank</b><ul class="plain-list is-machines">${hits.map((h) => `<li><button class="is-machine" data-act="gs-go" data-arg="${esc(`mach|${h.machine.id}`)}"><b>${esc(I.machineLabel(h.machine))}</b><span class="muted small">${esc([h.machine.series, h.terms[0] ? `passt zu „${h.terms[0]}“` : ""].filter(Boolean).join(" · "))}</span></button></li>`).join("")}</ul>`
          : `<b class="small">Passende Maschinen in deiner Datenbank</b><p class="muted small">Keine Maschine passt sicher. Tippe einen der Begriffe an, um danach zu suchen.</p>`
      }

      ${res.pages.length ? `<details class="is-pages"><summary class="small">Seiten mit diesem Bild (${res.pages.length})</summary><ul class="plain-list">${res.pages.slice(0, 10).map((p) => `<li><a class="small" href="${esc(p.url)}" target="_blank" rel="noreferrer noopener">↗ ${esc(p.title || p.url)}</a></li>`).join("")}</ul></details>` : ""}
      <p class="muted small">Vorschläge aus der Google-Bildersuche, keine sichere Erkennung.</p>
    </div>`;
  }
  return `${toggle}<div class="is-panel">
    <p class="muted small">${esc(IS().VISION_PRIVACY)}</p>
    ${key ? "" : `<p class="small">Für die Bildersuche fehlt noch dein Google-Schlüssel. <button class="linkbtn" data-act="is-settings" ${c}>In Settings → Bildersuche eintragen</button></p>`}
    <label class="btn block">📷 Foto aufnehmen oder wählen<input type="file" accept="image/*" data-is-file="${ctx}" hidden></label>
    ${st.image ? `<div class="is-preview"><img src="${st.image}" alt="Gewähltes Foto"><div class="is-send"><button class="btn primary" data-act="is-send" ${c} ${st.busy || !key ? "disabled" : ""}>${st.busy ? "Google sucht …" : "Bei Google suchen"}</button><span class="muted small">${esc(IS().VISION_COST)}</span></div></div>` : ""}
    ${st.error ? `<p class="warn" role="alert">${esc(st.error)}</p>` : ""}
    ${results}
  </div>`;
}

function redraw(ctx = "search") {
  const box = document.getElementById(BOX[ctx] ?? BOX.search);
  if (box) box.innerHTML = imageSearchHtml(ctx);
  else X.rerender();
  imageSearchHooks[ctx]?.();
}

const ctxOf = (el) => (el?.dataset?.ctx === "gym" ? "gym" : "search");

/** Dateiauswahl; true = behandelt */
export function imageSearchChange(el) {
  if (el.dataset?.isFile === undefined) return false;
  const ctx = el.dataset.isFile === "gym" ? "gym" : "search";
  const file = el.files?.[0];
  el.value = "";
  if (!file) return true;
  const st = state(ctx);
  st.error = null;
  st.result = null;
  if (!String(file.type).startsWith("image/")) {
    st.error = "Bitte ein Bild wählen.";
    redraw(ctx);
    return true;
  }
  shrink(file)
    .then((img) => {
      st.image = img;
      redraw(ctx);
    })
    .catch((e) => {
      st.error = e.message;
      redraw(ctx);
    });
  return true;
}

async function send(ctx = "search") {
  const st = state(ctx);
  const key = visionKey();
  if (!st.image || !key) return;
  st.busy = true;
  st.error = null;
  redraw(ctx);
  try {
    const resp = await fetch(`${IS().VISION_URL}?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: IS().visionRequestBody(st.image),
      referrerPolicy: "no-referrer",
      credentials: "omit",
      cache: "no-store",
    });
    const text = await resp.text();
    if (!resp.ok) {
      let detail = "";
      try {
        detail = JSON.parse(text)?.error?.message ?? "";
      } catch {
        /* kein JSON */
      }
      throw new Error(`Google hat die Bildersuche abgelehnt (Fehler ${resp.status}${detail ? `: ${detail}` : ""}). Bitte den Schlüssel in Settings → Bildersuche prüfen und ob die Cloud Vision API aktiviert ist.`);
    }
    st.result = IS().parseWebDetection(text);
  } catch (e) {
    st.error = e instanceof TypeError ? "Keine Verbindung zu Google. Bitte die Internetverbindung prüfen." : e.message;
  } finally {
    st.busy = false;
    redraw(ctx);
  }
}

export const imageSearchActions = {
  "is-toggle": (el) => {
    const ctx = ctxOf(el);
    const st = state(ctx);
    st.open = !st.open;
    redraw(ctx);
  },
  "is-send": (el) => void send(ctxOf(el)),
  "is-term": (el) => {
    const q = el.dataset.arg ?? "";
    if (ctxOf(el) === "gym") {
      // Begriff ins Feld „Maschine hinzufügen“: die Trefferliste sucht danach
      const input = document.getElementById("gym-q");
      if (input) {
        input.value = q;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.scrollIntoView({ block: "start", behavior: "smooth" });
      }
      return;
    }
    X.S.gsQuery = q;
    X.S.gsOpen = null;
    const input = document.getElementById("gs-q");
    if (input) {
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  },
  "is-settings": () => {
    X.S.setGroupsOpen = [...new Set([...(X.S.setGroupsOpen ?? []), "daten"])];
    X.go("settings");
    setTimeout(() => document.getElementById("set-vision")?.scrollIntoView({ block: "start" }), 80);
  },
  "vision-key-save": () => {
    const v = String(document.getElementById("vision-key")?.value ?? "").trim();
    if (!IS().validVisionKey(v)) return X.toast("Das sieht nicht wie ein Google-API-Schlüssel aus (20–200 Zeichen, nur Buchstaben, Ziffern, „-“ und „_“).", true);
    if (!setVisionKey(v)) return X.toast("Speichern auf diesem Gerät nicht möglich.", true);
    X.toast("Schlüssel gespeichert.");
    X.rerender();
  },
  "vision-key-delete": () => {
    setVisionKey("");
    X.toast("Schlüssel gelöscht.");
    X.rerender();
  },
};

/** Settings → Daten und Datenschutz → Bildersuche */
export function visionSettingsCard() {
  const has = Boolean(visionKey());
  return `<section class="card" id="set-vision">
    <h3>Bildersuche (Google)</h3>
    <p class="muted small card-info">In der Suche öffnet „📷 Bildersuche“ die Suche per Foto. ${esc(IS().VISION_PRIVACY)} ${esc(IS().VISION_COST)} Der Schlüssel bleibt nur auf diesem Handy und geht in keine Exportdatei.</p>
    <p class="small">Stand: <b>${has ? "Schlüssel hinterlegt" : "kein Schlüssel"}</b></p>
    <label class="field"><span class="muted small">${has ? "Neuen Schlüssel eintragen (ersetzt den alten)" : "Google-API-Schlüssel"}</span><input id="vision-key" type="password" autocomplete="off" placeholder="AIza…"></label>
    <div class="row-actions"><button class="btn primary" data-act="vision-key-save">Speichern</button>${has ? `<button class="btn" data-act="vision-key-delete">Schlüssel löschen</button>` : ""}</div>
  </section>`;
}
