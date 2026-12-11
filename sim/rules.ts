// Scoring for the PRD's three formats. Pure functions over a plain object, so the
// server owns it and tests can drive it point by point.

export type FormatId = "ranked" | "short" | "full";

export interface Format {
  id: FormatId;
  name: string;
  setsToWin: number;
  gamesToWin: number; // first to N games, win by 2
  tiebreakAt: number; // tiebreak when both reach this many games
  tiebreakTo: number;
  noAd: boolean;
  matchTiebreakTo: number; // 0 = deciding set is a normal set
  estimate: [number, number]; // PRD estimated minutes
}

export const FORMATS: Record<FormatId, Format> = {
  // PRD: best of 3 short sets, no-ad; deciding set is a match tiebreak to 10. 8–12 min.
  ranked: { id: "ranked", name: "Best of 3 short sets", setsToWin: 2, gamesToWin: 4, tiebreakAt: 4, tiebreakTo: 7, noAd: true, matchTiebreakTo: 10, estimate: [8, 12] },
  // PRD: first to 4 games, win by 2, tiebreak to 7 at 4-4, no-ad. 4–6 min.
  short: { id: "short", name: "Short set", setsToWin: 1, gamesToWin: 4, tiebreakAt: 4, tiebreakTo: 7, noAd: true, matchTiebreakTo: 0, estimate: [4, 6] },
  // PRD: first to 6 games, tiebreak at 6-6, ad scoring. 12–18 min.
  full: { id: "full", name: "Full set", setsToWin: 1, gamesToWin: 6, tiebreakAt: 6, tiebreakTo: 7, noAd: false, matchTiebreakTo: 0, estimate: [12, 18] },
};

export interface Score {
  format: FormatId;
  sets: [number, number][]; // completed sets (games each; a tiebreak set is 5-4 / 7-6)
  games: [number, number];
  points: [number, number];
  tiebreak: boolean;
  matchTiebreak: boolean;
  tbFirstServer: number;
  server: number; // index of the player serving the current point
  setFirstServer: number;
  setsWon: [number, number];
  gamesInSet: number; // for changeovers
  winner: number; // -1 while live
}

export interface PointResult {
  game: boolean;
  set: boolean;
  match: boolean;
  changeover: boolean;
  gameWinner: number;
}

export function newScore(format: FormatId, firstServer = 0): Score {
  return {
    format,
    sets: [],
    games: [0, 0],
    points: [0, 0],
    tiebreak: false,
    matchTiebreak: false,
    tbFirstServer: firstServer,
    server: firstServer,
    setFirstServer: firstServer,
    setsWon: [0, 0],
    gamesInSet: 0,
    winner: -1,
  };
}

function tbServer(first: number, n: number): number {
  // Point 0 by first server, then two each.
  return Math.floor((n + 1) / 2) % 2 === 0 ? first : 1 - first;
}

export function awardPoint(s: Score, w: number): PointResult {
  const f = FORMATS[s.format];
  const l = 1 - w;
  const res: PointResult = { game: false, set: false, match: false, changeover: false, gameWinner: -1 };
  if (s.winner >= 0) return res;
  s.points[w]++;
  if (s.tiebreak) {
    const to = s.matchTiebreak ? f.matchTiebreakTo : f.tiebreakTo;
    const n = s.points[0] + s.points[1];
    if (s.points[w] >= to && s.points[w] - s.points[l] >= 2) {
      res.game = true;
      res.gameWinner = w;
      if (s.matchTiebreak) {
        s.sets.push([s.points[0], s.points[1]]);
      } else {
        s.games[w]++;
        s.sets.push([s.games[0], s.games[1]]);
      }
      res.set = true;
      s.setsWon[w]++;
      const nextFirst = 1 - s.tbFirstServer;
      // Tiebreak counts as one game for changeovers: set total is odd (2·tiebreakAt+1).
      res.changeover = true;
      endSet(s, w, nextFirst, res);
      return res;
    }
    s.server = tbServer(s.tbFirstServer, n);
    if (n % 6 === 0) res.changeover = true;
    return res;
  }
  const pw = s.points[w];
  const pl = s.points[l];
  let gameWon = false;
  if (f.noAd) gameWon = pw >= 4; // 3-3 is the deciding point
  else gameWon = pw >= 4 && pw - pl >= 2;
  if (!gameWon) return res;
  res.game = true;
  res.gameWinner = w;
  s.games[w]++;
  s.points = [0, 0];
  s.gamesInSet++;
  const gw = s.games[w];
  const gl = s.games[l];
  if (gw >= f.gamesToWin && gw - gl >= 2) {
    s.sets.push([s.games[0], s.games[1]]);
    s.setsWon[w]++;
    res.set = true;
    res.changeover = s.gamesInSet % 2 === 1;
    endSet(s, w, 1 - s.server, res);
    return res;
  }
  s.server = 1 - s.server;
  res.changeover = s.gamesInSet % 2 === 1;
  if (s.games[0] === f.tiebreakAt && s.games[1] === f.tiebreakAt) {
    s.tiebreak = true;
    s.tbFirstServer = s.server;
  }
  return res;
}

function endSet(s: Score, w: number, nextServer: number, res: PointResult): void {
  const f = FORMATS[s.format];
  s.games = [0, 0];
  s.points = [0, 0];
  s.tiebreak = false;
  s.gamesInSet = 0;
  if (s.setsWon[w] >= f.setsToWin) {
    s.winner = w;
    res.match = true;
    return;
  }
  s.server = nextServer;
  s.setFirstServer = nextServer;
  if (f.matchTiebreakTo > 0 && s.setsWon[0] === f.setsToWin - 1 && s.setsWon[1] === f.setsToWin - 1) {
    s.tiebreak = true;
    s.matchTiebreak = true;
    s.tbFirstServer = nextServer;
    s.matchTiebreak = true;
  } else {
    s.matchTiebreak = false;
  }
}

// Which half the server serves from: true = deuce court (server's right).
export function deuceSide(s: Score): boolean {
  return (s.points[0] + s.points[1]) % 2 === 0;
}

export function isDecidingPoint(s: Score): boolean {
  const f = FORMATS[s.format];
  return !s.tiebreak && f.noAd && s.points[0] === 3 && s.points[1] === 3;
}

const CALLS = ["Love", "15", "30", "40"];
export function pointCall(s: Score, viewer = s.server): string {
  if (s.winner >= 0) return "Game, set and match";
  if (s.tiebreak) return `${s.points[viewer]}–${s.points[1 - viewer]}`;
  const a = s.points[s.server];
  const b = s.points[1 - s.server];
  if (a >= 3 && b >= 3) {
    if (a === b) return FORMATS[s.format].noAd ? "Deuce, deciding point" : "Deuce";
    return a > b ? "Advantage server" : "Advantage receiver";
  }
  if (a === b) return `${CALLS[a]}-all`;
  return `${CALLS[a]}–${CALLS[b]}`;
}

export function pointLabel(s: Score, p: number): string {
  if (s.tiebreak) return String(s.points[p]);
  const a = s.points[p];
  const b = s.points[1 - p];
  if (a >= 3 && b >= 3) {
    if (a === b) return "40";
    return a > b ? "AD" : "40";
  }
  return ["0", "15", "30", "40"][Math.min(a, 3)];
}
