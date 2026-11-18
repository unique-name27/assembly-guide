"""Generates the stand-in model: a believable 4U, 8-GPU server written as a real STEP assembly.

Outputs (fixtures/standin-4u/):
  standin-4u.step   named, coloured, nested XCAF assembly, deliberately messy like real CAD
  authored.json     ground truth the converter and viewer tests compare against

Run:  .venv\\Scripts\\python.exe tools\\standin\\build_standin.py      (or: npm run standin)

REVISION B:  npm run standin -- --rev B [--out <file>.step]
writes a second STEP file: the same server after a design revision, for rehearsing what happens to
a guide when the CAD changes. It goes to guides-private/rehearsal-revb/standin-4u.revB.step unless
--out says otherwise, with a copy of the hints file beside it, and is refused anywhere under
fixtures/ or public/: revision A there is pinned by its hash and is never written by --rev B.
No authored.json is written for it. Revision B differs from A in exactly these seven ways:
  1. Rear wall: the opening the power supplies slide through is taller (up to z = 55 mm instead of
     43 mm). The case keeps its name and place; its shape changes. (Revision A already has one wide
     opening for all four power supplies; the wall is not solid there.)
  2. A part is removed: the second GPU power cable (instance gpu-power-1). The guide binds it as
     "gpu-power-cable-2" in the step "gpu-board".
  3. A part is added: an asset label on top of the lid (product ASSET-LABEL, instance asset-label).
  4. A part is renamed with its shape and place unchanged: the air shroud's instance name
     "air-shroud" becomes "cpu-air-shroud", so its id changes. The guide binds it as "air-cover".
  5. A part keeps its name and moves: the orientation tab sits 10 mm further right.
  6. A repeated fastener changes its count: the lid has 18 screws instead of 16. The two new ones
     (screw-40 and screw-41, at y = 705 mm on each lid flange) are placed after every other screw,
     so no existing screw id changes.
  7. Two siblings with the same name swap their order in the file: the first two memory modules,
     which have no instance names, so their ids (...dimm-64gb#0 and #1) now point at each other.
"""
import argparse
import json
import shutil
import sys
import time
from collections import Counter
from pathlib import Path

import cables
import layout as L
import parts_boards as boards
import parts_metal as metal
import parts_modules as modules
import shapes as S
from xcaf_asm import Assembly

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "fixtures" / "standin-4u"
REV_B_DEFAULT = ROOT / "guides-private" / "rehearsal-revb" / "standin-4u.revB.step"
REV = "A"  # "B" after apply_revision_b(); every revision-B difference is behind a check of this
STEP_PATH = OUT / "standin-4u.step"
JSON_PATH = OUT / "authored.json"

# Colours as they would come out of a CAD system. Parts not listed here carry no colour at all.
PCB_GREEN = "#1f6b3a"
BLACK_PLASTIC = "#1c1c20"
ALUMINIUM = "#c2c6ca"
ZINC = "#aeb4bb"

