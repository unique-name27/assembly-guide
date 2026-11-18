"""STEP reader: walks a STEP assembly with OCCT and writes the raw contract (tree.json + protos/*.bin).

Usage:  .venv\\Scripts\\python.exe tools\\convert\\read_ocp.py <step file> <cacheDir> [--max-seconds N]

Output goes to <cacheDir>/raw/. Each unique part shape is tessellated once, single-threaded, and
cached on disk, so a run stopped by --max-seconds (exit code 3) continues where it left off.
--max-seconds limits the time spent meshing: the clock starts once the file has been opened, so
every run gets the whole allowance for new shapes however long the file takes to open.
Exit codes: 0 complete, 3 out of time (run again), 2 the file is missing or could not be read.

Units: OCCT converts every length to millimetres while reading (xstep.cascade.unit = MM), so
geometry and placements are already in mm. The source unit is reported from the unit names OCCT
finds in the file's representation contexts (STEPControl_Reader.FileUnits).

tree.json, beyond the obvious:
  nodes[].colour      linear RGB resolved for THIS occurrence: the colour on the occurrence itself,
                      else the part's own colour, else the colour of an enclosing sub-assembly, else null
  nodes[].empty       true on a group that stands for a product listed without any body or children
  protos[].colour     the part shape's own colour (the fallback used above)
  protos[].shapeHash  six hex digits from exact measurements (volume, area, box sides): names an
                      unnamed part, and does not change when the mesh settings do
  protos[].mesh       {"faces", "skippedFaces", "error"}: faces in the shape, faces that got no
                      triangles, and the error text when meshing stopped altogether
"""
import argparse
import hashlib
import json
import os
import sys
import time

from OCP.collections import Sequence_TCollection_AsciiString, Sequence_TDF_Label
from OCP.gp import gp_Trsf
from OCP.IFSelect import IFSelect_RetDone
from OCP.Interface import Interface_Static
from OCP.Quantity import Quantity_Color
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_AsciiString, TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_Tool
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_ColorTool, XCAFDoc_DocumentTool, XCAFDoc_ShapeTool

import ocp_mesh
import step_meta

CONVERTER = "read_ocp@2"
SETTINGS = {"linearDeflectionRule": ocp_mesh.DEFLECTION_RULE, "angularDeflection": ocp_mesh.ANGULAR_DEFLECTION}
HERE = os.path.dirname(os.path.abspath(__file__))
# Files whose code decides what a cached proto holds. A change to any of them empties the cache.
# step_meta.py is one of them: it holds the formula for the hash that names an unnamed part, and
# that hash is stored next to each cached mesh.
MESHING_CODE = ("ocp_mesh.py", "read_ocp.py", "step_meta.py")


class Unreadable(Exception):
    """The STEP file is missing or OCCT cannot make sense of it (exit code 2)."""


def say(text):
    print(f"read_ocp: {text}", flush=True)


def label_name(label):
    # FindAttribute crashes the interpreter in this binding when the label has no name attribute
    # at all (a file from another exporter can leave labels like that), so ask first.
    if label is None or not label.IsAttribute(TDataStd_Name.GetID_s()):
        return None
    attr = TDataStd_Name()
    label.FindAttribute(TDataStd_Name.GetID_s(), attr)
    return attr.Get().ToExtString()


def label_entry(label):
    text = TCollection_AsciiString()
    TDF_Tool.Entry_s(label, text)
    return text.ToCString()


def load_document(step_path):
    """Read the STEP file into an XCAF document. Returns (document, unit names found in the file)."""
    # Without this OCCT invents names ("SOLID", "=>[0:1:1:3]") for labels the file left unnamed.
    XCAFDoc_ShapeTool.SetAutoNaming_s(False)
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    reader.SetColorMode(True)
    if not Interface_Static.SetCVal_s("xstep.cascade.unit", "MM"):
        raise SystemExit("read_ocp: could not set OCCT's working unit to millimetres")
    if reader.ReadFile(step_path) != IFSelect_RetDone:
        raise Unreadable(f"this is not a STEP file OCCT can read: {step_path}")
    lengths, angles, solid_angles = (Sequence_TCollection_AsciiString() for _ in range(3))
    reader.ChangeReader().FileUnits(lengths, angles, solid_angles)
    unit_names = [lengths.Value(i).ToCString() for i in range(1, lengths.Length() + 1)]
    if not reader.Transfer(doc):
        raise Unreadable(f"OCCT read {step_path} but could not build an assembly from it")
    return doc, unit_names


