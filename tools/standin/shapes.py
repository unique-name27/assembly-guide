"""Solid-building helpers for the stand-in server: boxes, prisms, booleans, pipes.

Everything returns a single valid TopoDS solid in millimetres. Prisms are preferred over
booleans wherever a part is "a 2D outline pushed along an axis" (fins, combs, plates with
holes), because they cost nothing and cannot produce a bad solid.
"""
import math

from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import (
    BRepBuilderAPI_MakeEdge,
    BRepBuilderAPI_MakeFace,
    BRepBuilderAPI_MakePolygon,
    BRepBuilderAPI_MakeWire,
    BRepBuilderAPI_Transform,
)
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
from OCP.BRepGProp import BRepGProp
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakePipe
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakePrism
from OCP.collections import List_TopoDS_Shape
from OCP.GC import GC_MakeArcOfCircle
from OCP.gp import gp_Ax1, gp_Ax2, gp_Ax3, gp_Circ, gp_Dir, gp_Pln, gp_Pnt, gp_Trsf, gp_Vec
from OCP.GProp import GProp_GProps
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.TopAbs import TopAbs_EDGE, TopAbs_SOLID
from OCP.TopExp import TopExp, TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS

# How a 2D outline (u, v) sits in 3D for each sketch plane, and which axis it is pushed along.
#   plane: (index of u, index of v, index of the push axis)
_PLANES = {"xy": (0, 1, 2), "xz": (0, 2, 1), "yz": (1, 2, 0)}


def volume(shape):
    props = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, props)
    return props.Mass()


def is_valid(shape):
    return BRepCheck_Analyzer(shape, True).IsValid()


def _solids(shape):
    exp = TopExp_Explorer(shape, TopAbs_SOLID)
    solids = []
    while exp.More():
        solids.append(TopoDS.Solid(exp.Current()))
        exp.Next()
    return solids


def solid_count(shape):
    return len(_solids(shape))


def one_solid(shape, what="shape"):
    """Return the single solid inside `shape`; refuse anything that is not exactly one."""
    solids = _solids(shape)
    if len(solids) != 1:
        raise ValueError(f"{what}: expected one solid, got {len(solids)}")
    solid = solids[0]
    if volume(solid) < 0:  # inside-out shell: flip it rather than ship a negative volume
        solid = TopoDS.Solid(solid.Reversed())
    return solid


def box(x0, y0, z0, x1, y1, z1):
    return BRepPrimAPI_MakeBox(gp_Pnt(x0, y0, z0), gp_Pnt(x1, y1, z1)).Solid()


def cylinder(base, axis, radius, height):
    """Cylinder starting at `base`, running `height` along `axis` (any 3-vector)."""
    return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(*base), gp_Dir(*axis)), radius, height).Solid()


def _to3d(plane, u, v, a):
    iu, iv, ia = _PLANES[plane]
    p = [0.0, 0.0, 0.0]
    p[iu], p[iv], p[ia] = u, v, a
    return p


def _signed_area(pts):
    return 0.5 * sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))


def _polygon_wire(plane, pts, a, ccw):
    pts = _clean(pts)
    if (_signed_area(pts) > 0) != ccw:
        pts = pts[::-1]
    poly = BRepBuilderAPI_MakePolygon()
    for u, v in pts:
        poly.Add(gp_Pnt(*_to3d(plane, u, v, a)))
    poly.Close()
    return poly.Wire()


def rect(u0, v0, u1, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def comb(u0, u1, v0, v1, teeth):
    """Outline of a base strip (u0..u1, v0..v1) with teeth standing on it.

    `teeth` is a list of (u_left, u_right, v_top), left to right. Pushed through `prism`
    this gives fins, slot housings and divider walls without a single boolean.
    """
    top = [(u0, v1)]
    for ua, ub, vt in teeth:
        top += [(ua, v1), (ua, vt), (ub, vt), (ub, v1)]
    top.append((u1, v1))
    return [(u0, v0), (u1, v0)] + top[::-1]


def _clean(pts):
    """Drop repeated and collinear points (a tooth flush with the end of a comb makes both)."""
    out = [p for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 1e-9]
    keep = []
    for i, p in enumerate(out):
        a, b = out[i - 1], out[(i + 1) % len(out)]
        cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])
        if abs(cross) > 1e-9:
            keep.append(p)
    return keep


