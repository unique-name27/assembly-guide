// Recognises a vendor part number at the start of a CAD product name:
//   "900-21010-0040_GPU-MODULE"  -> "900-21010-0040"    number-led, before "_", a space or the end
//   "PWS-3K01A-1R_PSU-3000W"     -> "PWS-3K01A-1R"      letter-led, only before "_"
//   "PK8071305072902_CPU"        -> "PK8071305072902"   no dashes, only before "_"
// Part numbers are what a bill of materials is matched on, so a missed one costs more than a
// wrong one; even so, ordinary names such as "SCREW-M3X8_ZINC" must not be read as numbers.

// Letters/digits in dash-separated groups, ending at "_", white space or the end of the name.
const LEADING_TOKEN = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)(_|\s|$)/;

// A size or rating rather than a code: "M3X8", "80MM", "3000W", "64GB".
const MEASUREMENT = /^(?:M\d+(?:X\d+)?|\d+(?:X\d+)?(?:MM|CM|IN|W|KW|V|A|GB|TB|MB|HZ|U|G))$/i;

const digitCount = (text) => text.replace(/[^0-9]/g, '').length;
const isWord = (group) => /^[A-Za-z]{5,}$/.test(group);
const isCode = (group) =>
  /^\d{3,}$/.test(group) || (group.length >= 4 && /[A-Za-z]/.test(group) && /\d/.test(group) && !MEASUREMENT.test(group));

/** Number-led and dash-grouped, e.g. "900-21010-0040": unmistakable whatever follows it. */
function isNumberLed(groups) {
  return groups.length >= 2 && /\d/.test(groups[0]) && digitCount(groups.join('')) >= 4;
}

/**
 * Letter-led, e.g. "MS-0304-ZN" or "FAN-0218L4". These look more like ordinary names, so they
 * only count in the "NUMBER_DESCRIPTION" layout, need a group that reads as a code, and may not
 * contain a plain word of five letters or more ("SCREW", "BRACKET").
 */
function isCodeBeforeDescription(groups, separator, description) {
  if (separator !== '_' || !/[A-Za-z]/.test(description)) return false;
  if (groups.some(isWord) || !groups.some(isCode)) return false;
  const digits = digitCount(groups.join(''));
  return groups.length === 1 ? digits >= 4 && /[A-Za-z]/.test(groups[0]) : digits >= 2;
}

/** Returns the part number or null. */
export function recognisePartNumber(productName) {
  if (!productName) return null;
  const name = productName.trim();
  const match = LEADING_TOKEN.exec(name);
  if (!match) return null;
  const [whole, token, separator] = match;
  const groups = token.split('-');
  if (isNumberLed(groups) || isCodeBeforeDescription(groups, separator, name.slice(whole.length))) return token;
  return null;
}