# Product names. About half carry a vendor-style part number in front, the rest are plain.
N_TUB = "CHASSIS-TUB"
N_MB_PCB = "MBD-X13DEG-QT_MAINBOARD-PCB"
N_SOCKET = "CPU-SOCKET-LGA4677"
N_DIMM_SLOTS = "DIMM-SLOT-BLOCK"
N_CPU = "PK8071305072902_CPU"
N_HEATSINK = "SNK-P0088AP4_HEATSINK"
N_DIMM = "M321R8GA0BB0-CQKZJ_DIMM-64GB"
N_DRIVE_CAGE = "DRIVE-CAGE"
N_BACKPLANE = "BPN-NVME5-208N_DRIVE-BACKPLANE"
N_DRIVE = "MZWLO1T9HCJR-00A07_NVME-DRIVE"
N_FAN_CAGE = "FAN-CAGE"
N_FAN = "FAN-0218L4_FAN-MODULE"
N_GPU_BOARD = "GPU-BASEBOARD"
N_GPU_MODULE = "900-21010-0040_GPU-MODULE"
N_GPU_PCB = "GPU-PCB"
N_GPU_SHROUD = "GPU-SHROUD"
N_GPU_BRACKET = "GPU-IO-BRACKET"
N_PDB = "PDB-4U8G-R2_PWR-DIST-BOARD"
N_PSU = "PWS-3K01A-1R_PSU-3000W"
N_NIC = "MCX623106AN-CDAT_NIC-CARD"
N_SHROUD = "AIR-SHROUD"
N_DUCT_ASSY = "AIR-DUCT-ASSY"
N_DUCT_MOUNT = "AIR-DUCT-MOUNT"
N_DUCT_VANE = "AIR-DUCT-VANE"
N_LID = "TOP-LID"
N_BEZEL = "MCP-210-41808-0B_FRONT-BEZEL"
N_HANDLE = "LIFT-HANDLE"
N_SCREW = "MS-0304-ZN_SCREW-M3X4"
N_STANDOFF = "STANDOFF-M3X8"
N_RAIL = "RAIL-BRACKET"
N_BRACKET = "BRACKET"  # two different shapes share this name on purpose
N_TAB = "ORIENTATION-TAB"
N_CABLE_GPU = "CBL-PWEX-1040_CABLE-GPU-POWER"
N_CABLE_DATA = "CBL-SAST-0953_CABLE-BACKPLANE-DATA"
N_CABLE_FAN = "CABLE-FAN-HARNESS"

# One placement of the shared screw is painted on its own (a black-oxide screw among zinc ones),
# so the fixture carries a colour that belongs to an occurrence and not to the part.
BLACK_OXIDE = "#2a2a2e"
BLACK_SCREW_INSTANCE = "duct-screw-1"


def rebased(shape, origin):
    """A world-built shape re-expressed in a sub-assembly's own frame."""
    return S.moved(shape, -origin[0], -origin[1], -origin[2])


def rel(point, origin):
    return tuple(p - o for p, o in zip(point, origin))


def add_mainboard(asm):
    origin = (L.MB_X0, L.MB_Y0, L.MB_Z0)
    group = asm.group("MAINBOARD-ASSY")
    asm.place(group, asm.part(rebased(boards.mainboard_pcb(), origin), N_MB_PCB, PCB_GREEN), instance="mainboard-pcb")
    socket = asm.part(boards.cpu_socket(), N_SOCKET)
    for i, (x, y) in enumerate(L.CPU_CENTRES):
        asm.place(group, socket, rel((x, y, L.MB_Z1), origin), f"socket-{i}")
    slots = asm.part(boards.dimm_slot_block(), N_DIMM_SLOTS)
    for i, x in enumerate(L.DIMM_BANK_X0):
        asm.place(group, slots, rel((x, L.DIMM_SLOT_Y0, L.MB_Z1), origin), f"dimm-slots-{'ab'[i]}")
    asm.place(asm.root, group, origin, "mainboard")


def add_cpu_area(asm):
    cpu = asm.part(boards.cpu(), N_CPU, "#b9bdc2")
    sink = asm.part(boards.heatsink(), N_HEATSINK, ALUMINIUM)
    for i, (x, y) in enumerate(L.CPU_CENTRES):
        asm.place(asm.root, cpu, (x, y, L.CPU_Z0), f"cpu-{i}")
        asm.place(asm.root, sink, (x, y, L.HEATSINK_Z0), f"heatsink-{i}")
    dimm = asm.part(boards.dimm(), N_DIMM, "#2a7a45")
    seats = [(L.dimm_centre_x(bank, i), L.DIMM_Y0, L.DIMM_Z0) for bank in range(2) for i in range(L.DIMM_PER_BANK)]
    if REV == "B":  # change 7: the first two unnamed modules swap their order in the file
        seats[0], seats[1] = seats[1], seats[0]
    for seat in seats:
        # Real exports often drop occurrence names on patterned parts: these 16 have none.
        asm.place(asm.root, dimm, seat, None)
    shroud = "cpu-air-shroud" if REV == "B" else "air-shroud"  # change 4: renamed, same shape and place
    asm.place(asm.root, asm.part(modules.air_shroud(), N_SHROUD, "#26262b"), instance=shroud)


