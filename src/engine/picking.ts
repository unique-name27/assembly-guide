/**
 * Picking: works out which part was clicked or tapped. It only looks on pointer-up, and only when
 * the pointer stayed close to where it went down for the whole gesture (see press.ts), so dragging
 * to orbit never selects anything, even when the drag ends where it began. There is no hover
 * raycasting at all.
 */
import { Mesh, Raycaster, Vector2, type BufferGeometry, type Camera, type Intersection, type Object3D } from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { isClick, startPress, trackPress, type Press } from './press';

// Every mesh (and every InstancedMesh, which raycasts through a Mesh) now uses a geometry's
// bounds tree when it has one and the ordinary test when it does not.
Mesh.prototype.raycast = acceleratedRaycast;

/** Time spent building bounds trees before giving the page a turn. */
const BUILD_SLICE_MS = 8;

/**
 * Builds a bounds tree for each geometry, a few at a time between frames so a large model never
 * freezes the page. Picking works before this finishes, only slower. Returns a function that
 * stops the work.
 */
export function buildBoundsTrees(geometries: Iterable<BufferGeometry>): () => void {
  const queue = [...geometries].filter((geometry) => !geometry.boundsTree);
  let timer = 0;
  const work = () => {
    const sliceStart = performance.now();
    while (queue.length && performance.now() - sliceStart < BUILD_SLICE_MS) {
      const geometry = queue.pop();
      // "indirect" leaves the index buffer alone: the converter ordered it for the GPU's vertex cache.
      if (geometry) geometry.boundsTree = new MeshBVH(geometry, { indirect: true });
    }
    timer = queue.length ? window.setTimeout(work, 0) : 0;
  };
  timer = window.setTimeout(work, 0);
  return () => {
    queue.length = 0;
    window.clearTimeout(timer);
  };
}

export interface PickerInput {
  canvas: HTMLCanvasElement;
  camera: Camera;
  /** What to test against right now; null when nothing is loaded. */
  target: () => Object3D | null;
  /** Maps a hit to a part index; null skips the hit (a hidden part) and tries the one behind it. */
  partAt: (hit: Intersection) => number | null;
  /** Called with the part under the pointer, or null for a click on empty space. */
  onPick: (partIndex: number | null) => void;
}

export function createPicker({ canvas, camera, target, partAt, onPick }: PickerInput): () => void {
  const raycaster = new Raycaster();
  raycaster.firstHitOnly = true; // each object reports only its nearest hit
  const pointer = new Vector2();
  let press: Press | null = null;
  let pointersDown = 0;

  const onDown = (event: PointerEvent) => {
    // A primary pointer starts a new gesture; this also recovers if an earlier release was never seen.
    if (event.isPrimary) pointersDown = 0;
    pointersDown += 1;
    // A second finger means a pinch or pan, never a tap.
    press = pointersDown === 1 && event.button === 0 ? startPress(event.pointerId, event.clientX, event.clientY) : null;
  };

  // The orbit controls capture the pointer on the canvas, so its moves arrive here for the whole drag.
  const onMove = (event: PointerEvent) => {
    if (press && press.id === event.pointerId) trackPress(press, event.clientX, event.clientY);
  };

  const onUp = (event: PointerEvent) => {
    pointersDown = Math.max(0, pointersDown - 1);
    const started = press;
    press = null;
    if (!started || started.id !== event.pointerId) return;
    trackPress(started, event.clientX, event.clientY);
    if (!isClick(started)) return;
    const object = target();
    if (!object) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    for (const hit of raycaster.intersectObject(object, true)) {
      const partIndex = partAt(hit);
      if (partIndex !== null) {
        onPick(partIndex);
        return;
      }
    }
    onPick(null);
  };

  const onCancel = () => {
    pointersDown = Math.max(0, pointersDown - 1);
    press = null;
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
  };
}
