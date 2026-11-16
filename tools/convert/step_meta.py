"""Facts read from a STEP file without building geometry: hash, schema, length units, placeholder names.

Used by read_ocp.py. Nothing here imports OCP, so it can be tested or reused on its own.
"""
import hashlib
import mmap
import re
from collections import Counter

# OCCT reports the unit name as written in the file: SI names in lower case ("millimetre"),
# conversion-based names as the exporter spelled them ("INCH", "inch", "FOOT").
UNIT_NAMES = {
    "millimetre": "mm", "millimeter": "mm", "mm": "mm",
    "centimetre": "cm", "centimeter": "cm", "cm": "cm",
    "metre": "m", "meter": "m", "m": "m",
    "inch": "in", "inches": "in", "in": "in",
    "foot": "ft", "feet": "ft", "ft": "ft",
}

# Placeholders an OCCT-based exporter writes when the author gave no name. A product that is
# really called "ASSEMBLY" or "SOLID" is NOT a placeholder: the reader switches OCCT's automatic
# naming off, so a name like that can only have come from the file and is kept as written.
AUTO_PRODUCT_PREFIX = "Open CASCADE STEP translator"
AUTO_INSTANCE = re.compile(r"^=>\[[\d:]+\]$")

NAUO = re.compile(rb"NEXT_ASSEMBLY_USAGE_OCCURRENCE\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'")
SCHEMA = re.compile(rb"FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'")


def sha256_of(path):
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def schema_of(path):
    """Text of the first FILE_SCHEMA entry, or None. The header is always near the top of the file."""
    with open(path, "rb") as fh:
        match = SCHEMA.search(fh.read(65536))
    return match.group(1).decode("latin-1").strip() if match else None


def source_units(unit_names):
    """Pick the file's length unit from the names OCCT found (one per representation context).

    Returns (code, note). Mixed-unit files report the most common unit; OCCT converts each
    context separately, so geometry is right either way and this value is informational.
    """
    if not unit_names:
        return "mm", "the file declares no length unit; OCCT assumes millimetres"
    counts = Counter(UNIT_NAMES.get(name.strip().lower(), name.strip().lower()) for name in unit_names)
    code, _ = counts.most_common(1)[0]
    note = None
    if len(counts) > 1:
        note = "mixed length units in file: " + ", ".join(f"{k} x{v}" for k, v in counts.most_common())
    return code, note


def unnamed_instance_ids(path):
    """Ids of assembly usages whose name is empty.

    OCCT falls back to the usage's id ('1', '2', 'NAUO7') when the name is empty, which would
    otherwise pass for a real instance name. Returns the ids that are never used as a real name.
    """
    ids_without_name, real_names = set(), set()
    with open(path, "rb") as fh, mmap.mmap(fh.fileno(), 0, access=mmap.ACCESS_READ) as text:
        for match in NAUO.finditer(text):
            usage_id = match.group(1).decode("latin-1")
            name = match.group(2).decode("latin-1")
            if name.strip():
                real_names.add(name)
            else:
                ids_without_name.add(usage_id)
    return ids_without_name - real_names


def clean_product_name(name):
    """A product name as the author wrote it, or None when it is empty or the exporter's placeholder."""
    if name is None or not name.strip():
        return None
    if name.startswith(AUTO_PRODUCT_PREFIX):
        return None
    return name


def clean_instance_name(name, unnamed_ids):
    """An occurrence name as the author wrote it, or None when it is empty or a stand-in for one."""
    if name is None or not name.strip():
        return None
    if name in unnamed_ids or AUTO_INSTANCE.match(name):
        return None
    return name


def significant(value, digits):
    """`value` rounded to `digits` significant figures, as text ("0" for anything that rounds to nothing)."""
    if not value or abs(value) < 1e-9:
        return "0"
    return f"{value:.{digits - 1}e}"


def shape_signature(volume, area, extents):
    """The measurements that name a shape which has no name of its own.

    Only exact-geometry numbers go in (volume, surface area, the three bounding-box side lengths
    sorted smallest first), rounded well above numerical noise. Nothing here depends on how the
    shape was turned into triangles, so changing the mesh settings or the OCCT version keeps it.
    """
    sides = sorted(float(e) for e in extents)
    return {
        "volume": significant(abs(volume), 4),
        "area": significant(abs(area), 4),
        "extents": [f"{side:.1f}" for side in sides],
    }


def shape_hash6(signature):
    """Six hex digits of the signature: the `<hash6>` in an `unnamed-<hash6>` part id."""
    text = "|".join([signature["volume"], signature["area"], *signature["extents"]])
    return hashlib.sha256(text.encode("ascii")).hexdigest()[:6]
