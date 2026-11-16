"""Builds an XCAF assembly document and remembers what went into it.

The same tree is kept twice: as XCAF labels (what gets written to STEP) and as plain Python
nodes (what authored.json is computed from), so the ground truth never depends on a STEP
round trip.
"""
import re
from dataclasses import dataclass, field

from OCP.gp import gp_Trsf
from OCP.IFSelect import IFSelect_RetDone
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDocStd import TDocStd_Document
from OCP.TopLoc import TopLoc_Location
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_DocumentTool, XCAFDoc_ShapeTool

import shapes as S

# What the STEP writer puts in PRODUCT(...) for a label that has no name.
_AUTO_PRODUCT = re.compile(r"PRODUCT\('Open CASCADE STEP translator [^']*',\s*'Open CASCADE STEP translator [^']*'")


@dataclass
class Node:
    """A product: either a part (has a shape) or a sub-assembly (has children)."""

    label: object
    name: str | None
    shape: object = None
    colour: str | None = None  # "#rrggbb", or None when the part carries no colour
    children: list = field(default_factory=list)  # (Node, gp_Trsf, instance name or None, instance colour or None)

    @property
    def is_part(self):
        return self.shape is not None


@dataclass
class Leaf:
    """One placed part, with its full path and world transform."""

    node: Node
    instance: str | None
    path: list
    trsf: gp_Trsf
    instance_colour: str | None = None  # colour given to this one placement, overriding the part's

    @property
    def mirrored(self):
        return self.trsf.IsNegative()

    @property
    def colour(self):
        """The colour this placement shows: its own if it has one, else the part's."""
        return self.instance_colour or self.node.colour

    def world_bounds(self):
        """True extent of the placed part, measured by OCCT on the exact solid."""
        return S.placed_bounds(self.node.shape, self.trsf)


class Assembly:
    def __init__(self, root_name):
        # Auto-naming would invent names ("SOLID", "=>[0:1:1:2]") for everything left unnamed on purpose.
        XCAFDoc_ShapeTool.SetAutoNaming_s(False)
        self.doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
        XCAFApp_Application.GetApplication_s().InitDocument(self.doc)
        self.shapes = XCAFDoc_DocumentTool.ShapeTool_s(self.doc.Main())
        self.colours = XCAFDoc_DocumentTool.ColorTool_s(self.doc.Main())
        self.parts = []
        self.root = self.group(root_name)

    def group(self, name):
        label = self.shapes.NewShape()
        TDataStd_Name.Set_s(label, TCollection_ExtendedString(name))
        return Node(label, name)

    def part(self, shape, name, colour=None):
        """Register a part prototype. `name=None` leaves the product genuinely unnamed."""
        if not S.is_valid(shape):
            raise ValueError(f"invalid solid for {name!r}")
        label = self.shapes.AddShape(shape, False)
        if name is not None:
            TDataStd_Name.Set_s(label, TCollection_ExtendedString(name))
        if colour is not None:
            self._paint(label, colour)
        node = Node(label, name, shape, colour)
        self.parts.append(node)
        return node

    def _paint(self, label, colour):
        r, g, b = (int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5))
        self.colours.SetColor(label, Quantity_Color(r, g, b, Quantity_TOC_sRGB), XCAFDoc_ColorGen)

    def place(self, parent, child, at=(0.0, 0.0, 0.0), instance=None, trsf=None, colour=None):
        """Put `child` into `parent`. `instance=None` leaves the occurrence unnamed.

        `colour` paints this one placement only (as when one copy of a screw is black and the
        rest are zinc); the part itself keeps its own colour.
        """
        trsf = trsf if trsf is not None else S.translation(*at)
        comp = self.shapes.AddComponent(parent.label, child.label, TopLoc_Location(trsf))
        if instance is not None:
            TDataStd_Name.Set_s(comp, TCollection_ExtendedString(instance))
        if colour is not None:
            self._paint(comp, colour)
        parent.children.append((child, trsf, instance, colour))

    def leaves(self):
        out = []

        def walk(node, path, trsf):
            for child, local, instance, colour in node.children:
                world = trsf.Multiplied(local)
                here = path + [instance or child.name or ""]
                if child.is_part:
                    out.append(Leaf(child, instance, here, world, colour))
                else:
                    walk(child, here, world)

        walk(self.root, [self.root.name], gp_Trsf())
        return out

    def group_occurrences(self):
        """How many times a sub-assembly is placed (the root itself is not counted)."""

        def count(node):
            return sum((0 if c.is_part else 1 + count(c)) for c, *_ in node.children)

        return count(self.root)

    def write_step(self, path):
        self.shapes.UpdateAssemblies()
        writer = STEPCAFControl_Writer()
        writer.SetNameMode(True)
        writer.SetColorMode(True)
        if not writer.Transfer(self.doc, STEPControl_AsIs):
            raise SystemExit("FAIL: STEP transfer")
        if writer.Write(str(path)) != IFSelect_RetDone:
            raise SystemExit("FAIL: STEP write")
        self._blank_unnamed_products(path)

    def _blank_unnamed_products(self, path):
        """Turn the writer's made-up name for unnamed parts back into a truly empty PRODUCT name.

        OCCT cannot write PRODUCT('','') itself: it fills in "Open CASCADE STEP translator ...".
        Other CAD systems do write empty names, and that is the mess this fixture has to carry.
        """
        expected = sum(1 for p in self.parts if p.name is None)
        text = path.read_text(encoding="ascii")
        text, patched = _AUTO_PRODUCT.subn("PRODUCT('',''", text)
        if patched != expected:
            raise SystemExit(f"FAIL: expected {expected} unnamed product(s) in the STEP text, patched {patched}")
        path.write_text(text, encoding="ascii", newline="\n")
