"""Where everything sits in the stand-in 4U server, in millimetres.

X = width (left to right, facing the front), Y = depth (front at 0, rear at 800), Z = up.
Part builders and the assembly script both read these numbers, so holes, screws, connectors
and cable ends line up because they share one definition, not by luck.
"""
import math

# Overall envelope. Lift handles reach Y=0, PSU handles reach Y=800, lid screw heads reach Z=176.
W, D, H = 448.0, 800.0, 176.0
X_MID = W / 2

# ---------------------------------------------------------------- chassis shell
SHEET = 2.0
TUB_X0, TUB_X1 = 4.0, 444.0  # outer faces of the side walls (rails sit outside these)
TUB_Y0, TUB_Y1 = 36.0, 788.0
IN_X0, IN_X1 = TUB_X0 + SHEET, TUB_X1 - SHEET  # inner wall faces
FLOOR = SHEET  # top of the floor
WALL_TOP = 172.0  # top of the walls and of their inward flanges; the lid lies on this
FLANGE = 10.0  # inward flange the lid screws into
# Everything that is lifted out of the open top has to pass between the two flanges, so nothing
# that leaves upward may reach outside these two X positions (1 mm clear of each flange edge).
LIFT_X0, LIFT_X1 = TUB_X0 + SHEET + FLANGE + 1.0, TUB_X1 - SHEET - FLANGE - 1.0
LID_TOP = WALL_TOP + SHEET
BEZEL_Y0, BEZEL_Y1 = 24.0, TUB_Y0

# ---------------------------------------------------------------- fasteners (one M3x4 pan head)
SCREW_HEAD_R, SCREW_HEAD_H = 2.8, 2.0
SCREW_SHANK_R, SCREW_SHANK_L = 1.5, 4.0
HOLE_R = 1.6
LID_SCREWS = [(x, y) for x in (11.0, 437.0) for y in (60.0, 150.0, 250.0, 350.0, 450.0, 550.0, 650.0, 760.0)]
# Lid screws that only revision B of the design has (build_standin.py --rev B). Empty in revision A.
LID_SCREWS_EXTRA = []

# ---------------------------------------------------------------- drive bay (front, centred)
DRIVE_N = 8
DRIVE_PITCH = 22.0
DRIVE_BAYS_X0 = 136.0  # left edge of bay 0
DRIVE_CAGE_X0, DRIVE_CAGE_X1 = 134.0, 314.0
DRIVE_CAGE_Y0, DRIVE_CAGE_Y1 = TUB_Y0, 152.0
DRIVE_CAGE_TOP = 78.0
DRIVE_BAY_Z0, DRIVE_BAY_Z1 = 4.0, 76.0
DRIVE_FOOT = 10.0  # screw foot each side of the cage
DRIVE_W, DRIVE_LEN, DRIVE_H = 15.0, 114.0, 70.0
DRIVE_CAGE_SCREWS = [(x, y) for x in (129.0, 319.0) for y in (56.0, 94.0, 132.0)]
BACKPLANE_Y0, BACKPLANE_Y1 = 152.0, 154.0
BACKPLANE_DATA_PORT = (312.0, 159.0, 17.0)  # +X face of the data connector block


def drive_x(i):
    """Left face of drive i."""
    return DRIVE_BAYS_X0 + DRIVE_PITCH * i + (DRIVE_PITCH - 1.0 - DRIVE_W) / 2 + 0.5


def drive_centre_x(i):
    return drive_x(i) + DRIVE_W / 2


# ---------------------------------------------------------------- fan wall
FAN_N = 6
FAN_CAGE_X0, FAN_CAGE_X1 = LIFT_X0, 418.0  # clear of the left flange; stops short of the right wall: that gap is the cable channel
FAN_CAGE_Y0, FAN_CAGE_Y1 = 180.0, 236.0
FAN_DIVIDER_TOP = 124.0
FAN_BAY_W = (FAN_CAGE_X1 - FAN_CAGE_X0 - (FAN_N + 1) * SHEET) / FAN_N
FAN_W, FAN_DEPTH, FAN_H = 64.0, 40.0, 148.0
FAN_Y0 = 188.0
FAN_Z0 = FLOOR + SHEET
FAN_HARNESS_PORT = (137.0, 241.0, 36.0)  # -X face of the header block on the back of the cage


def fan_divider_x(i):
    """Left face of divider i (0..FAN_N)."""
    return FAN_CAGE_X0 + i * (FAN_BAY_W + SHEET)


