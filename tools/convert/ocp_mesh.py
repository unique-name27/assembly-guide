"""Tessellate one OCCT shape into flat arrays, and read/write the raw proto .bin files.

.bin layout (little-endian): uint32 vertCount, uint32 triCount, float32 positions[3*vertCount],
float32 normals[3*vertCount], uint32 indices[3*triCount]. Coordinates are the shape's own frame.

Next to each <key>.bin sits <key>.json, the "sidecar": what was measured on the exact shape
(the signature behind unnamed ids) and how the meshing went (faces found, faces that got no
triangles, any error). It is written first, so a finished .bin always has its sidecar.
"""
import json
import os
import struct

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepGProp import BRepGProp
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.GProp import GProp_GProps
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_REVERSED, TopAbs_VERTEX
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS

ANGULAR_DEFLECTION = 0.35
DEFLECTION_RULE = "clamp(0.002*diag,0.05,1.5)"


def linear_deflection(shape):
    """Chord tolerance scaled to the part: fine on screws, coarse on the chassis."""
    box = Bnd_Box()
    BRepBndLib.Add_s(shape, box, False)
    if box.IsVoid():
        return 0.05
    diag = box.CornerMin().Distance(box.CornerMax())
    return min(max(0.002 * diag, 0.05), 1.5)


def trsf_rows(trsf):
    """gp_Trsf as a 3x4 numpy array (rotation and scale in the left 3x3, translation in column 4)."""
    return np.array([[trsf.Value(r, c) for c in (1, 2, 3, 4)] for r in (1, 2, 3)], dtype=np.float64)


def has_geometry(shape):
    """False for a null shape or an empty container: a product the file lists without any body."""
    if shape is None or shape.IsNull():
        return False
    return any(TopExp_Explorer(shape, kind).More() for kind in (TopAbs_VERTEX, TopAbs_EDGE, TopAbs_FACE))


def measure(shape):
    """(volume, surface area, [x, y, z] box side lengths) of the exact shape, never of its mesh."""
    volume, area = GProp_GProps(), GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, volume)
    BRepGProp.SurfaceProperties_s(shape, area)
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box, False, False)
    if box.IsVoid():
        return volume.Mass(), area.Mass(), [0.0, 0.0, 0.0]
    lo, hi = box.CornerMin(), box.CornerMax()
    return volume.Mass(), area.Mass(), [hi.X() - lo.X(), hi.Y() - lo.Y(), hi.Z() - lo.Z()]


def tessellate(shape, stats=None):
    """Mesh the shape single-threaded and return (positions, normals, indices).

    Triangles come out counter-clockwise seen from outside with unit outward normals. Vertices
    are kept per B-rep face, so an edge between two faces stays a hard edge.
    `stats`, when given, is a dict that receives "faces" (faces in the shape) and "skippedFaces"
    (faces the mesher gave no triangles for, which are therefore missing from the result).
    """
    if stats is None:
        stats = {}
    stats["faces"] = 0
    stats["skippedFaces"] = 0
    BRepMesh_IncrementalMesh(shape, linear_deflection(shape), False, ANGULAR_DEFLECTION, False)
    all_pos, all_nrm, all_idx = [], [], []
    offset = 0
    explorer = TopExp_Explorer(shape, TopAbs_FACE)
    while explorer.More():
        face = TopoDS.Face(explorer.Current())
        explorer.Next()
        stats["faces"] += 1
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face, loc)
        if tri is None or tri.NbTriangles() == 0:
            stats["skippedFaces"] += 1
            continue
        if not tri.HasNormals():
            BRepLib_ToolTriangulatedShape.ComputeNormals_s(face, tri)
        nodes = tri.NbNodes()
        # This binding has no bulk array access; plain lists are the fastest way across.
        flat_pos, flat_nrm, flat_idx = [], [], []
        for i in range(1, nodes + 1):
            p = tri.Node(i)
            n = tri.Normal(i)
            flat_pos += (p.X(), p.Y(), p.Z())
            flat_nrm += (n.X(), n.Y(), n.Z())
        for i in range(1, tri.NbTriangles() + 1):
            flat_idx += tri.Triangle(i).Get()
        pos = np.array(flat_pos, dtype=np.float64).reshape(-1, 3)
        nrm = np.array(flat_nrm, dtype=np.float64).reshape(-1, 3)
        idx = np.array(flat_idx, dtype=np.int64).reshape(-1, 3) - 1

        # Triangulations live in the face's own frame; the face may sit elsewhere in the part.
        m = trsf_rows(loc.Transformation())
        rot = m[:, :3]
        pos = pos @ rot.T + m[:, 3]
        nrm = nrm @ rot.T
        # A stored triangle is counter-clockwise about the surface's natural normal. A REVERSED
        # face means the solid's outside is the other way; a mirroring location flips the winding
        # (but not which side is outside).
        reversed_face = face.Orientation() == TopAbs_REVERSED
        if reversed_face:
            nrm = -nrm
        if reversed_face != (np.linalg.det(rot) < 0):
            idx = idx[:, [0, 2, 1]]

        all_pos.append(pos)
        all_nrm.append(nrm)
        all_idx.append(idx + offset)
        offset += nodes

    if not all_pos:
        return empty_mesh()
    pos = np.concatenate(all_pos)
    nrm = repair_normals(pos, np.concatenate(all_nrm), np.concatenate(all_idx))
    return pos.astype(np.float32), nrm.astype(np.float32), np.concatenate(all_idx).astype(np.uint32)