def add_drive_bay(asm):
    origin = (L.DRIVE_CAGE_X0, L.DRIVE_CAGE_Y0, L.FLOOR)
    group = asm.group("DRIVE-BAY")
    asm.place(group, asm.part(rebased(metal.drive_cage(), origin), N_DRIVE_CAGE), instance="drive-cage")
    asm.place(group, asm.part(rebased(boards.drive_backplane(), origin), N_BACKPLANE, PCB_GREEN), instance="drive-backplane")
    drive = asm.part(modules.nvme_drive(), N_DRIVE)
    for i in range(L.DRIVE_N):
        asm.place(group, drive, rel((L.drive_x(i), L.DRIVE_CAGE_Y0, L.DRIVE_BAY_Z0), origin), f"drive-{i}")
    asm.place(asm.root, group, origin, "drive-bay")


def add_fan_wall(asm):
    origin = (L.FAN_CAGE_X0, L.FAN_CAGE_Y0, L.FLOOR)
    group = asm.group("FAN-WALL")
    asm.place(group, asm.part(rebased(metal.fan_cage(), origin), N_FAN_CAGE), instance="fan-cage")
    fan = asm.part(modules.fan_module(), N_FAN, "#2b2b31")
    for i in range(L.FAN_N):
        asm.place(group, fan, rel((L.fan_x(i), L.FAN_Y0, L.FAN_Z0), origin), f"fan-{i}")
    asm.place(asm.root, group, origin, "fan-wall")


def add_gpu_tray(asm):
    origin = (L.GPU_BOARD_X0, L.GPU_BOARD_Y0, L.GPU_BOARD_Z0)
    tray = asm.group("GPU-TRAY")
    asm.place(tray, asm.part(rebased(boards.gpu_baseboard(), origin), N_GPU_BOARD, PCB_GREEN), instance="gpu-baseboard")
    module = asm.group(N_GPU_MODULE)
    asm.place(module, asm.part(modules.gpu_pcb(), N_GPU_PCB, "#1d5f35"), instance="pcb")
    asm.place(module, asm.part(modules.gpu_shroud(), N_GPU_SHROUD, BLACK_PLASTIC), instance="shroud")
    asm.place(module, asm.part(modules.gpu_io_bracket(), N_GPU_BRACKET), instance="io-bracket")
    for i in range(L.GPU_N):
        asm.place(tray, module, rel((L.gpu_x(i), L.GPU_Y0, L.GPU_SLOT_FLOOR), origin), f"gpu-{i}")
    asm.place(asm.root, tray, origin, "gpu-tray")


def add_power(asm):
    origin = (L.PDB_X0, L.PDB_Y0, L.FLOOR)
    group = asm.group("POWER")
    asm.place(group, asm.part(rebased(boards.power_distribution_board(), origin), N_PDB, PCB_GREEN), instance="pdb")
    psu = asm.part(modules.psu(), N_PSU)
    for i in range(L.PSU_N):
        asm.place(group, psu, rel((L.psu_x(i), L.PSU_Y0, L.FLOOR), origin), f"psu-{i}")
    asm.place(asm.root, group, origin, "power")