def fan_x(i):
    """Left face of fan module i, centred in its bay."""
    return fan_divider_x(i) + SHEET + (FAN_BAY_W - FAN_W) / 2


def fan_bay_centre_x(i):
    return fan_divider_x(i) + SHEET + FAN_BAY_W / 2


FAN_CAGE_SCREWS = [(fan_bay_centre_x(i), 184.0) for i in (0, 2, 3, 5)] + [
    (fan_bay_centre_x(i), 232.0) for i in (0, 1, 3, 4, 5)
]

# ---------------------------------------------------------------- mainboard
MB_X0, MB_X1 = 20.0, 428.0
MB_Y0, MB_Y1 = 250.0, 450.0
MB_Z0, MB_Z1 = 10.0, 12.0  # PCB bottom / top; standoffs fill FLOOR..MB_Z0
STANDOFFS = [(x, y) for x in (30.0, 224.0, 418.0) for y in (258.0, 350.0, 442.0)]
CPU_CENTRES = [(172.0, 350.0), (276.0, 350.0)]
SOCKET_H, SOCKET_FLOOR = 5.0, 1.5
CPU_Z0 = MB_Z1 + SOCKET_FLOOR
CPU_H = 5.5
HEATSINK_Z0 = CPU_Z0 + CPU_H
DIMM_PER_BANK = 8
DIMM_PITCH = 9.5
DIMM_BANK_X0 = [45.0, 325.0]  # left edge of each slot block
DIMM_SLOT_Y0, DIMM_SLOT_Y1 = 276.0, 417.0
DIMM_SLOT_BASE = 2.0
DIMM_Y0 = 280.0
DIMM_Z0 = MB_Z1 + DIMM_SLOT_BASE
MB_FAN_HEADER = (60.0, 252.0, 74.0, 264.0, 20.0)  # x0, y0, x1, y1, top z
MB_DATA_PORT_BLOCK = (384.0, 252.0, 400.0, 264.0, 22.0)
MB_POWER_BLOCK = (330.0, 430.0, 360.0, 446.0, 24.0)
MB_NIC_BLOCK = (380.0, 430.0, 400.0, 446.0, 20.0)


def dimm_centre_x(bank, i):
    return DIMM_BANK_X0[bank] + 5.75 + DIMM_PITCH * i


# ---------------------------------------------------------------- GPU tray (upper level, rear half)
GPU_BOARD_X0, GPU_BOARD_X1 = LIFT_X0, LIFT_X1  # lifts out between the lid flanges
GPU_BOARD_Y0, GPU_BOARD_Y1 = 466.0, 780.0
GPU_BOARD_Z0, GPU_BOARD_Z1 = 50.0, 52.0
GPU_N = 8
GPU_PITCH = 52.5
GPU_X0 = 22.0  # PCB centre plane of GPU 0; the IO brackets then span 19..428.5, inside the flanges
GPU_Y0 = 492.0  # front end of every GPU card
GPU_SLOT_FLOOR = 55.0  # bottom of the slot groove = bottom of the card-edge tongue
GPU_SLOT_TOP = 62.0
GPU_TONGUE_Y = (30.0, 115.0)  # along the card
GPU_POWER_X = [150.0, 298.0]  # the two GPU power cables / their connectors
GPU_POWER_BLOCK_Y = (470.0, 484.0)
GPU_POWER_BLOCK_TOP = 74.0
GPU_POWER_PORT_Z = 64.0


def gpu_x(i):
    return GPU_X0 + GPU_PITCH * i


# ---------------------------------------------------------------- power (lower level, rear)
PSU_N = 4
PSU_PITCH = 75.0
PSU_X0 = 24.0
PSU_W, PSU_LEN, PSU_H = 73.5, 178.0, 40.0
PSU_Y0 = 612.0  # front of the PSU body; its handle ends at Y=800
PDB_X0, PDB_X1 = 20.0, 326.0
PDB_Y0, PDB_Y1 = 602.0, 604.0
PDB_TOP = 46.0
PDB_PSU_PORT_Y = 608.0  # rear face of the PSU connectors on the board
PDB_FRONT_PORT_Y = 596.0  # front face of the cable connectors on the board
PDB_PORT_Z = 30.0
PDB_MB_POWER_X = 55.0
PSU_CUTOUT = (23.0, FLOOR, 323.5, 43.0)  # x0, z0, x1, z1 in the rear wall


