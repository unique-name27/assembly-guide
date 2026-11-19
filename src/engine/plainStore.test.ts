// Checks the plain part store without a browser: sliding parts (single meshes and instanced
// fasteners), fading them, and that bounds and picking follow a part that has moved.
import { Box3, BoxGeometry, Color, CylinderGeometry, InstancedMesh, Matrix4, Mesh, Raycaster, Vector2, Vector3, Vector4, type Intersection, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import type { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { describe, expect, it } from 'vitest';
import type { Mat34, PartEntry } from '../schema/parts';
import type { LoadedGeometry } from './loader';
import { NIGHT } from './looks/night';
import { createMaterialLibrary, STUDIO } from './materials';
import { createPlainStore, EDGE_UNDER_LINE_OPACITY, FADED_ORDER, HIDDEN_LAYER, OWN_LINE_ORDER, OWN_LINE_PX, VEIL_ORDER } from './plainStore';

const at = (x: number, y: number, z: number): Mat34 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

/** A 10 x 20 x 30 box part centred on (x, y, z). */
const part = (id: string, cls: PartEntry['class'], g: string, x: number, y: number, z: number): PartEntry => ({
  id,
  name: id,
  inst: null,
  pn: null,
  parent: null,
  g,
  m: at(x, y, z),
  colour: null,
  class: cls,
  bbox: [
    [x - 5, y - 10, z - 15],
    [x + 5, y + 10, z + 15],
  ],
  mirrored: false,
});

function build() {
  const parts: PartEntry[] = [part('plate', 'sheet', 'g0000', 0, 0, 0), part('board', 'pcb', 'g0000', 100, 0, 0)];
  for (let i = 0; i < 8; i++) parts.push(part(`screw-${i}`, 'fastener', 'g0001', i * 50, 200, 0));
  const geometries = new Map<string, LoadedGeometry>([
    ['g0000', { geometry: new BoxGeometry(10, 20, 30), nodeMatrix: new Matrix4() }],
    ['g0001', { geometry: new BoxGeometry(10, 20, 30), nodeMatrix: new Matrix4() }],
  ]);
  const calls = { recolour: 0, reshape: 0 };
  const store = createPlainStore({
    parts,
    geometries,
    materials: createMaterialLibrary(STUDIO),
    onRecolour: () => (calls.recolour += 1),
    onReshape: () => (calls.reshape += 1),
  });
  const instanced = store.object3d.children.find((child) => child instanceof InstancedMesh) as InstancedMesh;
  const meshOf = (id: string) => store.object3d.children.find((child) => child.name === id && !(child instanceof InstancedMesh)) as Mesh | undefined;
  return { parts, store, calls, instanced, meshOf };
}

const offsetsFor = (count: number, moves: Record<number, [number, number, number]>): Float64Array => {
  const offsets = new Float64Array(count * 3);
  for (const [index, move] of Object.entries(moves)) offsets.set(move, Number(index) * 3);
  return offsets;
};

const boxOf = (box: Box3): number[][] => [box.min.toArray(), box.max.toArray()];

/** The first part a ray from `from` towards `to` hits. */
function pick(store: ReturnType<typeof build>['store'], from: Vector3, to: Vector3): number | null {
  store.object3d.updateMatrixWorld(true);
  const raycaster = new Raycaster(from, to.clone().sub(from).normalize());
  for (const hit of raycaster.intersectObject(store.object3d, true)) {
    const index = store.partAt(hit);
    if (index !== null) return index;
  }
  return null;
}

describe('plain part store', () => {
  it('draws repeated fasteners as one instanced mesh', () => {
    const { store } = build();
    expect(store.counts()).toEqual({ meshes: 2, instancedMeshes: 1 });
  });

  it('slides a single mesh and reports where it is now', () => {
    const { parts, store, calls, meshOf } = build();
    store.setOffsets(offsetsFor(parts.length, { 1: [0, 0, 40] }));
    expect(meshOf('board')?.matrix.elements.slice(12, 15)).toEqual([100, 0, 40]);
    expect(boxOf(store.boundsOf(1, new Box3()))).toEqual([
      [95, -10, 25],
      [105, 10, 55],
    ]);
    // The part that did not move is where parts.json says.
    expect(boxOf(store.boundsOf(0, new Box3()))).toEqual([
      [-5, -10, -15],
      [5, 10, 15],
    ]);
    expect(calls.reshape).toBe(1);
  });

  it('asks for a new shadow once per batch, and not at all when nothing moved', () => {
    const { parts, store, calls } = build();
    const moved = offsetsFor(parts.length, { 0: [1, 2, 3], 1: [4, 5, 6], 5: [7, 8, 9] });
    store.setOffsets(moved);
    expect(calls.reshape).toBe(1);
    store.setOffsets(moved);
    expect(calls.reshape).toBe(1);
    store.setOffsets(new Float64Array(parts.length * 3));
    expect(calls.reshape).toBe(2);
    expect(boxOf(store.boundsOf(5, new Box3()))).toEqual(parts[5]?.bbox);
  });

  it('slides one instanced fastener without touching the others', () => {
    const { parts, store, instanced } = build();
    store.setOffsets(offsetsFor(parts.length, { 4: [0, 0, 60] })); // screw-2
    const moved = new Matrix4();
    const still = new Matrix4();
    instanced.getMatrixAt(2, moved);
    instanced.getMatrixAt(3, still);
    expect(moved.elements.slice(12, 15)).toEqual([100, 200, 60]);
    expect(still.elements.slice(12, 15)).toEqual([150, 200, 0]);
    expect(boxOf(store.boundsOf(4, new Box3()))).toEqual([
      [95, 190, 45],
      [105, 210, 75],
    ]);
  });

  it('is picked where it now is, not where it was', () => {
    const { parts, store } = build();
    const above = (x: number, y: number) => new Vector3(x, y, 500);
    expect(pick(store, above(100, 0), new Vector3(100, 0, 0))).toBe(1);
    expect(pick(store, above(100, 200), new Vector3(100, 200, 0))).toBe(4);
    store.setOffsets(offsetsFor(parts.length, { 1: [0, 60, 0], 4: [0, 60, 0] }));
    // Nothing is left at the old places...
    expect(pick(store, above(100, 0), new Vector3(100, 0, 0))).toBe(null);
    expect(pick(store, above(100, 200), new Vector3(100, 200, 0))).toBe(null);
    // ...and both parts are found at the new ones.
    expect(pick(store, above(100, 60), new Vector3(100, 60, 0))).toBe(1);
    expect(pick(store, above(100, 260), new Vector3(100, 260, 0))).toBe(4);
  });

  it('fades a single mesh with its own see-through material and gives the shared one back', () => {
    const { store, calls, meshOf } = build();
    const mesh = meshOf('plate');
    const shared = mesh?.material as MeshStandardMaterial;
    const before = store.object3d.children.length;
    store.setOpacity(0, 0.2);
    const faded = mesh?.material as MeshStandardMaterial;
    expect(faded).not.toBe(shared);
    // A veil is drawn with it (depth only, before the colour), at the same place.
    const veil = store.object3d.children.find((child) => child.name === 'veil') as Mesh | undefined;
    expect(store.object3d.children.length).toBe(before + 1);
    expect(veil?.matrix.elements).toEqual(mesh?.matrix.elements);
    expect((veil?.material as MeshStandardMaterial).colorWrite).toBe(false);
    expect(veil && mesh && veil.renderOrder < mesh.renderOrder).toBe(true);
    expect(faded.transparent).toBe(true);
    expect(faded.opacity).toBeCloseTo(0.2, 6);
    expect(faded.depthWrite).toBe(false);
    expect(mesh?.castShadow).toBe(false);
    expect(shared.transparent).toBe(false); // the part next to it, which shares the material, is untouched
    expect(calls.reshape).toBe(1); // it stopped casting a shadow
    store.setOpacity(0, 0.1);
    expect(calls.reshape).toBe(1); // fading further changes no shadow
    store.setOpacity(0, 1);
    expect(mesh?.material).toBe(shared);
    expect(mesh?.castShadow).toBe(true);
    expect(mesh?.renderOrder).toBe(0);
    expect(store.object3d.children.length).toBe(before);
    expect(calls.reshape).toBe(2);
  });

  it('fades a part only inside the window: its see-through material reads where the window is', () => {
    const { store, calls, meshOf } = build();
    const mesh = meshOf('plate');
    const shared = mesh?.material as MeshStandardMaterial;
    store.setOpacity(0, 0.2);
    const faded = mesh?.material as MeshStandardMaterial;
    // Its own program, so the shared material's is left alone.
    expect(faded.customProgramCacheKey()).not.toBe(shared.customProgramCacheKey());
    expect(faded.customProgramCacheKey()).toContain('window');
    // What the material does to its shader when it is first drawn.
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: 'void main() {\n\t#include <opaque_fragment>\n}' };
    faded.onBeforeCompile(shader as unknown as Parameters<typeof faded.onBeforeCompile>[0], null as unknown as WebGLRenderer);
    expect(shader.fragmentShader).toContain('uniform vec4 fadeWindow;');
    expect(shader.fragmentShader).toContain('gl_FragCoord.xy - fadeWindow.xy');
    expect(shader.fragmentShader).toContain('#include <opaque_fragment>'); // still there, after the new line
    expect(shader.fragmentShader.indexOf('fadeEdge.y')).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
    const where = shader.uniforms.fadeWindow?.value as Vector4;
    const edge = shader.uniforms.fadeEdge?.value as Vector2;
    // Until a window is set, it holds the whole picture and the part is see-through all over.
    expect(where.z).toBeGreaterThan(1e6);
    expect(edge.y).toBe(0);
    const frames = calls.recolour + calls.reshape;
    store.setFadeWindow({ x: 300, y: 200, halfWidth: 80, halfHeight: 50, soft: 0.4, rest: 1 });
    expect(where.toArray()).toEqual([300, 200, 80, 50]);
    expect(edge.toArray()).toEqual([0.4, 1]);
    // Moving the window asks for no frame and no shadow by itself: it is set while a frame is made ready.
    expect(calls.recolour + calls.reshape).toBe(frames);
    // A second faded part reads the very same numbers.
    store.setOpacity(1, 0.2);
    const other = meshOf('board')?.material as MeshStandardMaterial;
    const second = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '#include <opaque_fragment>' };
    other.onBeforeCompile(second as unknown as Parameters<typeof other.onBeforeCompile>[0], null as unknown as WebGLRenderer);
    expect(second.uniforms.fadeWindow?.value).toBe(where);
    store.setFadeWindow(null);
    expect(where.z).toBeGreaterThan(1e6);
    expect(edge.y).toBe(0);
    // A faded part still counts for the soft darkening where parts meet (it is solid outside the window); its veil does not.
    expect(mesh?.userData.noAO).not.toBe(true);
    expect(store.object3d.children.find((child) => child.name === 'veil')?.userData.noAO).toBe(true);
  });

  it('holds the lit colour of a part tinted in the selection colour to that colour, where the look asks for it', () => {
    const { store, meshOf } = build();
    expect(STUDIO.selection.cap).toBe(1);
    store.setTint(0, STUDIO.selection.colour);
    const own = meshOf('plate')?.material as MeshStandardMaterial;
    const cap = (own.userData.tintCap as { value: Vector4 }).value;
    const tint = new Color(STUDIO.selection.colour);
    expect(cap.toArray()).toEqual([tint.r, tint.g, tint.b, 1]);
    // What the material does to its shader when it is first drawn: no lit face lighter than the
    // ceiling, colour channel by colour channel, worked out before the colour is written.
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: 'void main() {\n\tvec3 outgoingLight;\n\t#include <opaque_fragment>\n}' };
    own.onBeforeCompile(shader as unknown as Parameters<typeof own.onBeforeCompile>[0], null as unknown as WebGLRenderer);
    expect(shader.fragmentShader).toContain('uniform vec4 tintCap;');
    expect(shader.fragmentShader).toContain('min( outgoingLight, tintCap.rgb )');
    expect(shader.fragmentShader.indexOf('tintCap.a')).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
    expect(shader.uniforms.tintCap?.value).toBe(cap);
    expect(shader.fragmentShader).toContain('uniform vec4 fadeWindow;'); // the window through faded parts is still there
    // Another tint (the pieces of a step) is left as the light makes it...
    store.setTint(0, STUDIO.step.colour);
    expect((meshOf('plate')?.material as MeshStandardMaterial).userData.tintCap.value.w).toBe(0);
    // ...and so is a part that is only faded.
    store.setTint(0, null);
    store.setOpacity(0, 0.2);
    expect((meshOf('plate')?.material as MeshStandardMaterial).userData.tintCap.value.w).toBe(0);
    // Selected again, the ceiling is back.
    store.setTint(0, STUDIO.selection.colour);
    expect((meshOf('plate')?.material as MeshStandardMaterial).userData.tintCap.value.toArray()).toEqual([tint.r, tint.g, tint.b, 1]);
  });

  it('draws the edge lines of a faded part after its colour, with a material that follows the window too', () => {
    const { store } = build();
    store.setEdges({ colour: '#dbe9ff', fadedOpacity: 0.28, creaseDeg: 28, onSelected: '#06172f' });
    const lines = store.object3d.children.filter((child) => child.name === 'edges') as Mesh[];
    expect(lines.length).toBe(10);
    const [plate] = lines;
    expect(plate?.renderOrder).toBe(0);
    const solid = plate?.material as MeshStandardMaterial;
    store.setOpacity(0, 0.2);
    const faint = plate?.material as MeshStandardMaterial;
    expect(faint).not.toBe(solid);
    expect(faint.transparent).toBe(true);
    expect(faint.customProgramCacheKey()).toContain('window');
    const colourPass = store.object3d.children.find((child) => child.name === 'plate') as Mesh;
    expect(plate?.renderOrder).toBeGreaterThan(colourPass.renderOrder);
    store.setOpacity(0, 1);
    expect(plate?.material).toBe(solid);
    expect(plate?.renderOrder).toBe(0);
  });

  it('keeps a tint while a part is faded and after it is solid again', () => {
    const { store, meshOf } = build();
    const mesh = meshOf('plate');
    const shared = mesh?.material as MeshStandardMaterial;
    store.setTint(0, '#1b6fe0');
    store.setOpacity(0, 0.3);
    const both = mesh?.material as MeshStandardMaterial;
    expect(both.transparent).toBe(true);
    expect(both.emissiveIntensity).toBeGreaterThan(0.5);
    store.setOpacity(0, 1);
    const tinted = mesh?.material as MeshStandardMaterial;
    expect(tinted).not.toBe(shared);
    expect(tinted.transparent).toBe(false);
    expect(tinted.emissiveIntensity).toBeGreaterThan(0.5);
    store.setTint(0, null);
    expect(mesh?.material).toBe(shared);
  });

  it('fades one instanced fastener by drawing a stand-in for it', () => {
    const { parts, store, instanced, meshOf } = build();
    store.setOffsets(offsetsFor(parts.length, { 4: [0, 0, 60] }));
    const before = store.object3d.children.length;
    store.setOpacity(4, 0.2);
    expect(store.object3d.children.length).toBe(before + 2); // the stand-in and its veil
    const standIn = meshOf('screw-2');
    expect(standIn?.matrix.elements.slice(12, 15)).toEqual([100, 200, 60]);
    expect((standIn?.material as MeshStandardMaterial).transparent).toBe(true);
    const inPlace = new Matrix4();
    instanced.getMatrixAt(2, inPlace);
    expect(Math.abs(inPlace.determinant())).toBe(0); // the real instance is drawn at zero size meanwhile
    // The stand-in follows the part and is still found by a click.
    store.setOffsets(offsetsFor(parts.length, { 4: [0, 0, 90] }));
    expect(standIn?.matrix.elements.slice(12, 15)).toEqual([100, 200, 90]);
    expect(store.object3d.children.find((child) => child.name === 'veil')?.matrix.elements.slice(12, 15)).toEqual([100, 200, 90]);
    expect(pick(store, new Vector3(100, 200, 500), new Vector3(100, 200, 0))).toBe(4);
    // Solid again: the stand-in goes and the instance is back where the part is.
    store.setOpacity(4, 1);
    expect(store.object3d.children.length).toBe(before);
    instanced.getMatrixAt(2, inPlace);
    expect(inPlace.elements.slice(12, 15)).toEqual([100, 200, 90]);
  });

  it('measures a part on its real points', () => {
    const { store } = build();
    const [alongX, alongZ, diagonal] = store.extentAlong(1, [new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(1, 1, 0).normalize()]);
    expect(alongX).toBeCloseTo(10, 6);
    expect(alongZ).toBeCloseTo(30, 6);
    expect(diagonal).toBeCloseTo((10 + 20) / Math.SQRT2, 6);
  });

  it('gives sample points that lie on the part where it now is', () => {
    const { parts, store } = build();
    store.setOffsets(offsetsFor(parts.length, { 1: [0, 0, 40] }));
    const box = store.boundsOf(1, new Box3()).expandByScalar(1e-6);
    const points = store.samplePoints(1, 12);
    expect(points.length).toBeGreaterThanOrEqual(8);
    expect(points.every((point) => box.containsPoint(point))).toBe(true);
  });

  it('works out bounds from the shape once a part has been placed somewhere new', () => {
    const { store } = build();
    store.setMatrix(0, new Matrix4().makeTranslation(0, 0, 100));
    expect(boxOf(store.boundsOf(0, new Box3()))).toEqual([
      [-5, -10, 85],
      [5, 10, 115],
    ]);
  });
});

