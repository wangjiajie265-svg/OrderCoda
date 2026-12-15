"use strict";
const OrderCoda = (() => {
  const MAX = 512;
  const need = (v, msg) => {
    if (!v) throw Error(msg);
  };
  function parse(text) {
    need(typeof text === "string" && text.length <= 2_000_000, "输入须为不超过 200 万字符的 UTF-8 文本。");
    const lines = text
      .replace(/^\uFEFF/, "")
      .split(/\r\n|\n|\r/)
      .filter((s) => s.trim().length);
    const m3u = lines[0] === "#EXTM3U";
    if (m3u) lines.shift();
    const rows = [],
      seen = new Set();
    let info = "";
    for (const raw of lines) {
      need(!/[\x00-\x08\x0b-\x1f\x7f]/.test(raw), "文件包含控制字符。");
      if (raw.startsWith("#")) {
        need(
          m3u && !info && /^#EXTINF:[^,]+,.*$/.test(raw),
          "仅支持 #EXTM3U 文件头和曲目之前的单行 #EXTINF。",
        );
        info = raw;
        continue;
      }
      need(raw === raw.trim(), "请移除条目首尾的空格。");
      need(!seen.has(raw), "条目重复，无法确认身份。请给重复项添加不同的标识。");
      seen.add(raw);
      rows.push({ id: raw, info, title: info ? info.slice(info.indexOf(",") + 1).trim() || raw : raw });
      info = "";
    }
    need(!info, "最后一个 #EXTINF 缺少对应路径。");
    need(rows.length > 0 && rows.length <= MAX, `每个版本需要 1 至 ${MAX} 个唯一条目。`);
    return { rows, m3u };
  }
  function read(texts) {
    need(texts.length === 3, "需要原版和两份改稿。");
    const [base, ...other] = texts.map(parse);
    const ids = base.rows.map((r) => r.id);
    const idx = new Map(ids.map((id, i) => [id, i]));
    const orders = other.map(({ rows, m3u }, k) => {
      const tag = k ? "B" : "A";
      need(
        m3u === base.m3u && rows.length === ids.length,
        tag + " 的条目数或文件头与原版不同。仅支持重排。",
      );
      return rows.map((r) => {
        const u = idx.get(r.id);
        need(u !== undefined, tag + " 有新增或改名条目。仅支持重排。");
        need(r.info === base.rows[u].info, tag + " 的 #EXTINF 与原版不同。请先处理元数据差异。");
        return u;
      });
    });
    return { ...base, A: orders[0], B: orders[1] };
  }
  function write(data, order) {
    const lines = data.m3u ? ["#EXTM3U"] : [];
    for (const u of order) {
      const r = data.rows[u];
      if (r.info) lines.push(r.info);
      lines.push(r.id);
    }
    return lines.join("\n") + "\n";
  }
  function invert(p, n = p.length) {
    need(p.length === n, "版本长度不同。");
    const result = new Int32Array(n).fill(-1);
    p.forEach((u, i) => {
      need(Number.isInteger(u) && u >= 0 && u < n && result[u] < 0, "版本不是原版的排列。");
      result[u] = i;
    });
    return result;
  }
  // Strong components of the pairwise preferences, with manual constraints added.
  function components(edges) {
    const n = edges.length,
      order = [],
      index = new Int32Array(n).fill(-1),
      low = new Int32Array(n),
      open = new Uint8Array(n),
      stack = [];
    let seq = 0;
    function dfs(u) {
      index[u] = low[u] = seq++;
      open[u] = 1;
      stack.push(u);
      for (let v = 0; v < n; v++)
        if (edges[u][v]) {
          if (index[v] < 0) {
            dfs(v);
            low[u] = Math.min(low[u], low[v]);
          } else if (open[v]) low[u] = Math.min(low[u], index[v]);
        }
      if (low[u] === index[u]) {
        const group = [];
        let v;
        do {
          v = stack.pop();
          open[v] = 0;
          group.push(v);
        } while (v !== u);
        order.push(group.sort((a, b) => a - b));
      }
    }
    for (let u = 0; u < n; u++) if (index[u] < 0) dfs(u);
    return order.reverse();
  }
  function pop(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }
  function block(ids, edges, wa, wb, offset, slots) {
    const n = ids.length,
      full = (1 << n) - 1;
    if (n === 1) {
      slots[ids[0]].push(offset);
      return { cost: 0, count: 1n, select: () => [ids[0]] };
    }
    const a = new Int32Array(n),
      b = new Int32Array(n),
      before = new Int32Array(n);
    for (const [i, u] of ids.entries())
      for (const [j, v] of ids.entries()) {
        const kind = edges[v][u];
        if (kind & 1) before[i] |= 1 << j;
        if (kind & 2) a[i] |= 1 << j;
        if (kind & 4) b[i] |= 1 << j;
      }
    const cost = new Uint16Array(full + 1).fill(65535),
      count = new BigUint64Array(full + 1),
      moves = new Uint32Array(full + 1);
    cost[full] = 0;
    count[full] = 1n;
    function solve(used) {
      if (cost[used] !== 65535) return cost[used];
      const left = full ^ used;
      let best = 65535,
        picks = 0,
        ways = 0n;
      for (let bits = left; bits; bits &= bits - 1) {
        const pick = bits & -bits,
          i = 31 - Math.clz32(pick);
        if (before[i] & left) continue;
        const next = used | pick;
        const loss = wa * pop(a[i] & left) + wb * pop(b[i] & left) + solve(next);
        if (loss < best) {
          best = loss;
          picks = pick;
          ways = count[next];
        } else if (loss === best) {
          picks |= pick;
          ways += count[next];
        }
      }
      cost[used] = best;
      count[used] = ways;
      moves[used] = picks;
      return best;
    }
    solve(0);
    const seen = new Uint8Array(full + 1),
      possible = new Uint32Array(n);
    function mark(s) {
      if (seen[s]) return;
      seen[s] = 1;
      for (let bits = moves[s]; bits; bits &= bits - 1) {
        const pick = bits & -bits,
          i = 31 - Math.clz32(pick);
        possible[i] |= 1 << pop(s);
        mark(s | pick);
      }
    }
    mark(0);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (possible[i] & (1 << j)) slots[ids[i]].push(offset + j);
    function select(rank) {
      const order = [];
      let s = 0;
      while (s !== full) {
        for (let bits = moves[s]; bits; bits &= bits - 1) {
          const bit = bits & -bits,
            q = count[s | bit];
          if (rank >= q) {
            rank -= q;
            continue;
          }
          order.push(ids[31 - Math.clz32(bit)]);
          s |= bit;
          break;
        }
      }
      return order;
    }
    return { cost: cost[0], count: count[0], select };
  }
  function merge(A, B, { wa = 1, wb = 1, pins = [] } = {}) {
    const n = A.length;
    need(n > 0 && n <= MAX, "条目数超出限制。");
    need(
      [wa, wb].every((k) => Number.isInteger(k) && k >= 1 && k <= 9),
      "权重须为 1 到 9 的整数。",
    );
    const ai = invert(A),
      bi = invert(B, n);
    const graph = Array.from({ length: n }, () => new Uint8Array(n));
    const edits = [];
    let fixed = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = ai[i] > ai[j],
          b = bi[i] > bi[j];
        if (a === b) {
          fixed++;
          if (a) graph[j][i] = 1;
          else graph[i][j] = 1;
        } else {
          graph[j][i] = a ? 2 : 4;
          edits.push({ owner: a ? "A" : "B", first: j, second: i });
        }
      }
    for (const [u, v] of pins) {
      need(
        [u, v].every((k) => Number.isInteger(k) && k >= 0 && k < n) && u !== v,
        "请选择两个不同的条目。",
      );
      graph[u][v] |= 1;
    }
    const hard = graph.map((row) => row.map((v) => v & 1));
    const cycle = components(hard).find((c) => c.length > 1);
    need(!cycle, "锁定条件与双方共识形成循环，涉及原版编号 " + cycle?.map((i) => i + 1).join("、") + "。");
    const groups = components(graph);
    const peak = Math.max(...groups.map((g) => g.length));
    need(peak <= 20, `最大冲突块为 ${peak} 项，超过每块 20 项的精确求解上限。请分段整理。`);
    need(groups.reduce((t, g) => t + 2 ** g.length, 0) <= 2 ** 21, "冲突块总量超出限制。请分段整理。");
    let offset = 0;
    const slots = Array.from({ length: n }, () => []);
    const blocks = groups.map((ids) => {
      const item = block(ids, graph, wa, wb, offset, slots);
      offset += ids.length;
      return item;
    });
    const count = blocks.reduce((v, b) => v * b.count, 1n),
      cost = blocks.reduce((v, b) => v + b.cost, 0);
    function select(rank = 0n) {
      rank = BigInt(rank);
      need(rank >= 0n && rank < count, "方案序号越界。");
      const order = [];
      let div = count;
      for (const b of blocks) {
        div /= b.count;
        order.push(...b.select(rank / div));
        rank %= div;
      }
      const where = invert(order);
      const lost = edits.filter((e) => where[e.first] > where[e.second]).map((e) => ({ ...e }));
      // A rejected edge closes a cycle in the retained preferences. Otherwise it
      // could be inserted by a topological sort and would strictly improve cost.
      function path({ first, second }, hardOnly) {
        const parent = new Map([[second, -1]]),
          queue = [second];
        for (const u of queue) {
          for (let k = where[u] + 1; k <= where[first]; k++) {
            const v = order[k],
              kind = graph[u][v];
            if (!kind || (hardOnly && !(kind & 1)) || parent.has(v)) continue;
            parent.set(v, u);
            if (v === first) {
              const edges = [];
              for (let t = first; t !== second; t = parent.get(t)) {
                const src = parent.get(t),
                  flags = graph[src][t];
                edges.push({
                  from: src,
                  to: t,
                  reason:
                    flags & 1
                      ? flags === 1 && ai[src] < ai[t] && bi[src] < bi[t]
                        ? "agreed"
                        : "pin"
                      : flags & 2
                        ? "A"
                        : "B",
                });
              }
              return edges.reverse();
            }
            queue.push(v);
          }
        }
        return null;
      }
      for (const item of lost) {
        const forced = path(item, true);
        item.forced = Boolean(forced);
        item.chain = forced || path(item, false);
        need(item.chain, "未找到冲突路径。");
      }
      return { order, lost };
    }
    return { count, cost, slots, fixed, edits, groups, select };
  }
  function report(data, cfg, r, rank, pick) {
    const ids = (arr) => arr.map((u) => data.rows[u].id);
    return {
      count: String(r.count),
      rank: String(rank + 1n),
      cost: r.cost,
      agreements: r.fixed,
      weights: [cfg.wa, cfg.wb],
      pins: cfg.pins.map(ids),
      order: ids(pick.order),
      positions: r.slots.map((s, u) => ({ id: data.rows[u].id, positions: s.map((j) => j + 1) })),
      missed: pick.lost.map((e) => ({
        owner: e.owner,
        before: data.rows[e.first].id,
        after: data.rows[e.second].id,
        forced: e.forced,
        chain: e.chain.map(({ from, to, reason }) => ({
          from: data.rows[from].id,
          to: data.rows[to].id,
          reason,
        })),
      })),
    };
  }
  return { merge, invert, parse, read, write, report };
})();
if (typeof module !== "undefined") module.exports = OrderCoda;
