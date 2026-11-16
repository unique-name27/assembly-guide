"""Cable routes for the stand-in server.

Four cables get real swept geometry (as CAD usually exports them: rigid, in their installed
pose). Two more are listed with waypoints only, standing in for the cables a real kit ships
but the CAD leaves out.
"""
import layout as L
import shapes as S


def _mid(lo, hi):
    return (lo + hi) / 2


def gpu_power_route():
    """PDB front connector -> forward under the GPU tray -> up past its front edge -> back into the baseboard.

    Local frame: x=0 on the cable centre line, so one shape serves both cables.
    """
    drop_y = L.GPU_BOARD_Y0 - 10  # clear of the baseboard edge and of the mainboard behind it
    return [
        (0, L.PDB_FRONT_PORT_Y, L.PDB_PORT_Z),
        (0, drop_y, L.PDB_PORT_Z),
        (0, drop_y, L.GPU_POWER_PORT_Z),
        (0, L.GPU_POWER_BLOCK_Y[0], L.GPU_POWER_PORT_Z),
    ]


def backplane_data_route():
    """Mainboard data connector -> side channel past the fan wall -> across to the drive backplane."""
    x0, y0, x1, _, _ = L.MB_DATA_PORT_BLOCK
    px, py, pz = L.BACKPLANE_DATA_PORT
    channel_x = _mid(L.FAN_CAGE_X1, L.LIFT_X1 + 1)  # between the fan cage and the right wall, not under the lid flange
    turn_y = _mid(L.FAN_CAGE_Y1, L.MB_Y0) - 1
    return [(_mid(x0, x1), y0, pz), (_mid(x0, x1), turn_y, pz), (channel_x, turn_y, pz), (channel_x, py, pz), (px, py, pz)]


def fan_harness_route():
    """Mainboard fan header (top) -> up -> forward -> along the back of the fan cage to its header block."""
    x0, y0, x1, y1, top = L.MB_FAN_HEADER
    px, py, pz = L.FAN_HARNESS_PORT
    x, y = _mid(x0, x1), _mid(y0, y1)
    return [(x, y, top), (x, y, pz), (x, py, pz), (px, py, pz)]


def gpu_power_cable():
    return S.pipe(gpu_power_route(), 4.0, 10.0)


def backplane_data_cable():
    return S.pipe(backplane_data_route(), 3.0, 8.0)


def fan_harness():
    return S.pipe(fan_harness_route(), 2.5, 7.0)


def mainboard_power_waypoints():
    """No geometry in the CAD: PDB front connector -> under the GPU power cables -> mainboard power connector."""
    bx0, _, bx1, by1, _ = L.MB_POWER_BLOCK
    x = _mid(bx0, bx1)
    return [[L.PDB_MB_POWER_X, L.PDB_FRONT_PORT_Y, L.PDB_PORT_Z], [L.PDB_MB_POWER_X, 480.0, 18.0], [x, 480.0, 18.0], [x, by1, 18.0]]


def nic_sideband_waypoints():
    """No geometry in the CAD: mainboard NIC connector -> back under the GPU tray -> front edge of the NIC."""
    bx0, _, bx1, by1, _ = L.MB_NIC_BLOCK
    x = _mid(bx0, bx1)
    return [[x, by1, 16.0], [x, 560.0, 16.0], [x - 2, 660.0, 12.0], [x - 2, L.NIC_CRADLE_Y0 + 2, L.NIC_PCB_Z0 + 4]]
