"""Independent full permutation audit of the ten-track example. Optional PyTorch."""
from pathlib import Path
import json
import math
import subprocess
import torch

device = "cuda" if torch.cuda.is_available() else "cpu"
print(torch.cuda.get_device_name() if device=="cuda" else device)
root = Path(__file__).resolve().parents[1]
paths = [root/"examples"/(x+".m3u8") for x in ("base","A","B")]
def ids(path):
    return [s for s in path.read_text(encoding="utf8").splitlines() if s and not s.startswith("#")]
base, a, b = map(ids,paths)
n = len(base)
assert n == 10
first, second, cost = [], [], []
for i in range(n):
    for j in range(i+1, n):
        x = a.index(base[i]) < a.index(base[j])
        y = b.index(base[i]) < b.index(base[j])
        # If at least one editor reversed the base pair, ask for that reversal.
        first.append(i if x and y else j)
        second.append(j if x and y else i)
        cost.append(100 if x==y else 1)
left = torch.tensor(first, device=device)
right = torch.tensor(second, device=device)
weight = torch.tensor(cost, device=device)
best = 100
matches = []
for start in range(0, math.factorial(n), 65536):
    rank = torch.arange(start,min(start+65536,math.factorial(n)),device=device)
    # Factoradic insertion enumerates one permutation of positions per integer.
    pos = torch.empty((rank.numel(),0), dtype=torch.long, device=device)
    for size in range(1, n+1):
        col = (rank % size)[:, None]
        pos = torch.cat((pos+(pos>=col), col),dim=1)
        rank = rank // size
    score = ((pos[:,left]>pos[:,right])*weight).sum(dim=1)
    local = int(score.min())
    if local < best:
        matches.clear()
        best = local
    if local == best:
        matches.extend(pos[score==best].argsort(dim=1).tolist())

expected = sorted(matches)
observed = []
for rank in range(1,len(expected)+1):
    cmd = ["node","tools/ordercoda.js",*paths,"--rank",str(rank),"--explain"]
    data = json.loads(subprocess.check_output(cmd,cwd=root))
    assert int(data["count"])==len(expected) and data["cost"]==best
    observed.append([base.index(v) for v in data["order"]])
    for i,entry in enumerate(data["positions"]):
        assert sorted(set(row.index(i)+1 for row in expected))==entry["positions"]
assert expected==observed
print(math.factorial(n),"orders,",math.factorial(n)*len(first),"pair checks, loss",best,
      "with",len(expected),"optimal orders. All ranks and positions match.")