describe('plain part store: moving a few parts, and parts that are not drawn', () => {
  it('moves only the listed parts, in the order listed', () => {
    const { store, calls, meshOf, instanced } = build();
    // The board (1) and screw-2 (4); the offsets come three per listed part.
    store.setOffsetsFor([4, 1], [0, 0, 60, 0, 0, 40]);
    expect(meshOf('board')?.matrix.elements.slice(12, 15)).toEqual([100, 0, 40]);
    expect(meshOf('plate')?.matrix.elements.slice(12, 15)).toEqual([0, 0, 0]);
    const moved = new Matrix4();
    const still = new Matrix4();
    instanced.getMatrixAt(2, moved);
    instanced.getMatrixAt(3, still);
    expect(moved.elements.slice(12, 15)).toEqual([100, 200, 60]);
    expect(still.elements.slice(12, 15)).toEqual([150, 200, 0]);
    expect(store.offsetOf(4, new Vector3()).toArray()).toEqual([0, 0, 60]);
    expect(store.offsetOf(1, new Vector3()).toArray()).toEqual([0, 0, 40]);
    expect(store.offsetOf(0, new Vector3()).toArray()).toEqual([0, 0, 0]);
    expect(boxOf(store.boundsOf(4, new Box3()))).toEqual([
      [95, 190, 45],
      [105, 210, 75],
    ]);
    // One new shadow for the batch; none when the same offsets come again.
    expect(calls.reshape).toBe(1);
    store.setOffsetsFor([4, 1], [0, 0, 60, 0, 0, 40]);
    expect(calls.reshape).toBe(1);
    // A full pose still works afterwards, and puts everything back.
    store.setOffsets(new Float64Array(10 * 3));
    expect(store.offsetOf(4, new Vector3()).toArray()).toEqual([0, 0, 0]);
    expect(meshOf('board')?.matrix.elements.slice(12, 15)).toEqual([100, 0, 0]);
  });

  it('leaves the bounds of an instanced mesh alone while its screws move, and clears them once when the motion stops', () => {
    const { store, instanced } = build();
    instanced.computeBoundingSphere();
    instanced.computeBoundingBox();
    const sphere = instanced.boundingSphere;
    expect(sphere).not.toBeNull();
    expect(instanced.frustumCulled).toBe(true);
    for (let frame = 1; frame <= 5; frame++) {
      store.setOffsetsFor([4, 5], [0, 0, frame * 10, 0, 0, frame * 10]);
      // Still the same cached bounds (now stale), and the mesh is simply not culled meanwhile.
      expect(instanced.boundingSphere).toBe(sphere);
      expect(instanced.boundingBox).not.toBeNull();
      expect(instanced.frustumCulled).toBe(false);
    }
    store.motionSettled();
    expect(instanced.boundingSphere).toBeNull();
    expect(instanced.boundingBox).toBeNull();
    expect(instanced.frustumCulled).toBe(true);
    // Nothing to do the second time.
    instanced.computeBoundingSphere();
    const fresh = instanced.boundingSphere;
    store.motionSettled();
    expect(instanced.boundingSphere).toBe(fresh);
    // The screws are found where they are now.
    const above = (x: number, y: number) => new Vector3(x, y, 500);
    expect(pick(store, above(100, 200), new Vector3(100, 200, 0))).toBe(4);
  });

  it('clears the bounds of an instanced mesh when a whole pose moves its screws', () => {
    const { parts, store, instanced } = build();
    instanced.computeBoundingSphere();
    store.setOffsets(offsetsFor(parts.length, { 4: [0, 0, 60], 5: [0, 0, 60] }));
    expect(instanced.boundingSphere).toBeNull();
    expect(instanced.frustumCulled).toBe(true);
    // A pose that moves no screw leaves them alone.
    instanced.computeBoundingSphere();
    const sphere = instanced.boundingSphere;
    store.setOffsets(offsetsFor(parts.length, { 1: [0, 0, 5], 4: [0, 0, 60], 5: [0, 0, 60] }));
    expect(instanced.boundingSphere).toBe(sphere);
  });

  it('keeps a part that is not drawn out of every line of sight', () => {
    const { store, meshOf } = build();
    const above = new Vector3(100, 0, 500);
    const at = new Vector3(100, 0, 0);
    expect(store.isVisible(1)).toBe(true);
    expect(pick(store, above, at)).toBe(1);
    store.setVisible(1, false);
    expect(store.isVisible(1)).toBe(false);
    const board = meshOf('board');
    expect(board?.visible).toBe(false);
    expect(board?.layers.mask).toBe((1 << HIDDEN_LAYER) >>> 0);
    // three.js tries a line of sight against an object even when it is not drawn; the layer keeps it out.
    store.object3d.updateMatrixWorld(true);
    const raycaster = new Raycaster(above, at.clone().sub(above).normalize());
    expect(raycaster.intersectObject(store.object3d, true)).toHaveLength(0);
    const hits: Intersection[] = [];
    store.castAt(1, raycaster, hits);
    expect(hits).toHaveLength(0);
    store.setVisible(1, true);
    expect(board?.layers.mask).toBe(1);
    expect(pick(store, above, at)).toBe(1);
  });

  it('keeps the stand-in and the veil of a faded part that is not drawn out of sight too', () => {
    const { store, instanced } = build();
    // A faded screw is drawn as a stand-in mesh of its own.
    store.setOpacity(4, 0.3);
    store.setVisible(4, false);
    const own = store.object3d.children.filter((child) => child !== instanced && (child.name === 'screw-2' || child.name === 'veil'));
    expect(own.length).toBeGreaterThanOrEqual(2);
    expect(own.every((child) => !child.visible && child.layers.mask === ((1 << HIDDEN_LAYER) >>> 0))).toBe(true);
    const above = new Vector3(100, 200, 500);
    expect(pick(store, above, new Vector3(100, 200, 0))).toBe(null);
    // Faded while it is hidden: what is made for it starts out of sight as well.
    store.setVisible(5, false);
    store.setOpacity(5, 0.3);
    const late = store.object3d.children.filter((child) => child.name === 'screw-3');
    expect(late.length).toBe(1);
    expect(late.every((child) => child.layers.mask === ((1 << HIDDEN_LAYER) >>> 0))).toBe(true);
    store.setVisible(4, true);
    expect(pick(store, above, new Vector3(100, 200, 0))).toBe(4);
  });
});

