"""Checks the stand-in STEP for parts that pass through each other or float in mid-air.

Rules it enforces (from the model brief):
  - no two parts overlap by more than 1 mm (measured as the thinnest side of the overlap volume)
  - every part touches at least one other part

Slower than check_standin.py (a boolean per overlapping pair), single-threaded, a minute or so.
Run:  .venv\\Scripts\\python.exe tools\\standin\\clash_standin.py
"""
import sys
import time
from pathlib import Path

from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.TopLoc import TopLoc_Location

import shapes as S
from step_walk import read_occurrences

STEP_PATH = Path(__file__).resolve().parents[2] / "fixtures" / "standin-4u" / "standin-4u.step"
MAX_OVERLAP = 1.0  # mm
TOUCH = 0.05  # mm: closer than this counts as touching


def placed(occ):
    """The occurrence's solid in world coordinates."""
    if occ.mirrored:  # a mirrored location cannot be applied in place, so copy the geometry
        return S.transformed(occ.shape, occ.trsf)
    return occ.shape.Moved(TopLoc_Location(occ.trsf))


def box_gap(a, b):
    """Largest per-axis separation of two boxes: negative means they overlap by that much on every axis."""
    return max(max(a[0][k] - b[1][k], b[0][k] - a[1][k]) for k in range(3))


def overlap_depth(a, b):
    """Thinnest side of the volume two solids share, or 0 when they share none."""
    common = BRepAlgoAPI_Common(a, b)
    if not common.IsDone() or S.solid_count(common.Shape()) == 0 or abs(S.volume(common.Shape())) < 1e-6:
        return 0.0
    lo, hi = S.bounds(common.Shape())
    return min(hi[k] - lo[k] for k in range(3))


def main():
    started = time.time()
    doc, occ = read_occurrences(STEP_PATH)  # `doc` must outlive the shapes
    solids = [placed(o) for o in occ]
    boxes = [o.world_bounds() for o in occ]
    size = [max(b[1][k] - b[0][k] for k in range(3)) for b in boxes]
    n = len(occ)

    clashes, grazes, booleans = [], 0, 0
    touching = [False] * n
    for i in range(n):
        for j in range(i + 1, n):
            # Boxes that overlap by 1 mm or less cannot hide a deeper clash: skip the boolean.
            if box_gap(boxes[i], boxes[j]) >= -MAX_OVERLAP:
                continue
            booleans += 1
            depth = overlap_depth(solids[i], solids[j])
            if depth > 0:
                touching[i] = touching[j] = True
            if depth > MAX_OVERLAP:
                clashes.append((depth, occ[i].path, occ[j].path))
            elif depth > TOUCH:
                grazes += 1

    floaters = []
    for i in range(n):
        if touching[i]:
            continue
        near = sorted((j for j in range(n) if j != i and box_gap(boxes[i], boxes[j]) <= TOUCH), key=lambda j: size[j])
        for j in near:
            dist = BRepExtrema_DistShapeShape(solids[i], solids[j])
            if dist.IsDone() and dist.Value() <= TOUCH:
                touching[i] = True
                break
        if not touching[i]:
            floaters.append(occ[i].path)

    print(f"occurrences {n}, booleans run {booleans}, {time.time() - started:.1f}s")
    print(f"overlaps deeper than {MAX_OVERLAP} mm: {len(clashes)}")
    for depth, a, b in sorted(clashes, reverse=True):
        print(f"  {depth:6.2f} mm  {a}  x  {b}")
    print(f"shallow overlaps ({TOUCH}..{MAX_OVERLAP} mm): {grazes}")
    print(f"parts touching nothing: {len(floaters)}")
    for path in floaters:
        print(f"  {path}")
    passed = not clashes and not floaters
    print(f"\nRESULT: {'PASS' if passed else 'FAIL'}")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
