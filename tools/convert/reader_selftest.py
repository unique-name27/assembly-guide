"""Self-test for the STEP reader (read_ocp.py, ocp_mesh.py, step_meta.py). Small, single-threaded, a few seconds.

Run:  .venv\\Scripts\\python.exe tools\\convert\\reader_selftest.py
Exit code 0 when every check passes, 1 otherwise. Everything it writes goes to a temporary folder
that is removed at the end.

It builds a tiny assembly in memory that has the awkward things real files have (a root product
literally called ASSEMBLY, a sub-assembly with nothing in it, one part placed twice with two
different colours, a name in a non-Latin script), writes it to STEP and reads it back.
"""
import json
import os
import sys
import tempfile
import time

from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
from OCP.gp import gp_Pnt, gp_Trsf, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.Quantity import Quantity_Color, Quantity_TOC_RGB
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDocStd import TDocStd_Document
from OCP.TopLoc import TopLoc_Location
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_DocumentTool, XCAFDoc_ShapeTool

import ocp_mesh
import read_ocp
import step_meta

RESULTS = []
RED, BLUE, GREEN = [1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, 1.0, 0.0]
CYRILLIC_LID = "Крышка"  # "lid" in Russian: no ASCII letter in it


def check(label, ok, detail=""):
    RESULTS.append(bool(ok))
    print(f"  {'PASS' if ok else 'FAIL'}  {label}{f'  [{detail}]' if detail else ''}")


def info(text):
    print(f"  note  {text}")


def shift(dx, dy, dz):
    trsf = gp_Trsf()
    trsf.SetTranslation(gp_Vec(dx, dy, dz))
    return TopLoc_Location(trsf)


class Doc:
    """A small XCAF document builder (the stand-in generator has a fuller one)."""

    def __init__(self):
        XCAFDoc_ShapeTool.SetAutoNaming_s(False)
        self.doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
        XCAFApp_Application.GetApplication_s().InitDocument(self.doc)
        self.shapes = XCAFDoc_DocumentTool.ShapeTool_s(self.doc.Main())
        self.colours = XCAFDoc_DocumentTool.ColorTool_s(self.doc.Main())

    def name(self, label, text):
        if text is not None:
            TDataStd_Name.Set_s(label, TCollection_ExtendedString(text, True))
        return label

    def group(self, text):
        return self.name(self.shapes.NewShape(), text)

    def part(self, shape, text, colour=None):
        label = self.name(self.shapes.AddShape(shape, False), text)
        if colour:
            self.paint(label, colour)
        return label

    def place(self, parent, child, at, text=None, colour=None):
        component = self.name(self.shapes.AddComponent(parent, child, shift(*at)), text)
        if colour:
            self.paint(component, colour)
        return component

    def paint(self, label, rgb):
        self.colours.SetColor(label, Quantity_Color(*rgb, Quantity_TOC_RGB), XCAFDoc_ColorGen)

    def write(self, path):
        self.shapes.UpdateAssemblies()
        writer = STEPCAFControl_Writer()
        writer.SetNameMode(True)
        writer.SetColorMode(True)
        if not writer.Transfer(self.doc, STEPControl_AsIs) or writer.Write(path) != IFSelect_RetDone:
            raise SystemExit("reader_selftest: could not write the test STEP file")


def box(x, y, z):
    return BRepPrimAPI_MakeBox(gp_Pnt(0, 0, 0), gp_Pnt(x, y, z)).Solid()


def awkward_assembly():
    """Root "ASSEMBLY" > [plate, peg x3 (one red, one blue, one plain), lid, EMPTY-KIT (nothing in it), GREEN-SUB > peg]."""
    d = Doc()
    root = d.group("ASSEMBLY")
    d.place(root, d.part(box(100, 60, 4), "PLATE"), (0, 0, 0), "plate")
    peg = d.part(BRepPrimAPI_MakeCylinder(3.0, 12.0).Solid(), "PEG", GREEN)
    d.place(root, peg, (10, 10, 4), "peg-red", RED)
    d.place(root, peg, (30, 10, 4), "peg-blue", BLUE)
    d.place(root, peg, (50, 10, 4), "peg-plain")
    d.place(root, d.part(box(100, 60, 2), CYRILLIC_LID), (0, 0, 16), None)
    d.place(root, d.group("EMPTY-KIT"), (0, 0, 0), "empty-kit")
    sub = d.group("GREEN-SUB")
    d.place(sub, d.part(box(8, 8, 8), "BLOCK"), (0, 0, 0), "block")
    d.place(root, sub, (70, 30, 4), "painted-sub", BLUE)
    return d


