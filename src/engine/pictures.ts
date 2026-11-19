/**
 * Pictures from the engine, for paper and for the Kit: a still of a step, and a small picture of
 * some parts on their own. The engine's stepPicture() and partPicture() use what is here.
 *
 * A step's picture is the step as the player puts it on screen before anything moves, drawn by the
 * stage itself at the size asked for (see Stage.holdPictureSize), so it has everything the player
 * draws: the pieces held out, their lines to their seats, the seat marks, a cable's dashed route.
 * The numbers, A and B and "Here" are page elements over the canvas in the player, so they are not
 * in the image: their places come back as shares of the picture for the caller to draw.
 *
 * A picture of parts is drawn into a buffer of its own, from a scene of its own (the same shapes
 * the model is drawn with, in the Studio look's surfaces), with a see-through background. Nothing
 * on the page's canvas is touched, so it can be made while a person looks at the guide.
 *
 * The pure parts (the size, fitting a box into a picture, the marks as shares) are tested without
 * a browser in pictures.test.ts.
 */
import {
  BufferGeometry,
  Color,
  DirectionalLight,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  NoBlending,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  WebGLRenderTarget,
  type Matrix4,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { angledView, fitCentredFor } from './framing';
import type { Finish } from './looks/look';
import { STUDIO } from './looks/studio';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import type { ViewAxes } from './space';
import { TONE_CURVE_GLSL } from './toneCurve';
import type { StepMark } from './steps/marks';

/** A picture is never smaller than this, nor bigger than PICTURE_MOST, on either side (pixels). */
export const PICTURE_LEAST = 16;
export const PICTURE_MOST = 4096;

/**
 * A step's picture is laid out as a window this many times smaller than the image (a screen with
 * two drawing pixels to each CSS pixel): the lines, the floor words and the room the numbers keep
 * between them are the size they are in the player on such a screen. A small picture (under twice
 * PICTURE_LEAST on a side) is laid out at its own size.
 */
export const STEP_PICTURE_RATIO = 2;

/** The share of the picture left empty on every side round the parts of a picture of parts. */
export const PART_MARGIN = 0.04;

/** The lens of a picture of parts: the same as the stage's camera. */
export const PART_FOV_DEG = 32;

/** Quality of the step pictures (JPEG): they are photographs on a light ground, and a PNG of one is many times bigger. */
const STEP_JPEG_QUALITY = 0.92;

export interface PictureSize {
  width: number;
  height: number;
}

/** A mark over a step's picture, for the caller to draw: where it goes as shares of the picture (0 to 1 from the top left). */
export interface PictureMark {
  /** "number", "end" or "here", as in the player (src/ui/PictureMarks.tsx). */
  kind: string;
  /** What is written in it: "3", "A", "1B", "Here". */
  label: string;
  x: number;
  y: number;
  /** As in the player: "todo", "now", "done" for numbers, "a" or "b" for cable ends, "here". At the start of a step a number is "now" or "todo". */
  state: string;
  /** Its spot is behind a piece of the step or the body of the machine: the player draws it quieter, with a dashed edge. */
  covered: boolean;
  /** "Here" only: the size of the frame round the part, as shares of the picture's width and height. */
  width?: number;
  height?: number;
  /** Only when the mark stands off its spot on a leader: where the spot is, as shares. */
  spotX?: number;
  spotY?: number;
}

export interface StepPictureResult {
  /** A data URL (JPEG) of exactly `width` x `height` pixels. */
  image: string;
  /** The marks that are on the picture; marks whose spot is off it are left out. */
  marks: PictureMark[];
  width: number;
  height: number;
  /**
   * The small FRONT tag the player shows over the picture when neither word on the floor is in it
   * (and whenever the step is seen from the rear): where it goes as shares of the picture, which
   * way the front is on the picture (degrees: 0 right, 90 down), and whether the step is seen from
   * the rear (the player then adds "Seen from the rear"). Null when the player shows none.
   */
  front: { x: number; y: number; angleDeg: number; rear: boolean } | null;
  /**
   * Image pixels per CSS pixel of the window the step was laid out in (see STEP_PICTURE_RATIO).
   * The marks keep the room between them that they have in the player at that window size: a
   * badge the player draws 26 CSS px across is 26 x scale image pixels across here.
   */
  scale: number;
}

/** The size asked for, in whole pixels within the limits; null when it is not a size at all. */
export function pictureSize(width: unknown, height: unknown): PictureSize | null {
  if (typeof width !== 'number' || typeof height !== 'number' || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const side = (value: number) => Math.min(PICTURE_MOST, Math.max(PICTURE_LEAST, Math.round(value)));
  return { width: side(width), height: side(height) };
}

/** The window a step's picture of this size is laid out in: its CSS size and its drawing pixels per CSS pixel. */
export function stepLayout(size: PictureSize): { width: number; height: number; ratio: number } {
  const ratio = Math.min(size.width, size.height) >= PICTURE_LEAST * 2 ? STEP_PICTURE_RATIO : 1;
  return { width: size.width / ratio, height: size.height / ratio, ratio };
}

const share = (value: number, of: number): number => Math.round((value / of) * 1e4) / 1e4;

/** The marks the player would put over a window `width` x `height` (CSS pixels), as shares of it; the ones off it are left out. */
export function markShares(marks: readonly StepMark[], width: number, height: number): PictureMark[] {
  if (!(width > 0 && height > 0)) return [];
  const out: PictureMark[] = [];
  for (const mark of marks) {
    if (!mark.visible || !Number.isFinite(mark.x) || !Number.isFinite(mark.y)) continue;
    if (mark.x < 0 || mark.x > width || mark.y < 0 || mark.y > height) continue;
    const each: PictureMark = { kind: mark.kind, label: mark.label, x: share(mark.x, width), y: share(mark.y, height), state: mark.state, covered: mark.covered };
    if (mark.kind === 'here' && mark.width !== undefined && mark.height !== undefined) {
      each.width = share(mark.width, width);
      each.height = share(mark.height, height);
    }
    if (mark.spotX !== undefined && mark.spotY !== undefined) {
      each.spotX = share(mark.spotX, width);
      each.spotY = share(mark.spotY, height);
    }
    out.push(each);
  }
  return out;
}

/** From the parts towards the camera, on screen axes: the angled view of the page for a picture of this shape (front, a little to the right, from above). */
export function threeQuarterDirection(axes: ViewAxes, width: number, height: number): Vector3 {
  const { turn, tilt } = angledView(width, height);
  const round = (turn * Math.PI) / 180;
  const high = (tilt * Math.PI) / 180;
  return axes.front
    .clone()
    .multiplyScalar(Math.cos(round) * Math.cos(high))
    .addScaledVector(axes.right, Math.sin(round) * Math.cos(high))
    .addScaledVector(axes.up, Math.sin(high))
    .normalize();
}

/** Where a camera stands to fit some points into a picture. */
export interface PictureFit {
  target: Vector3;
  position: Vector3;
  /** How far the camera is from what it looks at; and its near and far planes, with room to spare round the nearest and furthest of the points. */
  distance: number;
  near: number;
  far: number;
}

const WORLD_UP = new Vector3(0, 1, 0);

/**
 * The tightest place for a camera looking along `direction` (from the points towards the camera,
 * on screen axes, y up) from which every point is inside a picture of this aspect (width over
 * height), with `margin` of the picture left empty on every side. The camera looks at the middle of
 * the points, slid so they sit in the middle of the picture (see fitCentredFor). `points` holds three
 * numbers per point. Null when there are no points or the picture has no size.
 */
export function fitPicture(points: ArrayLike<number>, direction: Vector3, fovDeg: number, aspect: number, margin = PART_MARGIN): PictureFit | null {
  const count = Math.floor(points.length / 3);
  if (count === 0 || !(aspect > 0) || !(fovDeg > 0 && fovDeg < 180)) return null;
  const toward = direction.clone().normalize();
  if (!(toward.lengthSq() > 0.5)) return null;
  // The camera's own right and up, as a camera that looks at a point from `toward` has them (see Object3D.lookAt).
  const right = new Vector3().crossVectors(WORLD_UP, toward);
  if (right.lengthSq() < 1e-10) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(toward, right).normalize();
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let at = 0; at < count; at++) {
    const x = points[at * 3] ?? 0;
    const y = points[at * 3 + 1] ?? 0;
    const z = points[at * 3 + 2] ?? 0;
    low.set(Math.min(low.x, x), Math.min(low.y, y), Math.min(low.z, z));
    high.set(Math.max(high.x, x), Math.max(high.y, y), Math.max(high.z, z));
  }
  const centre = low.clone().add(high).multiplyScalar(0.5);
  const seen = new Float64Array(count * 3);
  let nearest = Infinity;
  let furthest = -Infinity;
  for (let at = 0; at < count; at++) {
    const x = (points[at * 3] ?? 0) - centre.x;
    const y = (points[at * 3 + 1] ?? 0) - centre.y;
    const z = (points[at * 3 + 2] ?? 0) - centre.z;
    seen[at * 3] = x * right.x + y * right.y + z * right.z;
    seen[at * 3 + 1] = x * up.x + y * up.y + z * up.z;
    const along = x * toward.x + y * toward.y + z * toward.z;
    seen[at * 3 + 2] = along;
    nearest = Math.min(nearest, along);
    furthest = Math.max(furthest, along);
  }
  const scaleY = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const edge = Math.min(0.45, Math.max(0, margin)) * 2;
  const fit = fitCentredFor(seen, count, { scaleX: scaleY / aspect, scaleY, shiftX: 0, shiftY: 0 }, { minX: -1 + edge, maxX: 1 - edge, minY: -1 + edge, maxY: 1 - edge });
  if (!fit) return null;
  // A single point (or points all on one line of sight) needs no distance at all: stand back a little.
  const size = high.distanceTo(low);
  const distance = Math.max(fit.distance, size * 0.5, 1e-3);
  const target = centre.addScaledVector(right, fit.across).addScaledVector(up, fit.upward);
  const position = target.clone().addScaledVector(toward, distance);
  // `furthest` is the point nearest the camera (furthest towards it), `nearest` the one furthest away.
  return { target, position, distance, near: Math.max((distance - furthest) * 0.5, 1e-3), far: (distance - nearest) * 1.5 + 1 };
}

/**
 * One picture at a time: each job waits for the one before it, and a job that throws gives
 * `fallback` (a picture that could not be made is null, never an error).
 */
export function createPictureQueue(): <T>(job: () => T | Promise<T>, fallback: T) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(job: () => T | Promise<T>, fallback: T): Promise<T> => {
    const run = tail.then(job).then(
      (value) => value,
      () => fallback,
    );
    tail = run;
    return run;
  };
}

