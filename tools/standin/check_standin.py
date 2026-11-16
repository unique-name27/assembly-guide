"""Reads the stand-in STEP back and checks it against authored.json. Prints the numbers.

Run:  .venv\\Scripts\\python.exe tools\\standin\\check_standin.py
Exit code 0 when every check passes, 1 otherwise.
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

import shapes as S
from step_walk import read_occurrences

FIXTURE = Path(__file__).resolve().parents[2] / "fixtures" / "standin-4u"
STEP_PATH = FIXTURE / "standin-4u.step"
JSON_PATH = FIXTURE / "authored.json"
ENVELOPE_TOLERANCE = 2.0  # mm
LEAF_BOX_TOLERANCE = 0.01  # mm: both sides are OCCT measuring the same exact solid
SIZE_LIMIT = 15e6  # bytes


def box_gap(a, b):
    return max(abs(x - y) for lo_hi_a, lo_hi_b in zip(a, b) for x, y in zip(lo_hi_a, lo_hi_b))


def worst_leaf_box_gap(occ, boxes, leaves):
    """Pairs every part read back with the authored leaf whose box is nearest (mirrored parts with
    mirrored leaves) and returns the worst box difference, or infinity when the lists do not pair up."""
    unused = {}
    for leaf in leaves:
        unused.setdefault(leaf["mirrored"], []).append(leaf["bbox"])
    worst = 0.0
    for o, box in zip(occ, boxes):
        pool = unused.get(o.mirrored, [])
        if not pool:
            return float("inf")
        best = min(range(len(pool)), key=lambda i: box_gap(box, pool[i]))
        worst = max(worst, box_gap(box, pool.pop(best)))
    return worst


def main():
    truth = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    text = STEP_PATH.read_text(encoding="ascii")
    doc, occ = read_occurrences(STEP_PATH)  # `doc` must outlive the shapes

    by_name = Counter(o.product or "" for o in occ)
    protos = {o.proto: o for o in occ}
    mirrored = [o for o in occ if o.mirrored]
    invalid = [o.product for o in protos.values() if not S.is_valid(o.shape)]
    solids = sum(S.solid_count(o.shape) for o in protos.values())
    # True boxes of the placed solids. Moving the corners of a part's own box instead would be
    # too big for anything placed at an angle (the tilted air duct would seem to dip below the floor).
    boxes = [o.placed_bounds() for o in occ]
    lo = [min(box[0][k] for box in boxes) for k in range(3)]
    hi = [max(box[1][k] for box in boxes) for k in range(3)]
    worst = max(abs(a - b) for got, want in zip((lo, hi), truth["envelope"]) for a, b in zip(got, want))
    shapes_per_name = Counter(o.product or "" for o in protos.values())
    duplicates = sorted(n for n, c in shapes_per_name.items() if c > 1)
    nauo = re.findall(r"NEXT_ASSEMBLY_USAGE_OCCURRENCE\(\s*'[^']*',\s*'([^']*)'", text)
    tab = [o for o in occ if o.product == "ORIENTATION-TAB"]
    tab_centre = [round((a + b) / 2, 3) for a, b in zip(*tab[0].placed_bounds())] if len(tab) == 1 else None
    uncoloured = sum(1 for o in occ if o.colour is None)
    read_colours = {o.product: o.colour for o in protos.values()}
    wrong_colours = {n: (read_colours.get(n), c) for n, c in truth["colourByProductName"].items() if read_colours.get(n) != c}
    empty_products = len(re.findall(r"PRODUCT\(\s*''", text))
    empty_instances = sum(1 for n in nauo if n == "")
    in_tilted = [o for o in occ if o.tilted_parent]
    painted = {o.instance: o.instance_colour for o in occ if o.instance_colour is not None}
    leaf_gap = worst_leaf_box_gap(occ, boxes, truth["leaves"])

    print(f"file: {STEP_PATH}")
    print(f"  size                     {STEP_PATH.stat().st_size / 1e6:.2f} MB")
    print(f"  leaf occurrences         {len(occ)}   (authored {truth['leafCount']})")
    print(f"  distinct leaf shapes     {len(protos)}   (authored {truth['protoCount']})")
    print(f"  solids checked           {solids}, invalid: {invalid or 'none'}")
    print(f"  mirrored occurrences     {[o.instance for o in mirrored]}   (authored {truth['mirroredOccurrences']})")
    print(f"  unnamed products         {by_name['']}   (authored {truth['unnamedCount']}); PRODUCT('') in the STEP text: {empty_products}")
    print(f"  duplicate product names  {duplicates}   (authored {truth['duplicateProductNames']})")
    print(f"  occurrences with no name in the STEP text: {empty_instances}   (authored {truth['unnamedInstanceCount']})")
    print(f"  uncoloured occurrences   {uncoloured}   (authored {truth['uncolouredLeafCount']})")
    print(f"  colours differing from authored, as (read, authored): {wrong_colours or 'none'}")
    print(f"  bounding box             {[[round(v, 3) + 0.0 for v in lo], [round(v, 3) + 0.0 for v in hi]]}")
    print(f"  authored envelope        {truth['envelope']}   worst difference {worst:.3f} mm")
    print(f"  orientation tab centre   {tab_centre}   (authored {truth['orientationTab']['centre']})")
    print(f"  parts inside a sub-assembly placed at an angle: {len(in_tilted)}   (authored tilted groups {truth['tiltedGroups']})")
    print(f"  placements painted on their own: {painted}   (authored {truth['colourByInstance']})")
    print(f"  worst difference between a placed part's box and its authored box: {leaf_gap:.6f} mm over {len(occ)} parts")

    checks = {
        "leaf occurrence count equals authored leafCount": len(occ) == truth["leafCount"],
        "distinct leaf shapes equal authored protoCount": len(protos) == truth["protoCount"],
        "per-name occurrence counts equal authored byProductName": dict(by_name) == truth["byProductName"],
        "exactly one mirrored occurrence, and it is the authored one": len(mirrored) == 1 and [o.instance for o in mirrored] == truth["mirroredOccurrences"],
        "the unnamed part is present (once)": by_name[""] == truth["unnamedCount"] == empty_products == 1,
        "the duplicate name covers two different shapes": duplicates == truth["duplicateProductNames"] == ["BRACKET"],
        "every leaf is exactly one solid and every solid is valid": not invalid and solids == len(protos),
        f"bounding box matches the envelope within {ENVELOPE_TOLERANCE} mm": worst <= ENVELOPE_TOLERANCE,
        "unnamed occurrences in the STEP text match": empty_instances == truth["unnamedInstanceCount"],
        "uncoloured occurrence count matches": uncoloured == truth["uncolouredLeafCount"],
        "every authored colour reads back unchanged": not wrong_colours,
        "orientation tab is where it was authored": tab_centre is not None and all(abs(a - b) < 0.01 for a, b in zip(tab_centre, truth["orientationTab"]["centre"])),
        "a sub-assembly placed at a non-90-degree angle is present, with parts inside": len(truth["tiltedGroups"]) >= 1 and len(in_tilted) >= 2,
        "per-placement colours read back unchanged": painted == truth["colourByInstance"] and len(painted) >= 1,
        f"every placed part's true box matches its authored box within {LEAF_BOX_TOLERANCE} mm": leaf_gap <= LEAF_BOX_TOLERANCE,
        "file is under 15 MB": STEP_PATH.stat().st_size < SIZE_LIMIT,
    }
    print("\nChecks:")
    for label, ok in checks.items():
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
    passed = all(checks.values())
    print(f"\nRESULT: {'PASS' if passed else 'FAIL'}")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
