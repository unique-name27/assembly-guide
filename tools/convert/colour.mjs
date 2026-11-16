// Turns a colour from the STEP reader into the "#rrggbb" a web page or a designer would recognise.
//
// The reader hands over what OCCT stores, which is LINEAR light (0..1). CAD files and web colours
// use the sRGB curve instead, so writing the linear numbers straight into a hex code would make
// every colour far too dark (orange #e8731a would come out as #ce2c03).

/** One linear-light component (0..1) as an sRGB component (0..1). */
export function linearToSrgb(value) {
  const v = Math.min(Math.max(value, 0), 1);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** "#rrggbb" for a linear [r, g, b] triple, or null when the part has no colour. */
export function colourHex(linearRgb) {
  if (!linearRgb) return null;
  return `#${linearRgb.map((c) => Math.round(linearToSrgb(c) * 255).toString(16).padStart(2, '0')).join('')}`;
}