describe("plain part store: a part's own line", () => {
  const ownLineOf = (store: ReturnType<typeof build>['store'], at: number) =>
    store.object3d.children.filter((child): child is LineSegments2 => child.name === 'own-line').find((line) => {
      // The line of part `at` sits where that part is drawn.
      const centre = new Vector3().setFromMatrixPosition(line.matrix);
      const box = store.boundsOf(at, new Box3());
      return box.containsPoint(centre);
    });

  it('is made when asked for, in the look\'s colour, wide, tested against depth, and never clicked', () => {
    const { store, calls } = build();
    expect(store.ownLines()).toEqual([]);
    const before = calls.recolour;
    store.setOwnLine(1, true);
    store.setOwnLine(1, true); // twice is once
    expect(store.ownLines()).toEqual([1]);
    expect(calls.recolour).toBe(before + 1);
    expect(calls.reshape).toBe(0); // a line casts no shadow
    const line = ownLineOf(store, 1);
    const ink = line?.material as LineMaterial;
    expect(ink.color.getHexString()).toBe(STUDIO.step.line.slice(1));
    expect(ink.linewidth).toBe(OWN_LINE_PX);
    expect(ink.dashed).toBe(false); // solid: dashes mean "where it goes"
    expect(ink.depthTest).toBe(true);
    expect(ink.polygonOffset && ink.polygonOffsetUnits < 0).toBe(true);
    expect(line?.renderOrder).toBe(OWN_LINE_ORDER);
    expect(line?.userData.noAO).toBe(true);
    // The board is a box: its own twelve edges.
    expect((line?.geometry as LineSegmentsGeometry).getAttribute('instanceStart').count).toBe(12);
    // A click passes through it to the part.
    expect(pick(store, new Vector3(100, 0, 500), new Vector3(100, 0, 0))).toBe(1);
    store.setOwnLine(1, false);
    expect(store.ownLines()).toEqual([]);
    expect(store.object3d.children.some((child) => child.name === 'own-line')).toBe(false);
  });

  it('goes round the box of a shape with many edges, not along each of them', () => {
    const parts = [part('finned', 'module', 'g0000', 0, 0, 0)];
    const geometries = new Map<string, LoadedGeometry>([['g0000', { geometry: new CylinderGeometry(5, 5, 10, 32), nodeMatrix: new Matrix4() }]]);
    const store = createPlainStore({ parts, geometries, materials: createMaterialLibrary(STUDIO), onRecolour: () => {}, onReshape: () => {} });
    store.setOwnLine(0, true);
    const line = store.object3d.children.find((child) => child.name === 'own-line') as LineSegments2;
    expect(line.geometry.getAttribute('instanceStart').count).toBe(12);
    store.dispose();
  });

  it('follows the part: every move, hidden or not, faded or fading in, and a change of look', () => {
    const { store } = build();
    store.setOwnLine(1, true);
    const line = ownLineOf(store, 1) as LineSegments2;
    store.setOffsetsFor([1], [0, 0, 40]);
    expect(line.matrix.elements.slice(12, 15)).toEqual([100, 0, 40]);
    store.setOffsets(offsetsFor(10, { 1: [0, 7, 0] }));
    expect(line.matrix.elements.slice(12, 15)).toEqual([100, 7, 0]);
    // Not drawn: no line.
    store.setVisible(1, false);
    expect(line.visible).toBe(false);
    expect(store.ownLines()).toEqual([]);
    store.setVisible(1, true);
    expect(store.ownLines()).toEqual([1]);
    // As strong as the part, and drawn after its colour while it is see-through, following the window.
    store.setOpacity(1, 0.3);
    const ink = line.material;
    expect(ink.opacity).toBeCloseTo(0.3, 6);
    expect(line.renderOrder).toBeGreaterThan(FADED_ORDER);
    expect(ink.fragmentShader).toContain('fadeWindow');
    expect(ink.fragmentShader).not.toContain('float alpha = opacity;');
    store.setOpacity(1, 0);
    expect(store.ownLines()).toEqual([]);
    store.setOpacity(1, 1);
    expect(line.renderOrder).toBe(OWN_LINE_ORDER);
    expect(ink.opacity).toBe(1);
    // Another look: its colour.
    store.setMaterials(createMaterialLibrary(NIGHT));
    expect(ink.color.getHexString()).toBe(NIGHT.step.line.slice(1));
  });

  it('in a look that draws edge lines, the edges of a tinted piece with its own line step back: pale and faint, so the dark line round it is not lost in them', () => {
    const { store } = build();
    store.setEdges({ colour: '#dbe9ff', fadedOpacity: 0.28, creaseDeg: 28, onSelected: '#06172f' });
    const edges = store.object3d.children.filter((child) => child.name === 'edges') as Mesh[];
    const board = edges[1];
    store.setTint(1, STUDIO.step.colour);
    const onTint = board?.material as MeshStandardMaterial;
    expect(onTint.color.getHexString()).toBe('06172f');
    store.setOwnLine(1, true);
    const under = board?.material as MeshStandardMaterial;
    expect(under.color.getHexString()).toBe('dbe9ff');
    expect(under.transparent).toBe(true);
    expect(under.opacity).toBe(EDGE_UNDER_LINE_OPACITY);
    // Restyled (a fade, a new tint), it stays so; edge lines made again for a new look are made so.
    store.setOpacity(1, 0.5);
    store.setOpacity(1, 1);
    expect(board?.material).toBe(under);
    store.setEdges({ colour: '#dbe9ff', fadedOpacity: 0.28, creaseDeg: 28, onSelected: '#06172f' });
    const again = (store.object3d.children.filter((child) => child.name === 'edges') as Mesh[])[1];
    expect((again?.material as MeshStandardMaterial).opacity).toBe(EDGE_UNDER_LINE_OPACITY);
    // Without its line, the dark lines of a tinted part are back.
    store.setOwnLine(1, false);
    expect((again?.material as MeshStandardMaterial).color.getHexString()).toBe('06172f');
  });

  it('works for a fastener drawn with many others in one instanced mesh', () => {
    const { store } = build();
    store.setOwnLine(4, true); // screw-2
    const line = ownLineOf(store, 4) as LineSegments2;
    expect(line.matrix.elements.slice(12, 15)).toEqual([100, 200, 0]);
    store.setOffsetsFor([4], [0, 0, 60]);
    expect(line.matrix.elements.slice(12, 15)).toEqual([100, 200, 60]);
    store.setOpacity(4, 0.3); // drawn by a stand-in meanwhile
    store.setOffsetsFor([4], [0, 0, 90]);
    expect(line.matrix.elements.slice(12, 15)).toEqual([100, 200, 90]);
    expect(store.ownLines()).toEqual([4]);
  });

  it('leaves nothing behind', () => {
    const { store } = build();
    const before = store.object3d.children.length;
    for (const index of [0, 1, 4, 5]) store.setOwnLine(index, true);
    expect(store.object3d.children.length).toBe(before + 4);
    for (const index of [0, 1, 4, 5]) store.setOwnLine(index, false);
    expect(store.object3d.children.length).toBe(before);
    store.setOwnLine(0, true);
    store.dispose();
    expect(store.object3d.children).toHaveLength(0);
    expect(store.ownLines()).toEqual([]);
  });
});

