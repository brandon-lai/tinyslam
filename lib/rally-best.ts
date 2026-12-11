// Rally practice: your best rally per setup, kept in this browser. A setup is the drill
// plus the court and the weather (rain changes the bounce); time of day doesn't count.
import { drillToQuery } from "@/sim/drill";
import type { Practice } from "./club";

const KEY = "tinyslam.rallybest.v1";

export function bestKey(p: Practice): string {
  const q = drillToQuery(p.drill);
  q.set("surface", p.setup.surface);
  q.set("weather", p.setup.weather);
  return q.toString();
}

function all(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function loadBest(key: string): number {
  const n = all()[key];
  return typeof n === "number" && n > 0 ? n : 0;
}

export function saveBest(key: string, n: number): void {
  try {
    const m = all();
    if ((m[key] ?? 0) >= n) return;
    m[key] = n;
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* private mode: the session best still shows */
  }
}
