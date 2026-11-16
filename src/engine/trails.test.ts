// Checks the dashed lines of the blow-up: which pieces get one, how strongly, and in which colour.
import { Color, PerspectiveCamera, Vector3 } from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { describe, expect, it } from 'vitest';
import { BEHIND_STRENGTH, CASING_PX, createTrails, STRONG_PX, type TrailStyle } from './trails';

const STYLE: TrailStyle = { colour: '#000000', opacity: 0.5, fastener: 0, selected: '#ff0000' };

// Three pieces, one part each: a lid (part 0), a screw that held the lid down (part 1) and a
// board (part 2). The lid comes off between blow-up amounts 0.4 and 0.8, so that is the stretch
// over which the screw's line fades out.
const make = (style: TrailStyle = STYLE) =>
  createTrails({
    seats: [new Vector3(0, 0, 10), new Vector3(5, 0, 10), new Vector3(0, 0, 2)],
    leaders: [0, 1, 2],
    fasteners: [false, true, false],
    heldUntil: [
      [0, 0],
      [0.4, 0.8],
      [0, 0],
    ],
    style,
    dash: 4,
    gap: 2,
  });

/** How far each of the three parts has moved, straight up. */
const pose = (lid: number, screw: number, board: number): number[] => [0, 0, lid, 0, 0, screw, 0, 0, board];

/** Strength of the n-th line drawn (the fourth number of its first point's colour). */
const strength = (trails: ReturnType<typeof make>, line: number): number => trails.object3d.geometry.getAttribute('color').getW(line * 2);
/** Red, green and blue of the n-th line drawn. */
const ink = (trails: ReturnType<typeof make>, line: number): number[] => {
  const colour = trails.object3d.geometry.getAttribute('color');
  return [colour.getX(line * 2), colour.getY(line * 2), colour.getZ(line * 2)];
};