describe('where a part sits', () => {
  it('gives the points of a part at its seat, however far the part has been slid', () => {
    const { parts, store } = build();
    const before = store.seatPoints(1, 12).map((point) => point.toArray());
    expect(before.length).toBeGreaterThanOrEqual(8);
    store.setOffsets(offsetsFor(parts.length, { 1: [0, 0, 40] }));
    expect(store.seatPoints(1, 12).map((point) => point.toArray())).toEqual(before);
    // The sample points follow the part; the seat points do not.
    expect(store.samplePoints(1, 12).map((point) => point.toArray())).toEqual(before.map(([x, y, z]) => [x, y, (z ?? 0) + 40]));
  });

  it('does the same for a screw that is one of many drawn together', () => {
    const { store } = build();
    store.setOffsetsFor([4], [0, 0, 25]);
    const seat = new Box3(new Vector3(95, 190, -15), new Vector3(105, 210, 15)).expandByScalar(1e-6);
    const points = store.seatPoints(4, 8);
    expect(points.length).toBeGreaterThan(0);
    expect(points.every((point) => seat.containsPoint(point))).toBe(true);
    expect(store.seatPoints(99, 8)).toEqual([]);
    expect(store.seatPoints(1, 0)).toEqual([]);
  });

  it('draws the veil of a faded part before its colour', () => {
    expect(VEIL_ORDER).toBeLessThan(FADED_ORDER);
    expect(VEIL_ORDER).toBeGreaterThan(0);
  });
});
