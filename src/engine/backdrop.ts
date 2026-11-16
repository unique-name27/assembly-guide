/**
 * What is behind and under the model: a soft gradient across the whole picture (the "sky"), and a
 * round floor that is brightest under the model and fades out into the gradient, so there is no
 * visible horizon line. The floor can carry a drawn grid (the Blueprint look) and, on the low
 * quality tier, a soft dark patch under the model that stands in for a real shadow. Two draw calls
 * in all. Both go through the same tone curve as the parts, so they look the same on every tier.
 */
import { CircleGeometry, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, type Box3 } from 'three';
import type { Look } from './looks/look';

export interface Backdrop {
  /** The gradient behind everything; add it to the scene. */
  readonly sky: Mesh<PlaneGeometry, ShaderMaterial>;
  /** The floor; add it to the scene. */
  readonly floor: Mesh<CircleGeometry, ShaderMaterial>;
  setLook(look: Look): void;
  /**
   * Puts the floor under the model: `bounds` is the model on screen axes, `radius` the size of the
   * sphere that holds it. `grounded` is the box round the parts that stand on the floor (the dark
   * patch goes under those, not under parts lifted into the air) and `restHeight` the height of
   * the model when it is assembled (the patch's soft edge is sized to that, so it stays a shadow
   * at the foot of the machine however tall the blow-up is).
   */
  place(bounds: Box3, radius: number, grounded?: Box3, restHeight?: number): void;
  /** How dark the soft patch under the model is, 0 (none) to 1. */
  setPatch(strength: number): void;
  dispose(): void;
}

/** The floor reaches this many model radii out from the middle before it has faded away. */
const FLOOR_REACH = 14;
/** A floor this size is shown before any model is loaded, in millimetres. */
const EMPTY_RADIUS = 600;
/** The soft edge of the dark patch under the model is this share of the assembled model's height wide. */
const PATCH_SOFT = 0.4;

const SKY_VERTEX = /* glsl */ `
varying float vHeight;
void main() {
  vHeight = position.y * 0.5 + 0.5;
  gl_Position = vec4( position.xy, 0.999, 1.0 );
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uBottom;
varying float vHeight;
void main() {
  gl_FragColor = vec4( mix( uBottom, uTop, smoothstep( 0.0, 1.0, vHeight ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FLOOR_VERTEX = /* glsl */ `
