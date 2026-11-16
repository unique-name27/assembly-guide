"""Field-replaceable modules: drive, fan, GPU (three parts), power supply, plus the air shroud and air duct.

All are built at their own origin except the air shroud, which is built where it sits.
"""
import layout as L
import shapes as S


def nvme_drive():
    """Drive in its carrier. Local frame: x 0..15, y=0 at the front handle, z=0 underneath."""
    w, n, h = L.DRIVE_W, L.DRIVE_LEN, L.DRIVE_H
    handle = S.box(0, 0, 0, w, 10, h)
    body = S.box(1, 9, 1, w - 1, n - 4, h - 1)
    tongue = S.box(3, n - 5, 16, w - 3, n, 46)
    pull = S.box(4, -1, 50, w - 4, 3, 62)  # finger recess in the handle
    return S.cut(S.fuse(handle, body, tongue, what="drive"), pull, what="drive pull")


def fan_module():
    """Hot-swap module with two rotors. Local frame: x 0..64, y 0..40 (airflow), z=0 underneath."""
    w, d, h = L.FAN_W, L.FAN_DEPTH, L.FAN_H
    cx = w / 2
    centres = (37.0, 111.0)
    frame = S.prism("xz", S.rect(0, 0, w, h), 0, d, holes=[S.circle(cx, cz, 29) for cz in centres])
    pieces = [S.box(cx - 10, 14, h - 1, cx + 10, 26, h + 8)]  # pull tab on top
    for cz in centres:
        pieces.append(S.cylinder((cx, 3, cz), (0, 1, 0), 11, d - 6))
        spoke = S.box(cx - 1.5, d - 8, cz, cx + 1.5, d - 3, cz + 31)
        blade = S.transformed(S.box(cx - 1, 10, cz + 9, cx + 1, 24, cz + 27), S.rotation((cx, 17, cz), (0, 0, 1), 35))
        for k in range(3):
            pieces.append(S.transformed(spoke, S.rotation((cx, 0, cz), (0, 1, 0), 120 * k)))
        for k in range(5):
            pieces.append(S.transformed(blade, S.rotation((cx, 0, cz), (0, 1, 0), 72 * k + 36)))
    return S.fuse(frame, *pieces, what="fan module")


def gpu_pcb():
    """GPU board standing on edge. Local frame: x=0 mid-thickness, y=0 front end, z=0 under the card-edge tongue."""
    t0, t1 = L.GPU_TONGUE_Y
    step = L.GPU_SLOT_TOP - L.GPU_SLOT_FLOOR
    outline = [
        (0, step), (t0, step), (t0, 0), (t0 + 11, 0), (t0 + 11, 4), (t0 + 13, 4), (t0 + 13, 0), (t1, 0),
        (t1, step), (250, step), (250, 105), (0, 105),
    ]
    return S.prism("yz", outline, -1, 1)


def gpu_shroud():
    """Cooler cover on one face of the board, with a fan recess and exhaust grooves. Same frame as gpu_pcb."""
    body = S.prism("yz", [(14, 10), (250, 10), (250, 105), (14, 105), (6, 97), (6, 18)], 1, 37)
    ring = S.cut(S.cylinder((33, 92, 57.5), (1, 0, 0), 38, 6), S.cylinder((32, 92, 57.5), (1, 0, 0), 12, 8), what="fan ring")
    grooves = [S.box(34, 150, 22 + 16 * k, 38, 240, 28 + 16 * k) for k in range(5)]
    return S.cut(body, ring, *grooves, what="gpu shroud")


def gpu_io_bracket():
    """Slotted end bracket with a folded top tab. Same frame as gpu_pcb."""
    slots = [S.rect(6, 20 + 20 * k, 33, 28 + 20 * k) for k in range(4)]
    plate = S.prism("xz", S.rect(-3, 4, 39, 112), 250, 252, holes=slots)
    tab = S.box(-3, 250, 110, 39, 262, 112)
    return S.fuse(plate, tab, what="gpu bracket")


def psu():
    """Power supply. Local frame: x 0..73.5, y=0 front of the body (connector tongue ahead of it), z=0 underneath."""
    w, n, h = L.PSU_W, L.PSU_LEN, L.PSU_H
    body = S.box(0, 0, 0, w, n, h)
    tongue = S.box(w / 2 - 22, L.PDB_PSU_PORT_Y - L.PSU_Y0, 16, w / 2 + 22, 0.5, 22)
    reach = L.D - L.PSU_Y0  # the handle ends exactly at the rear of the envelope
    handle = [
        S.box(42, n - 0.5, 6, 46, reach, 14),
        S.box(66, n - 0.5, 6, 70, reach, 14),
        S.box(42, reach - 4, 6, 70, reach, 14),
    ]
    inlet = S.box(44, n - 0.5, 20, 66, n + 4, 36)
    latch = S.box(2, n - 0.5, 30, 8, n + 6, 38)
    grille = S.cut(S.cylinder((22, n - 2, 20), (0, 1, 0), 16, 4), S.cylinder((22, n - 3, 20), (0, 1, 0), 5, 6), what="grille ring")
    return S.cut(S.fuse(body, tongue, *handle, inlet, latch, what="psu"), grille, what="psu grille")


def air_duct_mount():
    """Wedge the air-duct vane screws onto. Built in the air-duct assembly's frame: the top face is
    z=0, and the underside slopes so that it lies flat on the chassis floor once the assembly is tilted."""
    d = L.AIR_DUCT_MOUNT_D
    wedge = S.prism("yz", [(0, 0), (d, 0), (d, L.air_duct_underside(d)), (0, L.air_duct_underside(0))], 0, L.AIR_DUCT_MOUNT_W)
    holes = [S.cylinder((x, y, -3.5), (0, 0, 1), L.HOLE_R, 4.5) for x, y in L.air_duct_screw_seats()]
    return S.cut(wedge, *holes, what="air duct mount holes")


def air_duct_vane():
    """Upright blade on a screw-down foot. Local frame: blade along x, centred; z=0 under the foot."""
    half, t = L.AIR_DUCT_VANE_HALF_LEN, L.AIR_DUCT_VANE_FOOT_T
    y0, y1 = L.AIR_DUCT_VANE_FOOT_Y
    foot = S.prism("xy", S.rect(-half, y0, half, y1), 0, t, holes=[S.circle(x, y, L.HOLE_R) for x, y in L.AIR_DUCT_VANE_HOLES])
    blade = S.box(-half, -1, t - 0.5, half, 1, L.AIR_DUCT_VANE_H)
    return S.fuse(foot, blade, what="air duct vane")


def air_shroud():
    """Duct over the CPUs and memory: tall over the heatsinks, stepped down over the DIMM banks."""
    z = L.MB_Z1
    outline = [
        (40, z), (40, 52), (122, 52), (122, 80), (326, 80), (326, 52), (408, 52), (408, z),
        (406, z), (406, 50), (324, 50), (324, 78), (124, 78), (124, 50), (42, 50), (42, z),
    ]
    return S.prism("xz", outline, 268, 432)