def psu_x(i):
    return PSU_X0 + PSU_PITCH * i


# ---------------------------------------------------------------- NIC (lower level, rear right)
NIC_CRADLE_X0, NIC_CRADLE_X1 = 346.0, 430.0
NIC_CRADLE_Y0, NIC_CRADLE_Y1 = 670.0, 786.0
NIC_PCB_Z0 = 6.0
NIC_CUTOUT = (348.5, 4.0, 427.5, 22.5)

# ---------------------------------------------------------------- air duct (front left, set at an angle)
# A small moulded air guide on the floor between the bezel and the fan wall. It is the one
# sub-assembly that does not sit square: its own frame is tipped back AIR_DUCT_TILT degrees about
# its X axis and then swung AIR_DUCT_SWING degrees about the vertical. Inside it, the vane is
# turned on the mount and the two screws are turned in their holes, so every level of the tree
# carries a rotation that is not a multiple of 90 degrees.
AIR_DUCT_TILT = 25.0
AIR_DUCT_SWING = 20.0
AIR_DUCT_ORIGIN = (40.0, 75.0)  # x, y of the assembly's origin; far enough in that no corner of the mount is under the left flange
AIR_DUCT_MOUNT_W, AIR_DUCT_MOUNT_D = 60.0, 44.0  # the mount's top face, in the assembly's frame
AIR_DUCT_MOUNT_MIN = 4.0  # height of the assembly's origin above the floor
AIR_DUCT_VANE_AT = (30.0, 16.0)  # where the vane's own origin sits on the mount
AIR_DUCT_VANE_TURN = 35.0
AIR_DUCT_VANE_HALF_LEN = 22.0
AIR_DUCT_VANE_FOOT_Y = (-1.0, 13.0)  # the foot flange, in the vane's frame
AIR_DUCT_VANE_FOOT_T = 2.0
AIR_DUCT_VANE_H = 70.0
AIR_DUCT_VANE_HOLES = [(-12.0, 7.0), (12.0, 7.0)]  # screw holes in the foot, in the vane's frame
AIR_DUCT_SCREW_SPIN = [20.0, 65.0]  # how far each screw is turned in its hole


def air_duct_screw_seats():
    """Centres of the two screw holes on the mount's top face, in the air-duct assembly's frame (x, y)."""
    a = math.radians(AIR_DUCT_VANE_TURN)
    ox, oy = AIR_DUCT_VANE_AT
    return [(ox + x * math.cos(a) - y * math.sin(a), oy + x * math.sin(a) + y * math.cos(a)) for x, y in AIR_DUCT_VANE_HOLES]


def air_duct_underside(y):
    """Height (assembly frame) of the mount's underside at depth y: the face that lies flat on the floor once tilted."""
    t = math.radians(AIR_DUCT_TILT)
    return -(AIR_DUCT_MOUNT_MIN + y * math.sin(t)) / math.cos(t)


# ---------------------------------------------------------------- small parts
BRACKET_A_Y0, BRACKET_A_Y1 = 470.0, 776.0  # GPU baseboard support ledges
GPU_SUPPORT_X0 = LIFT_X0  # outer face of the left support: it stands on the floor, clear of the flange
GPU_SUPPORT_FOOT_HALF = 15.0  # half the length of the foot under the middle of each support
# The orientation tab hangs on the back of the bezel in the front-left-top corner, clear of the left
# flange so it lifts out with everything else. x0, y0, z0, x1, y1, z1 of the plate and of the short leg.
ORIENTATION_TAB_PLATE = (LIFT_X0, BEZEL_Y1, 150.0, LIFT_X0 + 20.0, BEZEL_Y1 + 4.0, 168.0)
ORIENTATION_TAB_LEG = (LIFT_X0, BEZEL_Y1 + 3.5, 150.0, LIFT_X0 + 4.0, BEZEL_Y1 + 18.0, 160.0)
ORIENTATION_TAB_CENTRE = (  # centre of its bounding box: off-centre on all three axes
    (ORIENTATION_TAB_PLATE[0] + ORIENTATION_TAB_PLATE[3]) / 2,
    (ORIENTATION_TAB_PLATE[1] + ORIENTATION_TAB_LEG[4]) / 2,
    (ORIENTATION_TAB_PLATE[2] + ORIENTATION_TAB_PLATE[5]) / 2,
)
