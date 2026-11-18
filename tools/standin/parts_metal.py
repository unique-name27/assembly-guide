"""Sheet metal and hardware for the stand-in server: shell, cages, brackets, fasteners.

Single-use parts are built where they sit (world millimetres). Repeated parts (screw,
standoff, lift handle) are built at their own origin and placed by the assembly script.
"""
import math

import layout as L
import shapes as S


def _grid(u0, v0, w, h, du, dv, nu, nv, skip=lambda u, v: False):
    """Rectangular slots on a grid, for ventilation patterns."""
    out = []
    for i in range(nu):
        for j in range(nv):
            u, v = u0 + du * i, v0 + dv * j
            if not skip(u, v):
                out.append(S.rect(u, v, u + w, v + h))
    return out


def _down_holes(points, z_top, depth):
    """Vertical clearance holes for screws whose heads sit at z_top."""
    return [S.cylinder((x, y, z_top - depth - 1), (0, 0, 1), L.HOLE_R, depth + 2) for x, y in points]


def chassis_tub():
    """Floor, two side walls with lid flanges, and a rear wall with PSU / NIC cut-outs."""
    x0, x1, top, t, f = L.TUB_X0, L.TUB_X1, L.WALL_TOP, L.SHEET, L.FLANGE
    channel = S.prism(
        "xz",
        [
            (x0, 0), (x1, 0), (x1, top), (x1 - t - f, top), (x1 - t - f, top - t), (x1 - t, top - t),
            (x1 - t, t), (x0 + t, t), (x0 + t, top - t), (x0 + t + f, top - t), (x0 + t + f, top), (x0, top),
        ],
        L.TUB_Y0,
        L.TUB_Y1,
    )
    px0, pz0, px1, pz1 = L.PSU_CUTOUT
    nx0, nz0, nx1, nz1 = L.NIC_CUTOUT
    exhaust = _grid(30, 62, 30, 6, 40, 14, 10, 7)
    rear = S.prism(
        "xz",
        S.rect(x0, 0, x1, top),
        L.TUB_Y1 - t,
        L.TUB_Y1,
        holes=[S.rect(px0, pz0, px1, pz1), S.rect(nx0, nz0, nx1, nz1)] + exhaust,
    )
    holes = _down_holes(L.LID_SCREWS + L.LID_SCREWS_EXTRA, top, t) + _down_holes(L.DRIVE_CAGE_SCREWS + L.FAN_CAGE_SCREWS, t, t)
    return S.cut(S.fuse(channel, rear, what="tub"), *holes, what="tub holes")


def top_lid():
    """Flat lid with screw holes down both edges, exhaust slots at the rear and two finger holes."""
    slots = _grid(60, 700, 30, 6, 44, 14, 8, 4)
    fingers = [S.circle(190, 70, 10), S.circle(258, 70, 10)]
    screws = [S.circle(x, y, L.HOLE_R) for x, y in L.LID_SCREWS + L.LID_SCREWS_EXTRA]
    return S.prism("xy", S.rect(L.TUB_X0, L.TUB_Y0, L.TUB_X1, L.TUB_Y1), L.WALL_TOP, L.LID_TOP, holes=slots + fingers + screws)


def front_bezel():
    """Ventilated front panel with a window the drives slide out through."""
    wx0, wx1 = L.DRIVE_BAYS_X0, L.DRIVE_BAYS_X0 + L.DRIVE_PITCH * L.DRIVE_N
    wz0, wz1 = L.DRIVE_BAY_Z0, L.DRIVE_BAY_Z1

    def hits_window(u, v):
        return u < wx1 + 6 and u + 40 > wx0 - 6 and v < wz1 + 6

    slots = _grid(40, 12, 40, 6, 48, 12, 8, 13, skip=hits_window)
    c = 3.0  # corner chamfer
    outline = [(c, 0), (L.W - c, 0), (L.W, c), (L.W, L.H - c), (L.W - c, L.H), (c, L.H), (0, L.H - c), (0, c)]
    return S.prism("xz", outline, L.BEZEL_Y0, L.BEZEL_Y1, holes=[S.rect(wx0, wz0, wx1, wz1)] + slots)


def lift_handle():
    """Front pull handle. Local frame: grip axis at x=0, mounting face at y=24, z as in the world."""
    grip = S.cylinder((0, 6, 40), (0, 0, 1), 6, 96)
    posts = [S.cylinder((0, 6, z), (0, 1, 0), 5, L.BEZEL_Y0 - 6) for z in (47, 129)]
    return S.fuse(grip, *posts, what="handle")


def rail_bracket():
    """Left rack rail: an L section with a taller front ear, so its mirror image is a different part."""
    strip = S.prism("xz", [(0, 70), (4, 70), (4, 76), (2.5, 76), (2.5, 110), (0, 110)], 60, 700)
    ear = S.box(0, 40, 70, 4, 61, 120)
    return S.fuse(strip, ear, what="rail")


