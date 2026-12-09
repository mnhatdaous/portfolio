import { useEffect, useState } from "react";
import { roomClock } from "./sky";

// The year's occasions, as the calendar on the wall keeps them, for what the room and the view put out for them: a
// Christmas tree from December to Epiphany, lanterns and blossom round Tết, kites in March, rainbows in April, boats on
// the lake through the warm months, balloons in July, star lanterns for the Mid-Autumn Festival, pumpkins at the end of
// October. They follow the room's date (so ?date=03-15 shows March); ?occasion=kites shows one whatever the date.

export type Occasion = "christmas" | "tet" | "kites" | "rainbow" | "boats" | "balloons" | "midautumn" | "halloween";
export const OCCASIONS: Occasion[] = ["christmas", "tet", "kites", "rainbow", "boats", "balloons", "midautumn", "halloween"];

/** Tết (the Lunar New Year) and the Mid-Autumn Festival follow the moon: [month, day] by year */
export const TET: Record<number, [number, number]> = { 2025: [1, 29], 2026: [2, 17], 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3] };
export const MID_AUTUMN: Record<number, [number, number]> = { 2025: [10, 6], 2026: [9, 25], 2027: [9, 15], 2028: [10, 3], 2029: [9, 22], 2030: [9, 12] };

const dayNo = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 864e5;

export function occasionsNow(): Set<Occasion> {
  const { year: y, month, day } = roomClock(), m = month + 1, today = dayNo(y, m, day), out = new Set<Occasion>();
  /** within `before` days ahead of a date and `after` days past it */
  const near = (at: [number, number] | undefined, before: number, after: number) => !!at && today >= dayNo(y, at[0], at[1]) - before && today <= dayNo(y, at[0], at[1]) + after;
  if (m === 12 || (m === 1 && day <= 6)) out.add("christmas");
  if (near(TET[y], 12, 7)) out.add("tet");
  if (m === 3 || (m === 4 && day <= 10)) out.add("kites");
  if (m === 4) out.add("rainbow");
  if (m >= 5 && m <= 9) out.add("boats");
  if (m === 7) out.add("balloons");
  if (near(MID_AUTUMN[y], 14, 3)) out.add("midautumn");
  if (m === 10 && day >= 18) out.add("halloween");
  if (typeof window !== "undefined") {
    const ask = new URLSearchParams(window.location.search).get("occasion")?.trim().toLowerCase();
    if (ask && (OCCASIONS as string[]).includes(ask)) out.add(ask as Occasion);
  }
  return out;
}

/** the occasions now, looked at again every minute (they change with the date) */
export function useOccasions() {
  const [now, set] = useState<Set<Occasion>>(() => occasionsNow());
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = occasionsNow();
      set((prev) => (prev.size === next.size && [...next].every((o) => prev.has(o)) ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}