/** A copy of a canvas as a data URL of exactly `width` x `height` pixels; null when the browser cannot make one. Call it in the same task as the frame was drawn in. */
export function canvasPicture(source: HTMLCanvasElement, width: number, height: number): string | null {
  try {
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const context = copy.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    return copy.toDataURL('image/jpeg', STEP_JPEG_QUALITY);
  } catch {
    return null;
  }
}

/** One part of a picture of parts: its shape, where it is on screen axes, and its surface in the Studio look. */
export interface PaintedPart {
  geometry: BufferGeometry;
  matrix: Matrix4;
  finish: Finish;
}

export interface PartPainter {
  /**
   * Draws the parts from `direction` (from them towards the camera, screen axes), fitted on
   * `points` (three numbers each, screen axes: the corners of the parts' boxes), into a PNG data URL
   * of `width` x `height` with a see-through background. Null when nothing could be drawn (no
   * parts, no pixel of them in the picture, the context is lost). Changes nothing the stage draws.
   */
  paint(parts: readonly PaintedPart[], points: ArrayLike<number>, direction: Vector3, axes: ViewAxes, size: PictureSize, environment: Texture | null): string | null;
  dispose(): void;
}

/**
 * Turns the picture drawn in light as it adds up (and with its edges mixed with the empty
 * background) into colours for the screen: the colour is taken back out of the mix with the
 * background first, so an edge keeps the part's own colour and only its see-through share
 * changes; then the same tone curve as the page, then the screen's colour scale.
 */
