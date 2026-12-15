"use strict";
const F = OrderCoda,
  $ = (id) => document.getElementById(id);
const number = (i) => String(i + 1).padStart(2, "0");
const srcNames = ["原版", "改稿 A", "改稿 B"];
const colors = [
  "#ef5c39",
  "#6252dc",
  "#239387",
  "#d49320",
  "#bc427d",
  "#2368b8",
  "#d44739",
  "#007e9d",
  "#665d37",
  "#9660be",
];
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
let data,
  config,
  solution,
  pick,
  rank = 0n,
  selected = 1,
  base = false;
const baseOrder = () => data.rows.map((_, i) => i);
const text = (u) => esc(data.rows[u].title);
const color = (u) => colors[u % colors.length];
function cover(u) {
  const mark = [
    "M0 32L14 3L27 36L36 6",
    "M-3 7L39 28M-3 17L39 38",
    "M0 21Q8 4 17 21T36 21",
    "M7 0V36M18 0V36M29 0V36",
    "M0 0L34 32H4Z",
    "M35 5H6V31H27V14H16V21",
    "M-4 27L22 0M4 33L36 1M14 36L40 10",
    "M3 30L18 3L33 30ZM6 7H30",
    "M18 0V36M0 18H36M0 0L36 36M36 0L0 36",
    "M3 32Q3 4 32 4V32Z",
  ];
  return `<svg viewBox="0 0 36 36" class="cover" aria-hidden="true" style="background:${color(u)}"><circle cx="18" cy="18" r="12" fill="#211c42" opacity=".35"/><path stroke="#fff5c3" stroke-width="4" fill="none" d="${mark[u % 10]}"/><circle cx="18" cy="18" r="3" fill="white"/></svg>`;
}
function status(msg = "") {
  $("message").textContent = msg;
}
function start(values, demo = false) {
  const x = F.read(values),
    next = { wa: 1, wb: 1, pins: [] };
  const sol = F.merge(x.A, x.B, next);
  data = x;
  solution = sol;
  config = next;
  $("wa").value = $("wb").value = "1";
  rank = 0n;
  selected = demo ? 1 : 0;
  base = false;
  $("scroll").scrollTop = 0;
  status();
  display();
}
function change(cfg) {
  try {
    const sol = F.merge(data.A, data.B, cfg);
    solution = sol;
    config = cfg;
    rank = 0n;
    base = false;
    status();
    display();
  } catch (err) {
    $("wa").value = config.wa;
    $("wb").value = config.wb;
    status(err.message);
  }
}
function selectCue(u) {
  selected = u;
  for (const node of document.querySelectorAll("[data-cue]"))
    node.classList.toggle("on", +node.dataset.cue === selected);
  $("art").innerHTML = cover(u);
  const pos = solution.slots[u].map((i) => i + 1).join("、");
  $("selected").innerHTML = `<b>${text(u)}</b><p>原版第 ${u + 1} 位　·　最优方案可在第 ${pos} 位</p>`;
  $("selected").title = data.rows[u].id;
}
function graph() {
  $("baseTab").setAttribute("aria-pressed", String(base));
  $("resultTab").setAttribute("aria-pressed", String(!base));
  $("centerTitle").textContent = base ? "原版顺序" : "合并顺序";
  const center = base ? baseOrder() : pick.order;
  const l = F.invert(data.A),
    r = F.invert(data.B);
  const order = [data.A, center, data.B];
  const row = (u, i, j) =>
    `<button class="cue" data-cue="${u}" style="--c:${color(u)}" title="原版 ${u + 1} · ${esc(data.rows[u].id)}"><small>${number(i)}</small>${j === 1 ? cover(u) : "<i></i>"}<span>${text(u)}</span></button>`;
  const list = (j) => `<div class="list list${j}">${order[j].map((u, i) => row(u, i, j)).join("")}</div>`;
  function wires(side) {
    return `<svg class="wires" viewBox="0 0 100 ${center.length * 48}" preserveAspectRatio="none" aria-hidden="true">${center
      .map((u, i) => {
        const a = (side === 0 ? l[u] : i) * 48 + 24,
          b = (side === 0 ? i : r[u]) * 48 + 24;
        return `<path data-cue="${u}" d="M0 ${a}C44 ${a} 56 ${b} 100 ${b}" stroke="${color(u)}" vector-effect="non-scaling-stroke"/>`;
      })
      .join("")}</svg>`;
  }
  $("tracks").innerHTML = list(0) + wires(0) + list(1) + wires(1) + list(2);
  selectCue(selected);
}
function explain(i) {
  const e = pick.lost[i];
  if (!e) {
    $("why").innerHTML = "";
    return;
  }
  const names = { A: "改稿 A", B: "改稿 B", pin: "锁定", agreed: "共识" };
  $("why").innerHTML =
    `<b>冲突路径</b>` +
    e.chain
      .map(
        ({ from, to, reason }) => `<div><small>${names[reason]}</small>${text(from)} → ${text(to)}</div>`,
      )
      .join("") +
    (e.forced ? "<div>需先取消冲突的锁定。</div>" : "");
}
function display() {
  pick = solution.select(rank);
  $("summary").textContent = `${data.rows.length} 项　·　${solution.fixed} 对共识`;
  $("rank").value = String(rank + 1n);
  $("of").textContent = "/ " + String(solution.count);
  $("of").title = String(solution.count) + " 种最佳顺序";
  $("rank").style.width = Math.min(String(rank + 1n).length + 1, 5) + "ch";
  $("prev").disabled = $("next").disabled = solution.count === 1n;
  $("cost").textContent = "未采纳权重 " + solution.cost;
  $("missed").textContent = pick.lost.length + " / " + solution.edits.length + " 对";
  $("dropped").innerHTML =
    pick.lost
      .map(
        ({ owner, first: u, second: v }, i) =>
          `<div class="miss"><i class="tag${owner}">${owner}</i><button data-inspect="${i}" title="${text(u)} → ${text(v)}"><span>${text(u)}</span><em>→</em><span>${text(v)}</span></button><button data-add="${i}" ${pick.lost[i].forced ? "disabled" : ""}>保留</button></div>`,
      )
      .join("") || "<p>两份改稿的全部相对顺序调整都已采纳。</p>";
  explain(0);
  $("pinned").innerHTML = config.pins
    .map(([u, v], i) => `<button data-remove="${i}" title="取消锁定">${text(u)} → ${text(v)}　×</button>`)
    .join("");
  graph();
}
$("tracks").onclick = (e) => {
  const b = e.target.closest("[data-cue]");
  if (b) selectCue(+b.dataset.cue);
};
$("locate").onclick = () =>
  $("tracks").querySelector(`.list1 [data-cue="${selected}"]`).scrollIntoView({ block: "nearest" });
