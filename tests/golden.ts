import { cfgOf } from "./harness";
// A short ranked match on grass in casual rain (every physics branch: spin, slice skid,
// rain bounce, net cord, dash). The hash was produced by Node and must match every engine.
export const GOLDEN = {
  cfg: cfgOf(20251210, "ranked", "grass", { weather: "rain", mode: "casual" }),
  a: 4,
  b: 2,
  hash: "cddcfd1c",
};