def add_air_duct(asm):
    """The one sub-assembly placed at an angle, holding parts that are themselves turned inside it.

    Nothing in a real product guarantees square placements; this is what catches a converter that
    transposes a rotation or multiplies parent and child the wrong way round. It is added last so
    that everything authored before it keeps its place in the file.
    """
    screw = next(part for part in asm.parts if part.name == N_SCREW)  # the same screw as everywhere else
    group = asm.group(N_DUCT_ASSY)
    asm.place(group, asm.part(modules.air_duct_mount(), N_DUCT_MOUNT), instance="duct-mount")
    on_mount = S.compose(S.translation(*L.AIR_DUCT_VANE_AT, 0), S.rotation((0, 0, 0), (0, 0, 1), L.AIR_DUCT_VANE_TURN))
    asm.place(group, asm.part(modules.air_duct_vane(), N_DUCT_VANE, BLACK_PLASTIC), instance="duct-vane", trsf=on_mount)
    for i, ((x, y), spin) in enumerate(zip(L.air_duct_screw_seats(), L.AIR_DUCT_SCREW_SPIN)):
        instance = f"duct-screw-{i}"
        seat = S.compose(S.translation(x, y, L.AIR_DUCT_VANE_FOOT_T), S.rotation((0, 0, 0), (0, 0, 1), spin))
        asm.place(group, screw, instance=instance, trsf=seat, colour=BLACK_OXIDE if instance == BLACK_SCREW_INSTANCE else None)
    tilted = S.compose(
        S.translation(*L.AIR_DUCT_ORIGIN, L.FLOOR + L.AIR_DUCT_MOUNT_MIN),
        S.rotation((0, 0, 0), (0, 0, 1), L.AIR_DUCT_SWING),
        S.rotation((0, 0, 0), (1, 0, 0), L.AIR_DUCT_TILT),
    )
    asm.place(asm.root, group, instance="air-duct", trsf=tilted)


def add_shell_and_hardware(asm):
    asm.place(asm.root, asm.part(metal.chassis_tub(), N_TUB), instance="chassis")
    asm.place(asm.root, asm.part(metal.top_lid(), N_LID), instance="lid")
    asm.place(asm.root, asm.part(metal.front_bezel(), N_BEZEL, "#151518"), instance="bezel")
    handle = asm.part(metal.lift_handle(), N_HANDLE)
    asm.place(asm.root, handle, (16.0, 0, 0), "handle-left")
    asm.place(asm.root, handle, (L.W - 16.0, 0, 0), "handle-right")
    asm.place(asm.root, asm.part(boards.nic_card(), N_NIC, PCB_GREEN), instance="nic")

    rail = asm.part(metal.rail_bracket(), N_RAIL)
    asm.place(asm.root, rail, instance="rail-left")
    asm.place(asm.root, rail, instance="rail-right", trsf=S.mirror_x(L.X_MID))  # the one mirrored placement

    support = asm.part(metal.bracket_gpu_support(), N_BRACKET)
    asm.place(asm.root, support, instance="gpu-support-left")
    half_turn = S.rotation((L.X_MID, (L.BRACKET_A_Y0 + L.BRACKET_A_Y1) / 2, 0), (0, 0, 1), 180)
    asm.place(asm.root, support, instance="gpu-support-right", trsf=half_turn)
    asm.place(asm.root, asm.part(metal.bracket_nic_cradle(), N_BRACKET), instance="nic-cradle")

    asm.place(asm.root, asm.part(metal.unnamed_cable_guide(), None), instance=None)
    tab_at = (10.0, 0.0, 0.0) if REV == "B" else (0.0, 0.0, 0.0)  # change 5: same name, 10 mm further right
    asm.place(asm.root, asm.part(metal.orientation_tab(), N_TAB, "#e8731a"), tab_at, "orientation-tab")

    standoff = asm.part(metal.standoff(), N_STANDOFF)
    for i, (x, y) in enumerate(L.STANDOFFS):
        asm.place(asm.root, standoff, (x, y, L.FLOOR), f"standoff-{i}")

    screw = asm.part(metal.screw(), N_SCREW, ZINC)
    seats = (
        [(x, y, L.LID_TOP) for x, y in L.LID_SCREWS]
        + [(x, y, L.MB_Z1) for x, y in L.STANDOFFS]
        + [(x, y, L.FLOOR + L.SHEET) for x, y in L.DRIVE_CAGE_SCREWS + L.FAN_CAGE_SCREWS]
    )
    for i, seat in enumerate(seats):
        asm.place(asm.root, screw, seat, f"screw-{i:02d}")
    # Change 6 (the list is empty in revision A): two more lid screws, numbered after all the others.
    for i, (x, y) in enumerate(L.LID_SCREWS_EXTRA):
        asm.place(asm.root, screw, (x, y, L.LID_TOP), f"screw-{len(seats) + i:02d}")