const OUTPUT_FRAGMENT = `
uniform sampler2D tDiffuse;
uniform float exposure;
varying vec2 vUv;
${TONE_CURVE_GLSL}
vec3 toScreen( vec3 c ) {
	c = max( c, vec3( 0.0 ) );
	return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), c ) );
}
void main() {
	vec4 seen = texture2D( tDiffuse, vUv );
	float alpha = clamp( seen.a, 0.0, 1.0 );
	vec3 colour = alpha > 0.0 ? seen.rgb / alpha : vec3( 0.0 );
	gl_FragColor = vec4( toScreen( toneCurve( colour * exposure ) ), alpha );
}`;
const OUTPUT_VERTEX = `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

/** A soft light from below and all round, so the shaded side of a black part is still a shape on paper. */
const PART_FILL = { sky: '#ffffff', ground: '#9aa0a8', intensity: 0.55 };

export function createPartPainter(renderer: WebGLRenderer): PartPainter {
  const scene = new Scene();
  const key = new DirectionalLight(STUDIO.lights.key.colour, STUDIO.lights.key.intensity);
  const fill = new HemisphereLight(PART_FILL.sky, PART_FILL.ground, PART_FILL.intensity);
  scene.add(key, key.target, fill);
  const camera = new PerspectiveCamera(PART_FOV_DEG, 1, 1, 10);
  let materials: MaterialLibrary | null = null;
  let drawn: WebGLRenderTarget | null = null;
  let shown: WebGLRenderTarget | null = null;
  const source: { value: Texture | null } = { value: null };
  const output = new ShaderMaterial({
    uniforms: { tDiffuse: source, exposure: { value: STUDIO.exposure } },
    vertexShader: OUTPUT_VERTEX,
    fragmentShader: OUTPUT_FRAGMENT,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(output);
  const meshes: Mesh[] = [];
  const clearColour = new Color();
  const lightFrom = new Vector3();

  const targetsFor = (width: number, height: number) => {
    if (!drawn || drawn.width !== width || drawn.height !== height) {
      drawn?.dispose();
      shown?.dispose();
      // Light as it adds up, with edge smoothing; then the colours for the screen, one byte each.
      drawn = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples: 4 });
      shown = new WebGLRenderTarget(width, height, { type: UnsignedByteType, depthBuffer: false });
    }
    return { drawn, shown: shown as WebGLRenderTarget };
  };

  return {
    paint(parts, points, direction, axes, size, environment) {
      if (parts.length === 0 || renderer.getContext().isContextLost()) return null;
      const { width, height } = size;
      const fit = fitPicture(points, direction, PART_FOV_DEG, width / height);
      if (!fit) return null;
      materials ??= createMaterialLibrary(STUDIO, { coat: true });
      const library = materials;
      for (const part of parts) {
        const mesh = new Mesh(part.geometry, library.material(part.finish));
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(part.matrix);
        mesh.matrixWorldNeedsUpdate = true;
        meshes.push(mesh);
        scene.add(mesh);
      }
      // The Studio key light, placed by the parts' own up, front and right, as on the stage.
      const from = STUDIO.lights.key.from;
      lightFrom.set(0, 0, 0).addScaledVector(axes.up, from.up).addScaledVector(axes.front, from.front).addScaledVector(axes.right, from.right).normalize();
      key.target.position.copy(fit.target);
      key.position.copy(fit.target).addScaledVector(lightFrom, fit.distance * 2);
      scene.environment = environment;
      scene.environmentIntensity = STUDIO.environment;
      camera.aspect = width / height;
      camera.near = fit.near;
      camera.far = fit.far;
      camera.position.copy(fit.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(fit.target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      // Everything the renderer holds for the stage is put back as it was.
      const wasTarget = renderer.getRenderTarget();
      renderer.getClearColor(clearColour);
      const wasAlpha = renderer.getClearAlpha();
      const wasShadow = renderer.shadowMap.needsUpdate;
      const wasAutoClear = renderer.autoClear;
      let image: string | null = null;
      try {
        const targets = targetsFor(width, height);
        renderer.autoClear = true;
        renderer.setClearColor(0x000000, 0);
        renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(targets.drawn);
        renderer.render(scene, camera);
        source.value = targets.drawn.texture;
        renderer.setRenderTarget(targets.shown);
        quad.render(renderer);
        const pixels = new Uint8Array(width * height * 4);
        renderer.readRenderTargetPixels(targets.shown, 0, 0, width, height, pixels);
        image = pngOf(pixels, width, height);
      } catch {
        image = null;
      } finally {
        renderer.setRenderTarget(wasTarget);
        renderer.setClearColor(clearColour, wasAlpha);
        renderer.shadowMap.needsUpdate = wasShadow;
        renderer.autoClear = wasAutoClear;
        for (const mesh of meshes) scene.remove(mesh);
        meshes.length = 0;
        scene.environment = null;
        source.value = null;
      }
      return image;
    },

    dispose() {
      drawn?.dispose();
      shown?.dispose();
      drawn = shown = null;
      materials?.dispose();
      materials = null;
      output.dispose();
      quad.dispose();
    },
  };
}

/** True when some pixel of an RGBA picture is not wholly see-through. */
export function anyDrawn(pixels: ArrayLike<number>): boolean {
  for (let at = 3; at < pixels.length; at += 4) if ((pixels[at] ?? 0) > 0) return true;
  return false;
}

/** The picture read back from the graphics device (bottom row first) as a PNG data URL; null when no pixel of it is drawn. */
function pngOf(pixels: Uint8Array, width: number, height: number): string | null {
  if (!anyDrawn(pixels)) return null;
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  const context = copy.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(width, height);
  const row = width * 4;
  for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
  context.putImageData(image, 0, 0);
  return copy.toDataURL('image/png');
}
