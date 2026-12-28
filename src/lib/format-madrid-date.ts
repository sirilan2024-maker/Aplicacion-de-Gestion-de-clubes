const MADRID_TZ = "Europe/Madrid";

function getParts(input: string | Date): Record<string, string> | null {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MADRID_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return map;
}

export function formatMadridDate(input: string | Date): string {
  const p = getParts(input);
  if (!p) return "";
  return `${p.day}/${p.month}/${p.year}`;
}

export function formatMadridTime(input: string | Date): string {
  const p = getParts(input);
  if (!p) return "";
  return `${p.hour}:${p.minute}`;
}

export function formatMadridDateTime(input: string | Date): string {
  const p = getParts(input);
  if (!p) return "";
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