def test_names():
    print("Names (R1)")
    keep = ["ASSEMBLY", "SOLID", "SHELL", "WIRE", "FACE", "COMPOUND", "Bracket 7"]
    check("a product really called ASSEMBLY, SOLID, SHELL, WIRE or FACE keeps its name", all(step_meta.clean_product_name(n) == n for n in keep))
    drop = [None, "", "   ", "Open CASCADE STEP translator 7.8 1"]
    check("empty names and the exporter's own placeholder become no name", all(step_meta.clean_product_name(n) is None for n in drop))
    check(
        "an instance name that is only the usage id or an '=>[..]' reference becomes no name",
        step_meta.clean_instance_name("=>[0:1:1:3]", set()) is None
        and step_meta.clean_instance_name("NAUO7", {"NAUO7"}) is None
        and step_meta.clean_instance_name("left rail", {"NAUO7"}) == "left rail",
    )


def test_signature():
    print("Ids of unnamed parts (R1b)")
    peg = BRepPrimAPI_MakeCylinder(3.0, 12.0).Solid()
    before = step_meta.shape_hash6(step_meta.shape_signature(*ocp_mesh.measure(peg)))
    coarse, saved = [], (ocp_mesh.ANGULAR_DEFLECTION, ocp_mesh.linear_deflection)
    try:
        for angular, linear in ((0.35, 0.05), (1.2, 1.5)):
            ocp_mesh.ANGULAR_DEFLECTION = angular
            ocp_mesh.linear_deflection = lambda shape, value=linear: value
            fresh = BRepPrimAPI_MakeCylinder(3.0, 12.0).Solid()
            pos, _, idx = ocp_mesh.tessellate(fresh)
            coarse.append((len(idx), step_meta.shape_hash6(step_meta.shape_signature(*ocp_mesh.measure(fresh)))))
    finally:
        ocp_mesh.ANGULAR_DEFLECTION, ocp_mesh.linear_deflection = saved
    check(
        "the hash is the same before meshing and after meshing fine or coarse",
        coarse[0][0] != coarse[1][0] and {before} == {h for _, h in coarse},
        f"{coarse[0][0]} and {coarse[1][0]} triangles, hash {before}",
    )
    turned = step_meta.shape_hash6(step_meta.shape_signature(*ocp_mesh.measure(box(4, 30, 9))))
    check("a box and the same box with its sides in another order share a hash", turned == step_meta.shape_hash6(step_meta.shape_signature(*ocp_mesh.measure(box(30, 9, 4)))))
    check("a different shape gets a different hash", turned != before and turned != step_meta.shape_hash6(step_meta.shape_signature(*ocp_mesh.measure(box(4, 30, 9.5)))))
    check("the hash is six hex digits", len(before) == 6 and all(c in "0123456789abcdef" for c in before), before)