def add_cables(asm):
    gpu_power = asm.part(cables.gpu_power_cable(), N_CABLE_GPU, "#17171a")
    for i, x in enumerate(L.GPU_POWER_X):
        if REV == "B" and i == 1:  # change 2: the second GPU power cable is gone
            continue
        asm.place(asm.root, gpu_power, (x, 0, 0), f"gpu-power-{i}")
    asm.place(asm.root, asm.part(cables.backplane_data_cable(), N_CABLE_DATA, "#4f8fcf"), instance="backplane-data")
    asm.place(asm.root, asm.part(cables.fan_harness(), N_CABLE_FAN, "#3b3b40"), instance="fan-harness")


def add_revision_b_parts(asm):
    """Change 3: a part revision A does not have. Added last, so nothing else moves in the file."""
    if REV != "B":
        return
    label = S.box(194.0, 380.0, L.LID_TOP, 254.0, 410.0, L.LID_TOP + 0.5)
    asm.place(asm.root, asm.part(label, "ASSET-LABEL", "#f2f2f2"), instance="asset-label")


def apply_revision_b():
    """The layout changes of revision B, made before any part is built."""
    global REV
    REV = "B"
    px0, pz0, px1, _ = L.PSU_CUTOUT
    L.PSU_CUTOUT = (px0, pz0, px1, 55.0)  # change 1: a taller opening for the power supplies
    L.LID_SCREWS_EXTRA = [(11.0, 705.0), (437.0, 705.0)]  # change 6: 18 lid screws instead of 16


def _inside(path, folder):
    try:
        path.resolve().relative_to(folder.resolve())
        return True
    except ValueError:
        return False


def tilted_groups(asm):
    """Instance names of sub-assemblies whose placement is a rotation that is not a multiple of 90 degrees."""
    out = []

    def walk(node):
        for child, trsf, instance, _ in node.children:
            if child.is_part:
                continue
            block = [trsf.Value(r, c) for r in (1, 2, 3) for c in (1, 2, 3)]
            if any(1e-6 < abs(v) < 1 - 1e-6 for v in block):
                out.append(instance or child.name)
            walk(child)

    walk(asm.root)
    return out


