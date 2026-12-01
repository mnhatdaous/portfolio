import { useEffect, useState } from "react";

// The weather in Sài Gòn right now, for the line on the way in. It comes from Open-Meteo (open-meteo.com: free, no
// key, its data under CC BY 4.0, so the line links to it), once a visit and kept for a quarter of an hour. Without it
// (offline, or the service down) the line leaves the weather out rather than guess. The view outside doesn't follow
// it: that keeps to the season.

const SOURCE =
  "https://api.open-meteo.com/v1/forecast?latitude=10.78&longitude=106.7&current=temperature_2m,weather_code,is_day&timezone=Asia%2FHo_Chi_Minh";
const KEY = "saigon-weather";
const KEEP = 15 * 60 * 1000;

export type Weather = { word: string; temp: number };
type Reading = { at: number; code: number; day: boolean; temp: number };

/** a WMO weather code in a word or two, by day or by night */
export function describe(code: number, day: boolean): string {
  if (code === 0) return day ? "sunny" : "clear";
  if (code === 1) return day ? "mostly sunny" : "mostly clear";
  if (code === 2) return "partly cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "foggy";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code === 61) return "light rain";
  if (code === 63 || code === 66) return "rain";
  if (code === 65 || code === 67) return "heavy rain";
  if (code === 80 || code === 81) return "showers";
  if (code === 82) return "heavy showers";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunderstorm";
  return "";
}

const kept = (): Reading | null => {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as Reading | null;
    return r && Date.now() - r.at < KEEP ? r : null;
  } catch {
    return null;
  }
};

async function read(): Promise<Reading | null> {
  const ctl = new AbortController();
  const stop = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch(SOURCE, { signal: ctl.signal });
    if (!res.ok) return null;
    const cur = (await res.json())?.current;
    if (typeof cur?.weather_code !== "number" || typeof cur?.temperature_2m !== "number") return null;
    const r: Reading = { at: Date.now(), code: cur.weather_code, day: cur.is_day !== 0, temp: cur.temperature_2m };
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* private mode: just don't keep it */ }
    return r;
  } catch {
    return null;
  } finally {
    clearTimeout(stop);
  }
}

let asked: Promise<Weather | null> | null = null;

/** Sài Gòn's weather now, or null if it can't be had */
export function saigonWeather(): Promise<Weather | null> {
  asked ??= (async () => {
    const r = kept() ?? (await read());
    const word = r ? describe(r.code, r.day) : "";
    return r && word ? { word, temp: Math.round(r.temp) } : null;
  })();
  return asked;
}

export function useSaigonWeather() {
  const [w, set] = useState<Weather | null>(null);
  useEffect(() => {
    let live = true;
    saigonWeather().then((x) => { if (live) set(x); });
    return () => { live = false; };
  }, []);
  return w;
}