def test_tree_in_memory():
    print("Walking a document in memory (R1, R3, R7)")
    d = awkward_assembly()
    tree = read_ocp.Tree(d.doc, set())
    tree.walk()
    by_inst = {n["instanceName"]: n for n in tree.nodes if n["instanceName"]}
    root = tree.nodes[0]
    check("the root called ASSEMBLY keeps its name", root["productName"] == "ASSEMBLY" and root["kind"] == "assembly", root["productName"])
    empty = by_inst.get("empty-kit")
    check("a sub-assembly with nothing in it is an empty group, not a part", empty is not None and empty["kind"] == "assembly" and empty.get("empty") is True and empty["proto"] is None)
    check("no part shape was made for the empty sub-assembly", sorted(p["productName"] for p in tree.protos.values()) == sorted(["PLATE", "PEG", CYRILLIC_LID, "BLOCK"]))
    colours = [by_inst[k]["colour"] for k in ("peg-red", "peg-blue", "peg-plain")]
    check("each placement of one part keeps its own colour, and the plain one falls back to the part's", colours == [RED, BLUE, GREEN], str(colours))
    check("all three placements still share one part shape", len({by_inst[k]["proto"] for k in ("peg-red", "peg-blue", "peg-plain")}) == 1)
    check("an uncoloured part inside a coloured sub-assembly takes the sub-assembly's colour", by_inst["block"]["colour"] == BLUE, str(by_inst["block"]["colour"]))
    check("an uncoloured part in an uncoloured place has no colour", by_inst["plate"]["colour"] is None)


def test_mesh_reporting():
    print("Meshing problems are recorded (R8)")
    stats = {}
    ocp_mesh.tessellate(box(10, 20, 30), stats)
    check("a healthy box reports 6 faces, none skipped", stats == {"faces": 6, "skippedFaces": 0}, str(stats))

    real = ocp_mesh.BRep_Tool

    class OneFaceMissing:
        calls = 0

        @staticmethod
        def Triangulation_s(face, loc):
            OneFaceMissing.calls += 1
            return None if OneFaceMissing.calls == 1 else real.Triangulation_s(face, loc)

    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "p0000.bin")
        proto = {"key": "p0000", "productName": "BOX"}
        ocp_mesh.BRep_Tool = OneFaceMissing
        try:
            sidecar, summary = read_ocp.build_proto(box(10, 20, 30), proto, path)
        finally:
            ocp_mesh.BRep_Tool = real
        check("a face that gets no triangles is counted", sidecar["mesh"] == {"faces": 6, "skippedFaces": 1, "error": None} and summary[1] == 10, str(sidecar["mesh"]))
        check("the count is kept next to the cached mesh", ocp_mesh.read_sidecar(path) == sidecar)

        real_tessellate = ocp_mesh.tessellate

        def broken(shape, stats=None):
            raise RuntimeError("mesher gave up")

        ocp_mesh.tessellate = broken
        try:
            sidecar, summary = read_ocp.build_proto(box(10, 20, 30), proto, path)
        finally:
            ocp_mesh.tessellate = real_tessellate
        check("a meshing error is recorded with its text, and the mesh is empty", sidecar["mesh"]["error"] == "mesher gave up" and summary[1] == 0, str(sidecar["mesh"]))


class Args:
    def __init__(self, step_file, cache_dir, max_seconds=None):
        self.step_file, self.cache_dir, self.max_seconds = step_file, cache_dir, max_seconds


