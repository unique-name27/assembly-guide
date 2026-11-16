// The type of tools/convert/partnumber.mjs, so that the viewer's source can import the converter's
// own recogniser: one recogniser, not a port.

/** The vendor part number at the start of a CAD product name, or null. */
export function recognisePartNumber(productName: string | null | undefined): string | null;
