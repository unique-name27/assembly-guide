/**
 * The line every step mark is drawn with: a few pixels wide at any zoom, and dashed in TWO tones
 * (a dash in one colour, the gap after it in a second). A mark made of one colour is lost on
 * whatever happens to be behind it of nearly the same colour (a dark line on a black part, a pale
 * one on the floor); with two tones one of them always stands out, and the pattern itself is what
 * says "this is a mark", not a colour.
 */
import { Color, InstancedInterleavedBuffer, InterleavedBufferAttribute, DynamicDrawUsage } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

export interface TwoToneOptions {
  colour: string;
  /** Colour of the gaps between the dashes. */
  gap: string;
  /** Width in CSS pixels. */
  width: number;
  /** Length of a dash and of the gap after it, in model units. */
  dash: number;
  gapSize: number;
  /** False: drawn over everything, whatever stands in front. */
  depthTest?: boolean;
  opacity?: number;
  /**
   * Model units by which the line is judged nearer to the camera than it is, when it is tested
   * against what stands in front (it is drawn in the same place). A cable's route runs down the
   * middle of the cable: without this the cable's own skin would count as standing in front of it.
   */
  pull?: number;
}

/** The lines of the stock shader that take a segment's two ends into the camera's frame. */
const TO_CAMERA = 'vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );';

/**
 * Makes a line count as `pull` model units nearer to the camera than it is: both ends slide along
 * their own line of sight, so nothing moves on the picture. Should a later three.js word those
 * lines differently, the line is simply tested where it is.
 */
function pullTowardsCamera(material: LineMaterial, pull: number): void {
  if (!(pull > 0) || !material.vertexShader.includes(TO_CAMERA)) return;
  material.uniforms.pull = { value: pull };
  material.vertexShader = material.vertexShader
    .replace(TO_CAMERA, `${TO_CAMERA}\n\t\t\tstart.xyz -= normalize( start.xyz ) * min( pull, length( start.xyz ) * 0.5 );\n\t\t\tend.xyz -= normalize( end.xyz ) * min( pull, length( end.xyz ) * 0.5 );`)
    .replace('uniform float linewidth;', 'uniform float linewidth;\n\t\tuniform float pull;');
}

/** The one line of the stock shader that leaves the gaps of a dashed line empty. */
const GAP_DISCARD = 'if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard;';

/** A dashed line whose gaps are filled with a second colour. */
export function twoToneLine(options: TwoToneOptions): LineMaterial {
  const material = new LineMaterial({
    color: options.colour,
    linewidth: options.width,
    dashed: true,
    dashSize: options.dash,
    gapSize: options.gapSize,
    transparent: true,
    opacity: options.opacity ?? 1,
    depthTest: options.depthTest ?? true,
    depthWrite: false,
  });
  material.uniforms.gapColour = { value: new Color(options.gap) };
  // Should a later three.js word that line differently, the gaps simply stay empty: still a dashed line.
  if (material.fragmentShader.includes(GAP_DISCARD)) {
    material.fragmentShader = material.fragmentShader.replace(GAP_DISCARD, 'if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) diffuseColor.rgb = gapColour;').replace('uniform float linewidth;', 'uniform float linewidth;\n\t\tuniform vec3 gapColour;');
  }
  pullTowardsCamera(material, options.pull ?? 0);
  return material;
}

/** Sets both tones, the dash lengths and the width again (another look). */
export function restyleTwoTone(material: LineMaterial, options: Pick<TwoToneOptions, 'colour' | 'gap' | 'dash' | 'gapSize'>): void {
  material.color.set(options.colour);
  (material.uniforms.gapColour?.value as Color | undefined)?.set(options.gap);
  material.dashSize = options.dash;
  material.gapSize = options.gapSize;
}

/** A solid line a few pixels wide: drawn over everything, or (with `depthTest`) only where nothing stands in front; `pull` as for twoToneLine(). */
export function solidLine(colour: string, width: number, depthTest = false, pull = 0): LineMaterial {
  const material = new LineMaterial({ color: colour, linewidth: width, transparent: true, depthTest, depthWrite: false });
  pullTowardsCamera(material, pull);
  return material;
}

/**
 * Line segments whose ends can be moved without making anything new: `count` segments, all at one
 * point (so nothing is drawn) until set() places them.
 */
export function movingSegments(count: number) {
  const geometry = new LineSegmentsGeometry();
  const ends = new Float32Array(Math.max(1, count) * 6);
  const endsBuffer = new InstancedInterleavedBuffer(ends, 6, 1);
  endsBuffer.setUsage(DynamicDrawUsage);
  geometry.setAttribute('instanceStart', new InterleavedBufferAttribute(endsBuffer, 3, 0));
  geometry.setAttribute('instanceEnd', new InterleavedBufferAttribute(endsBuffer, 3, 3));
  // What the dashes are measured along: 0 at the first end, the length at the second.
  const along = new Float32Array(Math.max(1, count) * 2);
  const alongBuffer = new InstancedInterleavedBuffer(along, 2, 1);
  alongBuffer.setUsage(DynamicDrawUsage);
  geometry.setAttribute('instanceDistanceStart', new InterleavedBufferAttribute(alongBuffer, 1, 0));
  geometry.setAttribute('instanceDistanceEnd', new InterleavedBufferAttribute(alongBuffer, 1, 1));
  geometry.instanceCount = count;
  return {
    geometry,
    set(index: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
      const at = index * 6;
      ends[at] = ax;
      ends[at + 1] = ay;
      ends[at + 2] = az;
      ends[at + 3] = bx;
      ends[at + 4] = by;
      ends[at + 5] = bz;
      along[index * 2] = 0;
      along[index * 2 + 1] = Math.hypot(bx - ax, by - ay, bz - az);
    },
    /** Call once after a round of set(). */
    changed() {
      endsBuffer.needsUpdate = true;
      alongBuffer.needsUpdate = true;
    },
  };
}

/** Static line segments from pairs of points (six numbers per segment), with what the dashes are measured along. */
export function staticSegments(pairs: Float32Array, continuous = false): LineSegmentsGeometry {
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(pairs);
  const count = pairs.length / 6;
  const along = new Float32Array(count * 2);
  let run = 0;
  for (let index = 0; index < count; index++) {
    const at = index * 6;
    const length = Math.hypot((pairs[at + 3] ?? 0) - (pairs[at] ?? 0), (pairs[at + 4] ?? 0) - (pairs[at + 1] ?? 0), (pairs[at + 5] ?? 0) - (pairs[at + 2] ?? 0));
    // One unbroken line (a cable route) measures on from segment to segment; separate edges each start at 0.
    along[index * 2] = continuous ? run : 0;
    along[index * 2 + 1] = continuous ? run + length : length;
    run += length;
  }
  const alongBuffer = new InstancedInterleavedBuffer(along, 2, 1);
  geometry.setAttribute('instanceDistanceStart', new InterleavedBufferAttribute(alongBuffer, 1, 0));
  geometry.setAttribute('instanceDistanceEnd', new InterleavedBufferAttribute(alongBuffer, 1, 1));
  return geometry;
}