def bracket_gpu_support():
    """First of the two parts called BRACKET: the ledge the GPU baseboard rests on (left side).

    It stands on the floor on one foot under its middle, inboard of the lid flange, so it lifts
    straight out. The right-hand one is this part turned half a turn, so the foot sits in the middle.
    """
    x, top = L.GPU_SUPPORT_X0, L.GPU_BOARD_Z0
    outline = [(x, 20), (x + 2, 20), (x + 2, top - 2), (x + 24, top - 2), (x + 24, top), (x, top)]
    ledge = S.prism("xz", outline, L.BRACKET_A_Y0, L.BRACKET_A_Y1)
    mid = (L.BRACKET_A_Y0 + L.BRACKET_A_Y1) / 2
    foot = S.box(x, mid - L.GPU_SUPPORT_FOOT_HALF, L.FLOOR, x + 2, mid + L.GPU_SUPPORT_FOOT_HALF, 20.5)
    return S.fuse(ledge, foot, what="gpu support")


def bracket_nic_cradle():
    """Second part called BRACKET: a U-shaped cradle with two ledges the NIC slides onto."""
    x0, x1, f, z = L.NIC_CRADLE_X0, L.NIC_CRADLE_X1, L.FLOOR, L.NIC_PCB_Z0
    outline = [
        (x0, f), (x1, f), (x1, 18), (x1 - 2, 18), (x1 - 2, z), (x1 - 6, z), (x1 - 6, f + 1.5),
        (x0 + 6, f + 1.5), (x0 + 6, z), (x0 + 2, z), (x0 + 2, 18), (x0, 18),
    ]
    return S.prism("xz", outline, L.NIC_CRADLE_Y0, L.NIC_CRADLE_Y1)


def drive_cage():
    """Eight-bay cage with a screw foot down each side."""
    x0, x1, f, t = L.DRIVE_CAGE_X0, L.DRIVE_CAGE_X1, L.FLOOR, L.SHEET
    foot = L.DRIVE_FOOT
    outline = [
        (x0 - foot, f), (x1 + foot, f), (x1 + foot, f + t), (x1, f + t), (x1, L.DRIVE_CAGE_TOP),
        (x0, L.DRIVE_CAGE_TOP), (x0, f + t), (x0 - foot, f + t),
    ]
    bays = [
        S.rect(L.DRIVE_BAYS_X0 + L.DRIVE_PITCH * i + 0.5, L.DRIVE_BAY_Z0, L.DRIVE_BAYS_X0 + L.DRIVE_PITCH * (i + 1) - 0.5, L.DRIVE_BAY_Z1)
        for i in range(L.DRIVE_N)
    ]
    cage = S.prism("xz", outline, L.DRIVE_CAGE_Y0, L.DRIVE_CAGE_Y1, holes=bays)
    return S.cut(cage, *_down_holes(L.DRIVE_CAGE_SCREWS, f + t, t), what="drive cage holes")


def fan_cage():
    """Base strip with seven divider walls, plus the harness header block on its rear face."""
    f, t = L.FLOOR, L.SHEET
    teeth = [(L.fan_divider_x(i), L.fan_divider_x(i) + t, L.FAN_DIVIDER_TOP) for i in range(L.FAN_N + 1)]
    cage = S.prism("xz", S.comb(L.FAN_CAGE_X0, L.FAN_CAGE_X1, f, f + t, teeth), L.FAN_CAGE_Y0, L.FAN_CAGE_Y1)
    px, py, pz = L.FAN_HARNESS_PORT
    header = S.box(px, L.FAN_CAGE_Y1 - 2, pz - 6, px + 14, py + 7, pz + 6)
    cage = S.fuse(cage, header, what="fan cage")
    return S.cut(cage, *_down_holes(L.FAN_CAGE_SCREWS, f + t, t), what="fan cage holes")


def orientation_tab():
    """Asymmetric L in the front-left-top corner: any flip or mirror of the model moves it.

    A plate on the back of the bezel with a shorter leg pointing to the rear.
    """
    return S.fuse(S.box(*L.ORIENTATION_TAB_PLATE), S.box(*L.ORIENTATION_TAB_LEG), what="orientation tab")


def unnamed_cable_guide():
    """The part that ships with no name at all: a small angle on the floor near the front right."""
    f = L.FLOOR
    return S.prism("xz", [(366, f), (402, f), (402, f + 3), (370, f + 3), (370, 26), (366, 26)], 70, 130)


def screw():
    """M3x4 pan head with a cross recess. Local frame: underside of the head at z=0, shank down."""
    head = S.cylinder((0, 0, 0), (0, 0, 1), L.SCREW_HEAD_R, L.SCREW_HEAD_H)
    shank = S.cylinder((0, 0, -L.SCREW_SHANK_L), (0, 0, 1), L.SCREW_SHANK_R, L.SCREW_SHANK_L + 0.5)
    recess = [S.box(-1.8, -0.4, 1.1, 1.8, 0.4, 2.5), S.box(-0.4, -1.8, 1.1, 0.4, 1.8, 2.5)]
    return S.cut(S.fuse(head, shank, what="screw"), *recess, what="screw recess")


def standoff():
    """Hex standoff under the mainboard. Local frame: base at z=0, axis through the origin."""
    r = 3.4
    hexagon = [(r * math.cos(math.radians(60 * k)), r * math.sin(math.radians(60 * k))) for k in range(6)]
    return S.prism("xy", hexagon, 0, L.MB_Z0 - L.FLOOR, holes=[S.circle(0, 0, L.HOLE_R)])
