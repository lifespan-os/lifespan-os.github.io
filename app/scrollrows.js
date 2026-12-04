// LIFESPAN OS Mobil – Tabellen mit höchstens N sichtbaren Zeilen (1.229.0, wie `ui/components/ScrollRows.tsx` am PC).
//
// `<div class="table-scroll" data-rows="10">` mit einer Tabelle: Ist sie länger als N Zeilen, bekommt der Rahmen die
// Höhe von Kopfzeile + N Zeilen; der Rest ist per Bildlaufleiste erreichbar, die Kopfzeile bleibt stehen.

export function limitRows(root) {
  for (const el of root.querySelectorAll(".table-scroll[data-rows]")) {
    const rows = Number(el.dataset.rows) || 10;
    const body = [...el.querySelectorAll("tbody > tr")];
    el.style.maxHeight = "";
    el.classList.remove("table-scroll--rows");
    if (body.length <= rows) continue;
    const head = el.querySelector("thead")?.getBoundingClientRect().height ?? 0;
    const height = body.slice(0, rows).reduce((s, r) => s + r.getBoundingClientRect().height, 0);
    el.style.maxHeight = `${Math.ceil(head + height + 2)}px`;
    el.classList.add("table-scroll--rows");
  }
}