class Tree:
    """Depth-first walk of the assembly: every occurrence becomes a node, every part shape a proto."""

    def __init__(self, doc, unnamed_ids):
        self.shape_tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
        self.colour_tool = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
        self.unnamed_ids = unnamed_ids
        self.nodes = []
        self.protos = {}  # label entry -> {"key", "label", "productName", "colour"}

    def walk(self):
        roots = Sequence_TDF_Label()
        self.shape_tool.GetFreeShapes(roots)
        for i in range(1, roots.Length() + 1):
            self.visit(roots.Value(i), None, -1, gp_Trsf(), None)

    def visit(self, label, occurrence, parent, trsf, inherited):
        """`label` defines the assembly or part; `occurrence` is its placement label (None for roots).

        `inherited` is the colour handed down by the nearest enclosing sub-assembly that has one.
        """
        product = step_meta.clean_product_name(label_name(label))
        instance = step_meta.clean_instance_name(label_name(occurrence), self.unnamed_ids)
        # "+ 0.0" turns the -0.0 a mirror leaves behind into plain 0.0.
        world = [round(trsf.Value(r, c), 9) + 0.0 for r in (1, 2, 3) for c in (1, 2, 3, 4)]
        node = {
            "idx": len(self.nodes), "parent": parent, "kind": "part", "productName": product,
            "instanceName": instance, "proto": None, "world": world, "mirrored": determinant(world) < 0,
            "colour": None,
        }
        self.nodes.append(node)
        own = self.label_colour(occurrence)
        if XCAFDoc_ShapeTool.IsAssembly_s(label):
            node["kind"] = "assembly"
            handed_down = own or self.label_colour(label) or inherited
            components = Sequence_TDF_Label()
            XCAFDoc_ShapeTool.GetComponents_s(label, components, False)
            for i in range(1, components.Length() + 1):
                component = components.Value(i)
                referred = TDF_Label()
                if not XCAFDoc_ShapeTool.GetReferredShape_s(component, referred):
                    continue
                child = gp_Trsf()
                child.Multiply(trsf)
                child.Multiply(XCAFDoc_ShapeTool.GetLocation_s(component).Transformation())
                self.visit(referred, component, node["idx"], child, handed_down)
            return
        if not ocp_mesh.has_geometry(XCAFDoc_ShapeTool.GetShape_s(label)):
            # A product the file lists with no body and no children: an empty group, not a part.
            node["kind"] = "assembly"
            node["empty"] = True
            return
        proto = self.proto_for(label, product)
        node["proto"] = proto["key"]
        # Per occurrence: two placements of one part can carry different colours.
        node["colour"] = own or proto["colour"] or inherited

    def proto_for(self, label, product):
        entry = label_entry(label)
        if entry not in self.protos:
            self.protos[entry] = {
                "key": f"p{len(self.protos):04d}", "label": label, "productName": product,
                "colour": self.shape_colour(label),
            }
        return self.protos[entry]

    def shape_colour(self, label):
        """Colour on the part itself, else the commonest colour of its solids/faces."""
        colour = self.label_colour(label)
        if colour:
            return colour
        subs = Sequence_TDF_Label()
        XCAFDoc_ShapeTool.GetSubShapes_s(label, subs)
        seen = {}
        for i in range(1, subs.Length() + 1):
            colour = self.label_colour(subs.Value(i))
            if colour:
                seen[tuple(colour)] = seen.get(tuple(colour), 0) + 1
        return list(max(seen, key=seen.get)) if seen else None

    def label_colour(self, label):
        """Colour stored on exactly this label (a part, a sub-shape or one occurrence), or None."""
        if label is None:
            return None
        colour = Quantity_Color()
        for kind in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen):
            # The label form is a static function in this binding; the member form looks a shape up
            # first and would hand an occurrence the colour of whatever label shares its shape.
            if XCAFDoc_ColorTool.GetColor_s(label, kind, colour):
                return [round(colour.Red(), 4), round(colour.Green(), 4), round(colour.Blue(), 4)]
        return None


