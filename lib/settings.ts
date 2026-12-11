// Player settings, kept in localStorage. Read through useSettings() in React and
// settings.get() in the game loop.
import { createStore, useStore } from "./store";

export type ViewMode = "court" | "classic";
export type RenderMode = "pixel" | "raw";

export interface Settings {
  view: ViewMode; // court-aligned (default) or the Classic diagonal
  zoom: number;
  render: RenderMode;
  pixelSize: number; // 2..6 screen px per art pixel
  palette: boolean;
  dither: boolean;
  outlines: boolean;
  volume: number;
  umpire: boolean;
  crowd: boolean;
  hints: boolean; // keycap hints bottom left
  tutorialDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  view: "court",
  zoom: 1,
  render: "pixel",
  pixelSize: 3,
  palette: true,
  dither: false,
  outlines: true,
  volume: 0.7,
  umpire: true,
  crowd: true,
  hints: true,
  tutorialDone: false,
};

const KEY = "tinyslam.settings.v1";

function load(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* defaults */
  }
  return DEFAULT_SETTINGS;
}

export const settings = createStore<Settings>(DEFAULT_SETTINGS);
let loaded = false;

export function initSettings(): void {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  settings.set(load());
}

export function updateSettings(patch: Partial<Settings>): void {
  const next = { ...settings.get(), ...patch };
  settings.set(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
}

export function useSettings(): Settings {
  return useStore(settings);
}
