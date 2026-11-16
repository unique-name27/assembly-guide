"""M0 gate: can raw OCP write a named STEP assembly and read it back intact?

Writes a 5-part assembly (names, colour, one part repeated x4, one mirrored
occurrence, one pre-mirrored geometry), reads it back through the STEP reader,
tessellates it, and prints a PASS/FAIL report. Nothing here is product code.

Run:  .venv\\Scripts\\python.exe tools\\spike\\spike_roundtrip.py
"""
import json
import re
import sys
from pathlib import Path

from OCP.BRep import BRep_Tool
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt, gp_Trsf, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.Quantity import Quantity_Color, Quantity_TOC_RGB
from OCP.STEPCAFControl import STEPCAFControl_Reader, STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs
from OCP.TCollection import TCollection_AsciiString, TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_Tool
from OCP.collections import Sequence_TDF_Label as TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_DocumentTool, XCAFDoc_ShapeTool

OUT = Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)
STEP_PATH = OUT / "spike.step"


def new_doc():
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    return doc


def set_name(label, text):
    TDataStd_Name.Set_s(label, TCollection_ExtendedString(text))


def get_name(label):
    attr = TDataStd_Name()
    if label.FindAttribute(TDataStd_Name.GetID_s(), attr):
        return attr.Get().ToExtString()
    return None


def entry(label):
    s = TCollection_AsciiString()
    TDF_Tool.Entry_s(label, s)
    return s.ToCString()


def move(x, y, z):
    t = gp_Trsf()
    t.SetTranslation(gp_Vec(x, y, z))
    return TopLoc_Location(t)


def rgb(r, g, b):
    return Quantity_Color(r, g, b, Quantity_TOC_RGB)


# ---------------------------------------------------------------- write
def write_step():
    doc = new_doc()
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    ct = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())

    root = st.NewShape()
    set_name(root, "SPIKE-ASSY")
    sub = st.NewShape()
    set_name(sub, "TRAY-SUBASSY")

    def proto(shape, name, colour=None):
        lab = st.AddShape(shape, False)
        set_name(lab, name)
        if colour:
            ct.SetColor(lab, colour, XCAFDoc_ColorGen)
        return lab

    def place(parent, lab, loc, inst_name):
        comp = st.AddComponent(parent, lab, loc)
        set_name(comp, inst_name)
        return comp

    base = proto(BRepPrimAPI_MakeBox(200.0, 120.0, 4.0).Shape(), "BASE-PLATE", rgb(0.55, 0.57, 0.6))
    # Asymmetric L-bracket: lets us see whether a mirror survives.
    leg = BRepPrimAPI_MakeBox(30.0, 6.0, 20.0).Shape()
    brk = proto(leg, "BRACKET-L", rgb(0.9, 0.5, 0.1))
    screw = proto(BRepPrimAPI_MakeCylinder(2.0, 8.0).Shape(), "SCREW-M3", rgb(0.8, 0.8, 0.82))
    card = proto(BRepPrimAPI_MakeBox(100.0, 4.0, 40.0).Shape(), "CARD")  # no colour on purpose

    mirror = gp_Trsf()
    mirror.SetMirror(gp_Ax2(gp_Pnt(100, 0, 0), gp_Dir(1, 0, 0)))  # mirror across plane x=100
    premirrored = BRepBuilderAPI_Transform(leg, mirror, True).Shape()
    brk_r = proto(premirrored, "BRACKET-R", rgb(0.9, 0.5, 0.1))

    place(root, base, move(0, 0, 0), "base")
    place(root, sub, move(0, 0, 4), "tray")
    place(sub, card, move(50, 60, 0), "card")
    place(sub, brk, move(10, 10, 0), "bracket-left")
    place(sub, brk_r, move(0, 10, 0), "bracket-right-geometry")
    mirror_ok = True
    try:
        place(sub, brk, TopLoc_Location(mirror), "bracket-mirrored-placement")
    except Exception as exc:  # OCCT may forbid mirrored locations outright
        mirror_ok = False
        print(f"  note: mirrored placement rejected at authoring time: {exc}")
    for i in range(4):
        place(root, screw, move(10 + i * 60, 5, 4), f"screw-{i}")

    st.UpdateAssemblies()

    writer = STEPCAFControl_Writer()
    writer.SetNameMode(True)
    writer.SetColorMode(True)
    if not writer.Transfer(doc, STEPControl_AsIs):
        raise SystemExit("FAIL: STEP transfer")
    if writer.Write(str(STEP_PATH)) != IFSelect_RetDone:
        raise SystemExit("FAIL: STEP write")
    return mirror_ok


# ---------------------------------------------------------------- read
def read_step():
    doc = new_doc()
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    reader.SetColorMode(True)
    if reader.ReadFile(str(STEP_PATH)) != IFSelect_RetDone:
        raise SystemExit("FAIL: STEP read")
    if not reader.Transfer(doc):
        raise SystemExit("FAIL: STEP transfer on read")
    return doc


def tri_count(shape):
    BRepMesh_IncrementalMesh(shape, 0.5, False, 0.5, False)
    tris = 0
    exp = TopExp_Explorer(shape, TopAbs_FACE)
    while exp.More():
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(TopoDS.Face(exp.Current()), loc)
        if tri is not None:
            tris += tri.NbTriangles()
        exp.Next()
    return tris


