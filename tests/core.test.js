const test = require("node:test"),
  assert = require("node:assert/strict");
const OC = require("../web/core");
const { spawnSync } = require("node:child_process");
let seed = 93247;
const random = (n) => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed % n;
};
function shuffle(n) {
  const a = Array.from({ length: n }, (_, j) => j);
  for (let i = n - 1; i >= 1; i--) {
    const j = random(i + 1);
    [a[j], a[i]] = [a[i], a[j]];
  }
  return a;
}
function brute(a, b, wa, wb, pins) {
  const n = a.length,
    base = Array.from({ length: n }, (_, i) => i);
  let best = Infinity,
    orders = [];
  function step(q, left) {
    if (left.length) {
      for (const v of left)
        step(
          q.concat(v),
          left.filter((u) => u !== v),
        );
      return;
    }
    if (!pins.every(([u, v]) => q.indexOf(u) < q.indexOf(v))) return;
    let cost = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const A = a.indexOf(i) > a.indexOf(j),
          B = b.indexOf(i) > b.indexOf(j),
          rev = q.indexOf(i) > q.indexOf(j);
        if (A === B) {
          if (A !== rev) return;
        } else if (!rev) cost += A ? wa : wb;
      }
    if (cost < best) {
      best = cost;
      orders = [];
    }
    if (cost === best) orders.push(q);
  }
  step([], base);
  return { best, orders };
}
test("a three-way edit cycle keeps all agreements and exposes two distinct resolutions", () => {
  const a = [1, 0, 2],
    b = [0, 2, 1],
    r = OC.merge(a, b);
  assert.equal(r.count, 2n);
  assert.equal(r.cost, 1);
  assert.equal(r.fixed, 1);
  assert.deepEqual(r.select().order, b);
  assert.deepEqual(r.select(1n).order, a);
  assert.deepEqual(r.slots[1], [0, 2]);
  assert.deepEqual(OC.merge(a, b, { wa: 2 }).select().order, a);
  assert.equal(OC.merge(a, b, { pins: [[1, 0]] }).count, 1n);
  assert.throws(
    () =>
      OC.merge(a, b, {
        pins: [
          [1, 0],
          [2, 1],
        ],
      }),
    /循环/,
  );
  assert.throws(() => r.select(2n));
});
test("exact order set, cost, slots and pins match exhaustive permutations", () => {
  for (let i = 0; i < 77; i++) {
    const n = 3 + (i % 5),
      a = shuffle(n),
      b = shuffle(n),
      wa = 1 + random(3),
      wb = 1 + random(3);
    const pins = i % 2 ? [[random(n - 1), n - 1]] : i % 3 ? [] : [[n - 1, 0]];
    const { best, orders } = brute(a, b, wa, wb, pins);
    if (!orders.length) {
      assert.throws(() => OC.merge(a, b, { wa, wb, pins }), /循环/);
      continue;
    }
    const r = OC.merge(a, b, { wa, wb, pins });
    assert.equal(r.count, BigInt(orders.length));
    assert.equal(r.cost, best);
    const output = orders.map((_, i) => r.select(i).order);
    assert.deepEqual(output, orders);
    for (let j = 0; j < n; j++)
      assert.deepEqual(
        r.slots[j],
        [...new Set(orders.map((o) => o.indexOf(j)))].sort((x, y) => x - y),
      );
  }
});
test("many independent cycles exceed Number precision", () => {
  const parts = 111,
    A = [],
    B = [];
  for (let j = 0; j < parts * 3; j += 3) {
    A.push(j + 1, j, j + 2);
    B.push(j, j + 2, j + 1);
  }
  const r = OC.merge(A, B);
  assert.equal(r.count, 1n << 111n);
  assert.equal(r.cost, 111);
  assert.deepEqual(r.select(r.count - 1n).order, A);
  assert.deepEqual(r.select(0).order, B);
});
test("moves spanning hundreds of entries work when acyclic", () => {
  const a = Array.from({ length: 512 }, (_, i) => i),
    b = a.slice().reverse();
  const r = OC.merge(a, b);
  assert.equal(r.count, 1n);
  assert.deepEqual(r.select().order, b);
  assert.throws(() => OC.merge(a, b, { pins: [[0, 511]] }), /20/);
});
test("UTF-8 M3U metadata stays with the original path", () => {
  const a = "#EXTINF:60,First, Live\nx.wav\n",
    b = "#EXTINF:-1,第二首\ny.wav\n";
  const base = "#EXTM3U\n" + a + b,
    other = "#EXTM3U\n" + b + a;
  const data = OC.read(["\uFEFF" + base.replaceAll("\n", "\r\n"), base, other]);
  assert.equal(data.rows[0].title, "First, Live");
  assert.equal(OC.write(data, data.B), other);
  assert.throws(() => OC.read([base, base, base.replace("First", "Other")]));
  assert.throws(() => OC.read([base, base, base.replace("x.wav", "a.wav")]));
  for (const s of [
    "",
    "\n",
    "same\nsame",
    "#EXTM3U\n#EXT-X-ENDLIST",
    " x\n",
    "a\u0000b",
    "#EXTM3U\n#EXTINF:-1,x",
  ])
    assert.throws(() => OC.parse(s));
});
test("command line never silently selects a tied playlist", () => {
  const call = (...opts) =>
    spawnSync(
      process.execPath,
      ["tools/ordercoda.js", ...["base", "A", "B"].map((n) => "examples/" + n + ".m3u8"), ...opts],
      { encoding: "utf8" },
    );
  const missing = call();
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, "");
  const report = JSON.parse(call("--explain").stdout);
  assert.equal(report.count, "8");
  const locked = call("--rank", "1", "--pin", "2,1", "--weights", "2,1");
  assert.equal(locked.status, 0);
  assert.equal(OC.parse(locked.stdout).rows[0].id, "Tape Glow.wav");
  assert.equal(call("--pin", "2,1", "--pin", "3,2").status, 1);
});

test("conflict certificates use only forward, retained comparisons", () => {
  const a = [1, 0, 2],
    b = [0, 2, 1];
  const r = OC.merge(a, b).select();
  assert.deepEqual(r.lost[0].chain, [
    { from: 0, to: 2, reason: "agreed" },
    { from: 2, to: 1, reason: "B" },
  ]);
  const s = OC.merge(a, b, { pins: [[1, 0]] }).select();
  assert.ok(s.lost[0].forced);
  assert.deepEqual(s.lost[0].chain, [
    { from: 1, to: 0, reason: "pin" },
    { from: 0, to: 2, reason: "agreed" },
  ]);
});
