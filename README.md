# OrderCoda · 歌单合并室

Two people reorder the same running order. Which changes can coexist? Load the base and both edits, trace each cue through the merge, compare **every equally optimal answer** and see a concrete reason for each missed change.

[Download OrderCoda.html](https://github.com/wangjiajie265-svg/OrderCoda/releases/download/v0.1.0/OrderCoda.html) · [Three example playlists](examples) · [Mobile layout](docs/mobile.png) · [CLI](tools/ordercoda.js)

![Merged running order, matching cues and a conflict path](docs/preview.png)

## 试试一场十首歌的演出

1. 打开 HTML。左右是两份改稿，中间是合并结果。点 **看原版** 对照原始曲序。点任意一首歌，查看它在全部最佳方案中可能出现的位置。
2. 示例里，A 要把 Tape Glow 移到 Night Ferry 前。B 要把 Blue Soda 放在 Tape Glow 前。双方都同意 Night Ferry 先于 Blue Soda。这三条要求凑在一起就成了环。
3. 查看右边的冲突路径。点第一条 **保留**，锁定 A 的改动，最佳方案从 8 种变为 4 种。点锁定项取消。将改稿 A 权重调到 3，查看偏好如何影响结果。
4. **导入与编辑** 支持文件或粘贴。三个版本应有相同的唯一条目。可用于演出单、活动议程、字幕段落编号等。**导出合并版** 总是导出所选的合并结果。取舍记录 JSON 含顺序、冲突路径、锁定关系和所有可达位置。

所有计算都在本地进行。样例曲目与封面均为演示创作，仓库不包含音频。导出文件会保留你的原始路径，分享前请检查内容。

## Command line

Use Node 22. No package installation required. Run from the repository root.

```sh
node tools/ordercoda.js examples/base.m3u8 examples/A.m3u8 examples/B.m3u8 --explain
node tools/ordercoda.js examples/base.m3u8 examples/A.m3u8 examples/B.m3u8 --rank 2
node tools/ordercoda.js examples/base.m3u8 examples/A.m3u8 examples/B.m3u8 --pin 2,1 --weights 3,1
```

- Positional arguments are the original file followed by A and B.
- `--pin 2,1` asks for the second original item before the first. Repeat for additional constraints. Cyclic locks are rejected.
- `--weights 3,1` charges three units for missing a unilateral change from A and one for B. Each integer weight is between 1 and 9.
- `--explain` prints JSON. The report includes the number of optima and current rank as decimal strings, all possible one-based positions, and a conflict chain for each missed relation. With no explicit rank the report describes the first optimum.
- Without `--explain`, stdout contains only the merged list. An unresolved tie returns status 2 with empty stdout unless you supply `--rank N`. Invalid requests return 1. Success returns 0. Check the status before replacing files.

### Data contract

UTF-8 text with one unique entry per line, or a playlist with a `#EXTM3U` header and optional `#EXTINF` lines immediately before the corresponding entries. Blank lines are discarded and output uses LF. Each literal line or path is its own case-sensitive identity. Headers and per-item metadata must agree across versions. Imported links are never visited. Entries with leading or trailing whitespace, duplicate identities, unsupported directives, insertions, deletions and renames are rejected. Normalize these changes separately.

The largest supported input has 512 entries. A strongly connected conflict group may contain at most 20 entries and the sum of 2 to the group size across groups must fit 2²¹ states. Large acyclic moves can span the whole list. One big tangle can reach the limit sooner.

## Merge rule and guarantees

[Playlist utilities such as M3U-toolkit](https://github.com/junguler/M3U-toolkit) support combining and deduplicating lists. OrderCoda starts from a known common order and considers **relative order edits**. Its objective counts changed pairs, so a move over five cues has five times the influence of one adjacent swap at the same weight.

For every pair on which A and B agree, require that order. On a disagreement one editor preserved the base relation and the other reversed it. Prefer the reversal, charging the changing editor's weight if the original relation survives. Manual pins are mandatory. The objective is the sum of missed weights. All guarantees refer to this model.

1. Add agreement edges, preferred edges and pins to a directed graph. Separately reject cycles among mandatory edges.
2. Split the full graph into strongly connected components. Every pair has a direction. Across components all edges face forward in the same component ordering. Grouping a proposed order by component preserves internal costs and removes every cross-component inversion. Positive weights therefore force every optimum to respect this decomposition.
3. In each component, store the minimum remaining cost and number of best continuations for each prefix subset. Append only items with all mandatory predecessors placed. Charge the preferred predecessors still unplaced. Keep all transitions attaining the minimum.
4. Walk the resulting optimal transitions to collect exact reachable slots. Use continuation counts to recover any one-based rank in lexicographic order of original indices. Products across components use arbitrary precision.
5. Every missed edge closes a cycle with retained relations. Otherwise a topological ordering could satisfy that edge and preserve every retained edge, lowering cost. Show a shortest return path using mandatory relations if possible, otherwise use retained preferences too. A mandatory return path means the missed edge cannot be locked without removing another lock.

## Reproduce

```sh
python build.py
node --test tests/core.test.js
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

Python 3.12 builds the offline file. Tests compare exact costs, counts, slots and ranks against exhaustive permutations, exercise a 512-entry case and a case with 2¹¹¹ optima, check CLI failure modes, and compare browser downloads with command-line output at the same rank. Browser checks cover 320–1400 px layouts and local imports with networking disabled.

Optional `python tools/audit.py` uses PyTorch on CUDA or CPU. An independent run on an RTX 5090 Laptop GPU enumerated all 3,628,800 ten-track permutations and evaluated 163,296,000 pair relations. It confirmed score 3, all 8 winning orders and every track's set of possible positions.

MIT · Chinese interface · Offline browser and CLI