$("dropped").onclick = (e) => {
  const item = e.target.closest("button");
  if (!item) return;
  if (item.dataset.inspect !== undefined) {
    const i = +item.dataset.inspect;
    explain(i);
    selectCue(pick.lost[i].first);
    $("locate").click();
    return;
  }
  const { first, second } = pick.lost[+item.dataset.add];
  selected = first;
  change({ ...config, pins: [...config.pins, [first, second]] });
  selectCue(first);
};
$("pinned").onclick = (e) => {
  const item = e.target.closest("button");
  if (!item) return;
  change({ ...config, pins: config.pins.filter((p, i) => i !== +item.dataset.remove) });
};
function jump(n) {
  rank = (n + solution.count) % solution.count;
  base = false;
  status();
  display();
}
$("next").onclick = () => jump(rank + 1n);
$("prev").onclick = () => jump(rank - 1n);
$("rank").onchange = () => {
  const raw = $("rank").value;
  if (!/^[1-9]\d{0,1000}$/.test(raw) || BigInt(raw) > solution.count) {
    $("rank").value = String(rank + 1n);
    status("请输入范围内的方案编号。");
    return;
  }
  jump(BigInt(raw) - 1n);
};
$("rank").onkeydown = (e) => {
  if (e.key === "Enter") $("rank").blur();
};
$("resultTab").onclick = () => {
  base = false;
  graph();
};
$("baseTab").onclick = () => {
  base = true;
  graph();
};
for (const key of ["wa", "wb"]) {
  $(key).innerHTML = Array.from({ length: 9 }, (_, i) => `<option>${i + 1}</option>`).join("");
  $(key).onchange = () => change({ ...config, [key]: +$(key).value });
}

function download(name, bytes, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$("download").onclick = () =>
  download(
    data.m3u ? "OrderCoda.m3u8" : "OrderCoda.txt",
    F.write(data, pick.order),
    "text/plain;charset=utf-8",
  );
$("audit").onclick = () => {
  const report = F.report(data, config, solution, rank, pick);
  download("OrderCoda.json", JSON.stringify(report, null, 2), "application/json");
};
$("inputs").innerHTML = srcNames
  .map(
    (s, i) =>
      `<div><div class="head"><label for="source${i}">${s}</label><label class="file">打开文件<input type="file" id="file${i}" accept=".m3u,.m3u8,.txt,text/plain"></label></div><textarea spellcheck="false" wrap="off" id="source${i}"></textarea></div>`,
  )
  .join("");
let pending = 0;
for (let i = 0; i < 3; i++) {
  const file = $("file" + i),
    box = $("source" + i);
  file.onchange = async () => {
    const f = file.files[0];
    file.value = "";
    if (!f) return;
    pending++;
    $("apply").disabled = true;
    box.disabled = true;
    try {
      if (f.size > 6_000_000) throw Error("文件太大。");
      box.value = new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer());
      $("problem").textContent = "";
    } catch {
      $("problem").textContent = "请选择小于 6 MB 的 UTF-8 文本。";
    } finally {
      box.disabled = false;
      $("apply").disabled = --pending > 0;
    }
  };
}
$("import").onclick = () => {
  [baseOrder(), data.A, data.B].forEach((order, i) => ($("source" + i).value = F.write(data, order)));
  $("problem").textContent = "";
  $("editor").showModal();
};
$("close").onclick = () => $("editor").close();
$("apply").onclick = () => {
  try {
    start(srcNames.map((_, i) => $("source" + i).value));
    $("editor").close();
  } catch (e) {
    $("problem").textContent = e.message;
  }
};
const titles = [
  "Night Ferry",
  "Tape Glow",
  "Blue Soda",
  "海岸线",
  "Low Season",
  "回声未眠",
  "Neon Hour",
  "风从南来",
  "Tidal Pool",
  "Last Tram",
];
function demo() {
  const values = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 0, 2, 4, 5, 3, 6, 8, 7, 9],
    [0, 2, 1, 3, 4, 6, 5, 7, 9, 8],
  ].map(
    (seq) =>
      "#EXTM3U\n" +
      seq.map((i) => `#EXTINF:${((i * 137) % 82) + 163},${titles[i]}\n${titles[i]}.wav\n`).join(""),
  );
  start(values, true);
}
$("demo").onclick = demo;
demo();
