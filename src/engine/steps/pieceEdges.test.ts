// What a piece's own solid line follows when the piece has too many edges to draw them all: the box
// round its body. Checked on shapes built like the stand-in's (tools/standin): the power supply with
// its handle, inlet and latch standing out of the rear face, the thirty-fin heatsink, a round shape.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { BODY_FACE_SHARE, bodyBox, ownOutline, SIMPLE_EDGES } from './pieceEdges';

/** Boxes given by two corners, as one shape (each box a closed shell of its own: the faces between them overlap, as they do in a fused solid's mesh only where they touch). */
function boxes(...list: [number, number, number, number, number, number][]): BufferGeometry {
  const points: number[] = [];
  for (const [x0, y0, z0, x1, y1, z1] of list) {
    const one = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed();
    one.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    points.push(...(one.getAttribute('position').array as Float32Array));
    one.dispose();
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return shape;
}

/** The power supply of the stand-in (parts_modules.py psu, without the round grille): body 73.5 x 178 x 40, its handle reaching 10 mm past the rear. */
const powerSupply = () =>
  boxes(
    [0, 0, 0, 73.5, 178, 40],
    [36.75 - 22, -4, 16, 36.75 + 22, 0.5, 22], // the connector tongue, ahead of the front
    [42, 177.5, 6, 46, 188, 14],
    [66, 177.5, 6, 70, 188, 14],
    [42, 184, 6, 70, 188, 14], // the handle
    [44, 177.5, 20, 66, 182, 36], // the inlet
    [2, 177.5, 30, 8, 184, 38], // the latch
  );

/** The heatsink of the stand-in (parts_boards.py heatsink): a 5 mm base and thirty fins 1.2 mm thick, 55 mm tall, 110 mm deep. */
const heatsink = () => {
  const half = 47;
  const fin = 1.2;
  const pitch = (2 * half - fin) / 29;
  return boxes([-half, -55, 0, half, 55, 5], ...Array.from({ length: 30 }, (_, k): [number, number, number, number, number, number] => [-half + pitch * k, -55, 5, -half + pitch * k + fin, 55, 55]));
};

const extents = (pairs: Float32Array) => {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let at = 0; at + 2 < pairs.length; at += 3) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis] ?? 0, pairs[at + axis] ?? 0);
      high[axis] = Math.max(high[axis] ?? 0, pairs[at + axis] ?? 0);
    }
  }
  return [low, high].map((corner) => corner.map((value) => Math.round(value * 100) / 100));
};

describe('the box round the body of a piece', () => {
  it('a power supply: the handle, inlet, latch and connector that stand out of its ends do not hold the box out in the air', () => {
    const shape = powerSupply();
    const whole = (shape.computeBoundingBox(), shape.boundingBox);
    expect(whole?.min.y).toBeCloseTo(-4, 5);
    expect(whole?.max.y).toBeCloseTo(188, 5);
    expect(bodyBox(shape)?.map((corner) => corner.map((value) => Math.round(value * 100) / 100))).toEqual([
      [0, 0, 0],
      [73.5, 178, 40],
    ]);
    // The line drawn round it: twelve edges, on the body.
    const line = ownOutline(shape);
    expect(line.length).toBe(12 * 6);
    expect(extents(line)).toEqual([
      [0, 0, 0],
      [73.5, 178, 40],
    ]);
  });

  it('a finned heatsink keeps the tops of its fins: they are the piece, and cover far more than BODY_FACE_SHARE of its top', () => {
    const shape = heatsink();
    // (So many fins that the line goes round the box, not along each fin.)
    const line = ownOutline(shape);
    expect(line.length).toBe(12 * 6);
    expect(extents(line)).toEqual([
      [-47, -55, 0],
      [47, 55, 55],
    ]);
    expect((30 * 1.2 * 110) / (94 * 110)).toBeGreaterThan(BODY_FACE_SHARE);
  });

  it('a plain box is its own box; a round shape keeps the box round all of it where it has no flat face', () => {
    expect(bodyBox(boxes([1, 2, 3, 4, 6, 8]))).toEqual([
      [1, 2, 3],
      [4, 6, 8],
    ]);
    const round = new CylinderGeometry(5, 5, 10, 32);
    const box = bodyBox(round);
    round.computeBoundingBox();
    expect(box?.[0][0]).toBeCloseTo(round.boundingBox?.min.x ?? 0, 5);
    expect(box?.[1][2]).toBeCloseTo(round.boundingBox?.max.z ?? 0, 5);
    expect(box?.[1][1]).toBeCloseTo(5, 5);
    expect(bodyBox(new BufferGeometry())).toBe(null);
  });

  it('a shape with few edges is outlined by those edges, as before', () => {
    const plain = boxes([0, 0, 0, 10, 20, 30]);
    const edges = ownOutline(plain);
    expect(edges.length).toBeLessThanOrEqual(SIMPLE_EDGES * 6);
    expect(extents(edges)).toEqual([
      [0, 0, 0],
      [10, 20, 30],
    ]);
  });
});
