"""Reads a STEP assembly back through XCAF and lists every placed part (leaf occurrence).

Shared by check_standin.py and clash_standin.py. Same walk as tools/spike/spike_roundtrip.py,
minus tessellation, plus a safe name lookup.
"""
from dataclasses import dataclass

from OCP.gp import gp_Trsf
from OCP.IFSelect import IFSelect_RetDone
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_AsciiString, TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_Tool
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_ColorTool, XCAFDoc_DocumentTool, XCAFDoc_ShapeTool
from OCP.collections import Sequence_TDF_Label

import shapes as S


@dataclass
class Occurrence:
    path: str
    product: str | None  # product name as XCAF reports it ("" when the STEP has PRODUCT(''))
    instance: str | None  # occurrence name as XCAF reports it (the NAUO id when the STEP has none)
    proto: str  # label entry of the shared prototype, e.g. "0:1:1:7"
    shape: object  # prototype shape, in its own frame
    trsf: gp_Trsf  # world placement
    colour: str | None  # the part's own colour, "#rrggbb" or None
    instance_colour: str | None = None  # colour painted on this one placement, or None
    tilted_parent: bool = False  # True when an enclosing sub-assembly is placed at a non-90-degree angle

    @property
    def mirrored(self):
        return self.trsf.IsNegative()

    def world_bounds(self):
        return S.world_bounds(self.shape, self.trsf)

    def placed_bounds(self):
        """True extent of the placed part (see shapes.placed_bounds)."""
        return S.placed_bounds(self.shape, self.trsf)


def _name(label):
    # FindAttribute crashes the interpreter in this binding when the attribute is absent.
    if not label.IsAttribute(TDataStd_Name.GetID_s()):
        return None
    attr = TDataStd_Name()
    label.FindAttribute(TDataStd_Name.GetID_s(), attr)
    return attr.Get().ToExtString()


def _entry(label):
    text = TCollection_AsciiString()
    TDF_Tool.Entry_s(label, text)
    return text.ToCString()


def read_occurrences(step_path):
    """Return (document, occurrences). Keep the document alive as long as the shapes are used."""
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    reader.SetColorMode(True)
    if reader.ReadFile(str(step_path)) != IFSelect_RetDone:
        raise SystemExit(f"FAIL: cannot read {step_path}")
    if not reader.Transfer(doc):
        raise SystemExit("FAIL: STEP transfer on read")
    shape_tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colour_tool = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    out = []

    def hex_of(found):
        r, g, b = found.Values(Quantity_TOC_sRGB)
        return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))

    def colour_of(label):
        found = Quantity_Color()
        shape = XCAFDoc_ShapeTool.GetShape_s(label)
        for kind in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen):
            if colour_tool.GetColor(shape, kind, found):
                return hex_of(found)
        return None

    def own_colour(label):
        """Colour stored on exactly this label (used for one placement of a part)."""
        found = Quantity_Color()
        for kind in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen):
            if XCAFDoc_ColorTool.GetColor_s(label, kind, found):
                return hex_of(found)
        return None

    def is_tilted(local):
        """True for a rotation that is not a multiple of 90 degrees about a main axis."""
        return any(1e-6 < abs(local.Value(r, c)) < 1 - 1e-6 for r in (1, 2, 3) for c in (1, 2, 3))

    def visit(assembly, path, trsf, tilted):
        comps = Sequence_TDF_Label()
        XCAFDoc_ShapeTool.GetComponents_s(assembly, comps, False)
        for i in range(1, comps.Length() + 1):
            comp = comps.Value(i)
            ref = TDF_Label()
            if not XCAFDoc_ShapeTool.GetReferredShape_s(comp, ref):
                continue
            local = XCAFDoc_ShapeTool.GetLocation_s(comp).Transformation()
            world = trsf.Multiplied(local)
            here = path + [_name(comp) or _name(ref) or "?"]
            if XCAFDoc_ShapeTool.IsAssembly_s(ref):
                visit(ref, here, world, tilted or is_tilted(local))
            else:
                out.append(Occurrence("/".join(here), _name(ref), _name(comp), _entry(ref), XCAFDoc_ShapeTool.GetShape_s(ref), world, colour_of(ref), own_colour(comp), tilted))

    free = Sequence_TDF_Label()
    shape_tool.GetFreeShapes(free)
    for i in range(1, free.Length() + 1):
        top = free.Value(i)
        visit(top, [_name(top) or "?"], gp_Trsf(), False)
    return doc, out
