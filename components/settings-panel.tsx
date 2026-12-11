"use client";

import { useEffect, useState } from "react";
import { ACTIONS, ALT_KEYS, DEFAULT_KEYS, keyLabel, loadKeys, saveKeys, type Action, type Keymap } from "@/game/input";
import { initSettings, updateSettings, useSettings, type Settings } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-1.5">
      <div>
        <Label htmlFor={htmlFor} className="text-[15px] font-normal">
          {label}
        </Label>
        {hint ? <p className="text-[13px] text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function num(v: number | readonly number[]): number {
  return Array.isArray(v) ? (v[0] as number) : (v as number);
}

export function ViewSettings({ s }: { s: Settings }) {
  return (
    <div className="divide-y divide-[var(--rule)]">
      <Row label="Camera" hint="Court keeps you at the near end. Classic is the diagonal view.">
        <ToggleGroup value={[s.view]} onValueChange={(v: string[]) => v[0] && updateSettings({ view: v[0] as Settings["view"] })} aria-label="Camera">
          <ToggleGroupItem value="court" className="h-11 px-3">
            Court
          </ToggleGroupItem>
          <ToggleGroupItem value="classic" className="h-11 px-3">
            Classic
          </ToggleGroupItem>
        </ToggleGroup>
      </Row>
      <Row label="Zoom" htmlFor="zoom">
        <Slider id="zoom" className="w-40" min={0.8} max={1.6} step={0.1} value={[s.zoom]} onValueChange={(v) => updateSettings({ zoom: num(v) })} aria-label="Zoom" />
      </Row>
      <Row label="Key hints" hint="Keycaps in the bottom left corner." htmlFor="hints">
        <Switch id="hints" checked={s.hints} onCheckedChange={(v) => updateSettings({ hints: v })} />
      </Row>
    </div>
  );
}

export function PictureSettings({ s }: { s: Settings }) {
  const pixel = s.render === "pixel";
  return (
    <div className="divide-y divide-[var(--rule)]">
      <Row label="Look" hint="Pixel art draws the island at low resolution. Raw 3D skips the pixel pass.">
        <ToggleGroup value={[s.render]} onValueChange={(v: string[]) => v[0] && updateSettings({ render: v[0] as Settings["render"] })} aria-label="Look">
          <ToggleGroupItem value="pixel" className="h-11 px-3">
            Pixel art
          </ToggleGroupItem>
          <ToggleGroupItem value="raw" className="h-11 px-3">
            Raw 3D
          </ToggleGroupItem>
        </ToggleGroup>
      </Row>
      <Row label={`Pixel size: ${s.pixelSize}`} htmlFor="px">
        <Slider id="px" className="w-40" min={2} max={6} step={1} value={[s.pixelSize]} disabled={!pixel} onValueChange={(v) => updateSettings({ pixelSize: num(v) })} aria-label="Pixel size" />
      </Row>
      <Row label="Palette" hint="Snap colours to the 32-colour palette." htmlFor="pal">
        <Switch id="pal" checked={s.palette} disabled={!pixel} onCheckedChange={(v) => updateSettings({ palette: v })} />
      </Row>
      <Row label="Dither" hint="Ordered dither between palette colours." htmlFor="dither">
        <Switch id="dither" checked={s.dither} disabled={!pixel || !s.palette} onCheckedChange={(v) => updateSettings({ dither: v })} />
      </Row>
      <Row label="Outlines" hint="1 px outlines from depth and normal edges." htmlFor="outl">
        <Switch id="outl" checked={s.outlines} disabled={!pixel} onCheckedChange={(v) => updateSettings({ outlines: v })} />
      </Row>
    </div>
  );
}

export function SoundSettings({ s }: { s: Settings }) {
  return (
    <div className="divide-y divide-[var(--rule)]">
      <Row label={`Volume: ${Math.round(s.volume * 100)}%`} htmlFor="vol">
        <Slider id="vol" className="w-40" min={0} max={1} step={0.05} value={[s.volume]} onValueChange={(v) => updateSettings({ volume: num(v) })} aria-label="Volume" />
      </Row>
      <Row label="Umpire calls" hint="Spoken by your browser's voice." htmlFor="ump">
        <Switch id="ump" checked={s.umpire} onCheckedChange={(v) => updateSettings({ umpire: v })} />
      </Row>
      <Row label="Crowd" htmlFor="crowd">
        <Switch id="crowd" checked={s.crowd} onCheckedChange={(v) => updateSettings({ crowd: v })} />
      </Row>
    </div>
  );
}

