// Keyboard input. Keys are read by KeyboardEvent.code (the physical key), so the layout
// works on AZERTY, Dvorak and the rest. Directions are screen-relative: whatever the
// camera, A moves left on screen. Every action is rebindable.
import { IN } from "@/sim/constants";

export type Action = "up" | "down" | "left" | "right" | "topspin" | "slice" | "lob" | "drop" | "power" | "menu" | "turnLeft" | "turnRight" | "zoomIn" | "zoomOut" | "reset";

export const ACTIONS: { id: Action; label: string; hint: string }[] = [
  { id: "up", label: "Move up", hint: "Toward the net. Held at release: deeper" },
  { id: "left", label: "Move left", hint: "Held at release: toward the left line" },
  { id: "down", label: "Move down", hint: "Held at release: shorter, more angle" },
  { id: "right", label: "Move right", hint: "Held at release: toward the right line" },
  { id: "topspin", label: "Topspin", hint: "Hold to charge, release to swing. Serve: kick" },
  { id: "slice", label: "Slice", hint: "Low and skidding. Serve: slice" },
  { id: "lob", label: "Lob", hint: "High over a net rusher" },
  { id: "drop", label: "Drop shot", hint: "Short and low" },
  { id: "power", label: "Power", hint: "Tap to arm the next shot, or hold with it" },
  { id: "menu", label: "Menu", hint: "Settings. Pauses only outside ranked" },
  { id: "turnLeft", label: "Turn view left", hint: "Classic view only" },
  { id: "turnRight", label: "Turn view right", hint: "Classic view only" },
  { id: "zoomIn", label: "Zoom in", hint: "" },
  { id: "zoomOut", label: "Zoom out", hint: "" },
  { id: "reset", label: "Reset rally count", hint: "Rally practice only" },
];

export type Keymap = Record<Action, string[]>;

export const DEFAULT_KEYS: Keymap = {
  up: ["KeyW"],
  left: ["KeyA"],
  down: ["KeyS"],
  right: ["KeyD"],
  topspin: ["KeyJ"],
  slice: ["KeyK"],
  lob: ["KeyL"],
  drop: ["KeyI"],
  power: ["ShiftLeft", "ShiftRight"],
  menu: ["Escape"],
  turnLeft: ["KeyQ"],
  turnRight: ["KeyE"],
  zoomIn: ["Equal", "NumpadAdd"],
  zoomOut: ["Minus", "NumpadSubtract"],
  reset: ["KeyR"],
};

// PRD "Alternatives": arrows to move, Z X C V for the shots, right Shift for power.
export const ALT_KEYS: Keymap = {
  ...DEFAULT_KEYS,
  up: ["ArrowUp"],
  left: ["ArrowLeft"],
  down: ["ArrowDown"],
  right: ["ArrowRight"],
  topspin: ["KeyZ"],
  slice: ["KeyX"],
  lob: ["KeyC"],
  drop: ["KeyV"],
  power: ["ShiftRight"],
};

const STORE = "tinyslam.keys.v1";

export function loadKeys(): Keymap {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) return { ...DEFAULT_KEYS, ...(JSON.parse(raw) as Partial<Keymap>) };
  } catch {
    /* private mode or bad JSON: defaults */
  }
  return { ...DEFAULT_KEYS };
}

export function saveKeys(k: Keymap): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(k));
  } catch {
    /* ignore */
  }
}

// Short label for a KeyboardEvent.code, for keycaps. Uses the layout map where the browser
// has one (so an AZERTY player sees "Z" on the key that sits where W is).
let layout: Map<string, string> | null = null;
export async function loadLayoutMap(): Promise<void> {
  const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
  if (kb?.getLayoutMap) {
    try {
      layout = await kb.getLayoutMap();
    } catch {
      layout = null;
    }
  }
}

export function keyLabel(code: string): string {
  const l = layout?.get(code);
  if (l && l.trim()) return l.length === 1 ? l.toUpperCase() : l;
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const names: Record<string, string> = {
    ShiftLeft: "Shift",
    ShiftRight: "R Shift",
    Escape: "Esc",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Space: "Space",
    Equal: "+",
    Minus: "−",
    NumpadAdd: "Num +",
    NumpadSubtract: "Num −",
    Enter: "Enter",
  };
  return names[code] ?? code;
}

const SHOT_ACTIONS: [Action, number][] = [
  ["topspin", IN.J],
  ["slice", IN.K],
  ["lob", IN.L],
  ["drop", IN.I],
];

export interface InputHooks {
  // Wall-clock ms (performance.now timebase) → the sim time on screen at that moment.
  shownSimMs: (wallMs: number) => number;
  onAction?: (a: Action, down: boolean) => void;
  onSwingKeyUp?: (wallMs: number) => void;
}

