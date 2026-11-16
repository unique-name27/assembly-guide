"""Circuit boards and what is soldered or clipped to them.

Single-use boards are built where they sit (world millimetres). Repeated parts (socket,
CPU, heatsink, DIMM, DIMM slot block) are built at their own origin.
"""
import layout as L
import shapes as S


def _block(x0, y0, x1, y1, top, base):
    """Connector block standing on a board; sunk half a millimetre in so the fuse is clean."""
    return S.box(x0, y0, base - 0.5, x1, y1, top)


def mainboard_pcb():
    """Mainboard with standoff holes and the four connector blocks the cables plug into."""
    holes = [S.circle(x, y, L.HOLE_R) for x, y in L.STANDOFFS]
    board = S.prism("xy", S.rect(L.MB_X0, L.MB_Y0, L.MB_X1, L.MB_Y1), L.MB_Z0, L.MB_Z1, holes=holes)
    blocks = [_block(*b, base=L.MB_Z1) for b in (L.MB_FAN_HEADER, L.MB_DATA_PORT_BLOCK, L.MB_POWER_BLOCK, L.MB_NIC_BLOCK)]
    chipset = _block(250, 420, 290, 446, 18, base=L.MB_Z1)
    return S.fuse(board, *blocks, chipset, what="mainboard")


def cpu_socket():
    """Socket frame with a pocket for the CPU. Local frame: centred, z=0 on the board."""
    body = S.box(-43, -33, 0, 43, 33, L.SOCKET_H)
    pocket = S.box(-39, -29, L.SOCKET_FLOOR, 39, 29, L.SOCKET_H + 1)
    return S.cut(body, pocket, what="socket")


def cpu():
    """Substrate plus a rounded heat spreader. Local frame: centred, z=0 under the substrate."""
    substrate = S.box(-38.5, -28.5, 0, 38.5, 28.5, 2)
    spreader = S.fillet_edges_along(S.box(-34, -24, 1.5, 34, 24, L.CPU_H), "z", 3)
    return S.fuse(substrate, spreader, what="cpu")


def heatsink():
    """Thirty-fin tower heatsink, fins running front to back. Local frame: centred, z=0 under the base."""
    half, fin, count, top = 47.0, 1.2, 30, 55.0
    pitch = (2 * half - fin) / (count - 1)
    teeth = [(-half + pitch * k, -half + pitch * k + fin, top) for k in range(count)]
    return S.prism("xz", S.comb(-half, half, 0, 5, teeth), -55, 55)


def dimm_slot_block():
    """Eight DIMM sockets on one base. Local frame: x=0 at the left edge, y=0 at the front, z=0 on the board."""
    teeth = []
    for i in range(L.DIMM_PER_BANK):
        c = 5.75 + L.DIMM_PITCH * i
        teeth += [(c - 3.75, c - 1.3, 6), (c + 1.3, c + 3.75, 6)]
    width = 5.75 * 2 + L.DIMM_PITCH * (L.DIMM_PER_BANK - 1)
    return S.prism("xz", S.comb(0, width, 0, L.DIMM_SLOT_BASE, teeth), 0, L.DIMM_SLOT_Y1 - L.DIMM_SLOT_Y0)


def dimm():
    """Memory module with the key notch and latch notches. Local frame: x=0 mid-thickness, y=0 front, z=0 bottom edge."""
    n, h = 133.35, 31.25
    outline = [
        (0, 0), (65, 0), (65, 3), (68, 3), (68, 0), (n, 0), (n, 17), (n - 2.5, 17), (n - 2.5, 21), (n, 21),
        (n, h), (0, h), (0, 21), (2.5, 21), (2.5, 17), (0, 17),
    ]
    board = S.prism("yz", outline, -1.2, 1.2)
    chips = [S.box(sx * 1.0, 8, 6, sx * 1.9, n - 8, 27) for sx in (-1, 1)]
    return S.fuse(board, *chips, what="dimm")