// Rebind any action: press Change, then the new key. Esc cancels. A key moves from
// whatever action had it, and the row says so.
export function KeySettings({ onChange }: { onChange?: (k: Keymap) => void }) {
  const [keys, setKeys] = useState<Keymap>(DEFAULT_KEYS);
  const [wait, setWait] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  // Saved keys live in localStorage, which only exists after hydration.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setKeys(loadKeys()), []);

  useEffect(() => {
    if (!wait) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape" && wait !== "menu") {
        setWait(null);
        setNote("Kept the old key.");
        return;
      }
      const next: Keymap = { ...keys };
      let moved = "";
      for (const a of Object.keys(next) as Action[]) {
        if (a !== wait && next[a].includes(e.code)) {
          next[a] = next[a].filter((c) => c !== e.code);
          moved = ACTIONS.find((x) => x.id === a)?.label ?? a;
        }
      }
      next[wait] = [e.code];
      setKeys(next);
      saveKeys(next);
      onChange?.(next);
      setNote(`${ACTIONS.find((x) => x.id === wait)?.label}: ${keyLabel(e.code)}.${moved ? ` Removed it from ${moved}.` : ""}`);
      setWait(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [wait, keys, onChange]);

  const preset = (k: Keymap, label: string) => {
    setKeys(k);
    saveKeys(k);
    onChange?.(k);
    setNote(`${label} restored.`);
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" onClick={() => preset({ ...DEFAULT_KEYS }, "Default keys")}>
          Default keys
        </Button>
        <Button variant="outline" className="h-11" onClick={() => preset({ ...ALT_KEYS }, "Arrows and Z X C V")}>
          Arrows and Z X C V
        </Button>
      </div>
      <p className="min-h-5 text-[13px] text-muted-foreground" role="status">
        {wait ? `Press a key for ${ACTIONS.find((x) => x.id === wait)?.label}. Esc cancels.` : note}
      </p>
      <ul className="divide-y divide-[var(--rule)]">
        {ACTIONS.map((a) => (
          <li key={a.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
            <div className="min-w-0">
              <p className="text-[15px]">{a.label}</p>
              {a.hint ? <p className="truncate text-[13px] text-muted-foreground">{a.hint}</p> : null}
            </div>
            <div className="flex items-center gap-2">
              <span className="flex gap-1">
                {keys[a.id].length ? keys[a.id].map((c) => <Kbd key={c}>{keyLabel(c)}</Kbd>) : <span className="text-[13px] text-destructive">Unbound</span>}
              </span>
              <Button variant={wait === a.id ? "default" : "outline"} className="h-11 w-24" onClick={() => setWait(wait === a.id ? null : a.id)} aria-label={`Change key for ${a.label}`}>
                {wait === a.id ? "Press…" : "Change"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// The pixel pipeline arrives in Phase 2; until then the Picture tab stays hidden.
const PIXEL_PIPELINE = false;

export function SettingsPanel({ onKeys, defaultTab = "view" }: { onKeys?: (k: Keymap) => void; defaultTab?: string }) {
  const s = useSettings();
  useEffect(initSettings, []);
  return (
    <Tabs defaultValue={defaultTab}>
      <TabsList className="w-full">
        <TabsTrigger value="view">View</TabsTrigger>
        {PIXEL_PIPELINE ? <TabsTrigger value="picture">Picture</TabsTrigger> : null}
        <TabsTrigger value="keys">Keys</TabsTrigger>
        <TabsTrigger value="sound">Sound</TabsTrigger>
      </TabsList>
      <TabsContent value="view">
        <ViewSettings s={s} />
      </TabsContent>
      <TabsContent value="picture">
        <PictureSettings s={s} />
      </TabsContent>
      <TabsContent value="keys">
        <KeySettings onChange={onKeys} />
      </TabsContent>
      <TabsContent value="sound">
        <SoundSettings s={s} />
      </TabsContent>
    </Tabs>
  );
}
