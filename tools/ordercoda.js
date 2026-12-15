#!/usr/bin/env node
"use strict";
const { readFileSync } = require("node:fs");
const OC = require("../web/core.js");
const help = `OrderCoda | three-way order merge
  node tools/ordercoda.js base ours theirs [--explain] [--rank N]
                         [--weights A,B] [--pin U,V ...]
All three files must contain the same unique items. Ranks and base indices start at 1.
An explicit rank is required to write a tied result. --explain always emits JSON.
Exit codes: 0 success, 1 invalid request, 2 unresolved tie.`;
function run(args) {
  if (args.includes("--help")) {
    console.log(help);
    return;
  }
  if (args.length < 3) throw Error(help);
  const texts = args
    .slice(0, 3)
    .map((p) => new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(p)));
  const data = OC.read(texts);
  const config = { wa: 1, wb: 1, pins: [] };
  let explain = false,
    rank = null;
  for (let i = 3; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--explain") {
      explain = true;
      continue;
    }
    const value = args[++i];
    if (arg === "--rank" && /^[1-9]\d*$/.test(value)) rank = BigInt(value);
    else if ((arg === "--weights" || arg === "--pin") && /^\d+,\d+$/.test(value)) {
      const [u, v] = value.split(",").map(Number);
      if (arg === "--weights") {
        config.wa = u;
        config.wb = v;
      } else config.pins.push([u - 1, v - 1]);
    } else throw Error(help);
  }
  const r = OC.merge(data.A, data.B, config);
  if (!explain && r.count > 1n && rank === null) {
    console.error(`${r.count} optimal orders. Inspect --explain or choose --rank N.`);
    process.exitCode = 2;
    return;
  }
  rank ??= 1n;
  const { order, lost } = r.select(rank - 1n);
  if (explain) {
    const report = OC.report(data, config, r, rank - 1n, { order, lost });
    console.log(JSON.stringify(report, null, 2));
  } else process.stdout.write(OC.write(data, order));
}
try {
  run(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