varying vec2 vDisc;
varying vec2 vPlane;
void main() {
  vDisc = position.xy;
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vPlane = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FLOOR_FRAGMENT = /* glsl */ `
uniform vec3 uFloor;
uniform float uPool;
uniform vec3 uGrid;
uniform float uGridStrength;
uniform float uCell;
uniform vec3 uPatchColour;
uniform float uPatch;
uniform vec2 uPatchCentre;
uniform vec2 uPatchHalf;
uniform float uPatchSoft;
varying vec2 vDisc;
varying vec2 vPlane;

// 1 on a grid line, 0 between lines; the lines keep the same width on screen and fade out where
// the squares become too small to tell apart.
float gridLine( vec2 point, float cell ) {
  vec2 q = point / cell;
  vec2 span = max( fwidth( q ), vec2( 1e-6 ) );
  vec2 away = abs( fract( q - 0.5 ) - 0.5 ) / span;
  float ink = 1.0 - min( min( away.x, away.y ), 1.0 );
  return ink * ( 1.0 - smoothstep( 0.12, 0.35, max( span.x, span.y ) ) );
}

void main() {
  float r = length( vDisc );
  float fade = 1.0 - smoothstep( 0.0, 1.0, r );
  float alpha = fade * fade * uPool;
  vec3 colour = uFloor;

  if ( uGridStrength > 0.0 ) {
    float fine = gridLine( vPlane, uCell ) * 0.45;
    float bold = gridLine( vPlane, uCell * 5.0 );
    float grid = max( fine, bold ) * uGridStrength * ( 1.0 - smoothstep( 0.12, 0.7, r ) );
    colour = mix( colour, uGrid, grid );
    alpha = max( alpha, grid );
  }

  if ( uPatch > 0.0 ) {
    // Distance outside a rounded box the size of the model's footprint.
    vec2 q = abs( vPlane - uPatchCentre ) - uPatchHalf;
    float outside = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 );
    float shade = uPatch * ( 1.0 - smoothstep( -0.35 * uPatchSoft, uPatchSoft, outside ) );
    colour = mix( colour, uPatchColour, shade );
    alpha = max( alpha, shade );
  }

  gl_FragColor = vec4( colour, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createBackdrop(look: Look): Backdrop {
  const skyUniforms = { uTop: { value: new Color() }, uBottom: { value: new Color() } };
  const skyMaterial = new ShaderMaterial({ uniforms: skyUniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, depthTest: false, depthWrite: false, fog: false });
  const sky = new Mesh(new PlaneGeometry(2, 2), skyMaterial);
  sky.name = 'sky';
  sky.renderOrder = -10; // first, so everything else is drawn over it
  sky.frustumCulled = false;
  sky.userData.noAO = true;
  sky.raycast = () => {};

  const uniforms = {
    uFloor: { value: new Color() },
    uPool: { value: 1 },
    uGrid: { value: new Color() },
    uGridStrength: { value: 0 },
    uCell: { value: 25 },
    uPatchColour: { value: new Color('#000000') },
    uPatch: { value: 0 },
    uPatchCentre: { value: new Vector2() },
    uPatchHalf: { value: new Vector2(1, 1) },
    uPatchSoft: { value: 1 },
  };
  const material = new ShaderMaterial({ uniforms, vertexShader: FLOOR_VERTEX, fragmentShader: FLOOR_FRAGMENT, transparent: true, depthWrite: false, fog: false });
  const floor = new Mesh(new CircleGeometry(1, 96), material);
  floor.name = 'floor';
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -3; // under the FRONT and REAR words and under the shadow
  floor.frustumCulled = false;
  floor.userData.noAO = true; // a picture of a floor, not a surface that darkens what stands on it
  floor.scale.setScalar(EMPTY_RADIUS * FLOOR_REACH);
  floor.raycast = () => {};

  const setLook = (next: Look) => {
    skyUniforms.uTop.value.set(next.background.top);
    skyUniforms.uBottom.value.set(next.background.bottom);
    uniforms.uFloor.value.set(next.background.floor);
    uniforms.uPool.value = next.background.pool;
    uniforms.uGridStrength.value = next.background.grid?.strength ?? 0;
    if (next.background.grid) {
      uniforms.uGrid.value.set(next.background.grid.colour);
      uniforms.uCell.value = next.background.grid.cell;
    }
    // The patch is the floor colour made darker, so it reads as shade on this floor rather than as a grey stain.
    uniforms.uPatchColour.value.set(next.background.floor).multiplyScalar(0.25);
  };
  setLook(look);

  return {
    sky,
    floor,
    setLook,

    place(bounds, radius, grounded, restHeight) {
      const centreX = (bounds.min.x + bounds.max.x) / 2;
      const centreZ = (bounds.min.z + bounds.max.z) / 2;
      // A hair under the lowest point of the model, so nothing standing on the floor flickers against it.
      floor.position.set(centreX, bounds.min.y - radius * 0.0005, centreZ);
      floor.scale.setScalar(radius * FLOOR_REACH);
      const under = grounded && !grounded.isEmpty() ? grounded : bounds;
      uniforms.uPatchCentre.value.set((under.min.x + under.max.x) / 2, (under.min.z + under.max.z) / 2);
      uniforms.uPatchHalf.value.set((under.max.x - under.min.x) / 2, (under.max.z - under.min.z) / 2);
      const height = bounds.max.y - bounds.min.y;
      uniforms.uPatchSoft.value = Math.max(1, Math.min(height, restHeight ?? height) * PATCH_SOFT);
    },

    setPatch(strength) {
      uniforms.uPatch.value = strength;
    },

    dispose() {
      sky.geometry.dispose();
      skyMaterial.dispose();
      floor.geometry.dispose();
      material.dispose();
      sky.removeFromParent();
      floor.removeFromParent();
    },
  };
}
