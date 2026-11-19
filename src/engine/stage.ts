/**
 * The stage: renderer, backdrop, lights, ground shadow and the model root, drawn ON DEMAND.
 * Nothing renders until invalidate() is called, and each call schedules at most one frame, so an
 * idle page costs no GPU or CPU time, whatever the look or the quality tier.
 *
 * The stage also owns the quality tier (see quality.ts): it measures frame times while something
 * moves, steps the tier down or up, and applies a tier or a look without rebuilding anything the
 * person can see go away.
 */
import {
  Box3,
  CustomToneMapping,
  DirectionalLight,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderChunk,
  ShadowMaterial,
  Sphere,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { PartsFile } from '../schema/parts';
import { createBackdrop } from './backdrop';
import { blend, type LightSpec, type Look } from './looks/look';
import { reducedMotion } from './motion';
import { createGovernor, createMotionMeter, motionSample, msaaFor, pixelRatioFor, startTier, TIER_NAMES, TIERS, type MotionReading, type Tier } from './quality';
import { uprightRotation, viewAxes } from './space';

export class WebGLUnavailableError extends Error {
  constructor() {
    super('This browser could not start 3D graphics (WebGL).');
    this.name = 'WebGLUnavailableError';
  }
}

/** Called once per frame before drawing; returns true to ask for another frame (an animation still running). */
export type Ticker = (nowMs: number) => boolean;

export interface StageOptions {
  look: Look;
  /** A tier to stay on whatever is measured, or null to choose from measured frame times. */
  forcedTier: Tier | null;
  /** The tier this browser settled on last time, if it remembered one. */
  rememberedTier: string | null;
}

export interface QualityState {
  tier: Tier;
  /** True when the tier was forced in the address; false when it follows measured frame times. */
  forced: boolean;
  /**
   * True when the device was moved to this tier from the time between frames alone, because the
   * browser does not report graphics time. Such a tier is not kept for good (see quality.ts).
   */
  unsure: boolean;
  /** Device pixels drawn per CSS pixel. */
  pixelRatio: number;
  /** Edge-smoothing samples per pixel; 0 for none. */
  msaa: number;
  /** Size of the shadow map in use; 0 when the look or the tier has no real shadow. */
  shadowMap: number;
  /** True when the soft darkening where parts meet is being drawn. */
  occlusion: boolean;
  /** True when the picture goes through extra full-screen passes. */
  post: boolean;
  /** Name of the graphics device as the browser reports it. */
  gpu: string;
}

export interface PerfState {
  /** Draw calls and triangles of the most recent frame, every pass counted. */
  drawCalls: number;
  triangles: number;
  /** Frame times during the last stretch of motion; null before anything has moved. */
  motion: MotionReading | null;
  /** Time the graphics device spent on a recent frame, in milliseconds; null when the browser cannot measure it. */
  gpuMs: number | null;
  /** Frames drawn so far. */
  frames: number;
  /** Frames drawn while nothing was happening: no input, no animation. Must stay 0. */
  idleFrames: number;
  /** Milliseconds since the last frame was drawn. */
  sinceLastFrameMs: number;
  /** Textures and drawing buffers held in graphics memory right now (the shadow map and the extra passes' buffers among them). */
  textures: number;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** Holds the model, rotated upright and centred on the ground. */
  readonly modelRoot: Group;
  /** Schedules exactly one frame, however many times it is called before that frame. */
  invalidate(): void;
  /** Marks the shadow as stale; it is redrawn with the next frame. Orbiting or tinting alone never needs this. */
  invalidateShadows(): void;
  /** Draws a frame right now. */
  renderNow(): void;
  addTicker(ticker: Ticker): () => void;
  /** Calls the listener after every frame that was really drawn, for page elements that follow the picture. */
  onFrame(listener: () => void): () => void;
  /** Calls the listener after a drawn frame that nothing asked to follow with another: the picture has come to rest. */
  onSettle(listener: () => void): () => void;
  /** True while a frame has been asked for and not yet drawn (a listener of onSettle may itself have asked for one). */
  frameDue(): boolean;
  /** Puts a model on the stage, upright and lit from its front, and returns its bounds on screen axes. */
  setModel(content: Object3D, cadBounds: Box3, orientation: Pick<PartsFile, 'up' | 'front'>): Box3;
  /**
   * Tells the stage where the model is now (bounds on screen axes) after parts have moved: the
   * lights, the shadow area and the floor follow, so a part that has slid out still casts a shadow.
   * `grounded` is the box round the parts that stand on the floor right now; where there is no
   * real shadow, the dark patch that stands in for one goes under those.
   */
  setContentBounds(bounds: Box3, grounded?: Box3): void;
  /**
   * Tells the stage how far the model is blown apart (0 to 1). The shadow cast on the floor eases
   * off as parts lift away: the shadow of a lid half a metre up is a big dark shape that explains
   * nothing. A soft dark patch under what still stands on the floor takes its place.
   */
  setApart(amount: number): void;
  /** Height of the floor on screen axes: the lowest point of the model as it is now. */
  floorY(): number;
  clearModel(): void;
  /** Changes the background, the floor, the lights and the shadow to another look. Materials are the caller's. */
  setLook(look: Look): void;
  /**
   * Hides the model behind the colour of the floor: 1 is fully hidden, 0 fully shown. Used to let
   * a newly loaded model fade in without any part having to be see-through.
   */
  setVeil(amount: number): void;
  /** Says that the person or the page just did something: frames drawn soon after are not "idle". */
  wake(): void;
  /**
   * Says that the pointer moved. That only counts as the person doing something (see wake()) when
   * a button is held down (`held`: a drag) or a frame is already waiting to be drawn; a pointer
   * that merely passes over the page does not, so a frame wrongly drawn meanwhile still shows up
   * as drawn while idle.
   */
  pointerMoved(held: boolean): void;
  quality(): QualityState;
  /** Stays on one tier from now on, or (with null) goes back to choosing from measured frame times. */
  forceTier(tier: Tier | null): void;
  perf(): PerfState;
  /** Calls the listener after the tier changed. */
  onQuality(listener: (state: QualityState) => void): () => void;
  /** Canvas size in CSS pixels (while a picture holds the size, the picture's: see holdPictureSize). */
  size(): { width: number; height: number };
  /**
   * For a picture of the step (see pictures.ts): from now on the stage draws as if the canvas were
   * `width` x `height` CSS pixels at `ratio` drawing pixels each, whatever its real size, and
   * every frame drawn meanwhile says nothing about speed. Only the drawing buffer changes, not the
   * canvas's place on the page. With null the stage goes back to the canvas's own size and pixel
   * ratio, tells those that listen for a resize, and draws a frame at once. Do all of it in one
   * go, between two frames: nothing else may draw while a picture holds the size. False when it
   * cannot be done (the 3D context is lost, or the stage was taken down).
   */
  holdPictureSize(size: { width: number; height: number; ratio: number } | null): boolean;
  onResize(listener: () => void): () => void;
  onContext(listener: (lost: boolean) => void): () => void;
  frames(): number;
  /** How many times the shadow has been redrawn; it is the costly part of a frame. */
  shadowDraws(): number;
  /** Draw calls and triangles of the most recent frame. */
  lastFrame(): { drawCalls: number; triangles: number };
  dispose(): void;
}

/**
 * The tone curve: colours are left exactly as they are up to a knee, and only the brightest
 * highlights are eased towards white. (three.js's "neutral" curve also darkens every dark colour a
 * little, which crushes a dark look.) The same curve is used whether a frame is drawn straight to
 * the screen or through the extra passes, so a change of tier does not change the colours.
 * (toneCurve.ts holds the same curve for pictures drawn into a buffer of their own: keep the two alike.)
 */
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	float peak = max( color.r, max( color.g, color.b ) );
	const float knee = 0.8;
	if ( peak <= knee ) return color;
	float d = 1.0 - knee;
	float newPeak = 1.0 - d * d / ( peak + d - knee );
	color *= newPeak / peak;
	float g = 1.0 - 1.0 / ( 0.15 * ( peak - newPeak ) + 1.0 );
	return mix( color, vec3( newPeak ), g );
}`,
);

/** How long after the last input or animation a drawn frame counts as "drawn while idle". */
const IDLE_AFTER_MS = 1500;
/** The soft darkening is worked out at this share of the picture's size; it is blurry by nature. */
const OCCLUSION_SCALE = 0.75;
/** Fully blown apart, the shadow cast on the floor keeps this share of its strength... */
const SHADOW_WHEN_APART = 0.45;
/** ...and the soft patch under what stands on the floor comes in at this share of its own strength (it is the only shadow on the tier without a shadow map). */
const PATCH_WHEN_APART = 0.7;
/** A uniform fog this deep stands in for "see-through": see setVeil(). */
const VEIL_DEPTH = 1e7;

interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export function createStage(canvas: HTMLCanvasElement, options: StageOptions): Stage {
  let look = options.look;
  // Ask first, so an unsupported browser gets a clear message instead of a console error.
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw new WebGLUnavailableError();
  probe.getExtension('WEBGL_lose_context')?.loseContext(); // browsers cap live contexts; give this one back
  let renderer: WebGLRenderer;
  try {
    // No built-in edge smoothing: the low tier must not pay for it, and the other tiers smooth
    // edges in their own buffers.
    renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch {
    throw new WebGLUnavailableError();
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = CustomToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // The shadow only changes when a part moves, not when the camera does.
  renderer.shadowMap.autoUpdate = false;
  // A frame may be several passes; they are counted together.
  renderer.info.autoReset = false;

  const gl = renderer.getContext() as WebGL2RenderingContext;
  const gpuName = (() => {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name: unknown = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof name === 'string' ? name : 'unknown';
  })();

  const scene = new Scene();
  const fog = new Fog('#ffffff', 0, VEIL_DEPTH);
  scene.fog = fog;
  const camera = new PerspectiveCamera(32, 1, 1, 10000);
  camera.position.set(900, 620, 1300);
  camera.lookAt(0, 80, 0); // until a model arrives: the empty floor, seen from the usual side

  let environment: WebGLRenderTarget | null = null;
  const buildEnvironment = () => {
    environment?.dispose();
    const generator = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment = generator.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    generator.dispose();
  };
  buildEnvironment();

  const backdrop = createBackdrop(look);
  scene.add(backdrop.sky, backdrop.floor);

  // Every look has the same three lights (a look that does not use one sets it to nothing), so
  // changing look never changes how many lights the shaders are built for.
  const key = new DirectionalLight('#ffffff', 1);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0002;
  const rim = new DirectionalLight('#ffffff', 0);
  const fill = new HemisphereLight('#ffffff', '#ffffff', 0);
  scene.add(key, key.target, rim, rim.target, fill);

  // Invisible floor that shows only the shadow falling on it, so the model looks set down rather than floating.
  const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ color: '#000000', opacity: look.shadow, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.visible = false;
  scene.add(ground);

  const modelRoot = new Group();
  modelRoot.name = 'model';
  scene.add(modelRoot);

  let width = 0;
  let height = 0;
  let frames = 0;
  let shadowDraws = 0;
  let scheduled = 0;
  let disposed = false;
  let contextLost = false;
  let shadowsStale = true;
  let hasModel = false;
  const last = { drawCalls: 0, triangles: 0 };
  const tickers = new Set<Ticker>();
  const frameListeners = new Set<() => void>();
  const settleListeners = new Set<() => void>();
  const resizeListeners = new Set<() => void>();
  const contextListeners = new Set<(lost: boolean) => void>();
  const qualityListeners = new Set<(state: QualityState) => void>();

  // ---- Quality tier ----

  let forced = options.forcedTier !== null;
  let tier: Tier = options.forcedTier ?? startTier(gpuName, options.rememberedTier, reducedMotion());
  /** The device was moved to this tier without graphics time to go by. */
  let unsure = false;
  let pixelRatio = 1;
  let msaa = 0;
  const governor = createGovernor();
  const meter = createMotionMeter();

  // The extra passes exist only once a tier needs them, and give their buffers back when none does.
  let composer: EffectComposer | null = null;
  let occlusion: GTAOPass | null = null;
  const makeComposer = (): EffectComposer => {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 0 });
    const made = new EffectComposer(renderer, target);
    made.addPass(new RenderPass(scene, camera));
    const pass = new GTAOPass(scene, camera, 1, 1);
    // The darkening is blurry by nature, so it is worked out on fewer pixels than the picture has.
    const setSize = pass.setSize.bind(pass);
    pass.setSize = (w: number, h: number) => setSize(Math.max(1, Math.ceil(w * OCCLUSION_SCALE)), Math.max(1, Math.ceil(h * OCCLUSION_SCALE)));
    // Only solid parts darken what is next to them: not the backdrop, the floor words, a glow or a faded part.
    const internals = pass as unknown as { _overrideVisibility(): void; _restoreVisibility(): void };
    const hide = internals._overrideVisibility.bind(pass);
    const show = internals._restoreVisibility.bind(pass);
    const hidden: Object3D[] = [];
    internals._overrideVisibility = () => {
      hide();
      scene.traverse((object) => {
        if (object.visible && object.userData.noAO === true) {
          object.visible = false;
          hidden.push(object);
        }
      });
    };
    internals._restoreVisibility = () => {
      show();
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
    };
    made.addPass(pass);
    made.addPass(new OutputPass());
    occlusion = pass;
    return made;
  };
  const freeComposer = () => {
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose?.();
    composer.dispose(); // its two buffers and its own copy pass
    composer = null;
    occlusion = null;
  };

  const usesShadowMap = () => TIERS[tier].shadowMap > 0 && look.shadow > 0;
  const usesOcclusion = () => TIERS[tier].occlusion && look.occlusion > 0;
  const qualityState = (): QualityState => ({
    tier,
    forced,
    unsure: unsure && !forced,
    pixelRatio,
    msaa,
    shadowMap: usesShadowMap() ? TIERS[tier].shadowMap : 0,
    occlusion: usesOcclusion(),
    post: TIERS[tier].post,
    gpu: gpuName,
  });

  const freeShadowMap = () => {
    key.shadow.map?.dispose();
    key.shadow.map = null;
    key.shadow.mapPass?.dispose();
    key.shadow.mapPass = null;
  };

  let radiusNow = 600;
  /** How far the model is blown apart, 0 to 1. */
  let apart = 0;
  // How dark the cast shadow and the stand-in patch are: they follow the look, the tier and the blow-up.
  const applyShadowStrength = () => {
    // The shade parts throw on each other eases off as far as the look says. The floor is shaded
    // by the same shadow, so its own strength is worked out against that.
    const between = 1 - (1 - Math.min(1, Math.max(0.05, look.shadowApart ?? 1))) * apart;
    key.shadow.intensity = between;
    ground.material.opacity = Math.min(1, (look.shadow * (1 - (1 - SHADOW_WHEN_APART) * apart)) / between);
    const patch = hasModel && look.shadow > 0 ? Math.min(0.6, look.shadow * 1.6) : 0;
    // Without a shadow map, the patch is all that keeps the model from looking afloat.
    backdrop.setPatch(TIERS[tier].shadowMap === 0 ? patch : patch * PATCH_WHEN_APART * apart);
  };
  /** Sets everything that depends on the tier and the look together: shadow, patch, extra passes. */
  const applyQuality = () => {
    const spec = TIERS[tier];
    key.castShadow = usesShadowMap();
    // A tier or a look without a shadow gives the shadow map back: a 2048 map is 16 MB or more of
    // graphics memory, on exactly the devices that were found too weak for it.
    if (!key.castShadow) freeShadowMap();
    else if (key.shadow.mapSize.x !== spec.shadowMap) {
      key.shadow.mapSize.set(spec.shadowMap, spec.shadowMap);
      freeShadowMap(); // three.js makes it again, at the new size, with the next shadow
    }
    ground.visible = hasModel && key.castShadow;
    applyShadowStrength();
    if (spec.post) composer ??= makeComposer();
    else freeComposer();
    if (occlusion) {
      occlusion.enabled = usesOcclusion();
      occlusion.blendIntensity = look.occlusion;
      const reach = radiusNow * 0.06;
      occlusion.updateGtaoMaterial({ radius: reach, distanceExponent: 1.6, thickness: reach * 2.4, scale: 1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
      occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: reach * 4, normalPhi: 3, radius: 4, rings: 2, samples: 8 });
    }
    shadowsStale = true;
  };

  /** The size a picture holds the stage at (see holdPictureSize); null while it follows the canvas. */
  let picture: { width: number; height: number; ratio: number } | null = null;
  /** Sets the drawing buffers, the extra passes and the lens for this size. */
  const applyBuffers = () => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    if (composer) {
      for (const target of [composer.renderTarget1, composer.renderTarget2]) {
        if (target.samples === msaa) continue;
        target.samples = msaa;
        target.dispose(); // three.js makes it again, with the new setting, the next time it is drawn into
      }
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  /** Fits the drawing buffers to the canvas, the screen and the tier. Returns false when nothing changed. */
  const fitBuffers = (force: boolean): boolean => {
    // A picture is being drawn at a size of its own: the canvas waits until it is done.
    if (picture) return false;
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    const cssPixels = Math.max(1, nextWidth * nextHeight);
    const ratio = pixelRatioFor(tier, window.devicePixelRatio || 1, cssPixels);
    const samples = msaaFor(tier, ratio, cssPixels);
    if (!force && nextWidth === width && nextHeight === height && ratio === pixelRatio && samples === msaa) return false;
    width = nextWidth;
    height = nextHeight;
    pixelRatio = ratio;
    msaa = samples;
    if (width === 0 || height === 0) return false;
    applyBuffers();
    return true;
  };

  // ---- Graphics time, when the browser can measure it (Chrome and Edge on most computers) ----

  let timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  const pendingQueries: WebGLQuery[] = [];
  let gpuMs: number | null = null;
  /** How many of the results still on their way belong to frames drawn before the tier or the look changed. */
  let staleResults = 0;
  const pollTimer = () => {
    if (!timer) return;
    while (pendingQueries.length > 0) {
      const query = pendingQueries[0];
      if (!query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      pendingQueries.shift();
      if (staleResults > 0) staleResults -= 1;
      // A "disjoint" result was interrupted (another program took the graphics device) and means nothing.
      else if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpuMs = Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6;
      gl.deleteQuery(query);
    }
  };
  /** Forgets the graphics time measured so far: it was for another tier or another look. */
  const forgetTimings = () => {
    gpuMs = null;
    staleResults = pendingQueries.length;
    governor.reset();
  };

  // ---- Frames ----

  let lastWake = performance.now();
  let lastFrameAt = 0;
  /** When the last frame had been drawn (lastFrameAt is when it began). */
  let lastFrameDoneAt = 0;
  let lastFrameChained = false;
  /** When the frame that is waiting to be drawn was asked for; 0 when none is waiting. */
  let askedAt = 0;
  /** The next frame is drawn out of turn (a new tier, a new window size) and says nothing about speed. */
  let outOfTurn = false;
  let idleFrames = 0;

  const draw = () => {
    if (disposed || contextLost || width === 0 || height === 0) return;
    if (shadowsStale) {
      if (key.castShadow) {
        renderer.shadowMap.needsUpdate = true;
        shadowDraws += 1;
      }
      shadowsStale = false;
    }
    renderer.info.reset();
    const query = timer && pendingQueries.length < 4 ? gl.createQuery() : null;
    if (query && timer) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    if (composer) composer.render();
    else renderer.render(scene, camera);
    if (query && timer) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      pendingQueries.push(query);
    }
    frames += 1;
    last.drawCalls = renderer.info.render.calls;
    last.triangles = renderer.info.render.triangles;
    for (const listener of frameListeners) listener();
  };

  const notifyQuality = () => {
    const state = qualityState();
    for (const listener of qualityListeners) listener(state);
  };

  /** Moves to another tier. The picture is redrawn in the same breath, so nothing blinks. */
  const setTier = (next: Tier) => {
    if (next === tier) return;
    tier = next;
    applyQuality();
    if (hasModel) lightBounds(lastBounds); // the shadow's settings follow the size of its map
    fitBuffers(true);
    forgetTimings();
    meter.end();
    outOfTurn = true; // the frame drawn below is not part of the motion being measured
    lastWake = performance.now();
    notifyQuality(); // the materials may change with the tier (the lacquer on boards)
    // The canvas is the same size in CSS pixels, so nothing that listens for a resize is told: the
    // camera would frame its subject again at once, and cut short a move that is under way.
    renderNow();
  };

  const frame = (now: number) => {
    scheduled = 0;
    if (disposed) return;
    pollTimer();
    // Frame times only mean something while the frames follow one another without a pause:
    //  - each frame asked for the next (an animation, a camera move): the gap between the two is
    //    how fast the device draws; or
    //  - the frame was asked for straight after the one before it by something else (the view is
    //    being dragged, the wheel turned, a key held down). With reduced motion nothing on the
    //    page animates, so that is all there is to judge a slow device by. The gap between such
    //    frames is the pace of the input, not of the device, so they are judged by how long they
    //    waited to be drawn (see motionSample() in quality.ts).
    // Frames started by separate key presses are as far apart as the presses, and say nothing.
    const sinceLast = now - lastFrameAt;
    const asked = askedAt > 0 ? askedAt : now;
    askedAt = 0;
    const counts = frames > 0 && !outOfTurn && document.visibilityState !== 'hidden';
    const sample = counts ? motionSample({ chained: lastFrameChained, gapMs: sinceLast, waitedMs: now - asked, askedAfterMs: asked - lastFrameDoneAt, gpuMs }) : null;
    outOfTurn = false;
    let verdict: 'down' | 'up' | null = null;
    if (sample) {
      meter.add(sinceLast);
      if (!forced && hasModel) verdict = governor.add(sample, tier);
    } else {
      meter.end();
    }
    if (now - lastWake > IDLE_AFTER_MS) idleFrames += 1;
    lastFrameAt = now;

    let more = false;
    for (const ticker of tickers) if (ticker(now)) more = true;
    lastFrameChained = more;
    if (more) lastWake = now;
    draw();
    lastFrameDoneAt = performance.now();
    if (more) invalidate();
    // A listener may change the picture (and so schedule a frame); that frame settles in its turn.
    else if (!scheduled) for (const listener of settleListeners) listener();

    if (verdict) {
      const at = TIER_NAMES.indexOf(tier) + (verdict === 'up' ? 1 : -1);
      const next = TIER_NAMES[at];
      if (next) {
        unsure = governor.lastVerdictUntimed();
        setTier(next);
      }
    }
  };

  function invalidate(): void {
    if (scheduled || disposed) return;
    askedAt = performance.now();
    scheduled = requestAnimationFrame(frame);
  }

  function renderNow(): void {
    if (scheduled) cancelAnimationFrame(scheduled);
    frame(performance.now());
  }

  const resize = () => {
    if (!fitBuffers(false)) return;
    outOfTurn = true; // new buffers are slow to make; that is not the device being slow at drawing
    lastWake = performance.now();
    for (const listener of resizeListeners) listener();
    // Resizing clears the canvas, so redraw before the browser paints rather than a frame later.
    renderNow();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener('resize', resize); // also catches a change of screen pixel ratio

  const onContextLost = (event: Event) => {
    event.preventDefault(); // tells the browser we want the context back
    contextLost = true;
    pendingQueries.length = 0; // a lost context takes its queries with it
    staleResults = 0;
    gpuMs = null;
    for (const listener of contextListeners) listener(true);
  };
  const onContextRestored = () => {
    contextLost = false;
    // Everything on the GPU is gone. three.js re-uploads geometry and textures by itself, but the
    // lighting environment and the shadow were rendered there and must be made again. The restore
    // also recompiles every shader, so the tier governor starts measuring afresh.
    buildEnvironment();
    timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
    shadowsStale = true;
    governor.reset();
    lastWake = performance.now();
    for (const listener of contextListeners) listener(false);
    invalidate();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const sphere = new Sphere();
  const centre = new Vector3();
  const direction = new Vector3();
  const lastBounds = new Box3();
  /** The parts standing on the floor, as last told; empty means "under the whole model". */
  const lastGrounded = new Box3();
  /** Height of the model as it was put on the stage (assembled). */
  let restHeight = 0;
  let keyAxes = viewAxes({ up: '+Y', front: '+Z' });
  let floor = 0;

  const aim = (light: DirectionalLight, spec: LightSpec, radius: number) => {
    direction.set(0, 0, 0).addScaledVector(keyAxes.up, spec.from.up).addScaledVector(keyAxes.front, spec.from.front).addScaledVector(keyAxes.right, spec.from.right).normalize();
    light.target.position.copy(sphere.center);
    light.position.copy(sphere.center).addScaledVector(direction, radius * 3);
  };

  // Aims the lights at whatever `bounds` holds and sizes the shadow area and the floor to it.
  const lightBounds = (bounds: Box3) => {
    lastBounds.copy(bounds);
    bounds.getBoundingSphere(sphere);
    const radius = Math.max(sphere.radius, 1);
    radiusNow = radius;
    aim(key, look.lights.key, radius);
    if (look.lights.rim) aim(rim, look.lights.rim, radius);
    const reach = radius * 1.7; // wide enough for the shadow cast beside the model
    const shadowCamera = key.shadow.camera;
    shadowCamera.left = shadowCamera.bottom = -reach;
    shadowCamera.right = shadowCamera.top = reach;
    shadowCamera.near = radius;
    shadowCamera.far = radius * 5.5;
    shadowCamera.updateProjectionMatrix();
    // Scales with the shadow map's texel size so surfaces neither self-shadow nor lose contact.
    key.shadow.normalBias = ((reach * 2) / Math.max(1, key.shadow.mapSize.x)) * 1.5;
    floor = bounds.min.y;
    ground.position.set(sphere.center.x, floor, sphere.center.z);
    ground.scale.setScalar(radius * 10);
    backdrop.place(bounds, radius, lastGrounded, restHeight > 0 ? restHeight : undefined);
    shadowsStale = true;
    invalidate();
  };

  const applyLook = () => {
    renderer.toneMappingExposure = look.exposure;
    scene.environmentIntensity = look.environment;
    key.color.set(look.lights.key.colour);
    key.intensity = look.lights.key.intensity;
    rim.color.set(look.lights.rim?.colour ?? '#ffffff');
    rim.intensity = look.lights.rim?.intensity ?? 0;
    fill.color.set(look.lights.fill?.sky ?? '#ffffff');
    fill.groundColor.set(look.lights.fill?.ground ?? '#ffffff');
    fill.intensity = look.lights.fill?.intensity ?? 0;
    // The veil that hides a model while it fades in is the colour of the floor it stands on.
    fog.color.set(blend(look.background.floor, look.background.bottom, look.background.pool));
    backdrop.setLook(look);
    applyQuality();
  };
  applyLook();
  fitBuffers(true);
  renderNow(); // the backdrop and the floor are on screen at once, before any model has loaded

  return {
    canvas,
    renderer,
    scene,
    camera,
    modelRoot,
    invalidate,
    renderNow,

    invalidateShadows() {
      shadowsStale = true;
      invalidate();
    },

    addTicker(ticker) {
      tickers.add(ticker);
      return () => tickers.delete(ticker);
    },

    onFrame(listener) {
      frameListeners.add(listener);
      return () => frameListeners.delete(listener);
    },

    onSettle(listener) {
      settleListeners.add(listener);
      return () => settleListeners.delete(listener);
    },

    frameDue: () => scheduled !== 0,

    clearModel() {
      modelRoot.clear();
      hasModel = false;
      applyQuality();
      invalidate();
    },

    setModel(content, cadBounds, orientation) {
      modelRoot.clear();
      modelRoot.quaternion.copy(uprightRotation(orientation.up));
      modelRoot.position.set(0, 0, 0);
      modelRoot.updateMatrixWorld(true);
      // Stand the model on the ground with its middle over the origin.
      const bounds = new Box3();
      bounds.copy(cadBounds).applyMatrix4(modelRoot.matrixWorld);
      bounds.getCenter(centre);
      modelRoot.position.set(-centre.x, -bounds.min.y, -centre.z);
      modelRoot.add(content);
      modelRoot.updateMatrixWorld(true);
      bounds.copy(cadBounds).applyMatrix4(modelRoot.matrixWorld);
      keyAxes = viewAxes(orientation);
      hasModel = true;
      restHeight = bounds.max.y - bounds.min.y;
      lastGrounded.makeEmpty();
      lightBounds(bounds);
      applyQuality();
      governor.reset(); // the first frames of a new model compile its shaders
      return bounds;
    },

    setContentBounds(bounds, grounded) {
      if (bounds.isEmpty()) return;
      if (grounded) lastGrounded.copy(grounded);
      else lastGrounded.makeEmpty();
      lightBounds(bounds);
    },

    setApart(amount) {
      const next = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
      if (next === apart) return;
      apart = next;
      applyShadowStrength();
      invalidate();
    },

    floorY: () => floor,

    setLook(next) {
      look = next;
      applyLook();
      if (hasModel) lightBounds(lastBounds);
      forgetTimings(); // a new look compiles new shaders and costs differently; what was measured no longer holds
      lastWake = performance.now();
      invalidate();
    },

    setVeil(amount) {
      const hidden = Math.min(1, Math.max(0, amount));
      fog.near = -hidden * VEIL_DEPTH;
      fog.far = (1 - hidden) * VEIL_DEPTH + 1;
      // The darkening where parts meet would show through the veil, so it fades in with the model.
      if (occlusion) occlusion.blendIntensity = look.occlusion * (1 - hidden);
      invalidate();
    },

    wake() {
      lastWake = performance.now();
    },

    pointerMoved(held) {
      if (held || scheduled) lastWake = performance.now();
    },

    quality: qualityState,

    forceTier(next) {
      forced = next !== null;
      if (forced) unsure = false;
      governor.reset();
      lastWake = performance.now();
      if (next && next !== tier) setTier(next);
      else notifyQuality();
    },

    perf: () => ({
      drawCalls: last.drawCalls,
      triangles: last.triangles,
      motion: meter.last(),
      gpuMs,
      frames,
      idleFrames,
      sinceLastFrameMs: frames > 0 ? performance.now() - lastFrameAt : 0,
      textures: renderer.info.memory.textures,
    }),

    onQuality(listener) {
      qualityListeners.add(listener);
      return () => qualityListeners.delete(listener);
    },

    size: () => ({ width, height }),

    holdPictureSize(next) {
      if (disposed || contextLost) {
        // Nothing can be drawn; a size that was held is still let go of.
        if (next === null && picture) {
          picture = null;
          fitBuffers(true);
        }
        return false;
      }
      if (next) {
        if (!(next.width > 0 && next.height > 0 && next.ratio > 0)) return false;
        picture = { ...next };
        width = next.width;
        height = next.height;
        pixelRatio = next.ratio;
        msaa = msaaFor(tier, pixelRatio, width * height);
        applyBuffers();
        outOfTurn = true;
        lastWake = performance.now();
        return true;
      }
      if (!picture) return true;
      picture = null;
      fitBuffers(true);
      outOfTurn = true;
      lastWake = performance.now();
      for (const listener of resizeListeners) listener();
      renderNow();
      return true;
    },

    onResize(listener) {
      resizeListeners.add(listener);
      return () => resizeListeners.delete(listener);
    },
    onContext(listener) {
      contextListeners.add(listener);
      return () => contextListeners.delete(listener);
    },
    frames: () => frames,
    shadowDraws: () => shadowDraws,
    lastFrame: () => ({ ...last }),

    dispose() {
      disposed = true;
      if (scheduled) cancelAnimationFrame(scheduled);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      tickers.clear();
      frameListeners.clear();
      settleListeners.clear();
      qualityListeners.clear();
      modelRoot.clear();
      ground.geometry.dispose();
      ground.material.dispose();
      backdrop.dispose();
      freeComposer();
      environment?.dispose();
      key.shadow.dispose();
      renderer.dispose();
    },
  };
}