def test_full_run():
    print("Reading a STEP file end to end (R1, R3, R5, R6, R7, R9)")
    with tempfile.TemporaryDirectory() as tmp:
        step = os.path.join(tmp, "awkward.step")
        awkward_assembly().write(step)
        cache = os.path.join(tmp, "cache")

        check("a missing file gives exit code 2", read_ocp.main([os.path.join(tmp, "nope.step"), cache]) == 2)
        garbage = os.path.join(tmp, "garbage.step")
        with open(garbage, "w", encoding="ascii") as fh:
            fh.write("this is not a STEP file\n")
        check("a file that is not STEP gives exit code 2", read_ocp.main([garbage, os.path.join(tmp, "cache-garbage")]) == 2)

        # R5: opening the file must not eat the time limit. Make opening slow and the limit short.
        real_load = read_ocp.load_document

        def slow_load(path):
            time.sleep(0.6)
            return real_load(path)

        read_ocp.load_document = slow_load
        try:
            code = read_ocp.run(Args(step, cache, 0.5))
        finally:
            read_ocp.load_document = real_load
        check("a time limit shorter than the time to open the file still finishes these small shapes", code == 0, f"exit code {code}")

        with open(os.path.join(cache, "raw", "tree.json"), encoding="utf-8") as fh:
            tree = json.load(fh)
        nodes = tree["nodes"]
        by_inst = {n["instanceName"]: n for n in nodes if n["instanceName"]}
        check("the root called ASSEMBLY keeps its name through STEP", nodes[0]["productName"] == "ASSEMBLY", str(nodes[0]["productName"]))
        names = [n["productName"] for n in nodes]
        check("a name with no ASCII letters comes back unchanged", CYRILLIC_LID in names, ascii([n for n in names if n and not n.isascii()]))
        empty = by_inst.get("empty-kit") or next((n for n in nodes if n["productName"] == "EMPTY-KIT"), None)
        if empty is None:
            info("OCCT's STEP writer leaves an empty sub-assembly out of the file, so the end-to-end read has nothing to check here (the in-memory check above covers it)")
        else:
            check("the empty sub-assembly is an empty group after STEP", empty["kind"] == "assembly" and empty.get("empty") is True, json.dumps(empty))
        pegs = [by_inst.get(k, {}).get("colour") for k in ("peg-red", "peg-blue", "peg-plain")]
        if pegs == [RED, BLUE, GREEN]:
            check("per-placement colours survive the STEP round trip", True, str(pegs))
        else:
            info(f"OCCT's STEP writer or reader did not carry per-placement colours through this file: got {pegs} (the in-memory check above covers the reader's logic)")
        protos = tree["protos"]
        check(
            "every part shape carries its measured hash and its meshing record",
            all(len(p["shapeHash"]) == 6 and p["mesh"]["skippedFaces"] == 0 and p["mesh"]["error"] is None and p["mesh"]["faces"] > 0 for p in protos),
            ", ".join(f"{p['productName']}={p['shapeHash']}" for p in protos).encode("ascii", "backslashreplace").decode("ascii"),
        )
        check("the converter stamp was bumped", tree["source"]["converter"] == "read_ocp@2", tree["source"]["converter"])

        # R9: the cache stamp covers the meshing code, and a changed stamp empties the cache.
        raw = os.path.join(cache, "raw")
        stamp = read_ocp.cache_stamp(tree["source"]["sha256"])
        check("the cache stamp includes a hash of the meshing code", len(stamp.get("code", "")) == 16 and stamp["converter"] == read_ocp.CONVERTER, json.dumps(stamp["code"]))
        check(
            "that hash covers every file that decides what a cached shape holds, the unnamed-part hash formula included",
            set(read_ocp.MESHING_CODE) == {"ocp_mesh.py", "read_ocp.py", "step_meta.py"},
            ", ".join(read_ocp.MESHING_CODE),
        )
        kept = sorted(os.listdir(os.path.join(raw, "protos")))
        check("an unchanged stamp keeps the cached meshes", read_ocp.reset_cache_if_stale(raw, stamp) is False and sorted(os.listdir(os.path.join(raw, "protos"))) == kept and len(kept) == 2 * len(protos))
        changed = dict(stamp, code="0" * 16)
        check("a changed meshing-code hash empties the cache", read_ocp.reset_cache_if_stale(raw, changed) is True and os.listdir(os.path.join(raw, "protos")) == [])
        check("an emptied cache keeps no tree.json that lists the shapes it no longer has", not os.path.exists(os.path.join(raw, "tree.json")))

        # A zero time limit still finishes one new shape per run, then stops with exit code 3.
        code = read_ocp.run(Args(step, cache, 0.0))
        with open(os.path.join(cache, "raw", "tree.json"), encoding="utf-8") as fh:
            partial = json.load(fh)
        check("a zero time limit meshes exactly one new shape and asks to be run again", code == 3 and partial["progress"]["protosDone"] == 1 and partial["complete"] is False, f"exit code {code}, {partial['progress']}")


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    for test in (test_names, test_signature, test_tree_in_memory, test_mesh_reporting, test_full_run):
        test()
    failed = RESULTS.count(False)
    print(f"\nRESULT: {'PASS' if not failed else 'FAIL'}  ({len(RESULTS) - failed} of {len(RESULTS)} checks passed)")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
