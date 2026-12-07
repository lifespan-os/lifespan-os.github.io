// LIFESPAN OS Mobil – Felder eines Cardio-Blocks wie am PC (1.253.0, Wunsch des Nutzers vom 07.12.2026:
// „Die Eingabemaske ist auf dem Handy stark reduziert. Hier sollen die gleichen Felder einzutragen
// sein“). Reihenfolge und Beschriftung wie `CardioSets.tsx`: Felder der Cardio-Art (ohne Strecke, die
// steht neben den Minuten), dann Ø Puls, Max. Puls, kcal brutto und kcal netto.
// Gespeichert werden die Werte in den Spalten von `workout_set` (im Satz unter `extra`), so gehen sie
// unverändert an den PC und zählen in der Körperkarte.

/** Feld der Desktop-App → Spalte in `workout_set` */
export const CARDIO_COLUMNS = {
  inclinePct: "incline_pct",
  elevationM: "elevation_m",
  powerW: "power_w",
  powerMaxW: "power_max_w",
  cadence: "cadence",
  cadenceMax: "cadence_max",
  level: "level",
  hrAvg: "hr_avg",
  hrMax: "hr_max",
  deviceKcal: "device_kcal",
  deviceKcalNet: "device_kcal_net",
};

/** Ganzzahlige Felder (Tastatur ohne Komma) */
const WHOLE = new Set(["cadence", "cadenceMax", "hrAvg", "hrMax", "deviceKcal", "deviceKcalNet"]);

/**
 * Zusatzfelder eines Blocks: `[{ key, col, label, info, mode }]`. `cardio` = `pcdomain.cardio`
 * (cardioFields, cardioFieldLabel, CARDIO_FIELD_INFO), `kind` = Cardio-Art.
 */
export function cardioExtraFields(cardio, kind) {
  const own = (cardio?.cardioFields?.(kind ?? "other") ?? []).filter((f) => f !== "distance");
  const label = (f) => cardio?.cardioFieldLabel?.(f, kind ?? "other") ?? f;
  const fixed = [
    ["hrAvg", "Ø Puls"],
    ["hrMax", "Max. Puls"],
    ["deviceKcal", "kcal brutto"],
    ["deviceKcalNet", "kcal netto"],
  ];
  return [...own.map((f) => [f, label(f)]), ...fixed]
    .filter(([f]) => CARDIO_COLUMNS[f])
    .map(([key, text]) => ({
      key,
      col: CARDIO_COLUMNS[key],
      label: text,
      info: cardio?.CARDIO_FIELD_INFO?.[key] ?? "",
      mode: WHOLE.has(key) ? "numeric" : "decimal",
    }));
}