def leaving_truth():
    """How each part comes out of the server, decided from the layout and not from any converter.

    "byProductName" gives the direction a part leaves in (the reverse of how it goes in), in CAD
    axes: X to the right, Y to the rear, Z up. "+localZ" means along the part's own Z axis as it
    is placed: the screw is built head-up and the standoff upright, so that is the way each
    unscrews, also for the two screws in the tilted air duct. "after" and "afterByInstance" are
    [later, earlier] pairs: every part named first comes off only after every part named second.

    Why each one goes the way it does (the numbers are in layout.py):
      lid, and everything under it        up, once the lid screws and the lid are off
      bezel, lift handles                 forward; the handles stand on the bezel's front face
      drives                              forward, through the window in the bezel
      drive cage                          forward: the backplane's drive connectors reach 2 mm
                                          into its bays, so it cannot lift past them, and the tub
                                          has no front wall once the bezel is off
      drive backplane                     up, after the cage that sat over its connectors
      power supplies, network card        out of the rear: both stick through the rear wall
      rails                               sideways, each away from the wall it is on
      GPU baseboard                       up, after the GPUs standing in its slots
      power board, NIC cradle, supports   up, after the GPU baseboard above them
      mainboard                           up, after everything standing on it; its standoffs last
      CPU sockets, DIMM slot blocks       soldered to the mainboard: they never come off it, so the
                                          board and those four parts move as one piece ("rigidPartSets",
                                          declared to the converter in standin-4u.hints.json). CPUs,
                                          heatsinks and memory modules still come off one by one.
      nothing under a lid flange          every part that leaves upward sits between layout.LIFT_X0 and
                                          LIFT_X1, so it really can be lifted out of the open top
    """
    up, front, rear, left, right = [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]
    own_axis = "+localZ"
    by_name = {
        N_LID: up, N_BEZEL: front, N_HANDLE: front, N_RAIL: "byInstance",
        N_BRACKET: up, "": up, N_TAB: up, N_STANDOFF: own_axis, N_SCREW: own_axis,
        N_MB_PCB: up, N_SOCKET: up, N_DIMM_SLOTS: up, N_CPU: up, N_HEATSINK: up, N_DIMM: up, N_SHROUD: up,
        N_DRIVE_CAGE: front, N_BACKPLANE: up, N_DRIVE: front,
        N_FAN_CAGE: up, N_FAN: up,
        N_GPU_BOARD: up, N_GPU_PCB: up, N_GPU_SHROUD: up, N_GPU_BRACKET: up,
        N_PDB: up, N_PSU: rear, N_NIC: rear,
        N_DUCT_MOUNT: up, N_DUCT_VANE: up,
        N_CABLE_GPU: up, N_CABLE_DATA: up, N_CABLE_FAN: up,
    }
    under_the_lid = [
        N_BRACKET, "", N_TAB, N_STANDOFF, N_MB_PCB, N_SOCKET, N_DIMM_SLOTS, N_CPU, N_HEATSINK, N_DIMM, N_SHROUD,
        N_DRIVE_CAGE, N_BACKPLANE, N_FAN_CAGE, N_FAN, N_GPU_BOARD, N_GPU_PCB, N_GPU_SHROUD, N_GPU_BRACKET, N_PDB,
        N_DUCT_MOUNT, N_DUCT_VANE, N_CABLE_GPU, N_CABLE_DATA, N_CABLE_FAN,
    ]
    after = [[name, N_LID] for name in under_the_lid] + [
        [N_BEZEL, N_HANDLE],
        [N_HEATSINK, N_SHROUD], [N_DIMM, N_SHROUD], [N_CPU, N_HEATSINK], [N_SOCKET, N_CPU], [N_DIMM_SLOTS, N_DIMM],
        [N_MB_PCB, N_CPU], [N_MB_PCB, N_HEATSINK], [N_MB_PCB, N_DIMM], [N_STANDOFF, N_MB_PCB],
        [N_FAN_CAGE, N_FAN], [N_DRIVE_CAGE, N_DRIVE], [N_DRIVE_CAGE, N_BEZEL], [N_BACKPLANE, N_DRIVE_CAGE],
        [N_GPU_BOARD, N_GPU_PCB], [N_GPU_BOARD, N_GPU_SHROUD], [N_GPU_BOARD, N_GPU_BRACKET],
        [N_PDB, N_GPU_BOARD], [N_PDB, N_PSU], [N_DUCT_MOUNT, N_DUCT_VANE],
    ]
    # The shared screw is placed in this order (see add_shell_and_hardware): lid, mainboard, drive cage, fan cage.
    held_by = (
        ["lid"] * len(L.LID_SCREWS) + ["mainboard-pcb"] * len(L.STANDOFFS)
        + ["drive-cage"] * len(L.DRIVE_CAGE_SCREWS) + ["fan-cage"] * len(L.FAN_CAGE_SCREWS)
    )
    after_by_instance = [[held, f"screw-{i:02d}"] for i, held in enumerate(held_by)]
    for i in range(len(L.AIR_DUCT_VANE_HOLES)):
        after_by_instance += [["duct-vane", f"duct-screw-{i}"], ["duct-mount", f"duct-screw-{i}"]]
    return {
        "base": N_TUB,
        "byProductName": by_name,
        "byInstance": {"rail-left": left, "rail-right": right},
        "after": after,
        "afterByInstance": after_by_instance,
        # Sub-assemblies that are fitted as one piece and never come apart in the blow-up.
        "rigidUnits": [N_GPU_MODULE],
        # Parts that move as one piece without being a sub-assembly of their own, by instance name,
        # the largest part first: the mainboard with what is soldered to it.
        "rigidPartSets": [["mainboard-pcb", "socket-0", "socket-1", "dimm-slots-a", "dimm-slots-b"]],
    }