def circle(cu, cv, r):
    """A round hole for `prism(holes=...)`."""
    return ("circle", cu, cv, r)


def prism(plane, outline, a0, a1, holes=()):
    """Push a 2D outline (list of (u, v)) from a0 to a1 along the plane's third axis.

    `plane` is "xy" (push along Z), "xz" (push along Y) or "yz" (push along X).
    `holes` are more outlines, or `circle(...)` entries, cut right through.
    """
    iu, iv, ia = _PLANES[plane]
    unit = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    # Face normal = u x v, so "counter-clockwise in (u, v)" means the same thing in 3D.
    n = [
        unit[iu][1] * unit[iv][2] - unit[iu][2] * unit[iv][1],
        unit[iu][2] * unit[iv][0] - unit[iu][0] * unit[iv][2],
        unit[iu][0] * unit[iv][1] - unit[iu][1] * unit[iv][0],
    ]
    origin = gp_Pnt(*_to3d(plane, 0, 0, a0))
    pln = gp_Pln(gp_Ax3(origin, gp_Dir(*n), gp_Dir(*unit[iu])))
    face = BRepBuilderAPI_MakeFace(pln, _polygon_wire(plane, list(outline), a0, True), True)
    for hole in holes:
        if hole and hole[0] == "circle":
            _, cu, cv, r = hole
            # Axis flipped so the edge runs clockwise, which is what an inner wire needs.
            circ = gp_Circ(gp_Ax2(gp_Pnt(*_to3d(plane, cu, cv, a0)), gp_Dir(-n[0], -n[1], -n[2])), r)
            face.Add(BRepBuilderAPI_MakeWire(BRepBuilderAPI_MakeEdge(circ).Edge()).Wire())
        else:
            face.Add(_polygon_wire(plane, list(hole), a0, False))
    push = [0.0, 0.0, 0.0]
    push[ia] = a1 - a0
    return one_solid(BRepPrimAPI_MakePrism(face.Face(), gp_Vec(*push)).Shape(), "prism")


def _shape_list(shapes):
    lst = List_TopoDS_Shape()
    for s in shapes:
        lst.Append(s)
    return lst


def _boolean(op, first, rest, what):
    op.SetArguments(_shape_list([first]))
    op.SetTools(_shape_list(rest))
    op.SetRunParallel(False)  # this PC must never be pushed onto all cores
    op.Build()
    if not op.IsDone():
        raise ValueError(f"{what}: boolean failed")
    # Merge the coplanar face fragments a boolean leaves behind, so the STEP stays small.
    tidy = ShapeUpgrade_UnifySameDomain(op.Shape(), True, True, False)
    tidy.Build()
    return one_solid(tidy.Shape(), what)


def fuse(*solids, what="fuse"):
    return _boolean(BRepAlgoAPI_Fuse(), solids[0], solids[1:], what)


def cut(solid, *tools, what="cut"):
    return _boolean(BRepAlgoAPI_Cut(), solid, tools, what)


def fillet_edges_along(solid, axis, radius):
    """Round every straight edge that runs parallel to `axis` ("x", "y" or "z")."""
    idx = "xyz".index(axis)
    mk = BRepFilletAPI_MakeFillet(solid)
    exp = TopExp_Explorer(solid, TopAbs_EDGE)
    seen = []
    while exp.More():
        edge = TopoDS.Edge(exp.Current())
        exp.Next()
        if any(edge.IsSame(e) for e in seen):
            continue
        seen.append(edge)
        a = _pnt(TopExp.FirstVertex_s(edge))
        b = _pnt(TopExp.LastVertex_s(edge))
        d = [abs(b[i] - a[i]) for i in range(3)]
        if d[idx] > 1e-6 and all(d[i] < 1e-6 for i in range(3) if i != idx):
            mk.Add(radius, edge)
    return one_solid(mk.Shape(), "fillet")


def _pnt(vertex):
    p = BRep_Tool.Pnt_s(vertex)
    return (p.X(), p.Y(), p.Z())


