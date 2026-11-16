/**
 * CAD-space helpers: turns the bundle's plain arrays (row-major 3x4 matrices, [min, max] boxes,
 * axis names) into three.js objects, and works out how to stand the model upright on screen.
 */
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import type { Box3 as BoxTuple, Mat34, PartsFile } from '../schema/parts';

export function matrixFromMat34(m: Mat34, out = new Matrix4()): Matrix4 {
  return out.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
}

export function boxFromTuple(box: BoxTuple, out = new Box3()): Box3 {
  out.min.fromArray(box[0]);
  out.max.fromArray(box[1]);
  return out;
}

const AXES: Record<PartsFile['front'], [number, number, number]> = {
  '+X': [1, 0, 0],
  '-X': [-1, 0, 0],
  '+Y': [0, 1, 0],
  '-Y': [0, -1, 0],
  '+Z': [0, 0, 1],
  '-Z': [0, 0, -1],
};

export function axisVector(axis: PartsFile['front']): Vector3 {
  return new Vector3().fromArray(AXES[axis]);
}

/** Rotation that turns the CAD up axis into screen-up (three.js +Y). */
export function uprightRotation(up: PartsFile['up']): Quaternion {
  const rotation = new Quaternion();
  if (up === '+Z') rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  return rotation;
}

/** Directions, in screen space, from the model towards a person standing at its front, right and top. */
export interface ViewAxes {
  front: Vector3;
  right: Vector3;
  up: Vector3;
}

export function viewAxes(file: Pick<PartsFile, 'up' | 'front'>): ViewAxes {
  const up = new Vector3(0, 1, 0);
  const front = axisVector(file.front).applyQuaternion(uprightRotation(file.up));
  // A bundle that names the same axis as both up and front has no usable front; pick one.
  if (Math.abs(front.dot(up)) > 0.99) front.set(0, 0, 1);
  // The viewer's right hand when facing the front of the product.
  const right = new Vector3().crossVectors(up, front).normalize();
  return { front, right, up };
}

/**
 * True when the straight line from `from` to `to` touches a box, or passes within `slack` of it.
 * `boxes` holds six numbers per box (lowest x, y, z, then highest) and `at` is where this box
 * starts in it. A few comparisons, so a line of sight can be tried against the boxes of thousands
 * of parts before anything is tried against their real surfaces.
 */
export function lineMeetsBox(boxes: ArrayLike<number>, at: number, from: Vector3, to: Vector3, slack = 0): boolean {
  // The stretch of the line (0 at `from`, 1 at `to`) that is between each pair of the box's faces.
  let enter = 0;
  let leave = 1;
  for (let axis = 0; axis < 3; axis++) {
    const start = from.getComponent(axis);
    const run = to.getComponent(axis) - start;
    const low = (boxes[at + axis] ?? 0) - slack;
    const high = (boxes[at + axis + 3] ?? 0) + slack;
    if (Math.abs(run) < 1e-12) {
      if (start < low || start > high) return false;
      continue;
    }
    const a = (low - start) / run;
    const b = (high - start) / run;
    if (Math.min(a, b) > enter) enter = Math.min(a, b);
    if (Math.max(a, b) < leave) leave = Math.max(a, b);
    if (enter > leave) return false;
  }
  return true;
}