def authored_truth(asm):
    leaves = asm.leaves()
    boxes = [leaf.world_bounds() for leaf in leaves]  # measured by OCCT on each placed solid
    lo = [min(box[0][k] for box in boxes) for k in range(3)]
    hi = [max(box[1][k] for box in boxes) for k in range(3)]
    by_name = Counter(leaf.node.name or "" for leaf in leaves)
    shapes_per_name = Counter(p.name or "" for p in asm.parts)
    return {
        "units": "mm",
        "up": "+Z",
        "front": "-Y",
        "envelope": [[round(v, 3) + 0.0 for v in lo], [round(v, 3) + 0.0 for v in hi]],  # + 0.0 turns -0.0 into 0.0
        "leafCount": len(leaves),
        "protoCount": len(asm.parts),
        "byProductName": dict(sorted(by_name.items())),
        "mirroredOccurrences": [leaf.instance for leaf in leaves if leaf.mirrored],
        "duplicateProductNames": sorted(n for n, c in shapes_per_name.items() if c > 1),
        "unnamedCount": by_name[""],
        "cablesWithGeometry": [
            # "instance" is extra: the two GPU power cables share one product name.
            {"name": N_CABLE_GPU, "instance": "gpu-power-0", "from": N_PDB, "to": N_GPU_BOARD},
            {"name": N_CABLE_GPU, "instance": "gpu-power-1", "from": N_PDB, "to": N_GPU_BOARD},
            {"name": N_CABLE_DATA, "instance": "backplane-data", "from": N_MB_PCB, "to": N_BACKPLANE},
            {"name": N_CABLE_FAN, "instance": "fan-harness", "from": N_MB_PCB, "to": N_FAN_CAGE},
        ],
        "cablesWithoutGeometry": [
            {"name": "CBL-PWEX-1136_CABLE-MAINBOARD-POWER", "from": N_PDB, "to": N_MB_PCB, "waypoints": cables.mainboard_power_waypoints()},
            {"name": "CABLE-NIC-SIDEBAND", "from": N_MB_PCB, "to": N_NIC, "waypoints": cables.nic_sideband_waypoints()},
        ],
        "orientationTab": {"centre": list(L.ORIENTATION_TAB_CENTRE)},
        "removalDirections": {"drive": [0, -1, 0], "psu": [0, 1, 0], "gpu": [0, 0, 1], "dimm": [0, 0, 1], "lid": [0, 0, 1]},
        # The same, for every part, plus the order parts come off in (see leaving_truth).
        "leaving": leaving_truth(),
        # Extras beyond the agreed keys, for tests that want them.
        "groupCount": asm.group_occurrences(),
        "uncolouredLeafCount": sum(1 for leaf in leaves if leaf.colour is None),
        "unnamedInstanceCount": sum(1 for leaf in leaves if leaf.instance is None),
        "colourByProductName": {p.name: p.colour for p in asm.parts if p.name is not None and shapes_per_name[p.name] == 1},
        # Placements painted on their own; these win over colourByProductName.
        "colourByInstance": {leaf.instance: leaf.instance_colour for leaf in leaves if leaf.instance_colour is not None},
        # Sub-assemblies placed at an angle that is not a multiple of 90 degrees.
        "tiltedGroups": tilted_groups(asm),
        # Every placed part as it was authored, independent of any converter: the names on the way
        # down from the root (instance name, else product name, else ""), the world placement as
        # 12 numbers row by row, and the true box of the placed exact solid as OCCT measures it.
        "leaves": [
            {
                "path": leaf.path,
                "mirrored": leaf.mirrored,
                "m": S.matrix_rows(leaf.trsf),
                "bbox": [[round(v, 4) + 0.0 for v in box[0]], [round(v, 4) + 0.0 for v in box[1]]],
            }
            for leaf, box in zip(leaves, boxes)
        ],
    }


