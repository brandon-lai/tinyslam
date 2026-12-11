import { describe, expect, it } from "vitest";
import { commentaryFor } from "@/game/engine";
import type { MatchState, SimEvent } from "@/sim/match";

const s = { cfg: { players: [{ name: "You" }, { name: "Rafael Nadal" }] } } as unknown as MatchState;
const line = (e: object) => commentaryFor(e as SimEvent, s);

describe("commentary", () => {
  it("speaks to you in the second person and names the opponent", () => {
    expect(line({ t: "point", w: 0, reason: "winner", rally: 13 })).toBe("You win a 13-shot rally");
    expect(line({ t: "point", w: 1, reason: "winner", rally: 13 })).toBe("Rafael Nadal wins a 13-shot rally");
    expect(line({ t: "point", w: 0, reason: "out", rally: 3 })).toBe("Long. Point to you");
    expect(line({ t: "point", w: 1, reason: "winner", rally: 3 })).toBe("Clean winner, Rafael Nadal");
    expect(line({ t: "serve", p: 0, grade: "perfect", kmh: 150 })).toBe("You find the sweet spot: 150 km/h");
    expect(line({ t: "point", w: 0, reason: "ace" })).toBe("Ace from you");
  });
});