// Collects held keys and turns them into one sim Input per tick.
export class Keyboard {
  keys: Keymap;
  private held = new Set<string>();
  private byCode = new Map<string, Action>();
  // Each shot key's release, kept until the next tick consumes it, so a tap shorter than a
  // tick still registers and the release time is the moment the key went up.
  private shotDown = 0;
  private releasedAt: number | null = null;
  private tapped = 0;
  // Screen → player-frame rotation, in 45° steps (0 = court-aligned camera).
  yawSteps = 0;
  enabled = true;
  private hooks: InputHooks;

  constructor(hooks: InputHooks, keys = loadKeys()) {
    this.hooks = hooks;
    this.keys = keys;
    this.rebuild();
  }

  setKeys(k: Keymap): void {
    this.keys = k;
    this.rebuild();
  }

  private rebuild(): void {
    this.byCode.clear();
    for (const [a, codes] of Object.entries(this.keys) as [Action, string[]][]) for (const c of codes) this.byCode.set(c, a);
  }

  attach(target: Window = window): () => void {
    const down = (e: KeyboardEvent) => this.keyDown(e);
    const up = (e: KeyboardEvent) => this.keyUp(e);
    const blur = () => this.clear();
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    target.addEventListener("blur", blur);
    return () => {
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
      target.removeEventListener("blur", blur);
    };
  }

  clear(): void {
    this.held.clear();
    this.shotDown = 0;
  }

  private typing(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
  }

  private keyDown(e: KeyboardEvent): void {
    const a = this.byCode.get(e.code);
    if (!a || this.typing(e)) return;
    // Browser shortcuts (Cmd/Ctrl+R, +W, +L) stay the browser's.
    if (e.metaKey || e.ctrlKey) return;
    if (!this.enabled && a !== "menu") return;
    // Keep game keys from scrolling the page or toggling browser features.
    if (a !== "menu") e.preventDefault();
    if (e.repeat) return;
    this.held.add(e.code);
    this.hooks.onAction?.(a, true);
  }

  private keyUp(e: KeyboardEvent): void {
    const a = this.byCode.get(e.code);
    if (!a) return;
    const wasHeld = this.held.delete(e.code);
    if (!wasHeld) return;
    const bit = SHOT_ACTIONS.find(([x]) => x === a)?.[1] ?? 0;
    if (bit && !this.actionHeld(a)) {
      this.releasedAt = e.timeStamp;
      this.tapped |= bit;
      this.hooks.onSwingKeyUp?.(e.timeStamp);
    }
    this.hooks.onAction?.(a, false);
  }

  actionHeld(a: Action): boolean {
    for (const c of this.keys[a]) if (this.held.has(c)) return true;
    return false;
  }

  // Screen direction (x right, y up) from the held keys.
  screenDir(): [number, number] {
    const x = (this.actionHeld("right") ? 1 : 0) - (this.actionHeld("left") ? 1 : 0);
    const y = (this.actionHeld("up") ? 1 : 0) - (this.actionHeld("down") ? 1 : 0);
    return [x, y];
  }

  // The sim input for the next tick. `nextTick` is the tick the input will be applied to;
  // a release inside it carries r so the sim times it at the moment the key went up, in
  // the sim time the player was looking at.
  sample(nextTick: number, tickMs: number): { b: number; r: number } {
    let b = 0;
    const [sx, sy] = this.screenDir();
    b |= dirBits(sx, sy, this.yawSteps);
    for (const [a, bit] of SHOT_ACTIONS) {
      // A tap that went down and up between two ticks still has to reach the sim as a
      // press on one tick and a release on the next, so hold it for one tick.
      if (this.actionHeld(a) || (this.tapped & bit && !(this.shotDown & bit))) b |= bit;
    }
    if (this.actionHeld("power")) b |= IN.SHIFT;
    let r = 0;
    const shot = b & (IN.J | IN.K | IN.L | IN.I);
    const released = this.shotDown & ~shot;
    if (released && this.releasedAt !== null) {
      const shown = this.hooks.shownSimMs(this.releasedAt);
      r = Math.round(shown - (nextTick - 1) * tickMs);
      this.releasedAt = null;
    }
    // A tap's bit is sent for exactly one tick; its release follows on the next.
    this.tapped = 0;
    this.shotDown = shot;
    return { b, r };
  }
}

// Rotate a screen direction into the player's frame and snap it to the 8 directions.
// yawSteps counts 45° turns of the camera away from looking straight down the court.
export function dirBits(sx: number, sy: number, yawSteps: number): number {
  if (sx === 0 && sy === 0) return 0;
  // screen direction index 0..7, 0 = up, clockwise
  const table: Record<string, number> = { "0,1": 0, "1,1": 1, "1,0": 2, "1,-1": 3, "0,-1": 4, "-1,-1": 5, "-1,0": 6, "-1,1": 7 };
  const idx = (((table[`${sx},${sy}`] + yawSteps) % 8) + 8) % 8;
  const out = [IN.UP, IN.UP | IN.RIGHT, IN.RIGHT, IN.DOWN | IN.RIGHT, IN.DOWN, IN.DOWN | IN.LEFT, IN.LEFT, IN.UP | IN.LEFT];
  return out[idx];
}