describe('the dashed lines of the blow-up', () => {
  it('draws nothing while the model is assembled', () => {
    const trails = make();
    trails.update(pose(0, 0, 0), 0);
    expect(trails.count()).toBe(0);
    expect(trails.object3d.visible).toBe(false);
  });

  it('gives no line to a piece that has barely moved', () => {
    const trails = make();
    trails.update(pose(0.2, 0, 0), 0.01);
    expect(trails.count()).toBe(0);
  });

  it('runs each line from where the piece seats to where it is now, with the dashes measured along it', () => {
    const trails = make();
    trails.update(pose(80, 0, 0), 0.6);
    expect(trails.count()).toBe(1);
    const position = trails.object3d.geometry.getAttribute('position');
    expect([position.getX(0), position.getY(0), position.getZ(0)]).toEqual([0, 0, 10]);
    expect([position.getX(1), position.getY(1), position.getZ(1)]).toEqual([0, 0, 90]);
    const along = trails.object3d.geometry.getAttribute('lineDistance');
    expect([along.getX(0), along.getX(1)]).toEqual([0, 80]);
    expect(trails.object3d.geometry.drawRange.count).toBe(2);
  });

  it('draws the lines quietly, at the strength the look gives', () => {
    const trails = make();
    trails.update(pose(80, 100, 40), 1);
    expect(strength(trails, 0)).toBeCloseTo(0.5, 6);
    expect(ink(trails, 0)).toEqual([0, 0, 0]);
  });

  it("draws a screw's line like the others while the screw is out and the part it held is still in place", () => {
    const trails = make();
    // The screw has risen, the lid has not left yet.
    trails.update(pose(0, 60, 0), 0.3);
    expect(trails.count()).toBe(1);
    expect(strength(trails, 0)).toBeCloseTo(0.5, 6);
  });

  it("fades the screw's line out as the part it held comes off too", () => {
    const trails = make();
    // Half way through the lid's own move: the screw's line is at half strength.
    trails.update(pose(40, 100, 0), 0.6);
    expect(trails.count()).toBe(2); // the lid's line, then the screw's
    expect(strength(trails, 0)).toBeCloseTo(0.5, 6);
    expect(strength(trails, 1)).toBeCloseTo(0.25, 6);
    // The lid has arrived: the screw hovers over it, and has no line.
    trails.update(pose(80, 100, 0), 0.8);
    expect(trails.count()).toBe(1);
    // Fully blown apart: one line for the lid and one for the board, none for the screw.
    trails.update(pose(80, 100, 40), 1);
    expect(trails.count()).toBe(2);
  });

  it('draws the line of the selected piece as an object of its own, a screw included', () => {
    const trails = make();
    trails.update(pose(80, 100, 40), 1);
    expect(trails.strong.visible).toBe(false);
    expect(trails.selectedLine()).toBeNull();
    trails.setSelected(1); // the screw, which has no quiet line when fully blown apart
    expect(trails.count()).toBe(3);
    expect(trails.strong.visible).toBe(true);
    expect(trails.selectedLine()).toEqual({ from: [5, 0, 10], to: [5, 0, 110] });
    // The quiet lines are the lid's and the board's, as they were.
    expect(trails.object3d.geometry.drawRange.count).toBe(4);
    expect(strength(trails, 0)).toBeCloseTo(0.5, 6);
    expect(ink(trails, 0)).toEqual([0, 0, 0]);
    trails.setSelected(0); // the lid: its quiet line gives way to the strong one
    expect(trails.count()).toBe(2);
    expect(trails.object3d.geometry.drawRange.count).toBe(2);
    expect(trails.selectedLine()).toEqual({ from: [0, 0, 10], to: [0, 0, 90] });
    trails.setSelected(null);
    expect(trails.count()).toBe(2);
    expect(trails.object3d.geometry.drawRange.count).toBe(4);
    expect(trails.strong.visible).toBe(false);
    expect(trails.selectedLine()).toBeNull();
  });

  /** One of the twelve small objects the selected line is drawn with, by name. */
  const named = (trails: ReturnType<typeof make>, name: string): LineSegments2 => {
    const found = (trails.strong.children as LineSegments2[]).find((each) => each.name === name);
    if (!found) throw new Error('nothing is called ' + name);
    return found;
  };
  const inkOf = (trails: ReturnType<typeof make>, name: string): LineMaterial => named(trails, name).material as LineMaterial;

  it("draws the selected piece's line wide and in its own colour, twice: through whatever is in front at part strength, then at full strength where it is in plain sight", () => {
    const trails = make({ ...STYLE, casing: '#0000ff' });
    trails.update(pose(80, 100, 40), 1);
    trails.setSelected(0);
    const drawn = trails.strong.children as LineSegments2[];
    // The line, the dot at its seat and the arrowhead for a cut-off seat end; an edge under each; all of it twice.
    expect(drawn.map((each) => each.name)).toEqual(['line-edge-behind', 'line-behind', 'dot-edge-behind', 'dot-behind', 'arrow-edge-behind', 'arrow-behind', 'line-edge', 'line', 'dot-edge', 'dot', 'arrow-edge', 'arrow']);
    for (const each of drawn) {
      expect((each.material as LineMaterial).depthWrite).toBe(false);
      expect((each.material as LineMaterial).linewidth).toBeGreaterThanOrEqual(STRONG_PX);
      expect(each.renderOrder).toBeGreaterThan(trails.object3d.renderOrder + 2);
    }
    // In order: every later object is drawn after every earlier one, so the full-strength pass lies over the faint one.
    expect(drawn.every((each, index) => index === 0 || each.renderOrder > (drawn[index - 1]?.renderOrder ?? Infinity))).toBe(true);
    // The first pass shows through everything, at part strength; the second only where nothing stands in front, at full strength.
    for (const name of ['line', 'dot', 'arrow']) {
      expect(inkOf(trails, name + '-behind').depthTest).toBe(false);
      expect(inkOf(trails, name + '-behind').opacity).toBe(BEHIND_STRENGTH);
      expect(inkOf(trails, name).depthTest).toBe(true);
      expect(inkOf(trails, name).opacity).toBe(1);
      expect(inkOf(trails, name + '-edge-behind').opacity).toBeCloseTo(inkOf(trails, name + '-edge').opacity * BEHIND_STRENGTH, 9);
      expect(inkOf(trails, name).color.equals(new Color('#ff0000'))).toBe(true);
      expect(inkOf(trails, name + '-edge').color.equals(new Color('#0000ff'))).toBe(true);
      // The edge is exactly two whole pixels wider than what it edges: one pixel each side wherever the line falls on the pixel grid.
      expect(inkOf(trails, name + '-edge').linewidth - inkOf(trails, name).linewidth).toBe(CASING_PX * 2);
    }
    expect(BEHIND_STRENGTH).toBeGreaterThanOrEqual(0.4);
    expect(BEHIND_STRENGTH).toBeLessThanOrEqual(0.6);
    expect(Number.isInteger(STRONG_PX) && Number.isInteger(CASING_PX)).toBe(true);
    expect(STRONG_PX).toBeGreaterThanOrEqual(2);
    expect(inkOf(trails, 'line').linewidth).toBe(STRONG_PX);
    expect(inkOf(trails, 'line').dashed).toBe(true);
    expect(inkOf(trails, 'dot').dashed).toBe(false);
    expect(inkOf(trails, 'dot').linewidth).toBeGreaterThan(STRONG_PX * 2);
    // On show: the line and its dot, with their edges; the arrowhead only once fit() has cut the seat end off.
    for (const name of ['line', 'line-edge', 'dot', 'dot-edge', 'line-behind', 'dot-edge-behind']) expect(named(trails, name).visible).toBe(true);
    for (const name of ['arrow', 'arrow-edge', 'arrow-behind', 'arrow-edge-behind']) expect(named(trails, name).visible).toBe(false);
    // A look without an edge colour draws none.
    trails.setStyle(STYLE);
    for (const name of ['line-edge', 'dot-edge', 'line-edge-behind', 'dot-edge-behind', 'arrow-edge']) expect(named(trails, name).visible).toBe(false);
    expect(named(trails, 'line').visible && named(trails, 'dot').visible).toBe(true);
  });

  it('keeps the selected line inside the free area: what runs on under a panel is not drawn, and a cut-off seat end gets an arrowhead in place of the dot', () => {
    const trails = make({ ...STYLE, casing: '#0000ff' });
    trails.update(pose(80, 100, 40), 1);
    trails.setSelected(0); // the lid: its line runs straight up from (0, 0, 10) to (0, 0, 90)
    // A camera that looks at the line square on, from 500 away, with the line's own "up" up the picture.
    const camera = new PerspectiveCamera(40, 1, 1, 2000);
    camera.up.set(0, 0, 1);
    camera.position.set(0, -500, 50);
    camera.lookAt(0, 0, 50);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const canvas = { width: 400, height: 400 };
    /** Where a point of the model is on the picture, in pixels from the top left. */
    const onPicture = (point: readonly number[]): { x: number; y: number } => {
      const p = new Vector3(point[0], point[1], point[2]).project(camera);
      return { x: ((p.x + 1) / 2) * canvas.width, y: ((1 - p.y) / 2) * canvas.height };
    };
    const seat = onPicture([0, 0, 10]);
    const piece = onPicture([0, 0, 90]);
    expect(seat.y).toBeGreaterThan(piece.y); // the seat is the lower end

    // Nothing covers the picture: the whole line, with its dot.
    trails.fit(camera, { left: 0, top: 0, right: 400, bottom: 400, ...canvas });
    expect(trails.selectedDrawn()).toEqual({ from: [0, 0, 10], to: [0, 0, 90], cut: false });
    expect(named(trails, 'dot').visible).toBe(true);
    expect(named(trails, 'arrow').visible).toBe(false);

    // A panel covers the bottom of the picture, to 20 px above the seat: the line stops 7 px short of the panel.
    const bottom = seat.y - 20;
    trails.fit(camera, { left: 0, top: 0, right: 400, bottom, ...canvas });
    const cut = trails.selectedDrawn();
    expect(cut?.cut).toBe(true);
    expect(cut?.to).toEqual([0, 0, 90]);
    expect(onPicture(cut?.from ?? [0, 0, 0]).y).toBeCloseTo(bottom - 7, 4);
    expect(onPicture(cut?.from ?? [0, 0, 0]).x).toBeCloseTo(seat.x, 6);
    // The whole line is still what selectedLine() says: only what is drawn changed.
    expect(trails.selectedLine()).toEqual({ from: [0, 0, 10], to: [0, 0, 90] });
    // The dot (which would be under the panel) gives way to an arrowhead at the cut.
    for (const name of ['dot', 'dot-edge', 'dot-behind']) expect(named(trails, name).visible).toBe(false);
    for (const name of ['arrow', 'arrow-edge', 'arrow-behind', 'line']) expect(named(trails, name).visible).toBe(true);
    // Its two strokes start at the cut and run back along the line, one to each side of it, about 11 px long, all inside the free area.
    const starts = named(trails, 'arrow').geometry.getAttribute('instanceStart');
    const ends = named(trails, 'arrow').geometry.getAttribute('instanceEnd');
    const tip = onPicture(cut?.from ?? [0, 0, 0]);
    const sides: number[] = [];
    for (const stroke of [0, 1]) {
      const from = onPicture([starts.getX(stroke), starts.getY(stroke), starts.getZ(stroke)]);
      const to = onPicture([ends.getX(stroke), ends.getY(stroke), ends.getZ(stroke)]);
      expect(Math.hypot(from.x - tip.x, from.y - tip.y)).toBeLessThan(1e-3);
      expect(Math.hypot(to.x - tip.x, to.y - tip.y)).toBeCloseTo(11, 2);
      expect(to.y).toBeLessThan(tip.y); // back up the line, away from the panel
      expect(to.y).toBeLessThanOrEqual(bottom);
      sides.push(Math.sign(to.x - tip.x));
    }
    expect(sides.sort()).toEqual([-1, 1]);

    // The panel covers the line's top end instead: that end is simply cut; the seat keeps its dot.
    trails.fit(camera, { left: 0, top: piece.y + 20, right: 400, bottom: 400, ...canvas });
    const topCut = trails.selectedDrawn();
    expect(topCut?.cut).toBe(false);
    expect(topCut?.from).toEqual([0, 0, 10]);
    expect(onPicture(topCut?.to ?? [0, 0, 0]).y).toBeCloseTo(piece.y + 27, 4);
    expect(named(trails, 'dot').visible).toBe(true);
    expect(named(trails, 'arrow').visible).toBe(false);

    // The whole line is under a panel: none of it is drawn.
    trails.fit(camera, { left: 0, top: 0, right: 400, bottom: piece.y - 30, ...canvas });
    expect(trails.selectedDrawn()).toBeNull();
    for (const name of ['line', 'line-edge', 'dot', 'arrow', 'line-behind']) expect(named(trails, name).visible).toBe(false);
    // And back: the whole line again.
    trails.fit(camera, { left: 0, top: 0, right: 400, bottom: 400, ...canvas });
    expect(trails.selectedDrawn()).toEqual({ from: [0, 0, 10], to: [0, 0, 90], cut: false });
    expect(named(trails, 'line').visible && named(trails, 'dot').visible).toBe(true);
    // With no piece selected there is nothing to fit.
    trails.setSelected(null);
    trails.fit(camera, { left: 0, top: 0, right: 400, bottom: 400, ...canvas });
    expect(trails.selectedDrawn()).toBeNull();
  });

  it('draws the other lines fainter while a piece is selected, when the look says so', () => {
    const trails = make({ ...STYLE, whileSelected: 0.4 });
    trails.update(pose(80, 100, 40), 1);
    expect(strength(trails, 0)).toBeCloseTo(0.5, 6);
    trails.setSelected(2); // the board
    expect(trails.count()).toBe(2); // the lid's quiet line and the board's strong one
    expect(strength(trails, 0)).toBeCloseTo(0.2, 6);
    trails.setSelected(null);
    expect(strength(trails, 0)).toBeCloseTo(0.5, 6);
    expect(strength(trails, 1)).toBeCloseTo(0.5, 6);
  });

  it("stops the selected piece's line at the face of the piece, not in its middle", () => {
    const sized = createTrails({
      seats: [new Vector3(0, 0, 10), new Vector3(5, 0, 10)],
      leaders: [0, 1],
      fasteners: [false, false],
      halves: [new Vector3(50, 40, 6), new Vector3(2, 2, 30)],
      heldUntil: [
        [0, 0],
        [0, 0],
      ],
      style: STYLE,
      dash: 4,
      gap: 2,
    });
    sized.setSelected(0);
    // Straight up by 80: the piece is 6 thick each way, so the line ends 6 short of its middle.
    sized.update([0, 0, 80, 0, 0, 0], 1);
    expect(sized.selectedLine()).toEqual({ from: [0, 0, 10], to: [0, 0, 84] });
    // Sideways by 200: now it is the piece's half width that counts.
    sized.update([200, 0, 0, 0, 0, 0], 1);
    expect(sized.selectedLine()).toEqual({ from: [0, 0, 10], to: [150, 0, 10] });
    // A piece that has not yet cleared its own seat gets the whole line, middle to middle.
    sized.setSelected(1);
    sized.update([0, 0, 0, 0, 0, 20], 0.2);
    expect(sized.selectedLine()).toEqual({ from: [5, 0, 10], to: [5, 0, 30] });
    // And none at all while it has not moved.
    sized.update([0, 0, 0, 0, 0, 0.2], 0.01);
    expect(sized.selectedLine()).toBeNull();
    expect(sized.strong.visible).toBe(false);
  });

  it('keeps the selected line when only the blow-up amount changes, and the pose when only the selection does', () => {
    const trails = make();
    trails.setSelected(1);
    trails.update(pose(80, 100, 40), 1);
    expect(trails.count()).toBe(3);
    trails.update(pose(0, 0, 0), 0);
    expect(trails.count()).toBe(0);
  });

  it("runs the line of a screw that rides with a part to its hole where that part is now: short, however high the two have risen", () => {
    const riding = createTrails({
      seats: [new Vector3(0, 0, 10), new Vector3(5, 0, 10), new Vector3(0, 0, 2)],
      leaders: [0, 1, 2],
      fasteners: [false, true, false],
      hosts: [-1, 0, -1], // the screw (piece 1) rides with the lid (part 0)
      heldUntil: [
        [0, 0],
        [0.9, 1],
        [0, 0],
      ],
      style: STYLE,
      dash: 4,
      gap: 2,
    });
    const position = riding.object3d.geometry.getAttribute('position');
    const along = riding.object3d.geometry.getAttribute('lineDistance');
    // The screw is 20 out of its hole and the lid has not left: the line is 20 long, from the hole.
    riding.update(pose(0, 20, 0), 0.2);
    expect(riding.count()).toBe(1);
    expect([position.getX(0), position.getY(0), position.getZ(0)]).toEqual([5, 0, 10]);
    expect([position.getX(1), position.getY(1), position.getZ(1)]).toEqual([5, 0, 30]);
    expect([along.getX(0), along.getX(1)]).toEqual([0, 20]);
    // The lid has risen 300 and the screw with it: the lid's line is 300 long, the screw's still 20, from the hole in the lid.
    riding.update(pose(300, 320, 0), 0.6);
    expect(riding.count()).toBe(2);
    expect([position.getX(2), position.getY(2), position.getZ(2)]).toEqual([5, 0, 310]);
    expect([position.getX(3), position.getY(3), position.getZ(3)]).toEqual([5, 0, 330]);
    expect([along.getX(2), along.getX(3)]).toEqual([0, 20]);
    // A screw that has not left its hole yet has no line, however far its part has carried it.
    riding.update(pose(300, 300.2, 0), 0.6);
    expect(riding.count()).toBe(1);
    // Selected, its strong line also runs from the hole in the lid where the lid is now.
    riding.setSelected(1);
    riding.update(pose(300, 320, 0), 0.6);
    expect(riding.selectedLine()).toEqual({ from: [5, 0, 310], to: [5, 0, 330] });
    riding.update(pose(300, 300.2, 0), 0.6);
    expect(riding.selectedLine()).toBeNull();
  });

  it('follows another look: a look may keep the lines of screws on, faintly', () => {
    const trails = make();
    trails.update(pose(80, 100, 40), 1);
    expect(trails.count()).toBe(2);
    trails.setStyle({ colour: '#ffffff', opacity: 0.4, fastener: 0.2, selected: '#00ff00' });
    expect(trails.count()).toBe(3);
    expect(strength(trails, 0)).toBeCloseTo(0.4, 6);
    expect(strength(trails, 1)).toBeCloseTo(0.2, 6);
    expect(ink(trails, 0)).toEqual([1, 1, 1]);
  });
});