def walk(doc):
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    ct = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    free = TDF_LabelSequence()
    st.GetFreeShapes(free)
    occurrences = []

    def colour_of(label):
        c = Quantity_Color()
        shape = XCAFDoc_ShapeTool.GetShape_s(label)
        for kind in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen):
            # This binding only exposes the shape-keyed lookup.
            if ct.GetColor(shape, kind, c):
                return [round(c.Red(), 3), round(c.Green(), 3), round(c.Blue(), 3)]
        return None

    def visit(label, path, trsf):
        if XCAFDoc_ShapeTool.IsAssembly_s(label):
            comps = TDF_LabelSequence()
            XCAFDoc_ShapeTool.GetComponents_s(label, comps, False)
            for i in range(1, comps.Length() + 1):
                comp = comps.Value(i)
                ref = TDF_Label()
                if not XCAFDoc_ShapeTool.GetReferredShape_s(comp, ref):
                    continue
                loc = XCAFDoc_ShapeTool.GetLocation_s(comp).Transformation()
                child = gp_Trsf()
                child.Multiply(trsf)
                child.Multiply(loc)
                seg = get_name(comp) or get_name(ref) or "?"
                visit_leaf_or_asm(comp, ref, path + [seg], child)
        else:
            record(None, label, path, trsf)

    def visit_leaf_or_asm(comp, ref, path, trsf):
        if XCAFDoc_ShapeTool.IsAssembly_s(ref):
            visit(ref, path, trsf)
        else:
            record(comp, ref, path, trsf)

    def record(comp, ref, path, trsf):
        det = (
            trsf.Value(1, 1) * (trsf.Value(2, 2) * trsf.Value(3, 3) - trsf.Value(2, 3) * trsf.Value(3, 2))
            - trsf.Value(1, 2) * (trsf.Value(2, 1) * trsf.Value(3, 3) - trsf.Value(2, 3) * trsf.Value(3, 1))
            + trsf.Value(1, 3) * (trsf.Value(2, 1) * trsf.Value(3, 2) - trsf.Value(2, 2) * trsf.Value(3, 1))
        )
        shape = XCAFDoc_ShapeTool.GetShape_s(ref)
        occurrences.append(
            {
                "path": "/".join(path),
                "instance_name": get_name(comp) if comp is not None else None,
                "product_name": get_name(ref),
                "proto": entry(ref),
                "colour": colour_of(ref) or (colour_of(comp) if comp is not None else None),
                "mirrored": det < 0,
                "translation": [round(trsf.Value(r, 4), 3) for r in (1, 2, 3)],
                "tris": tri_count(shape),
            }
        )

    for i in range(1, free.Length() + 1):
        top = free.Value(i)
        visit(top, [get_name(top) or "?"], gp_Trsf())
    return occurrences


# ---------------------------------------------------------------- report
def main():
    mirror_authored = write_step()
    text = STEP_PATH.read_text(errors="replace")
    products = re.findall(r"PRODUCT\('([^']*)'", text)
    nauo = re.findall(r"NEXT_ASSEMBLY_USAGE_OCCURRENCE\('([^']*)','([^']*)'", text)
    schema = re.search(r"FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'", text)
    unit_mm = bool(re.search(r"SI_UNIT\(\.MILLI\.,\.METRE\.\)", text))

    occ = walk(read_step())
    names = [o["product_name"] for o in occ]
    screws = [o for o in occ if o["product_name"] == "SCREW-M3"]
    checks = {
        "step file written": STEP_PATH.stat().st_size > 0,
        "schema detected": bool(schema),
        "units are millimetres": unit_mm,
        "product names in STEP text": {"BASE-PLATE", "BRACKET-L", "SCREW-M3", "CARD"} <= set(products),
        "instance names in STEP text": any("screw-0" in a or "screw-0" in b for a, b in nauo),
        "product names survive read": {"BASE-PLATE", "BRACKET-L", "SCREW-M3", "CARD"} <= set(names),
        "instance names survive read": any(o["instance_name"] == "screw-2" for o in occ),
        "nested sub-assembly path": any(o["path"].count("/") >= 2 for o in occ),
        "x4 repeat shares one prototype": len(screws) == 4 and len({o["proto"] for o in screws}) == 1,
        "x4 repeat keeps distinct placements": len({tuple(o["translation"]) for o in screws}) == 4,
        "colour survives read": any(o["product_name"] == "BASE-PLATE" and o["colour"] for o in occ),
        "uncoloured part reads as no colour": any(o["product_name"] == "CARD" and o["colour"] is None for o in occ),
        "tessellation yields triangles": all(o["tris"] > 0 for o in occ),
    }
    info = {
        "schema": schema.group(1) if schema else None,
        "occurrences": len(occ),
        "mirrored placement accepted when authoring": mirror_authored,
        "mirrored placements seen after read": sum(1 for o in occ if o["mirrored"]),
        "pre-mirrored geometry part present": any(o["product_name"] == "BRACKET-R" for o in occ),
        "step bytes": STEP_PATH.stat().st_size,
    }
    (OUT / "spike_report.json").write_text(json.dumps({"checks": checks, "info": info, "occurrences": occ}, indent=2))

    print("\nOccurrences read back:")
    for o in occ:
        print(f"  {o['path']:<46} proto={o['proto']:<8} mirrored={o['mirrored']!s:<5} colour={o['colour']} tris={o['tris']}")
    print("\nChecks:")
    for k, v in checks.items():
        print(f"  {'PASS' if v else 'FAIL'}  {k}")
    print("\nInfo:")
    for k, v in info.items():
        print(f"  {k}: {v}")
    ok = all(checks.values())
    print(f"\nRESULT: {'PASS' if ok else 'FAIL'}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
