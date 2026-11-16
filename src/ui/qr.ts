/**
 * The square code a phone's camera reads (a QR code) for a link. A thin wrapper round the
 * `qrcode-generator` package; this file is loaded only when "Share this step" is opened, so the
 * encoder is not part of what every visitor downloads.
 */
import qrcode from 'qrcode-generator';

/** The code for a text as rows of squares: true is a dark square. Error correction "M" (a scuffed screen still reads). */
export function qrModules(text: string): boolean[][] {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_unused, column) => code.isDark(row, column)));
}

/** The clear margin every reader needs round the code, in squares. */
export const QUIET_ZONE = 4;

/**
 * The dark squares as one SVG path, in a drawing `size` squares across (the code plus its clear
 * margin). Each run of dark squares in a row is one rectangle.
 */
export function qrPath(modules: readonly (readonly boolean[])[]): { d: string; size: number } {
  const parts: string[] = [];
  modules.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      let end = x;
      while (end < row.length && row[end]) end += 1;
      parts.push(`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  });
  return { d: parts.join(''), size: modules.length + QUIET_ZONE * 2 };
}
