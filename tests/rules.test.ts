import { describe, expect, it } from "vitest";
import { awardPoint, FORMATS, newScore, pointCall, type Score } from "../sim/rules";

function win(s: Score, w: number, n: number) {
  let last = awardPoint(s, w);
  for (let k = 1; k < n; k++) last = awardPoint(s, w);
  return last;
}
function game(s: Score, w: number) {
  // A love game in any format.
  return win(s, w, 4);
}

describe("formats (PRD Match formats table)", () => {
  it("ranked is best of 3 short sets, no-ad, deciding set a match tiebreak to 10", () => {
    const f = FORMATS.ranked;
    expect([f.setsToWin, f.gamesToWin, f.tiebreakAt, f.noAd, f.matchTiebreakTo]).toEqual([2, 4, 4, true, 10]);
    const s = newScore("ranked", 0);
    for (let g = 0; g < 4; g++) game(s, 0);
    expect(s.sets).toEqual([[4, 0]]);
    for (let g = 0; g < 4; g++) game(s, 1);
    expect(s.sets).toEqual([[4, 0], [0, 4]]);
    expect(s.tiebreak && s.matchTiebreak).toBe(true);
    win(s, 0, 9);
    win(s, 1, 9);
    expect(s.winner).toBe(-1); // 9-9
    awardPoint(s, 0); // 10-9: win by 2 needed
    expect(s.winner).toBe(-1);
    const r = awardPoint(s, 0); // 11-9
    expect(r.match).toBe(true);
    expect(s.winner).toBe(0);
    expect(s.sets[2]).toEqual([11, 9]);
  });

  it("no-ad: at 40-40 the next point wins the game", () => {
    const s = newScore("short", 0);
    win(s, 0, 3);
    win(s, 1, 3);
    expect(pointCall(s)).toBe("Deuce, deciding point");
    const r = awardPoint(s, 1);
    expect(r.game).toBe(true);
    expect(s.games).toEqual([0, 1]);
  });

  it("short set: first to 4, win by 2, tiebreak to 7 at 4-4", () => {
    const s = newScore("short", 0);
    for (let g = 0; g < 3; g++) {
      game(s, 0);
      game(s, 1);
    }
    game(s, 0); // 4-3
    expect(s.sets.length).toBe(0);
    game(s, 1); // 4-4
    expect(s.tiebreak).toBe(true);
    expect(s.matchTiebreak).toBe(false);
    win(s, 0, 6);
    win(s, 1, 6); // 6-6
    awardPoint(s, 0);
    expect(s.winner).toBe(-1);
    const r = awardPoint(s, 0); // 8-6
    expect(r.set && r.match).toBe(true);
    expect(s.sets[0]).toEqual([5, 4]);
  });

  it("short set: 5-3 wins, 4-3 does not", () => {
    const s = newScore("short", 0);
    for (let g = 0; g < 3; g++) {
      game(s, 0);
      game(s, 1);
    }
    game(s, 0);
    game(s, 0);
    expect(s.winner).toBe(0);
    expect(s.sets[0]).toEqual([5, 3]);
  });

  it("full set: first to 6, ad scoring, tiebreak at 6-6", () => {
    const f = FORMATS.full;
    expect([f.gamesToWin, f.tiebreakAt, f.noAd]).toEqual([6, 6, false]);
    const s = newScore("full", 0);
    win(s, 0, 3);
    win(s, 1, 3);
    expect(pointCall(s)).toBe("Deuce");
    awardPoint(s, 0);
    expect(pointCall(s)).toBe("Advantage server");
    awardPoint(s, 1);
    expect(s.games).toEqual([0, 0]);
    awardPoint(s, 0);
    const r = awardPoint(s, 0);
    expect(r.game).toBe(true);
    for (let g = 0; g < 5; g++) game(s, 1);
    for (let g = 0; g < 5; g++) game(s, 0);
    game(s, 1); // 6-6
    expect(s.games).toEqual([6, 6]);
    expect(s.tiebreak).toBe(true);
    win(s, 1, 7);
    expect(s.winner).toBe(1);
    expect(s.sets[0]).toEqual([6, 7]);
  });
});

describe("serve rotation and ends", () => {
  it("serve alternates each game", () => {
    const s = newScore("full", 1);
    const servers = [];
    for (let g = 0; g < 5; g++) {
      servers.push(s.server);
      game(s, g % 2);
    }
    expect(servers).toEqual([1, 0, 1, 0, 1]);
  });

  it("ends switch after odd games of a set", () => {
    const s = newScore("full", 0);
    const co = [];
    for (let g = 0; g < 6; g++) co.push(game(s, 0).changeover);
    expect(co).toEqual([true, false, true, false, true, false]); // 6-0: an even set total keeps ends
  });

  it("tiebreak: first point by one player, then two each; ends switch every 6 points", () => {
    const s = newScore("short", 0);
    for (let g = 0; g < 4; g++) {
      game(s, 0);
      game(s, 1);
    }
    expect(s.tiebreak).toBe(true);
    const first = s.tbFirstServer;
    const seq = [s.server];
    const changes = [];
    for (let k = 0; k < 7; k++) {
      const r = awardPoint(s, k % 2);
      seq.push(s.server);
      changes.push(r.changeover);
    }
    const o = 1 - first;
    expect(seq).toEqual([first, o, o, first, first, o, o, first]);
    expect(changes).toEqual([false, false, false, false, false, true, false]);
  });

  it("the player who received first in a tiebreak serves the next set", () => {
    const s = newScore("ranked", 0);
    for (let g = 0; g < 4; g++) {
      game(s, 0);
      game(s, 1);
    }
    const tbFirst = s.tbFirstServer;
    win(s, 0, 7);
    expect(s.sets[0]).toEqual([5, 4]);
    expect(s.server).toBe(1 - tbFirst);
  });
});