def determinant(world):
    a, b, c, _, d, e, f, _, g, h, i, _ = world
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)


def code_stamp():
    """Short hash of the meshing code, so cached protos never outlive the code that made them."""
    digest = hashlib.sha256()
    for name in MESHING_CODE:
        with open(os.path.join(HERE, name), "rb") as fh:
            digest.update(fh.read().replace(b"\r\n", b"\n"))
    return digest.hexdigest()[:16]


def cache_stamp(sha):
    return {"converter": CONVERTER, "settings": SETTINGS, "sha256": sha, "code": code_stamp()}


def reset_cache_if_stale(raw_dir, stamp):
    """Proto files made by a different reader version, mesher code or settings must not be reused.

    Returns True when the cache was emptied.
    """
    stamp_path = os.path.join(raw_dir, "reader.json")
    proto_dir = os.path.join(raw_dir, "protos")
    os.makedirs(proto_dir, exist_ok=True)
    previous = None
    if os.path.isfile(stamp_path):
        try:
            with open(stamp_path, encoding="utf-8") as fh:
                previous = json.load(fh)
        except ValueError:
            previous = None
    if previous == stamp:
        return False
    # The old tree.json lists proto files that are about to go: never leave it behind them.
    for name in ("tree.json", "tree.json.tmp"):
        if os.path.isfile(os.path.join(raw_dir, name)):
            os.remove(os.path.join(raw_dir, name))
    for name in os.listdir(proto_dir):
        if name.endswith((".bin", ".json", ".tmp")):
            os.remove(os.path.join(proto_dir, name))
    with open(stamp_path, "w", encoding="utf-8") as fh:
        json.dump(stamp, fh)
    return True


def build_proto(shape, proto, path):
    """Measure and mesh one part shape, write its sidecar and .bin. Returns (sidecar, summary)."""
    what = f"{proto['key']} ({proto['productName'] or 'no name'})"
    try:
        signature = step_meta.shape_signature(*ocp_mesh.measure(shape))
    except Exception as exc:  # the id falls back to "nothing measured"; the part itself is unaffected
        say(f"warning: {what} could not be measured: {exc}")
        signature = step_meta.shape_signature(0.0, 0.0, [0.0, 0.0, 0.0])
    stats = {"faces": 0, "skippedFaces": 0}
    error = None
    try:
        pos, nrm, idx = ocp_mesh.tessellate(shape, stats)
    except Exception as exc:  # one broken face set must not sink the whole file
        error = str(exc) or type(exc).__name__
        say(f"warning: {what} could not be turned into triangles: {error}")
        pos, nrm, idx = ocp_mesh.empty_mesh()
    if stats["skippedFaces"] and error is None:
        say(f"warning: {what}: {stats['skippedFaces']} of {stats['faces']} faces got no triangles and are missing from the model")
    sidecar = {
        "signature": signature, "shapeHash": step_meta.shape_hash6(signature),
        "mesh": {"faces": stats["faces"], "skippedFaces": stats["skippedFaces"], "error": error},
    }
    ocp_mesh.write_sidecar(path, sidecar)
    ocp_mesh.write_bin(path, pos, nrm, idx)
    return sidecar, (len(pos), len(idx), ocp_mesh.bbox_of(pos))


def test_delay():
    """Seconds to wait after each new shape. ONLY for tools/convert/resume_check.mjs, which needs the
    meshing of a small file to last long enough to be stopped in the middle; it changes nothing
    in what is written. Unset (the normal case) it is 0."""
    try:
        return max(0.0, float(os.environ.get("ASSEMBLY_GUIDE_TEST_MESH_DELAY", "0")))
    except ValueError:
        return 0.0