def drive_backplane():
    """Vertical board behind the drives: eight drive connectors in front, one data connector behind."""
    board = S.box(L.DRIVE_CAGE_X0, L.BACKPLANE_Y0, L.FLOOR, L.DRIVE_CAGE_X1, L.BACKPLANE_Y1, L.DRIVE_CAGE_TOP)
    sockets = [
        S.box(L.drive_centre_x(i) - 5.5, L.BACKPLANE_Y0 - 2, 18, L.drive_centre_x(i) + 5.5, L.BACKPLANE_Y0 + 0.5, 52)
        for i in range(L.DRIVE_N)
    ]
    px, py, pz = L.BACKPLANE_DATA_PORT
    data = S.box(px - 16, L.BACKPLANE_Y1 - 0.5, pz - 7, px, py + 5, pz + 7)
    return S.fuse(board, *sockets, data, what="backplane")


def gpu_baseboard():
    """Board the GPUs plug into: eight grooved slots and two power connectors at the front edge."""
    z0, z1 = L.GPU_BOARD_Z0, L.GPU_BOARD_Z1
    board = S.box(L.GPU_BOARD_X0, L.GPU_BOARD_Y0, z0, L.GPU_BOARD_X1, L.GPU_BOARD_Y1, z1)
    ty0, ty1 = L.GPU_Y0 + L.GPU_TONGUE_Y[0] - 2.5, L.GPU_Y0 + L.GPU_TONGUE_Y[1] + 2.5
    slots = []
    for i in range(L.GPU_N):
        c = L.gpu_x(i)
        walls = [(c - 4.5, c - 1.1, L.GPU_SLOT_TOP), (c + 1.1, c + 4.5, L.GPU_SLOT_TOP)]
        slots.append(S.prism("xz", S.comb(c - 4.5, c + 4.5, z1 - 0.5, L.GPU_SLOT_FLOOR, walls), ty0, ty1))
    by0, by1 = L.GPU_POWER_BLOCK_Y
    power = [_block(x - 7, by0, x + 7, by1, L.GPU_POWER_BLOCK_TOP, base=z1) for x in L.GPU_POWER_X]
    return S.fuse(board, *slots, *power, what="gpu baseboard")


def power_distribution_board():
    """Vertical board the PSUs plug into from behind; cable connectors on its front face."""
    board = S.box(L.PDB_X0, L.PDB_Y0, L.FLOOR, L.PDB_X1, L.PDB_Y1, L.PDB_TOP)
    psu_ports = []
    for i in range(L.PSU_N):
        c = L.psu_x(i) + L.PSU_W / 2
        psu_ports.append(S.box(c - 24, L.PDB_Y1 - 0.5, 15, c + 24, L.PDB_PSU_PORT_Y, 27))
    z = L.PDB_PORT_Z
    cable_ports = [S.box(x - 7, L.PDB_FRONT_PORT_Y, z - 8, x + 7, L.PDB_Y0 + 0.5, z + 8) for x in L.GPU_POWER_X]
    mb_port = S.box(L.PDB_MB_POWER_X - 15, L.PDB_FRONT_PORT_Y, z - 8, L.PDB_MB_POWER_X + 15, L.PDB_Y0 + 0.5, z + 8)
    return S.fuse(board, *psu_ports, *cable_ports, mb_port, what="pdb")


def nic_card():
    """Network card on its cradle: board, finned heatsink, two port cages and the rear faceplate."""
    z0 = L.NIC_PCB_Z0
    zt = z0 + 1.6
    x0, x1 = L.NIC_CRADLE_X0 + 2.5, L.NIC_CRADLE_X1 - 2.5
    rear = L.TUB_Y1 - L.SHEET  # inner face of the rear wall; the faceplate fills the wall opening
    board = S.box(x0, L.NIC_CRADLE_Y0 + 2, z0, x1, rear + 0.5, zt)
    fins = [(364 + 5.2 * k, 364 + 5.2 * k + 1.2, zt + 9.5) for k in range(10)]
    sink = S.prism("xz", S.comb(362, 414, zt - 0.2, zt + 2, fins), 684, 728)
    cages = [S.box(x, 736, zt - 0.2, x + 30, L.TUB_Y1 + 2, 20) for x in (354, 392)]
    plate = S.box(x0 + 0.5, rear, 4.5, x1 - 0.5, L.TUB_Y1, 22)
    return S.fuse(board, sink, *cages, plate, what="nic")
