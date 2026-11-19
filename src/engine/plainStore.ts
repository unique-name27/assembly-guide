/**
 * The plain PartStore: one THREE.Mesh per part, all sharing geometry and materials. A fastener
 * shape used many times (40 identical screws) goes into one InstancedMesh instead, so it costs a
 * single draw call.
 *
 * A part is drawn at: offset (the blow-up slide) x placement (PartEntry.m) x the GLB node's matrix.
 */
import {
  Color,
  DynamicDrawUsage,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector2,
  Vector3,
  Vector4,
  type BufferGeometry,
  type ColorRepresentation,
  type Intersection,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  type Raycaster,
} from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import type { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { PartEntry } from '../schema/parts';
import type { LoadedGeometry } from './loader';
import { finishFor, muteColour, type MaterialLibrary } from './materials';
import type { EdgeStyle, FadeWindow, PartStore } from './partStore';
import { matrixFromMat34 } from './space';
import { solidLine, staticSegments } from './steps/lines';
import { ownOutline } from './steps/pieceEdges';

/** A fastener geometry is instanced once at least this many parts share it. */
const INSTANCE_MIN = 8;
/** An instance cannot glow by itself, so its colour moves this many times further towards a tint than a mesh's does. */
const INSTANCE_TINT_BOOST = 2;
/** Measuring a part on its real surface looks at no more than about this many of its points. */
const MEASURE_POINTS = 3000;
/**
 * Draw order among see-through things. A faded part is drawn in two goes: first its "veil", which
 * only records how near its surface is, then its colour, which is kept only where it is the nearest
 * faded surface. So however many faded parts (or heatsink fins) lie one behind another, what is
 * behind them is seen through a single even layer instead of a pile-up that turns solid.
 */
export const VEIL_ORDER = 1;
export const FADED_ORDER = 2;
/** The edge lines of a faded part come after its colour, which is nearly solid outside the window and would cover them. */
const FADED_EDGE_ORDER = 3;
/**
 * A part's own line (setOwnLine) is drawn with the see-through things, before the seat marks'
 * see-through copies (see seatMarks.ts): a piece on its way into its seat keeps its line. While the
 * part itself is faded it comes after the part's colour instead, as the edge lines do.
 */
export const OWN_LINE_ORDER = 0.35;
/** Its width in CSS pixels, at every pixel ratio (WebGL's own lines are always one device pixel). */
export const OWN_LINE_PX = 1.5;
/** How strong the edge lines of a piece with its own line are drawn, in a look that draws edge lines (see edgeUnderLine). */
export const EDGE_UNDER_LINE_OPACITY = 0.4;
/** A window this big holds the whole picture: faded parts are see-through all over. */
const NO_WINDOW = 1e9;
/**
 * What is drawn of a part that is not visible is kept on this layer, which no camera and no line
 * of sight looks at. (three.js tries a line of sight against an object even when it is not drawn.)
 */
export const HIDDEN_LAYER = 31;

type MeshSlot = { kind: 'mesh'; mesh: Mesh; base: MeshStandardMaterial; own: MeshStandardMaterial | null; veil: Mesh | null };
/**
 * One instance of a repeated fastener. An instance cannot be faded by itself, so while it is faded
 * a stand-in mesh of its own is drawn in its place and the instance is drawn at zero size.
 */
type InstanceSlot = { kind: 'instance'; mesh: InstancedMesh; at: number; colour: Color; base: MeshStandardMaterial; standIn: Mesh | null; own: MeshStandardMaterial | null; veil: Mesh | null };
type Slot = MeshSlot | InstanceSlot;

export interface PlainStoreInput {
  parts: readonly PartEntry[];
  geometries: ReadonlyMap<string, LoadedGeometry>;
  materials: MaterialLibrary;
  /** Called after a change of colour only: a new frame is needed, the shadow is still right. */
  onRecolour: () => void;
  /** Called after a part moved, appeared, disappeared or stopped casting a shadow: a new frame AND a new shadow are needed. */
  onReshape: () => void;
}

export function createPlainStore({ parts, geometries, materials: firstMaterials, onRecolour, onReshape }: PlainStoreInput): PartStore {
  let materials = firstMaterials;
  const root = new Group();
  root.name = 'parts';
  const geometryOf = (part: PartEntry): LoadedGeometry => {
    const loaded = geometries.get(part.g);
    if (!loaded) throw new Error(`Part ${part.id} refers to geometry "${part.g}", which is not in the model file`);
    return loaded;
  };

  // The placement times the GLB node's own matrix, so a converter that scales geometry inside the
  // node (quantisation) needs no change here. The blow-up offset is added on top when drawing.
  const placed = parts.map((part) => matrixFromMat34(part.m).multiply(geometryOf(part).nodeMatrix));
  const offsets = new Float64Array(parts.length * 3);
  const opacity = new Float64Array(parts.length).fill(1);
  const tints: (ColorRepresentation | null)[] = parts.map(() => null);
  /** How far the colours of parts that are not tinted are moved towards grey, 0 to 1. */
  let muted = 0;
  const visible = parts.map(() => true);
  /** The instanced meshes with instances that setOffsetsFor() moved since motionSettled(): their bounds are stale and they are not culled meanwhile. */
  const inMotion = new Set<InstancedMesh>();
  /** Working room for setOffsets(): the instanced meshes that had a screw moved by the call under way. */
  const touched = new Set<InstancedMesh>();
  /** Says that an instanced mesh's cached bounds no longer hold; three.js works them out again at the next cull or line of sight. */
  const staleBounds = (mesh: InstancedMesh) => {
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
  };
  /** Puts something drawn for a part on the layer that goes with whether the part is visible. */
  const layerFor = (object: Object3D, partIndex: number) => object.layers.set(visible[partIndex] === false ? HIDDEN_LAYER : 0);
  /** True once setMatrix() replaced a part's placement: its bounds in parts.json no longer hold. */
  const replaced = parts.map(() => false);
  const slots: Slot[] = [];
  const partOfMesh = new Map<Object3D, number>();
  const partsOfInstanced = new Map<Object3D, number[]>();
  let meshCount = 0;

  // Fasteners that share a geometry and a surface are candidates for instancing.
  const repeats = new Map<string, number[]>();
  parts.forEach((part, index) => {
    if (part.class !== 'fastener') return;
    const finish = finishFor(materials.look, part);
    const key = `${part.g}|${finish.metalness}|${finish.roughness}`;
    const group = repeats.get(key);
    if (group) group.push(index);
    else repeats.set(key, [index]);
  });
  const instanced = new Set<number>();
  for (const group of repeats.values()) {
    const first = parts[group[0] ?? -1];
    if (group.length < INSTANCE_MIN || !first) continue;
    const mesh = new InstancedMesh(geometryOf(first).geometry, materials.material(finishFor(materials.look, first), true), group.length);
    mesh.name = `${first.g} x${group.length}`;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.castShadow = mesh.receiveShadow = true;
    group.forEach((partIndex, at) => {
      const part = parts[partIndex];
      const matrix = placed[partIndex];
      if (!part || !matrix) return;
      const finish = finishFor(materials.look, part);
      const colour = new Color(finish.colour);
      mesh.setMatrixAt(at, matrix);
      mesh.setColorAt(at, colour);
      slots[partIndex] = { kind: 'instance', mesh, at, colour, base: materials.material(finish), standIn: null, own: null, veil: null };
      instanced.add(partIndex);
    });
    partsOfInstanced.set(mesh, group);
    root.add(mesh);
  }

  parts.forEach((part, index) => {
    const matrix = placed[index];
    if (instanced.has(index) || !matrix) return;
    const base = materials.material(finishFor(materials.look, part));
    const mesh = new Mesh(geometryOf(part).geometry, base);
    mesh.name = part.id;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.castShadow = mesh.receiveShadow = true;
    slots[index] = { kind: 'mesh', mesh, base, own: null, veil: null };
    partOfMesh.set(mesh, index);
    meshCount += 1;
    root.add(mesh);
  });

  // ---- The window through faded parts ----
  // A faded part is see-through only inside a soft-edged oval on the picture (round the selected
  // part); outside it the part is drawn nearly solid. Every see-through material reads the same
  // two sets of numbers, so moving the window costs nothing but setting them.
  const fadeWindow = { value: new Vector4(0, 0, NO_WINDOW, NO_WINDOW) }; // middle x and y, half width, half height
  const fadeEdge = { value: new Vector2(0.5, 0) }; // how wide the soft edge is; how solid the part is outside
  /** Makes a material of one part's own follow the window. (A material that is not see-through ignores it: its strength is not read.) */
  const followWindow = <T extends Material>(material: T): T => {
    const before = material.onBeforeCompile;
    const keyBefore = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.fadeWindow = fadeWindow;
      shader.uniforms.fadeEdge = fadeEdge;
      shader.fragmentShader =
        'uniform vec4 fadeWindow;\nuniform vec2 fadeEdge;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `diffuseColor.a = mix( diffuseColor.a, 1.0, fadeEdge.y * smoothstep( 1.0, 1.0 + fadeEdge.x, length( ( gl_FragCoord.xy - fadeWindow.xy ) / fadeWindow.zw ) ) );
	#include <opaque_fragment>`,
        );
    };
    material.customProgramCacheKey = () => `${keyBefore.call(material)}|window`;
    return material;
  };
  /**
   * Lets a part's own material hold its lit colour to a ceiling. A tinted part under a bright
   * light used to wash out towards white on the faces the light falls on (a pale salmon lid beside
   * an orange line and an orange mark in the map); with the ceiling, no face is drawn lighter than
   * the tint itself, colour channel by colour channel, and the faces in shade stay darker. The
   * ceiling is the material's own (`userData.tintCap`): red, green, blue, and 1 or 0 for on or off.
   */
  const holdTint = <T extends Material>(material: T): T => {
    const cap = { value: new Vector4(1, 1, 1, 0) };
    material.userData.tintCap = cap;
    const before = material.onBeforeCompile;
    const keyBefore = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.tintCap = cap;
      shader.fragmentShader =
        'uniform vec4 tintCap;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `outgoingLight = mix( outgoingLight, min( outgoingLight, tintCap.rgb ), tintCap.a );
	#include <opaque_fragment>`,
        );
    };
    material.customProgramCacheKey = () => `${keyBefore.call(material)}|cap`;
    return material;
  };
  /** A part's own copy of a shared material, for while it is tinted or faded. */
  const ownCopy = (base: MeshStandardMaterial): MeshStandardMaterial => holdTint(followWindow(materials.copyOf(base)));

  const hidden = new Matrix4().makeScale(0, 0, 0);
  const scratch = new Matrix4();
  /** Stands in for one instance of an instanced mesh when a line of sight is tried against that part alone. */
  const oneInstance = new Mesh();
  oneInstance.matrixAutoUpdate = false;
  const scratchColour = new Color();

  // Shared by every veil: draws no colour, only depth, a touch behind the surface so the part's
  // own colour pass is never beaten by it.
  const veilMaterial = new MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const makeVeil = (geometry: BufferGeometry, partIndex: number): Mesh => {
    const veil = new Mesh(geometry, veilMaterial);
    veil.name = 'veil';
    veil.matrixAutoUpdate = false;
    veil.renderOrder = VEIL_ORDER;
    veil.visible = visible[partIndex] ?? true;
    layerFor(veil, partIndex);
    veil.raycast = () => {}; // never the answer to "what was clicked"
    veil.userData.noAO = true; // the part itself counts for the soft darkening; its veil is the same shape again
    root.add(veil);
    return veil;
  };

  /** The matrix a part is drawn with right now: its placement slid by its offset. */
  const drawnMatrix = (partIndex: number, out: Matrix4): Matrix4 => {
    const matrix = placed[partIndex];
    if (matrix) out.copy(matrix);
    else out.identity();
    const e = out.elements;
    e[12] = (e[12] ?? 0) + (offsets[partIndex * 3] ?? 0);
    e[13] = (e[13] ?? 0) + (offsets[partIndex * 3 + 1] ?? 0);
    e[14] = (e[14] ?? 0) + (offsets[partIndex * 3 + 2] ?? 0);
    return out;
  };

  // ---- Lines along the edges of parts (a look may ask for them) ----

  let edgeSolid: LineBasicMaterial | null = null;
  let edgeFaint: LineBasicMaterial | null = null;
  /** For the lines on a tinted part: the usual line colour would be lost on the tint. */
  let edgeOnTint: LineBasicMaterial | null = null;
  /**
   * For the lines on a tinted part that has its own solid line (setOwnLine): pale and faint. In the
   * dark colour of edgeOnTint, the thirty fins of a heatsink are a dark hatch in which the dark line
   * round the piece is lost, and two heatsinks side by side read as one hatched slab again.
   */
  let edgeUnderLine: LineBasicMaterial | null = null;
  /** The edge lines of each shape, worked out once per shape and crease angle. */
  const edgeShapes = new Map<BufferGeometry, EdgesGeometry>();
  let edgeCrease = -1;
  const edgeLines: (LineSegments | undefined)[] = [];
  const clearEdges = () => {
    for (const line of edgeLines) line?.removeFromParent();
    edgeLines.length = 0;
    edgeSolid?.dispose();
    edgeFaint?.dispose();
    edgeOnTint?.dispose();
    edgeUnderLine?.dispose();
    edgeSolid = edgeFaint = edgeOnTint = edgeUnderLine = null;
  };
  /** Which material a part's edge lines are drawn with now (null while the look draws none). */
  const edgeInkOf = (partIndex: number): LineBasicMaterial | null => {
    if (!edgeSolid || !edgeFaint) return null;
    if ((tints[partIndex] ?? null) !== null && edgeOnTint) return withOwnLine.has(partIndex) && edgeUnderLine ? edgeUnderLine : edgeOnTint;
    return (opacity[partIndex] ?? 1) < 1 ? edgeFaint : edgeSolid;
  };

  // ---- A part's own solid line (setOwnLine) ----
  // Made when a part is given one and taken down when it loses it: only the few pieces that read
  // as one block with a neighbour ever have one, so nothing here grows with the model.

  /** The line round each shape, in the shape's own frame: worked out once per shape and kept. */
  const ownShapes = new Map<BufferGeometry, LineSegmentsGeometry>();
  const ownLineObjects: (LineSegments2 | undefined)[] = [];
  /** The parts that have an own line, drawn or not. */
  const withOwnLine = new Set<number>();
  /** The same window through faded parts as the parts' own materials follow (see followWindow). */
  const lineFollowsWindow = (ink: LineMaterial) => {
    ink.uniforms.fadeWindow = fadeWindow;
    ink.uniforms.fadeEdge = fadeEdge;
    // Should a later three.js word that line differently, the line is simply as faded all over as its part is inside the window.
    ink.fragmentShader = 'uniform vec4 fadeWindow;\nuniform vec2 fadeEdge;\n' + ink.fragmentShader.replace('float alpha = opacity;', 'float alpha = mix( opacity, 1.0, fadeEdge.y * smoothstep( 1.0, 1.0 + fadeEdge.x, length( ( gl_FragCoord.xy - fadeWindow.xy ) / fadeWindow.zw ) ) );');
  };
  const makeOwnLine = (partIndex: number): LineSegments2 | undefined => {
    const slot = slots[partIndex];
    if (!slot) return undefined;
    const geometry = slot.mesh.geometry;
    let shape = ownShapes.get(geometry);
    if (!shape) {
      shape = staticSegments(ownOutline(geometry));
      ownShapes.set(geometry, shape);
    }
    // Tested against depth, so the far edges hide behind the piece; pulled a touch towards the
    // camera, as the seat outline is, so it does not flicker on the faces it lies on.
    const ink = solidLine(materials.look.step.line, OWN_LINE_PX, true);
    ink.polygonOffset = true;
    ink.polygonOffsetFactor = -2;
    ink.polygonOffsetUnits = -8;
    lineFollowsWindow(ink);
    const line = new LineSegments2(shape, ink);
    line.name = 'own-line';
    line.matrixAutoUpdate = false;
    line.raycast = () => {}; // never the answer to "what was clicked"
    line.userData.noAO = true;
    drawnMatrix(partIndex, line.matrix);
    line.matrixWorldNeedsUpdate = true;
    root.add(line);
    return line;
  };
  /** Makes a part's own line show what the part shows: drawn or not, how solid, the look's colour. */
  const styleOwnLine = (partIndex: number) => {
    const line = ownLineObjects[partIndex];
    if (!line) return;
    const alpha = opacity[partIndex] ?? 1;
    line.visible = (visible[partIndex] ?? true) && alpha > 0;
    line.material.opacity = alpha;
    line.material.color.set(materials.look.step.line);
    line.renderOrder = alpha < 1 ? FADED_EDGE_ORDER : OWN_LINE_ORDER;
  };
  const dropOwnLine = (partIndex: number) => {
    const line = ownLineObjects[partIndex];
    if (line) {
      line.removeFromParent();
      line.material.dispose();
    }
    ownLineObjects[partIndex] = undefined;
    withOwnLine.delete(partIndex);
  };

  /**
   * Puts a part's draw object(s) where the part is now. For an instance the caller says afterwards
   * that the mesh's bounds are stale (once per call, not once per screw).
   */
  const write = (partIndex: number) => {
    const slot = slots[partIndex];
    if (!slot) return;
    drawnMatrix(partIndex, scratch);
    const line = edgeLines[partIndex];
    if (line) {
      line.matrix.copy(scratch);
      line.matrixWorldNeedsUpdate = true;
    }
    const own = ownLineObjects[partIndex];
    if (own) {
      own.matrix.copy(scratch);
      own.matrixWorldNeedsUpdate = true;
    }
    if (slot.veil) {
      slot.veil.matrix.copy(scratch);
      slot.veil.matrixWorldNeedsUpdate = true;
    }
    if (slot.kind === 'mesh') {
      slot.mesh.matrix.copy(scratch);
      slot.mesh.matrixWorldNeedsUpdate = true;
      return;
    }
    if (slot.standIn) {
      slot.standIn.matrix.copy(scratch);
      slot.standIn.matrixWorldNeedsUpdate = true;
    }
    // An instance cannot be switched off, so a hidden one (or one with a stand-in) is drawn at zero size.
    slot.mesh.setMatrixAt(slot.at, visible[partIndex] && !slot.standIn ? scratch : hidden);
    slot.mesh.instanceMatrix.needsUpdate = true;
  };
  /** write() for one part alone, bounds and all. */
  const writeOne = (partIndex: number) => {
    write(partIndex);
    const slot = slots[partIndex];
    if (slot?.kind === 'instance') staleBounds(slot.mesh);
  };

  /** Makes a part's own copy of its material show its tint and its fade. */
  const styleOwn = (own: MeshStandardMaterial, base: MeshStandardMaterial, tint: ColorRepresentation | null, alpha: number) => {
    own.color.copy(base.color);
    own.emissive.copy(base.emissive);
    own.emissiveIntensity = base.emissiveIntensity;
    const cap = (own.userData.tintCap as { value: Vector4 } | undefined)?.value;
    cap?.set(1, 1, 1, 0);
    if (tint !== null) {
      // The tinted part keeps its own colour underneath, however far the others are muted.
      materials.trueColour(base, own.color);
      const { mix, glow, cap: ceiling } = materials.look.selection;
      own.color.lerp(scratchColour.set(tint), mix);
      own.emissive.set(tint);
      own.emissiveIntensity = glow;
      // No lit face lighter than the selection colour itself (times the look's allowance), where
      // the look asks for that. (The pieces of a step are tinted too, in another colour; they are left as they were.)
      if (cap && ceiling !== undefined && tint === materials.look.selection.colour) cap.set(scratchColour.r * ceiling, scratchColour.g * ceiling, scratchColour.b * ceiling, 1);
    }
    const faded = alpha < 1;
    if (own.transparent !== faded) {
      own.transparent = faded;
      own.depthWrite = !faded; // a see-through part must not hide what is behind it
      own.needsUpdate = true;
    }
    own.opacity = alpha;
  };

  /** Applies a part's tint and fade to what is drawn. Materials are shared, so a part that is tinted or faded gets its own copy meanwhile. */
  const restyle = (partIndex: number) => {
    const slot = slots[partIndex];
    if (!slot) return;
    const tint = tints[partIndex] ?? null;
    const alpha = opacity[partIndex] ?? 1;
    const faded = alpha < 1;
    styleOwnLine(partIndex);
    const line = edgeLines[partIndex];
    const ink = edgeInkOf(partIndex);
    if (line && ink) {
      line.material = ink;
      line.renderOrder = faded ? FADED_EDGE_ORDER : 0;
    }
    if (faded && !slot.veil) {
      slot.veil = makeVeil(slot.mesh.geometry, partIndex);
      if (slot.kind === 'mesh') writeOne(partIndex);
    } else if (!faded && slot.veil) {
      slot.veil.removeFromParent();
      slot.veil = null;
    }
    if (slot.kind === 'mesh') {
      if (tint === null && !faded) {
        slot.own?.dispose();
        slot.own = null;
        slot.mesh.material = slot.base;
      } else {
        slot.own ??= ownCopy(slot.base);
        styleOwn(slot.own, slot.base, tint, alpha);
        slot.mesh.material = slot.own;
      }
      slot.mesh.castShadow = !faded;
      // A faded part still counts for the soft darkening where parts meet: outside the window it is
      // drawn solid, and the darkening of what lies under it must not be printed on it.
      slot.mesh.renderOrder = faded ? FADED_ORDER : 0;
      return;
    }
    if (faded) {
      if (!slot.standIn || !slot.own) {
        slot.own = ownCopy(slot.base);
        const standIn = new Mesh(slot.mesh.geometry, slot.own);
        standIn.name = parts[partIndex]?.id ?? '';
        standIn.matrixAutoUpdate = false;
        standIn.receiveShadow = true;
        standIn.castShadow = false;
        standIn.renderOrder = FADED_ORDER;
        standIn.visible = visible[partIndex] ?? true;
        layerFor(standIn, partIndex);
        slot.standIn = standIn;
        partOfMesh.set(standIn, partIndex);
        root.add(standIn);
        writeOne(partIndex);
      }
      styleOwn(slot.own, slot.base, tint, alpha);
      return;
    }
    if (slot.standIn) {
      partOfMesh.delete(slot.standIn);
      slot.standIn.removeFromParent();
      slot.standIn = null;
      slot.own?.dispose();
      slot.own = null;
      writeOne(partIndex);
    }
    const shown = tint === null ? muteColour(scratchColour.copy(slot.colour), muted) : scratchColour.copy(slot.colour).lerp(new Color(tint), Math.min(1, materials.look.selection.mix * INSTANCE_TINT_BOOST));
    slot.mesh.setColorAt(slot.at, shown);
    if (slot.mesh.instanceColor) slot.mesh.instanceColor.needsUpdate = true;
  };

  return {
    object3d: root,

    setMatrix(partIndex, matrix) {
      const part = parts[partIndex];
      const target = placed[partIndex];
      if (!slots[partIndex] || !part || !target) return;
      target.multiplyMatrices(matrix, geometryOf(part).nodeMatrix);
      replaced[partIndex] = true;
      writeOne(partIndex);
      onReshape();
    },

    setOffsets(next) {
      let moved = false;
      for (let partIndex = 0; partIndex < parts.length; partIndex++) {
        const at = partIndex * 3;
        const x = next[at] ?? 0;
        const y = next[at + 1] ?? 0;
        const z = next[at + 2] ?? 0;
        if (x === offsets[at] && y === offsets[at + 1] && z === offsets[at + 2]) continue;
        offsets[at] = x;
        offsets[at + 1] = y;
        offsets[at + 2] = z;
        write(partIndex);
        const slot = slots[partIndex];
        if (slot?.kind === 'instance') touched.add(slot.mesh);
        moved = true;
      }
      // Once per call for each instanced mesh that had a screw moved, not once per screw.
      for (const mesh of touched) staleBounds(mesh);
      touched.clear();
      if (moved) onReshape();
    },

    setOffsetsFor(indices, next) {
      let moved = false;
      for (let listed = 0; listed < indices.length; listed++) {
        const partIndex = indices[listed] ?? -1;
        const slot = slots[partIndex];
        if (!slot) continue;
        const at = partIndex * 3;
        const x = next[listed * 3] ?? 0;
        const y = next[listed * 3 + 1] ?? 0;
        const z = next[listed * 3 + 2] ?? 0;
        if (x === offsets[at] && y === offsets[at + 1] && z === offsets[at + 2]) continue;
        offsets[at] = x;
        offsets[at + 1] = y;
        offsets[at + 2] = z;
        write(partIndex);
        // Working out an instanced mesh's bounds again looks at every one of its instances, so it
        // is left until the motion has stopped; meanwhile the mesh is simply never culled.
        if (slot.kind === 'instance' && !inMotion.has(slot.mesh)) {
          inMotion.add(slot.mesh);
          slot.mesh.frustumCulled = false;
        }
        moved = true;
      }
      if (moved) onReshape();
    },

    offsetOf(partIndex, out) {
      const at = partIndex * 3;
      return out.set(offsets[at] ?? 0, offsets[at + 1] ?? 0, offsets[at + 2] ?? 0);
    },

    motionSettled() {
      for (const mesh of inMotion) {
        staleBounds(mesh);
        mesh.frustumCulled = true;
      }
      inMotion.clear();
    },

    setMute(amount) {
      const next = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
      if (next === muted) return;
      muted = next;
      materials.setMute(muted);
      // Parts with a material or a colour of their own (tinted, faded, instanced) follow.
      for (let partIndex = 0; partIndex < parts.length; partIndex++) restyle(partIndex);
      onRecolour(); // colours only: the shadow is still right
    },

    setMaterials(next) {
      materials = next;
      materials.setMute(muted);
      for (const [mesh, group] of partsOfInstanced) {
        const first = parts[group[0] ?? -1];
        if (first) (mesh as InstancedMesh).material = materials.material(finishFor(materials.look, first), true);
      }
      slots.forEach((slot, partIndex) => {
        const part = parts[partIndex];
        if (!part) return;
        const finish = finishFor(materials.look, part);
        slot.base = materials.material(finish);
        // A part's own copy was made from the old material; restyle() makes a new one if it still needs one.
        slot.own?.dispose();
        slot.own = null;
        if (slot.kind === 'instance') {
          slot.colour.set(finish.colour);
          if (slot.standIn) {
            slot.own = ownCopy(slot.base);
            slot.standIn.material = slot.own;
          }
        }
        restyle(partIndex);
      });
      onRecolour();
    },

    setEdges(style: EdgeStyle | null) {
      clearEdges();
      if (!style) {
        onRecolour();
        return;
      }
      if (style.creaseDeg !== edgeCrease) {
        for (const shape of edgeShapes.values()) shape.dispose();
        edgeShapes.clear();
        edgeCrease = style.creaseDeg;
      }
      const solid = new LineBasicMaterial({ color: style.colour });
      const faint = followWindow(new LineBasicMaterial({ color: style.colour, transparent: true, opacity: style.fadedOpacity, depthWrite: false }));
      const onTint = new LineBasicMaterial({ color: style.onSelected });
      edgeSolid = solid;
      edgeFaint = faint;
      edgeOnTint = onTint;
      edgeUnderLine = new LineBasicMaterial({ color: style.colour, transparent: true, opacity: EDGE_UNDER_LINE_OPACITY, depthWrite: false });
      slots.forEach((slot, partIndex) => {
        const geometry = slot.mesh.geometry;
        let shape = edgeShapes.get(geometry);
        if (!shape) {
          shape = new EdgesGeometry(geometry, style.creaseDeg);
          edgeShapes.set(geometry, shape);
        }
        const isFaded = (opacity[partIndex] ?? 1) < 1;
        const line = new LineSegments(shape, edgeInkOf(partIndex) ?? solid);
        line.renderOrder = isFaded ? FADED_EDGE_ORDER : 0;
        line.name = 'edges';
        line.matrixAutoUpdate = false;
        line.visible = visible[partIndex] ?? true;
        line.raycast = () => {}; // never the answer to "what was clicked"
        drawnMatrix(partIndex, line.matrix);
        line.matrixWorldNeedsUpdate = true;
        edgeLines[partIndex] = line;
        root.add(line);
      });
      onRecolour();
    },

    setVisible(partIndex, show) {
      const slot = slots[partIndex];
      if (!slot || visible[partIndex] === show) return;
      visible[partIndex] = show;
      const line = edgeLines[partIndex];
      if (line) line.visible = show;
      styleOwnLine(partIndex);
      if (slot.veil) {
        slot.veil.visible = show;
        layerFor(slot.veil, partIndex);
      }
      if (slot.kind === 'mesh') {
        slot.mesh.visible = show;
        layerFor(slot.mesh, partIndex);
      } else {
        if (slot.standIn) {
          slot.standIn.visible = show;
          layerFor(slot.standIn, partIndex);
        }
        // The instance itself is drawn at zero size while it is hidden.
        writeOne(partIndex);
      }
      onReshape();
    },

    isVisible: (partIndex) => visible[partIndex] === true,

    setTint(partIndex, colour) {
      if (!slots[partIndex]) return;
      tints[partIndex] = colour;
      restyle(partIndex);
      onRecolour(); // a tint changes no outline, so the shadow stays as it is
    },

    setOwnLine(partIndex, on) {
      if (!slots[partIndex] || withOwnLine.has(partIndex) === on) return;
      if (on) {
        const line = makeOwnLine(partIndex);
        if (!line) return;
        ownLineObjects[partIndex] = line;
        withOwnLine.add(partIndex);
        styleOwnLine(partIndex);
      } else dropOwnLine(partIndex);
      // Its edge lines, where the look draws them, step back behind the line, or come forward again.
      const edges = edgeLines[partIndex];
      const ink = edgeInkOf(partIndex);
      if (edges && ink) edges.material = ink;
      onRecolour(); // a line casts no shadow
    },

    ownLines() {
      const out: number[] = [];
      for (const partIndex of withOwnLine) if (ownLineObjects[partIndex]?.visible) out.push(partIndex);
      return out.sort((a, b) => a - b);
    },

    setOpacity(partIndex, value) {
      if (!slots[partIndex]) return;
      const next = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
      const before = opacity[partIndex] ?? 1;
      if (next === before) return;
      opacity[partIndex] = next;
      restyle(partIndex);
      // Only the step between solid and faded changes the shadow; the fade in between does not.
      const wasFaded = before < 1;
      const isFaded = next < 1;
      if (wasFaded !== isFaded) onReshape();
      else onRecolour();
    },

    setFadeWindow(window: FadeWindow | null) {
      if (!window) {
        fadeWindow.value.set(0, 0, NO_WINDOW, NO_WINDOW);
        fadeEdge.value.set(0.5, 0);
      } else {
        fadeWindow.value.set(window.x, window.y, Math.max(1, window.halfWidth), Math.max(1, window.halfHeight));
        fadeEdge.value.set(Math.max(0.01, window.soft), Math.min(1, Math.max(0, window.rest)));
      }
      // No frame is asked for: the caller sets the window while it is getting a frame ready.
    },

    opacityOf: (partIndex) => opacity[partIndex] ?? 1,

    boundsOf(partIndex, out) {
      const part = parts[partIndex];
      if (!part) return out.makeEmpty();
      if (replaced[partIndex]) {
        const geometry = geometryOf(part).geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        return geometry.boundingBox ? out.copy(geometry.boundingBox).applyMatrix4(drawnMatrix(partIndex, scratch)) : out.makeEmpty();
      }
      // parts.json holds the true bounds of the placed part; a slide moves them without changing them.
      out.min.fromArray(part.bbox[0]);
      out.max.fromArray(part.bbox[1]);
      const at = partIndex * 3;
      const x = offsets[at] ?? 0;
      const y = offsets[at + 1] ?? 0;
      const z = offsets[at + 2] ?? 0;
      out.min.x += x;
      out.max.x += x;
      out.min.y += y;
      out.max.y += y;
      out.min.z += z;
      out.max.z += z;
      return out;
    },

    extentAlong(partIndex, directions) {
      const part = parts[partIndex];
      if (!part) return directions.map(() => 0);
      const position = geometryOf(part).geometry.getAttribute('position');
      const e = drawnMatrix(partIndex, scratch).elements;
      const step = Math.max(1, Math.floor(position.count / MEASURE_POINTS));
      return directions.map((direction) => {
        // (M v) . d equals v . (M-transposed d), so the direction is turned once instead of every point.
        const lx = (e[0] ?? 0) * direction.x + (e[1] ?? 0) * direction.y + (e[2] ?? 0) * direction.z;
        const ly = (e[4] ?? 0) * direction.x + (e[5] ?? 0) * direction.y + (e[6] ?? 0) * direction.z;
        const lz = (e[8] ?? 0) * direction.x + (e[9] ?? 0) * direction.y + (e[10] ?? 0) * direction.z;
        let low = Infinity;
        let high = -Infinity;
        for (let i = 0; i < position.count; i += step) {
          const along = position.getX(i) * lx + position.getY(i) * ly + position.getZ(i) * lz;
          if (along < low) low = along;
          if (along > high) high = along;
        }
        return high >= low ? high - low : 0;
      });
    },

    samplePoints(partIndex, count) {
      const part = parts[partIndex];
      if (!part || count <= 0) return [];
      const position = geometryOf(part).geometry.getAttribute('position');
      drawnMatrix(partIndex, scratch);
      const step = Math.max(1, Math.floor(position.count / count));
      const points: Vector3[] = [];
      for (let i = 0; i < position.count && points.length < count; i += step) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(scratch));
      return points;
    },

    seatPoints(partIndex, count) {
      const part = parts[partIndex];
      const matrix = placed[partIndex];
      if (!part || !matrix || count <= 0) return [];
      const position = geometryOf(part).geometry.getAttribute('position');
      const step = Math.max(1, Math.floor(position.count / count));
      const points: Vector3[] = [];
      for (let i = 0; i < position.count && points.length < count; i += step) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
      return points;
    },

    castAt(partIndex: number, raycaster: Raycaster, hits: Intersection[], evenIfHidden = false) {
      const slot = slots[partIndex];
      if (!slot || (!visible[partIndex] && !evenIfHidden)) return;
      if (slot.kind === 'mesh') slot.mesh.raycast(raycaster, hits);
      else if (slot.standIn) slot.standIn.raycast(raycaster, hits);
      else {
        // An instanced mesh tests every one of its instances; this tests the one.
        oneInstance.geometry = slot.mesh.geometry;
        oneInstance.material = slot.mesh.material;
        oneInstance.matrixWorld.multiplyMatrices(slot.mesh.matrixWorld, drawnMatrix(partIndex, scratch));
        oneInstance.raycast(raycaster, hits);
      }
    },

    partAt(intersection) {
      const group = partsOfInstanced.get(intersection.object);
      const partIndex = group ? (intersection.instanceId === undefined ? undefined : group[intersection.instanceId]) : partOfMesh.get(intersection.object);
      if (partIndex === undefined || !visible[partIndex]) return null;
      return partIndex;
    },

    counts() {
      return { meshes: meshCount, instancedMeshes: partsOfInstanced.size };
    },

    dispose() {
      for (const slot of slots) slot?.own?.dispose();
      for (const partIndex of [...withOwnLine]) dropOwnLine(partIndex);
      for (const shape of ownShapes.values()) shape.dispose();
      ownShapes.clear();
      clearEdges();
      for (const shape of edgeShapes.values()) shape.dispose();
      edgeShapes.clear();
      veilMaterial.dispose();
      for (const mesh of partsOfInstanced.keys()) (mesh as InstancedMesh).dispose();
      root.clear();
      root.removeFromParent();
    },
  };
}