def authored_json(truth):
    """authored.json as text: indented, but with each leaf on one line so the file stays readable."""
    leaves = truth["leaves"]
    text = json.dumps({**truth, "leaves": "@LEAVES@"}, indent=2, ensure_ascii=False)
    rows = ",\n".join("    " + json.dumps(leaf, ensure_ascii=False) for leaf in leaves)
    return text.replace('"@LEAVES@"', "[\n" + rows + "\n  ]") + "\n"


def options():
    parser = argparse.ArgumentParser(description="Writes the stand-in server as a STEP file.")
    parser.add_argument("--rev", choices=["A", "B"], default="A", help="A: the pinned stand-in (the default). B: the revised design.")
    parser.add_argument("--out", help="Revision B only: the .step file to write.")
    got = parser.parse_args()
    if got.rev == "A" and got.out:
        parser.error("--out is only for --rev B. Revision A is always written to fixtures/standin-4u.")
    return got


def main():
    got = options()
    started = time.time()
    if got.rev == "B":
        step_path = Path(got.out) if got.out else REV_B_DEFAULT
        if step_path.suffix.lower() not in (".step", ".stp"):
            sys.exit(f"Not written: --out must name a .step file, not {step_path}.")
        for pinned in (ROOT / "fixtures", ROOT / "public"):
            if _inside(step_path, pinned):
                sys.exit(f"Not written: revision B never goes under {pinned}. Revision A there is pinned. Pick another --out.")
        apply_revision_b()
        step_path.parent.mkdir(parents=True, exist_ok=True)
    else:
        step_path = STEP_PATH
        OUT.mkdir(parents=True, exist_ok=True)
    asm = Assembly("STANDIN-4U")
    for add in (add_shell_and_hardware, add_mainboard, add_cpu_area, add_drive_bay, add_fan_wall, add_gpu_tray, add_power, add_cables, add_air_duct, add_revision_b_parts):
        add(asm)
    built = time.time()
    asm.write_step(step_path)
    if REV == "B":
        # The mainboard unit keeps its ids in B, so the same hints apply; the converter finds them beside the file.
        hints = step_path.with_name(step_path.stem + ".hints.json")
        shutil.copyfile(OUT / "standin-4u.hints.json", hints)
        print(f"wrote {step_path}  ({step_path.stat().st_size / 1e6:.2f} MB), revision B")
        print(f"wrote {hints}")
        print(f"build {built - started:.1f}s, write {time.time() - built:.1f}s")
        return
    truth = authored_truth(asm)
    JSON_PATH.write_text(authored_json(truth), encoding="utf-8", newline="\n")

    print(f"wrote {STEP_PATH}  ({STEP_PATH.stat().st_size / 1e6:.2f} MB)")
    print(f"wrote {JSON_PATH}")
    print(f"leaves={truth['leafCount']} protos={truth['protoCount']} groups={truth['groupCount']} "
          f"uncoloured={truth['uncolouredLeafCount']} mirrored={truth['mirroredOccurrences']} tilted={truth['tiltedGroups']}")
    print(f"envelope={truth['envelope']}")
    print(f"build {built - started:.1f}s, write {time.time() - built:.1f}s")


if __name__ == "__main__":
    main()
