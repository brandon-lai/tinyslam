import { runMatch } from "../tests/harness";
import { hashState } from "../sim/match";
import { GOLDEN } from "../tests/golden";
const r = runMatch(GOLDEN.cfg, GOLDEN.a, GOLDEN.b, 4);
console.log(hashState(r.s), r.s.tick, r.points, JSON.stringify(r.rec.log()).length);