def empty_mesh():
    """What a shape with no faces (curves only, or a failed mesh) turns into."""
    return np.zeros((0, 3), np.float32), np.zeros((0, 3), np.float32), np.zeros((0, 3), np.uint32)


def repair_normals(pos, nrm, idx):
    """Unit-length normals; where the surface gave none (cone tips, poles) use a touching triangle's."""
    length = np.linalg.norm(nrm, axis=1)
    bad = ~np.isfinite(length) | (length < 1e-6)
    if bad.any():
        face_n = np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]])
        fallback = np.zeros_like(nrm)
        for corner in range(3):
            fallback[idx[:, corner]] += face_n
        nrm = np.where(bad[:, None], fallback, nrm)
        length = np.linalg.norm(nrm, axis=1)
        still_bad = ~np.isfinite(length) | (length < 1e-12)
        nrm[still_bad] = (0.0, 0.0, 1.0)
        length[still_bad] = 1.0
    return nrm / length[:, None]


def write_bin(path, pos, nrm, idx):
    """Write via a temp file so an interrupted run never leaves a half-written proto behind."""
    tmp = path + ".tmp"
    with open(tmp, "wb") as fh:
        fh.write(struct.pack("<II", len(pos), len(idx)))
        fh.write(np.ascontiguousarray(pos, dtype="<f4").tobytes())
        fh.write(np.ascontiguousarray(nrm, dtype="<f4").tobytes())
        fh.write(np.ascontiguousarray(idx, dtype="<u4").tobytes())
    os.replace(tmp, path)


def sidecar_path(bin_path):
    return bin_path[: -len(".bin")] + ".json"


def write_sidecar(bin_path, record):
    path = sidecar_path(bin_path)
    with open(path + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(record, fh)
    os.replace(path + ".tmp", path)


def read_sidecar(bin_path):
    """The sidecar record of a proto file, or None when it is missing or unreadable."""
    try:
        with open(sidecar_path(bin_path), encoding="utf-8") as fh:
            record = json.load(fh)
    except (OSError, ValueError):
        return None
    return record if isinstance(record, dict) and "shapeHash" in record and "mesh" in record else None


def read_bin_summary(path):
    """(verts, tris, bbox) of a finished proto file, or None when it is missing or cut short."""
    if not os.path.isfile(path):
        return None
    size = os.path.getsize(path)
    with open(path, "rb") as fh:
        head = fh.read(8)
        if len(head) < 8:
            return None
        verts, tris = struct.unpack("<II", head)
        if size != 8 + verts * 24 + tris * 12:
            return None
        pos = np.frombuffer(fh.read(verts * 12), dtype="<f4").reshape(-1, 3)
    return verts, tris, bbox_of(pos)


def bbox_of(pos):
    if len(pos) == 0:
        return [[0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]
    return [[round(float(v), 4) for v in pos.min(axis=0)], [round(float(v), 4) for v in pos.max(axis=0)]]
