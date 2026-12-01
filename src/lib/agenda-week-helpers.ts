export interface MadridDateInfo {
  year: number;
  month: number;
  day: number;
  weekday: number; // 1 = Lunes ... 7 = Domingo
  ymd: string;
}

export interface WeekBounds {
  weekStartYmd: string;
  weekEndYmd: string;
  satYmd: string;
}

export function getMadridDateInfo(date: Date): MadridDateInfo {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value || "1970");
  const month = Number(parts.find((p) => p.type === "month")?.value || "1");
  const day = Number(parts.find((p) => p.type === "day")?.value || "1");
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekday = utcDay === 0 ? 7 : utcDay;
  const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, weekday, ymd };
}

export function shiftYmd(year: number, month: number, day: number, deltaDays: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getIsoWeekBoundsForDate(date: Date): WeekBounds {
  const info = getMadridDateInfo(date);
  return {
    weekStartYmd: shiftYmd(info.year, info.month, info.day, -(info.weekday - 1)),
    weekEndYmd: shiftYmd(info.year, info.month, info.day, 7 - info.weekday),
    satYmd: shiftYmd(info.year, info.month, info.day, 6 - info.weekday),
  };
}

export function formatWeekendLabel(satYmd: string, sunYmd: string): string {
  const [, sM, sD] = satYmd.split("-");
  const [, eM, eD] = sunYmd.split("-");
  if (sM === eM) return `${sD}-${eD}/${eM}`;
  return `${sD}/${sM}-${eD}/${eM}`;
}

export function isMatchDateInWeek(fechaHora: string | null | undefined, bounds: WeekBounds): boolean {
  if (!fechaHora) return false;
  const d = new Date(fechaHora);
  if (isNaN(d.getTime())) return false;
  const ymd = getMadridDateInfo(d).ymd;
  return ymd >= bounds.weekStartYmd && ymd <= bounds.weekEndYmd;
}