def tessellate_protos(tree, raw_dir, deadline):
    """Fill protos/*.bin, reusing finished files. Returns (finished proto records, True if all done)."""
    done, made = [], 0
    paths = [os.path.join(raw_dir, "protos", f"{proto['key']}.bin") for proto in tree.protos.values()]
    reused = sum(1 for path in paths if ocp_mesh.read_bin_summary(path) is not None and ocp_mesh.read_sidecar(path) is not None)
    if 0 < reused < len(paths):
        say(f"{reused} of {len(paths)} part shapes were already made by an earlier run that stopped; carrying on with the rest")
    delay = test_delay()
    last_report = time.monotonic()
    for proto in tree.protos.values():
        rel = f"protos/{proto['key']}.bin"
        path = os.path.join(raw_dir, "protos", f"{proto['key']}.bin")
        summary = ocp_mesh.read_bin_summary(path)
        sidecar = ocp_mesh.read_sidecar(path) if summary is not None else None
        if summary is None or sidecar is None:
            # Always finish at least one new shape per run, so repeated runs are sure to get there.
            if deadline is not None and made > 0 and time.monotonic() > deadline:
                return done, False
            sidecar, summary = build_proto(XCAFDoc_ShapeTool.GetShape_s(proto["label"]), proto, path)
            made += 1
            if delay:
                time.sleep(delay)
        verts, tris, bbox = summary
        done.append({
            "key": proto["key"], "productName": proto["productName"], "colour": proto["colour"],
            "bbox": bbox, "tris": tris, "verts": verts, "file": rel,
            "shapeHash": sidecar["shapeHash"], "signature": sidecar.get("signature"), "mesh": sidecar["mesh"],
        })
        if time.monotonic() - last_report > 5:
            say(f"{len(done)}/{len(tree.protos)} part shapes ready")
            last_report = time.monotonic()
    return done, True


def run(args):
    started = time.monotonic()
    step_path = os.path.abspath(args.step_file)
    if not os.path.isfile(step_path):
        raise Unreadable(f"no such file: {step_path}")
    raw_dir = os.path.join(os.path.abspath(args.cache_dir), "raw")
    os.makedirs(raw_dir, exist_ok=True)

    sha = step_meta.sha256_of(step_path)
    reset_cache_if_stale(raw_dir, cache_stamp(sha))

    say(f"reading {os.path.basename(step_path)}")
    doc, unit_names = load_document(step_path)
    units, unit_note = step_meta.source_units(unit_names)
    if unit_note:
        say(f"note: {unit_note}")

    tree = Tree(doc, step_meta.unnamed_instance_ids(step_path))
    tree.walk()
    parts = sum(1 for n in tree.nodes if n["kind"] == "part")
    say(f"{len(tree.nodes)} occurrences ({parts} parts), {len(tree.protos)} unique part shapes, source units {units}")
    # The time limit covers meshing only. Opening a big file can take longer than the whole
    # allowance, and a limit that counted it would re-open the file for one new shape per run.
    parsed = time.monotonic()
    deadline = parsed + args.max_seconds if args.max_seconds is not None else None

    protos, complete = tessellate_protos(tree, raw_dir, deadline)
    result = {
        "source": {
            "file": os.path.basename(step_path), "sha256": sha, "schema": step_meta.schema_of(step_path),
            "sourceUnits": units, "converter": CONVERTER,
        },
        "settings": SETTINGS,
        "protos": protos,
        "nodes": tree.nodes,
        "complete": complete,
        # Extra to the contract: lets the caller say how far an unfinished run got.
        "progress": {"protosDone": len(protos), "protosTotal": len(tree.protos)},
    }
    tree_path = os.path.join(raw_dir, "tree.json")
    with open(tree_path + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False)
    os.replace(tree_path + ".tmp", tree_path)

    elapsed = time.monotonic() - started
    say(f"time: opening the file {parsed - started:.1f}s, meshing part shapes {time.monotonic() - parsed:.1f}s")
    if not complete:
        # --max-seconds limits the meshing only, so the two times are said apart: "out of time after
        # 1.0s" under --max-seconds 0.1 read as a mistake.
        say(f"the time for meshing ran out ({time.monotonic() - parsed:.1f}s of meshing, after {parsed - started:.1f}s to open the file): {len(protos)}/{len(tree.protos)} part shapes ready; run again to continue")
        return 3
    say(f"complete in {elapsed:.1f}s: {sum(p['tris'] for p in protos)} triangles in {len(protos)} part shapes")
    return 0


def main(argv=None):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Read a STEP assembly into the raw converter cache.")
    parser.add_argument("step_file")
    parser.add_argument("cache_dir")
    parser.add_argument("--max-seconds", type=float, default=None)
    args = parser.parse_args(argv)
    try:
        return run(args)
    except Unreadable as problem:
        say(str(problem))
        return 2


if __name__ == "__main__":
    sys.exit(main())