def pipe(points, radius, bend):
    """Round cable of `radius` through `points`, with every corner eased to bend radius `bend`."""
    pts = [tuple(float(c) for c in p) for p in points]

    def sub(a, b):
        return (a[0] - b[0], a[1] - b[1], a[2] - b[2])

    def add(a, b, k=1.0):
        return (a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k)

    def unit(v):
        n = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)
        return (v[0] / n, v[1] / n, v[2] / n)

    def line(a, b):
        return BRepBuilderAPI_MakeEdge(gp_Pnt(*a), gp_Pnt(*b)).Edge()

    wire = BRepBuilderAPI_MakeWire()
    cur = pts[0]
    for i in range(1, len(pts) - 1):
        d_in = unit(sub(pts[i], pts[i - 1]))
        d_out = unit(sub(pts[i + 1], pts[i]))
        turn = math.acos(max(-1.0, min(1.0, sum(d_in[k] * d_out[k] for k in range(3)))))
        setback = bend * math.tan(turn / 2)
        start = add(pts[i], d_in, -setback)
        end = add(pts[i], d_out, setback)
        to_centre = unit(sub(d_out, d_in))
        centre = add(pts[i], to_centre, bend / math.cos(turn / 2))
        mid = add(centre, to_centre, -bend)
        if math.dist(cur, start) > 1e-6:
            wire.Add(line(cur, start))
        arc = GC_MakeArcOfCircle(gp_Pnt(*start), gp_Pnt(*mid), gp_Pnt(*end)).Value()
        wire.Add(BRepBuilderAPI_MakeEdge(arc).Edge())
        cur = end
    wire.Add(line(cur, pts[-1]))

    first_dir = unit(sub(pts[1], pts[0]))
    profile = gp_Circ(gp_Ax2(gp_Pnt(*pts[0]), gp_Dir(*first_dir)), radius)
    profile_wire = BRepBuilderAPI_MakeWire(BRepBuilderAPI_MakeEdge(profile).Edge()).Wire()
    face = BRepBuilderAPI_MakeFace(profile_wire, True).Face()
    return one_solid(BRepOffsetAPI_MakePipe(wire.Wire(), face).Shape(), "pipe")


def translation(dx, dy, dz):
    t = gp_Trsf()
    t.SetTranslation(gp_Vec(dx, dy, dz))
    return t


def rotation(point, axis, degrees):
    t = gp_Trsf()
    t.SetRotation(gp_Ax1(gp_Pnt(*point), gp_Dir(*axis)), math.radians(degrees))
    return t


def compose(*trsfs):
    """Product of the transforms, left to right: the LAST one is applied to a point first."""
    out = gp_Trsf()
    for t in trsfs:
        out.Multiply(t)
    return out


def mirror_x(plane_x):
    """Mirror across the plane X = plane_x (a left-handed transform, on purpose)."""
    t = gp_Trsf()
    t.SetMirror(gp_Ax2(gp_Pnt(plane_x, 0, 0), gp_Dir(1, 0, 0)))
    return t


def transformed(solid, trsf):
    """A real geometric copy, so the result carries no hidden location."""
    return one_solid(BRepBuilderAPI_Transform(solid, trsf, True).Shape(), "transform")


def moved(solid, dx, dy, dz):
    return transformed(solid, translation(dx, dy, dz))


def world_bounds(shape, trsf):
    """Axis-aligned box of `shape` after placing it with `trsf` (mirrors included)."""
    lo, hi = bounds(shape)
    corners = [gp_Pnt(x, y, z).Transformed(trsf) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    xs, ys, zs = [p.X() for p in corners], [p.Y() for p in corners], [p.Z() for p in corners]
    return (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))


def placed_bounds(shape, trsf):
    """Tight box of the exact shape where `trsf` puts it: OCCT measures the placed solid itself.

    Unlike `world_bounds`, which moves the eight corners of the shape's own box and so comes out
    too big for anything turned at an angle, this is the true extent of the placed part.
    """
    if trsf.IsNegative():  # a mirrored location cannot be applied in place, so copy the geometry
        return bounds(transformed(shape, trsf))
    return bounds(shape.Moved(TopLoc_Location(trsf)))


def matrix_rows(trsf):
    """The transform as 12 numbers, row by row: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]."""
    return [round(trsf.Value(r, c), 9) + 0.0 for r in (1, 2, 3) for c in (1, 2, 3, 4)]


def bounds(shape):
    """Tight axis-aligned box as ((xmin, ymin, zmin), (xmax, ymax, zmax))."""
    b = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, b, False, False)
    lo, hi = b.CornerMin(), b.CornerMax()  # Bnd_Box.Get() is not convertible in this binding
    return (lo.X(), lo.Y(), lo.Z()), (hi.X(), hi.Y(), hi.Z())
