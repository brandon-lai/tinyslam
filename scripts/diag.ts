import { runMatch, cfgOf } from "/Users/brandon/Documents/Dev/tinyslam/tests/harness";
for (const lv of [1,2,3,4,5]) {
  let shots=0, err=0, win=0, lines=0, pts=0;
  for (let k=0;k<12;k++){
    let lastHitter=-1;
    const r = runMatch(cfgOf(300+k,"short"), lv, lv, 60, (e,s)=>{
      if (e.t==="hit") { shots++; lastHitter=e.p; }
      if (e.t==="point") { pts++; if ((e.reason==="out"||e.reason==="net")) err++; if (e.reason==="winner") win++; }
    });
  }
  console.log(lv, "err/shot", (err/shots).toFixed(3), "winner/shot", (win/shots).toFixed(3), "shots/pt", (shots/pts).toFixed(2));
}
