import { wardrobeFrustum } from './wardrobe-camera.ts';
import type { WardrobeViewport } from './wardrobe-camera.ts';
import {
  ACESFilmicToneMapping, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, FogExp2, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial,
  OrthographicCamera, PCFShadowMap, PointLight, Points, PointsMaterial, Ray, RingGeometry,
  Scene, Vector3, WebGLRenderer, MeshStandardMaterial, Light,
} from 'three';
import type { Object3D } from 'three';
import type { CharacterPreview, CharacterStyle } from '../state/character-style.ts';
import type { HeapBlock, Snapshot } from '../interp/types.ts';
import { KEY_CODE } from '../state/keys.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import {
  PREPARE_SECONDS, APPLY_SECONDS, RESULT_SECONDS, presentationPhase, traceDelta, canAnimateTransition,
} from '../state/manor-presentation.ts';
import type { PlaybackRate, PresentationPhase } from '../state/manor-presentation.ts';
import type { RoomPurpose } from '../state/manor-rooms.ts';
import type { ManorMapPosition } from './manor-minimap.tsx';
import { ManorTrap } from './manor-trap.ts';
import { ManorRoomStage } from './manor-room-stage.ts';
import type { ManorInspection } from './manor-stage-model.ts';
import { isObjectClick, takeoverPoint } from './manor-takeover.ts';
import { buildManor, plotPosition, updateBillboard } from './manor-architecture.ts';
import { ManorEffects } from './manor-effects.ts';
import { EXECUTION_MOTION, executionPose } from './manor-execution-motion.ts';
import type { ExecutionPose } from './manor-execution-motion.ts';
import {
  contains, CRYPT_DEPTH, cryptLanding, explorerAreaAt, floorHeight, graveyardRoute, manorLayout,
  roomDirection, roomEntrance, roomPoint, roomToWorld, walkable, walkableInArea, wingAt,
  workbenchStand, worldToRoom,
} from './manor-layout.ts';
import type { ExplorerArea, Layout, Point, Room } from './manor-layout.ts';
import { approachSpeed, GAITS, speedBeforeStop, steerFacing } from './manor-locomotion.ts';
import type { Gait } from './manor-locomotion.ts';
import { loadManorAssets, prop } from './manor-models.ts';
import { ManorActor } from './manor-actor.ts';
import { disposeModels } from './manor-resources.ts';
import type { ManorAssets, ManorLoadProgress } from './manor-models.ts';
import { MANOR_MOVE_KEYS } from './manor-keys.ts';

import { ROOM_DOOR, stationForLine, type RoomPlan } from './room-plan.ts';
import { planResidentMove, type MoveEffect } from './manor-room-flow.ts';
import { chainKey, roomChain, type ChainFrame, type RoomChain } from './manor-room-chain.ts';
import { RoomChainView } from './manor-room-chain-view.ts';
import {
  type BlockSpec, CODE_SNIPPETS, type CodeMutation, type SnippetId, type WrapSpec,
} from './code-patch.ts';
import { frameValues, valueLabel } from '../state/manor-execution.ts';

const KEYS = new Set<string>(MANOR_MOVE_KEYS);
const PLOTS_PER_PAGE = 12;
const NO_DOORS: readonly { readonly room: Room }[] = [];
const MOTION = '(prefers-reduced-motion: reduce)';
const MOON = new Color(0x201e35);
const DUSK = new Color(0x403346);
const ACTION_DURATION = APPLY_SECONDS;
const ARRIVAL_RADIUS = 0.045;
// How long the guide waits at a call or return door in flow mode.
const DOOR_PAUSE = 0.35;
const WALK_TO_RUN = 2.35;
// Flow mode: shares of one step's time for the walk, the preparation and the result hold, and
// the slowest walk, so a step takes about the same time however far the guide goes.
const FLOW_WALK_SHARE = 0.45;
const FLOW_PREPARE_SHARE = 0.08;
const FLOW_HOLD_SHARE = 0.3;
const FLOW_MIN_PACE = 1.6;
const STUDIO_BACKGROUND = new Color(0x201c2b);

interface Motor {
  speed: number;
  x: number;
  z: number;
}

type Target =
  | { kind: 'room'; label: string; name: string; line?: number; code?: string }
  | { kind: 'call'; label: string; fromRoom: string; targetRoom: string; line: number; returnPos: Point }
  | { kind: 'exit'; label: string; fromRoom: string; line: number }
  | { kind: 'door'; label: string; name: string }
  | { kind: 'resident'; label: string; name: string }
  | { kind: 'heap'; label: string; block: HeapBlock; status: string };

export interface ManorHud {
  phase: PresentationPhase;
  paused: boolean;
  shownStep: number;
  shownSnapshot?: Snapshot;
  shownExecution: ExecutionBeat | null;
  where: string;
  wing: number;
  room: string | undefined;
  viewedRoom?: string;
  destination: string;
  offer: string;
  overflow: string;
  // The call chain's rooms while debugging or in a flow; null shows the edit layout.
  roomLayout: Layout | null;
  page: number;
  pages: number;
  heaps: number;
  executionDestination: string;
  map: ManorMapPosition;
  // Where the explorer aims while editing: X deletes the statement at `line` (when `deletable`),
  // and new code goes after it. Null while following execution or outside a room.
  aim: ManorAimTarget | null;
}

export interface ManorAimTarget {
  readonly room: string;
  readonly line: number;
  readonly deletable: boolean;
}

export interface InspectedStation {
  readonly room: string;
  readonly line: number;
  readonly code: string;
}

interface Actions {
  hud: (state: ManorHud) => void;
  source: (fn: string, line?: number, file?: string) => void;
  inspect: (snapshot: Snapshot, selection: ManorInspection) => void;
  locate?: (fn: string, line?: number) => void;
  inspectCode?: (info: InspectedStation) => void;
  selectSnippet?: (snippetId: SnippetId) => void;
  mutate?: (op: CodeMutation) => void;
  undo?: () => void;
  redo?: () => void;
  explore: () => void;
  edit?: (room: string, name?: string, file?: string) => void;
  loading?: (progress: ManorLoadProgress) => void;
  fail: () => void;
  sound: (cue: NonNullable<(typeof EXECUTION_MOTION)[ExecutionBeat['kind']]['sound']> |
    'wood-step') => void;
}

interface SnapshotPresentation {
  active?: boolean;
  onDrawn?: () => void;
  execution?: ExecutionBeat | null;
  animate?: boolean;
  activeLine?: number | null;
  // Jump straight to the step (a step picked on the timeline) instead of walking there.
  instant?: boolean;
}

export class ManorWorld {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  // Debug or flow: corridors are hidden and the guide moves from room to room.
  private roomFlow = false;
  // Where the explorer may walk while corridors are hidden; null in edit mode.
  private explorerArea: ExplorerArea | null = null;
  private readonly lamps = Array.from({ length: 4 }, () => new PointLight(0xff9e48, 0, 5.6, 1.8));
  private readonly signal = new PointLight(0x76e4ca, 0, 3.8, 2);
  private readonly sky = new HemisphereLight(0xb4b5ff, 0x5b2e43, 2.1);
  private readonly moon = new DirectionalLight(0xa4b7ff, 2.15);
  private readonly effects = new ManorEffects(this.scene, this.lamps.length);
  private readonly trap = new ManorTrap(this.scene);
  private readonly roomStage: ManorRoomStage;
  private readonly waypoint = new Vector3();
  private readonly followPoint = new Vector3();
  private readonly viewTarget = new Vector3();
  private readonly cameraRay = new Ray();
  private readonly intersection = new Vector3();
  private readonly labelScreen = new Vector3();
  private readonly headScreen = new Vector3();
  private readonly feetScreen = new Vector3();
  private readonly keys = new Set<string>();
  private readonly unlocked = new Set<string>();
  private readonly open = new Set<string>();
  private readonly plots = new Group();
  private readonly relic = new Group();
  private readonly targetReticle = new Group();
  private readonly summonReticle = new Group();
  private readonly eventOrigin = new Vector3();
  private readonly plotMotion: { object: Group; release: boolean }[] = [];
  private readonly fog = new FogExp2(MOON, 0.039);
  private readonly dust: Points<BufferGeometry, PointsMaterial>;
  private readonly resize: ResizeObserver;
  private readonly abort = new AbortController();
  private readonly motion = matchMedia(MOTION);
  private readonly assets: ManorAssets;
  private readonly actions: Actions;
  private readonly player: ManorActor;
  // The actor that follows execution: the glowing guide (debug), or in flow mode a walker that
  // looks like the explorer, so START and STOP do not swap the character's look.
  private resident: ManorActor;
  private readonly ghostGuide: ManorActor;
  private readonly flowGuide: ManorActor;
  private readonly dressingStage = new Group();
  private readonly hiddenInStudio: Object3D[] = [];
  private readonly studioVisibility: boolean[] = [];
  private studioViewport: WardrobeViewport | null = null;
  private studio: {
    yaw: number; pitch: number; orbitZoom: number; preview: CharacterPreview;
    lighting: 'studio' | 'manor'; scale: 'close' | 'game';
  } | null = null;
  private readonly explorerMotor: Motor = { speed: 0, x: 0, z: 1 };
  private readonly residentMotor: Motor = { speed: 0, x: 0, z: 1 };
  // The edit layout, and the arrangement in use: the call chain while debugging or in a flow.
  private baseLayout = manorLayout([]);
  private layout = this.baseLayout;
  private baseVersion = 0;
  private chain: RoomChain | null = null;
  private chainSource = '';
  private chainFrames: readonly ChainFrame[] = [];
  private chainView: RoomChainView | undefined;
  private readonly placed = new Map<string, Room>();
  private building: ReturnType<typeof buildManor> | undefined;
  private residentRoute: Point[] = [];
  private walkRoute: Point[] = [];
  private plotTargets: { position: Point; block: HeapBlock; status: string; head: Group }[] = [];
  private ghosts: Group[] = [];
  private target: Target | undefined;
  private snapshot: Snapshot | undefined;
  private pendingSnapshot: Snapshot | undefined;
  private pendingExecution: ExecutionBeat | null = null;
  private shownExecution: ExecutionBeat | null = null;
  private replaySnapshot = false;
  private preparedAt: number | null = null;
  private paused = false;
  private playbackRate: PlaybackRate = 1;
  private manualClock = 0;
  private lastFrameTime = 0;
  private execution: ExecutionBeat | null = null;
  private executionAt: number | null = null;
  private pose: ExecutionPose | undefined;
  private host: HTMLElement;
  private roomNames: readonly string[] | undefined;
  private purposeKey = '';
  private planKey = '';
  private roomPlanKeys = new Map<string, string>();
  private active = false;
  private residentRoom: string | undefined;
  private residentLine: number | null = null;
  private activeLine: number | null = null;
  private portalStack: { room: string; line: number; pos: Point }[] = [];
  private follow = false;
  // Flow mode: calls and returns go through the call door instead of teleporting.
  private flowMode = false;
  // The rest of a door transit after the guide reaches the door, and when it got there.
  private doorArrival: readonly Point[] | null = null;
  private doorRoom: string | undefined;
  private doorAt: number | null = null;
  // Flow mode: seconds per step, and the guide's speed for the route it is on.
  private flowStep = 0.9;
  private pacedRoute: Point[] | null = null;
  private flowPace = FLOW_MIN_PACE;
  private zoom = 1;
  private orbitZoom = 1;
  private yaw = START_YAW;
  private desiredYaw = START_YAW;
  private pitch = START_PITCH;
  private desiredPitch = START_PITCH;
  private drag: { id: number; x: number; y: number; distance: number } | undefined;
  private width = 1;
  private height = 1;
  private clock = 0;
  private actUntil = 0;
  private destination = '';
  private walkingToCursor = false;
  private page = 0;
  private hudKey = '';
  private hudSnapshot: Snapshot | undefined;
  private locatedKey: string | null = null;
  private lastTargetAt = -1;
  private frameRendered: (() => void) | undefined;

  private constructor(host: HTMLElement, assets: ManorAssets, actions: Actions) {
    this.host = host;
    this.assets = assets;
    this.actions = actions;
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    host.prepend(this.renderer.domElement);
    this.scene.background = MOON.clone();
    this.scene.fog = this.fog;
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024);
    Object.assign(this.moon.shadow.camera, {
      left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 45,
    });
    this.moon.shadow.bias = -0.00035;
    this.moon.shadow.normalBias = 0.06;
    this.scene.add(this.sky, this.moon, this.moon.target, this.plots, this.signal, ...this.lamps);
    this.relic.add(prop(assets, 'chest', [0.62, 0.48]));
    this.relic.visible = false;
    this.scene.add(this.relic);
    // Red targeting ring under the station that X will remove.
    const tRing = new Mesh(
      new RingGeometry(0.42, 0.56, 28),
      new MeshBasicMaterial({ color: 0xfb7185, side: DoubleSide, transparent: true, opacity: 0.85 }),
    );
    tRing.rotation.x = -Math.PI / 2;
    tRing.position.y = 0.055;
    this.targetReticle.add(tRing);
    this.targetReticle.visible = false;
    this.scene.add(this.targetReticle);
    // Cyan summoning marker showing where 1-6 hotbar spells will place new code.
    const sRing = new Mesh(
      new RingGeometry(0.28, 0.4, 24),
      new MeshBasicMaterial({ color: 0x2dd4bf, side: DoubleSide, transparent: true, opacity: 0.85 }),
    );
    sRing.rotation.x = -Math.PI / 2;
    sRing.position.y = 0.055;
    const sBeam = new Mesh(
      new CylinderGeometry(0.06, 0.2, 0.9, 16, 1, true),
      new MeshBasicMaterial({ color: 0x2dd4bf, side: DoubleSide, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    sBeam.position.y = 0.5;
    this.summonReticle.add(sRing, sBeam);
    this.summonReticle.visible = false;
    this.scene.add(this.summonReticle);
    this.player = new ManorActor(assets, this.scene, false);
    this.ghostGuide = new ManorActor(assets, this.scene, true);
    this.flowGuide = new ManorActor(assets, this.scene, false);
    this.flowGuide.object.visible = false;
    this.resident = this.ghostGuide;
    const platform = new Mesh(new CylinderGeometry(1.03, 1.12, 0.06, 48),
      new MeshStandardMaterial({ color: 0x383243, roughness: 0.9 }));
    platform.position.y = -0.035;
    platform.receiveShadow = true;
    const rim = new Mesh(new RingGeometry(0.94, 0.96, 48),
      new MeshBasicMaterial({ color: 0xb89e74 }));
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.002;
    this.dressingStage.add(platform, rim);
    this.dressingStage.visible = false;
    this.scene.add(this.dressingStage);
    this.roomStage = new ManorRoomStage(this.scene, assets);
    this.resident.object.visible = false;
    const points = new Float32Array(96 * 3);
    for (let i = 0; i < points.length; i += 3) {
      points[i] = Math.sin(i * 13.9) * 11;
      points[i + 1] = 0.4 + (Math.cos(i * 8.1) + 1) * 2.6;
      points[i + 2] = Math.sin(i * 5.3) * 10;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    this.dust = new Points(geometry, new PointsMaterial({
      color: 0xf1bb83, size: 0.07, opacity: 0.48, transparent: true, depthWrite: false,
    }));
    this.scene.add(this.dust);
    const options = { signal: this.abort.signal };
    host.addEventListener('keydown', this.keyDown, options);
    host.addEventListener('pointerdown', this.startOrbit, options);
    host.addEventListener('pointermove', this.dragOrbit, options);
    host.addEventListener('pointerup', this.finishOrbit, options);
    host.addEventListener('pointercancel', () => { this.drag = undefined; }, options);
    host.addEventListener('lostpointercapture', () => { this.drag = undefined; }, options);
    host.addEventListener('wheel', this.wheelZoom, { ...options, passive: false });
    window.addEventListener('keyup', this.keyUp, options);
    window.addEventListener('blur', this.clearInput, options);
    host.addEventListener('blur', this.clearInput, options);
    this.renderer.domElement.addEventListener('webglcontextlost', actions.fail, options);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.renderer.setAnimationLoop(this.frame);
  }

  static async open(
    host: HTMLElement, actions: Actions, signal = new AbortController().signal,
  ): Promise<ManorWorld> {
    const assets = await loadManorAssets({ signal, onProgress: actions.loading });
    try {
      signal.throwIfAborted();
      const world = new ManorWorld(host, assets, actions);
      void assets.decorate();
      return world;
    } catch (error) {
      assets.dispose();
      throw error;
    }
  }

  setRooms(
    names: readonly string[],
    purposes: ReadonlyMap<string, RoomPurpose>,
    plans?: ReadonlyMap<string, RoomPlan>,
  ): void {
    const purposeKey = names.map(name => purposes.get(name) ?? 'study').join(',');
    const nextRoomKeys = new Map<string, string>();
    const planKey = plans
      ? names.map(name => {
          const p = plans.get(name);
          const k = p ? `${name}:${p.halfWidth}:${p.depth}:${p.stations.map(s => `${s.line}:${s.label}`).join('|')}` : name;
          nextRoomKeys.set(name, k);
          return k;
        }).join(';')
      : '';
    if (this.roomNames === names && purposeKey === this.purposeKey && planKey === this.planKey) return;
    this.roomNames = names;
    const sameRooms = this.baseLayout.rooms.length === names.length &&
      names.every(name => this.baseLayout.rooms.some(room => room.name === name));
    if (sameRooms && purposeKey === this.purposeKey && planKey === this.planKey) return;

    // Fast path: when rooms are unchanged and every edited room still fits inside its existing
    // shell, rebuild only the modified room interior(s) in-place instead of the entire manor.
    if (sameRooms && purposeKey === this.purposeKey && this.building && plans) {
      const fitsAll = this.baseLayout.rooms.every(room => {
        const nextPlan = plans.get(room.name);
        if (!nextPlan) return !room.plan;
        return Boolean(room.plan) && nextPlan.halfWidth <= room.half && nextPlan.depth <= room.depth;
      });
      if (fitsAll) {
        this.planKey = planKey;
        for (const room of this.baseLayout.rooms) {
          const prevKey = this.roomPlanKeys.get(room.name);
          const nextKey = nextRoomKeys.get(room.name);
          if (prevKey === nextKey) continue;
          const nextPlan = plans.get(room.name);
          if (!nextPlan) continue;
          room.plan = nextPlan;
          this.building.interiors.get(room.name)?.rebuild(nextPlan, room);
        }
        this.roomPlanKeys = nextRoomKeys;
        this.baseVersion++;
        this.syncLayout(false);
        const p = this.player.object.position;
        const cur = this.layout.rooms.find(r => contains(r.bounds, p.x, p.z));
        if (cur?.plan && !walkable(this.layout, this.open, p.x, p.z)) {
          const fallback = cur.plan.stations.at(-1)?.stand ?? ROOM_DOOR;
          const w = roomToWorld(this.layout, cur, fallback);
          p.set(w.x, floorHeight(this.layout, w.x, w.z), w.z);
        }
        this.updateFlowVisuals();
        return;
      }
    }

    this.purposeKey = purposeKey;
    this.planKey = planKey;
    this.roomPlanKeys = nextRoomKeys;
    this.trap.clear();
    this.baseLayout = manorLayout(names, this.baseLayout, plans);
    this.clearBuilding();
    this.building = buildManor(this.assets, this.baseLayout, purposes);
    this.scene.add(this.building.root);
    this.chainView = new RoomChainView(this.building.root, this.building.roomGroups,
      new Map(this.baseLayout.rooms.map(room => [room.name, room])));
    this.chain = null;
    this.baseVersion++;
    this.syncLayout(false);
    if (sameRooms) {
      // Keep the explorer inside the room if a deletion shrank the room bounds.
      const p = this.player.object.position;
      const cur = this.layout.rooms.find(r => Math.abs(p.x - r.x) < r.half + 2 &&
        p.z >= r.bounds.back - 4 && p.z <= r.bounds.front + 4);
      if (cur?.plan && !walkable(this.layout, this.open, p.x, p.z)) {
        const fallback = cur.plan.stations.at(-1)?.stand ?? ROOM_DOOR;
        const w = roomToWorld(this.layout, cur, fallback);
        p.set(w.x, floorHeight(this.layout, w.x, w.z), w.z);
      }
      return;
    }
    this.residentRoom = undefined;
    this.residentLine = null;
    this.portalStack = [];
    this.residentRoute = [];
    this.walkRoute = [];
    this.doorArrival = null;
    this.doorRoom = undefined;
    this.doorAt = null;
    this.unlocked.clear();
    this.open.clear();
    this.page = 0;
    this.resetView();
    this.drawPlots();
  }

  private clearBuilding(): void {
    if (!this.building) return;
    this.chainView?.dispose();
    this.chainView = undefined;
    for (const cutaway of this.building.cutaways) {
      for (const material of cutaway.materials) material.dispose();
    }
    for (const sign of this.building.signs) {
      sign.material.map?.dispose();
      sign.material.dispose();
    }
    this.building.root.removeFromParent();
  }

  // Uses the call chain of `chainFrames` while debugging or in a flow, else the edit layout, and
  // moves the room groups, their lamps and their fade bounds to match.
  private syncLayout(animate: boolean): void {
    const source = this.roomFlow ? `${this.baseVersion}|${chainKey(this.chainFrames)}` : '';
    const settled = this.roomFlow ? this.chain !== null : this.chain === null;
    if (source === this.chainSource && settled) return;
    this.chainSource = source;
    this.chain = this.roomFlow ? roomChain(this.baseLayout, this.chainFrames) : null;
    this.layout = this.chain?.layout ?? this.baseLayout;
    this.chainView?.apply(this.chain, animate && !this.motion.matches, this.clock);
    this.placed.clear();
    for (const room of this.layout.rooms) this.placed.set(room.name, room);
    // An explorer whose room left the chain goes to a room still on it.
    if (this.explorerArea?.kind === 'room' && !this.placed.has(this.explorerArea.room)) {
      this.confineExplorer(this.chainFrames.at(-1)?.fn);
    }
    if (!this.building) return;
    this.placeLamps();
    this.building.root.updateMatrixWorld(true);
    for (const cutaway of this.building.cutaways) cutaway.bounds.setFromObject(cutaway.part);
  }

  // Room lamps follow their rooms; called when rooms move and when an interior is first built.
  private placeLamps(): void {
    if (!this.building) return;
    for (const [point, lamp] of this.building.lampRooms) {
      const room = this.placed.get(lamp.room);
      if (!room) continue;
      const world = roomPoint(room, lamp);
      point.x = world.x;
      point.z = world.z;
    }
  }

  // While debugging or in a flow only lamps of rooms on the call chain light the scene.
  private lampShows(point: Vector3): boolean {
    if (!this.building || this.building.corridorLamps.has(point)) return false;
    const lamp = this.building.lampRooms.get(point);
    return lamp === undefined || (this.chainView?.showsRoom(lamp.room) ?? false);
  }

  // Keeps an actor at the same place of its room when the room moves to another arrangement.
  private carryActor(actor: ManorActor, from: Layout): void {
    const p = actor.object.position;
    const before = from.rooms.find(room => contains(room.bounds, p.x, p.z));
    const after = before && this.layout.rooms.find(room => room.name === before.name);
    if (!before || !after || before === after) return;
    const at = roomToWorld(this.layout, after, worldToRoom(from, before, p));
    p.set(at.x, floorHeight(this.layout, at.x, at.z), at.z);
  }

  setPresentation(
    follow: boolean, zoom: number, mode: 'day' | 'night', roomFlow: boolean,
    flow = false, flowStepSeconds = 0.9,
  ): void {
    const roomFlowChanged = roomFlow !== this.roomFlow;
    this.roomFlow = roomFlow;
    if (roomFlowChanged) {
      const before = this.layout;
      this.chainFrames = roomFlow && this.active ? this.snapshot?.frames ?? [] : [];
      this.syncLayout(false);
      this.carryActor(this.player, before);
      this.carryActor(this.resident, before);
      if (roomFlow) this.confineExplorer();
      else this.releaseExplorer();
    }
    if (this.follow && !follow) this.beginExploration();
    else this.follow = follow;
    this.flowStep = flowStepSeconds;
    if (flow !== this.flowMode) this.swapGuide(flow ? this.flowGuide : this.ghostGuide);
    this.flowMode = flow;
    if (zoom !== this.zoom) {
      this.zoom = zoom;
      this.fit();
    }
    if (this.scene.background instanceof Color) this.scene.background.copy(mode === 'day' ? DUSK : MOON);
    this.fog.color.copy(mode === 'day' ? DUSK : MOON);
  }

  isInTransit(): boolean {
    return this.residentRoute.length > 0 || this.doorArrival !== null;
  }

  setPaused(paused: boolean): void { this.paused = paused; }

  setPlaybackRate(rate: PlaybackRate): void { this.playbackRate = rate; }

  setCharacterStyle(style: CharacterStyle): void {
    this.player.setStyle(style);
    this.ghostGuide.setStyle(style);
    // The flow guide looks like the explorer, so it wears the same outfit.
    this.flowGuide.setStyle(style);
  }

  setWardrobe(open: boolean): void {
    if (open === (this.studio !== null)) return;
    this.clearInput();
    this.cancelWalk();
    if (open) {
      this.studio = {
        yaw: this.desiredYaw, pitch: this.desiredPitch,
        orbitZoom: this.orbitZoom, preview: 'idle', lighting: 'studio', scale: 'close',
      };
      this.paused = true;
      this.desiredYaw = this.player.object.rotation.y + 0.35;
      this.desiredPitch = 0.17;
      this.orbitZoom = 1;
      this.player.resetPresentation();
      this.resident.clearEffects();
    } else if (this.studio) {
      this.desiredYaw = this.studio.yaw;
      this.desiredPitch = this.studio.pitch;
      this.orbitZoom = this.studio.orbitZoom;
      this.studio = null;
      this.paused = true;
      this.player.resetPresentation();
    }
    this.fit();
  }

  setWardrobeViewport(viewport: WardrobeViewport | null): void {
    this.studioViewport = viewport;
    this.fit();
  }

  zoomCharacter(delta: number): void {
    if (!this.studio) return;
    this.orbitZoom = MathUtils.clamp(this.orbitZoom + delta, 0.62, 1.75);
    this.fit();
  }

  setWardrobeLighting(mode: 'studio' | 'manor'): void {
    if (this.studio) this.studio.lighting = mode;
  }

  setWardrobeScale(mode: 'close' | 'game'): void {
    if (!this.studio) return;
    this.studio.scale = mode;
    this.orbitZoom = 1;
    this.fit();
  }

  previewCharacter(preview: CharacterPreview): void {
    if (!this.studio) return;
    this.studio.preview = preview;
    const gesture = preview === 'interact' || preview === 'inscribe' || preview === 'flinch';
    this.player.play(preview, gesture ? 0.9 : undefined);
  }

  // Hand control over where the camera already is, rather than returning to an old room.
  // Ties the explorer to the room (or garden) it stands in while corridors are hidden. Outside
  // any of them, it moves to the entrance of `fallback`, the guide's room or the first room.
  private confineExplorer(fallback?: string): void {
    if (!this.roomFlow) {
      this.explorerArea = null;
      return;
    }
    const p = this.player.object.position;
    const area = explorerAreaAt(this.layout, p);
    if (area) {
      this.explorerArea = area;
      return;
    }
    const room = this.layout.rooms.find(r => r.name === fallback) ??
      this.layout.rooms.find(r => r.name === this.residentRoom) ?? this.layout.rooms[0];
    if (!room) {
      this.explorerArea = null;
      return;
    }
    const to = roomEntrance(this.layout, room);
    p.set(to.x, floorHeight(this.layout, to.x, to.z), to.z);
    this.explorerMotor.speed = 0;
    this.explorerArea = { kind: 'room', room: room.name };
  }

  // Back to the corridor rules; an explorer that cannot stand there goes to its room entrance.
  private releaseExplorer(): void {
    this.explorerArea = null;
    const p = this.player.object.position;
    if (walkable(this.layout, this.open, p.x, p.z)) return;
    const room = this.layout.rooms.find(r => contains(r.bounds, p.x, p.z)) ?? this.layout.rooms[0];
    if (!room) return;
    const to = roomEntrance(this.layout, room);
    p.set(to.x, floorHeight(this.layout, to.x, to.z), to.z);
    this.explorerMotor.speed = 0;
    this.unlocked.add(room.name);
  }

  private beginExploration(): boolean {
    if (this.follow && this.resident.object.visible) {
      const position = takeoverPoint(
        this.layout, this.open, this.resident.object.position, this.trap.location,
      );
      if (!position) return false;
      this.player.object.position.set(
        position.x, floorHeight(this.layout, position.x, position.z), position.z,
      );
      this.player.object.rotation.y = this.resident.object.rotation.y;
      this.explorerMotor.speed = 0;
      // Without corridors the explorer starts in the guide's room, not in its doorway.
      const area = explorerAreaAt(this.layout, position);
      if (this.roomFlow && (area?.kind !== 'room' || area.room !== this.residentRoom)) {
        const guide = this.resident.object.position;
        const y = floorHeight(this.layout, guide.x, guide.z);
        this.player.object.position.set(guide.x, y, guide.z);
      }
      this.confineExplorer(this.residentRoom);
    }
    this.follow = false;
    if (this.active) this.paused = true;
    this.cancelWalk();
    this.actions.explore();
    return true;
  }

  private editRoom(room: string, name?: string, file?: string): void {
    if (this.active) this.paused = true;
    this.clearInput();
    this.cancelWalk();
    if (this.actions.edit) this.actions.edit(room, name, file);
    else this.actions.source(room, undefined, file);
  }

  private phase(): PresentationPhase {
    if (this.isInTransit()) return 'travel';
    return presentationPhase(false, this.preparedAt === null ? null : this.clock - this.preparedAt);
  }

  isPresenting(): boolean {
    if (this.paused || this.trap.busy || this.pendingSnapshot !== undefined || this.isInTransit()) return true;
    if (!this.flowMode) return this.phase() !== 'ready';
    const hold = this.execution?.kind === 'line' ? 0.18 : ACTION_DURATION + RESULT_SECONDS;
    return this.executionAt !== null &&
      this.clock - this.executionAt < Math.min(hold, this.flowStep * FLOW_HOLD_SHARE);
  }

  private applyPending(): void {
    if (!this.pendingSnapshot) return;
    this.snapshot = this.pendingSnapshot;
    this.shownExecution = this.pendingExecution;
    this.pendingSnapshot = undefined;
    this.pendingExecution = null;
    this.drawPlots();
    this.roomStage.show(this.snapshot, this.layout, this.shownExecution, this.active);
    this.lastTargetAt = -1;
    this.updateFlowVisuals();
  }

  private updateFlowVisuals(): void {
    if (!this.building) return;
    const snapshot = this.snapshot;
    const frame = this.active ? snapshot?.frames.at(-1) : undefined;
    const room = frame ? this.layout.rooms.find(r => r.name === frame.fn) : undefined;
    const line = this.activeLine ?? this.shownExecution?.line ?? snapshot?.line ?? frame?.line ?? null;
    const station = room?.plan && line !== null ? stationForLine(room.plan, line) : undefined;

    for (const bv of this.building.branchVisuals) {
      const match = this.active && room?.name === bv.room && station?.branchHeader === bv.headerLine;
      const thenIntensity = match ? (station.branchArm === 'then' ? 1.4 : 0.06) : 0.3;
      const elseIntensity = match ? (station.branchArm === 'else' ? 1.4 : 0.06) : 0.25;
      for (const mat of bv.thenMats) mat.emissiveIntensity = thenIntensity;
      for (const mat of bv.elseMats) mat.emissiveIntensity = elseIntensity;
    }

    const values = frame ? frameValues(frame) : undefined;
    for (const badge of this.building.varBadges) {
      const tag = `${badge.kind === 'decl' ? 'VAR' : badge.kind === 'alloc' ? 'MALLOC' : 'SET'} L${badge.line}`;
      const accent = badge.kind === 'decl' ? '#38bdf8' : badge.kind === 'alloc' ? '#2dd4bf' : '#94a3b8';
      if (this.active && room?.name === badge.room && values && Object.hasOwn(values, badge.varName)) {
        const val = valueLabel(values[badge.varName]);
        const isCurrent = line === badge.line;
        updateBillboard(badge.sprite, tag, `${badge.varName} = ${val}`, isCurrent ? '#ffe3a5' : accent, isCurrent);
      } else {
        updateBillboard(badge.sprite, tag, badge.baseLabel, accent, false);
      }
    }

    const callerFrame = this.active && snapshot && snapshot.frames.length >= 2
      ? snapshot.frames[snapshot.frames.length - 2]
      : undefined;
    const portalTop = this.portalStack.at(-1);
    for (const rb of this.building.returnBadges) {
      let exitTag = rb.staticCaller ? `RETURN → ${rb.staticCaller}()` : `RETURN L${rb.line}`;
      let title = rb.baseLabel;
      let highlight = false;
      if (this.active && room?.name === rb.room) {
        exitTag = callerFrame ? `RETURN → ${callerFrame.fn}()` : `RETURN L${rb.line}`;
        highlight = line === rb.line;
        const expr = rb.baseLabel.replace(/^return\b/, '').trim();
        if (expr && values && Object.hasOwn(values, expr)) {
          title = `${rb.baseLabel} (${valueLabel(values[expr])})`;
        } else if (snapshot?.returnValue !== null && snapshot?.returnValue !== undefined && !callerFrame) {
          title = `return ${snapshot.returnValue}`;
        }
      } else if (!this.active && portalTop) {
        exitTag = `RETURN → ${portalTop.room}()`;
        highlight = true;
      }
      updateBillboard(rb.sprite, exitTag, title, '#f472b6', highlight);
    }
  }

  private resolveCallRoom(callee: string) {
    return this.layout.rooms.find(r => r.name === callee || r.name.endsWith(':' + callee));
  }

  private findStaticCaller(roomName: string): { room: Room; line: number; pos: Point } | undefined {
    for (const caller of this.layout.rooms) {
      for (const st of caller.plan?.stations ?? []) {
        if ((st.kind !== 'call' && st.kind !== 'return') || !st.callTarget) continue;
        if (st.callTarget === roomName || roomName.endsWith(':' + st.callTarget)) {
          return { room: caller, line: st.line, pos: roomToWorld(this.layout, caller, st.stand) };
        }
      }
    }
    return undefined;
  }

  // Flashes at both ends unless motion is reduced; the move itself is always immediate.
  private teleportActor(actor: ManorActor, motor: Motor, dest: Point, openRoom?: string): void {
    const pos = actor.object.position;
    if (!this.motion.matches) this.effects.flash(pos.clone(), this.clock);
    if (openRoom) this.unlocked.add(openRoom);
    const y = floorHeight(this.layout, dest.x, dest.z);
    pos.set(dest.x, y, dest.z);
    motor.speed = 0;
    if (!this.motion.matches) this.effects.flash(pos.clone(), this.clock);
    if (actor === this.player) this.confineExplorer(openRoom);
  }

  // Puts the guide at `to`. A door effect also plays the door sound (kept with reduced motion).
  private moveResident(to: Point, effect: MoveEffect, room: string | undefined): void {
    if (effect === 'none') {
      this.resident.object.position.set(to.x, floorHeight(this.layout, to.x, to.z), to.z);
      this.residentMotor.speed = 0;
      return;
    }
    this.teleportActor(this.resident, this.residentMotor, to, room);
    if (effect === 'door') this.actions.sound('door-open');
  }

  showSnapshot(snapshot: Snapshot, {
    active = true, onDrawn, execution = null, animate = true, activeLine = null, instant = false,
  }: SnapshotPresentation = {}): void {
    const last = this.snapshot;
    const transition = canAnimateTransition(last, snapshot, execution, animate && active && !instant);
    if (!transition) {
      this.resident.resetPresentation();
      this.trap.clear();
    }
    this.pendingSnapshot = snapshot;
    this.pendingExecution = execution;
    this.replaySnapshot = transition;
    this.paused = false;
    this.active = active;
    this.activeLine = activeLine;
    // The guide's room in the arrangement it stands in now, before the chain grows or shrinks.
    const fromRoom = this.layout.rooms.find(item => item.name === this.residentRoom);
    if (this.roomFlow) {
      this.chainFrames = active ? snapshot.frames : [];
      this.syncLayout(transition);
    }
    const top = snapshot.frames.at(-1)?.fn ?? execution?.room ??
      last?.frames.at(-1)?.fn ?? this.layout.rooms[0]?.name;
    const room = active ? this.layout.rooms.find(item => item.name === top) : undefined;
    const position = this.resident.object.position;
    if (!active) this.trap.clear();
    else if (!snapshot.error) this.trap.show(null, undefined, position, this.clock);
    this.resident.object.visible = room !== undefined;
    const line = activeLine ?? execution?.line ?? snapshot.line ?? snapshot.frames.at(-1)?.line ?? null;
    const move = room ? planResidentMove({
      layout: this.layout, roomFlow: this.roomFlow,
      animate: transition && this.residentRoom !== undefined && !this.motion.matches,
      from: { x: position.x, z: position.z }, fromRoom, fromLine: this.residentLine,
      lastFrames: last?.frames, lastLine: last?.line ?? null,
      frames: snapshot.frames, room, line,
    }) : undefined;
    // A new route replaces a door walk in progress; showing the same place again keeps it.
    if (move?.kind !== 'stay') {
      this.doorArrival = null;
      this.doorAt = null;
      this.doorRoom = undefined;
    }
    // Rooms the stack left fold once the guide is out: at the door, or now if it does not walk.
    if (move?.kind !== 'transit') this.chainView?.release(this.clock);
    switch (move?.kind) {
      case undefined:
        this.residentRoute = [];
        this.residentMotor.speed = 0;
        break;
      case 'stay':
        break;
      case 'place':
        this.residentRoute = [];
        this.moveResident(move.to, move.effect, room?.name);
        if (this.follow && move.effect !== 'none') {
          this.followPoint.set(move.to.x, this.followPoint.y, move.to.z);
        }
        break;
      case 'jump':
        this.residentRoute = [];
        this.moveResident(move.to, move.effect, room?.name);
        break;
      case 'transit':
        this.residentRoute = [...move.transit.approach];
        this.doorArrival = move.transit.arrive;
        this.doorRoom = room?.name;
        break;
      case 'walk':
        this.residentRoute = [...move.route];
        break;
    }
    this.residentRoom = room?.name;
    this.residentLine = line;
    this.showExecution(transition ? execution : null);
    if (!transition) this.applyPending();
    if (onDrawn) this.frameRendered = onDrawn;
  }

  private showExecution(execution: ExecutionBeat | null): void {
    this.execution = execution;
    this.executionAt = null;
    this.preparedAt = null;
    this.effects.clearExecution();
    this.relic.visible = false;
    this.pose = undefined;
    this.signal.color.setHex(this.snapshot?.error ? 0xff735e : 0x76e4ca);
    for (const plot of this.plotMotion) {
      if (plot.release) plot.object.removeFromParent();
      else plot.object.scale.setScalar(1);
    }
    this.plotMotion.length = 0;

  }

  private startExecution(execution: ExecutionBeat): void {
    this.executionAt = this.clock;
    const style = EXECUTION_MOTION[execution.kind];
    this.signal.color.setHex(style.color);
    const room = this.layout.rooms.find(item => item.name === execution.room);
    if (room) {
      if (style.anchor === 'bench') {
        const toward = roomDirection(room, { x: 0, z: 0.35 });
        this.eventOrigin.set(room.bench.x + toward.x, 1.18, room.bench.z + toward.z);
      }
      if (style.anchor === 'door') this.eventOrigin.set(room.door.x, 0.045, room.door.z);
      if (style.anchor === 'room') this.eventOrigin.set(room.x, 0.05, room.z);
    } else this.eventOrigin.copy(this.resident.object.position);
    const changed = execution.changes.some(change => change.kind === 'value' || change.kind === 'memory' || change.kind === 'allocate' || change.kind === 'release');
    if (changed && this.snapshot?.frames.length) this.eventOrigin.copy(this.roomStage.target);
    this.effects.cast(style, this.eventOrigin, this.clock);
    const sound = execution.kind === 'exit' && this.snapshot?.returnValue !== 0 ? 'failure' : style.sound;
    if (sound) this.actions.sound(sound);
    this.relic.visible = execution.heap.length > 0;
    if (this.relic.visible) this.relic.position.copy(this.eventOrigin);
    const pose = executionPose(execution);
    if (pose && !this.motion.matches && !this.isInTransit() && this.resident.object.visible) {
      this.pose = pose;
      this.resident.play(this.pose, ACTION_DURATION);
    }

    if (this.motion.matches) return;
    for (const plot of this.plotTargets) {
      const change = execution.heap.findLast(event => event.block.id === plot.block.id);
      if (change?.kind === 'allocate') {
        this.plotMotion.push({ object: plot.head, release: false });
      } else if (change?.kind === 'release') {
        const previous = new Group();
        const stone = prop(this.assets, 'cross', [0.78, 0.98]);
        previous.position.copy(plot.head.position);
        previous.add(stone);
        this.plots.add(previous);
        this.plotMotion.push({ object: previous, release: true });
        this.plotMotion.push({ object: plot.head, release: false });
      }
    }
  }

  private animateExecution(time: number): void {
    if (this.executionAt === null) return;
    const phase = MathUtils.clamp((time - this.executionAt) / ACTION_DURATION, 0, 1);
    if (this.relic.visible) {
      this.relic.visible = phase < 1;
      const t = this.motion.matches ? 0.45 : phase;
      const rising = this.execution?.kind === 'allocate';
      this.relic.position.y = this.eventOrigin.y + (rising ? 0.12 + t * 0.75 : 0.62 - t * 0.45);
      this.relic.scale.setScalar(rising ? Math.max(0.05, Math.sin(t * Math.PI)) : Math.max(0.05, 1 - t));
      this.relic.rotation.y = this.motion.matches ? 0 : t * Math.PI;
    }
    for (const plot of this.plotMotion) {
      const progress = 1 - Math.pow(1 - phase, 3);
      plot.object.scale.setScalar(plot.release ? Math.max(0.001, 1 - progress) : Math.max(0.001, progress));
      if (plot.release && phase === 1) plot.object.removeFromParent();
    }
    if (phase === 1) {
      this.pose = undefined;
      this.plotMotion.length = 0;
    }
  }

  // Move explorer directly to the editor cursor's room/line without taking focus away.
  walkToRoom(name: string, line?: number): void {
    const room = this.layout.rooms.find(item => item.name === name);
    if (!room) return;
    const position = this.player.object.position;
    if (room.plan) {
      const station = line !== undefined ? stationForLine(room.plan, line) : room.plan.stations[0];
      const targetLocal = station?.stand ?? ROOM_DOOR;
      const targetWorld = roomToWorld(this.layout, room, targetLocal);
      this.cancelWalk();
      if (Math.hypot(position.x - targetWorld.x, position.z - targetWorld.z) < 0.2) return;
      this.locatedKey = `${room.name}:${station?.line ?? ''}`;
      this.teleportActor(this.player, this.explorerMotor, targetWorld, room.name);
      return;
    }
    const targetWorld = workbenchStand(room);
    this.cancelWalk();
    if (Math.hypot(position.x - targetWorld.x, position.z - targetWorld.z) < 0.2) return;
    this.locatedKey = `${room.name}:`;
    this.teleportActor(this.player, this.explorerMotor, targetWorld, room.name);
  }

  goTo(name: string): void {
    if (!this.beginExploration()) return;
    const room = this.roomFlow ? this.layout.rooms.find(item => item.name === name) : undefined;
    if (room) {
      // No corridors to walk: go through the door to the room's entrance.
      this.cancelWalk();
      this.locatedKey = `${room.name}:`;
      const entrance = roomEntrance(this.layout, room);
      this.teleportActor(this.player, this.explorerMotor, entrance, room.name);
      this.actions.sound('door-open');
    } else this.walkToRoom(name);
    this.host.focus({ preventScroll: true });
  }

  goToGraveyard(): void {
    if (!this.beginExploration()) return;
    if (this.roomFlow) {
      this.cancelWalk();
      this.teleportActor(this.player, this.explorerMotor, cryptLanding(this.layout));
      this.actions.sound('door-open');
      this.host.focus({ preventScroll: true });
      return;
    }
    this.walkRoute = graveyardRoute(this.layout, this.player.object.position);
    this.destination = 'Heap graveyard';
    this.host.focus({ preventScroll: true });
  }

  resetView(): void {
    this.cancelWalk();
    this.explorerMotor.speed = 0;
    const spawn = this.layout.rooms[0];
    const spawnPos = spawn?.plan ? roomToWorld(this.layout, spawn, spawn.plan.stations[0]?.stand ?? ROOM_DOOR) : spawn;
    this.player.object.position.set(spawnPos?.x ?? 0, 0, spawnPos?.z ?? 0);
    this.player.object.rotation.y = Math.PI * 0.16;
    this.followPoint.copy(this.player.object.position);
    this.confineExplorer();
  }

  cancelWalk(): void {
    this.walkRoute.length = 0;
    this.destination = '';
    this.walkingToCursor = false;
  }

  turnCamera(radians: number, elevation = 0): void {
    this.desiredYaw += radians;
    this.desiredPitch = MathUtils.clamp(this.desiredPitch + elevation,
      this.studio ? 0.08 : 0.31, 1.3);
  }

  resetCamera(): void {
    this.desiredYaw = this.yaw + MathUtils.euclideanModulo(START_YAW - this.yaw + Math.PI, Math.PI * 2) - Math.PI;
    this.desiredPitch = START_PITCH;
    this.orbitZoom = 1;
    this.fit();
  }

  private startOrbit = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary) return;
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    this.host.setPointerCapture(event.pointerId);
  };

  private dragOrbit = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    drag.distance += Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
    this.turnCamera((drag.x - event.clientX) * 0.008, (event.clientY - drag.y) * 0.007);
    drag.x = event.clientX;
    drag.y = event.clientY;
  };

  private finishOrbit = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    drag.distance += Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
    this.drag = undefined;
    if (this.host.hasPointerCapture(event.pointerId)) {
      this.host.releasePointerCapture(event.pointerId);
    }
    if (!isObjectClick(drag.distance)) return;
    if (this.studio) return;
    const bounds = this.host.getBoundingClientRect();
    const target = this.roomStage.pickTarget(
      this.camera,
      (event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2,
    );
    if (target) this.inspect(target);
  };

  private wheelZoom = (event: WheelEvent): void => {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    this.orbitZoom = MathUtils.clamp(this.orbitZoom * Math.exp(-Math.sign(event.deltaY) * 0.075), 0.62, 1.75);
    this.fit();
  };

  private inspect(selection: ManorInspection): void {
    if (this.flowMode || !this.snapshot) return;
    this.paused = true;
    this.clearInput();
    this.actions.inspect(this.snapshot, selection);
  }

  editPage(delta: number): void {
    this.page += delta;
    this.drawPlots();
  }

  interact = (): void => {
    const target = this.target;
    if (!target || (this.flowMode && this.follow)) return;
    // Opening a grave's chest uses the chest motion; everything else the generic reach.
    this.player.play(target.kind === 'heap' ? 'openChest' : 'interact');
    this.actUntil = this.manualClock + (target.kind === 'heap' ? 1.1 : 0.7);
    this.effects.flash(this.player.object.position, this.clock);
    switch (target.kind) {
      case 'door':
        if (this.unlocked.delete(target.name)) this.actions.sound('door-close');
        else {
          this.unlocked.add(target.name);
          this.actions.sound('door-open');
        }
        break;
      case 'call': {
        const destRoom = this.layout.rooms.find(r => r.name === target.targetRoom);
        if (destRoom) {
          this.portalStack.push({ room: target.fromRoom, line: target.line, pos: target.returnPos });
          this.cancelWalk();
          const entryLocal = destRoom.plan?.stations[0]?.stand ?? ROOM_DOOR;
          const dest = roomToWorld(this.layout, destRoom, entryLocal);
          this.teleportActor(this.player, this.explorerMotor, dest, destRoom.name);
          this.followPoint.copy(this.player.object.position);
          this.actions.sound('door-open');
          this.updateFlowVisuals();
          const entryLine = destRoom.plan?.stations[0]?.line;
          this.locatedKey = `${destRoom.name}:${entryLine ?? ''}`;
          this.actions.locate?.(destRoom.name, entryLine);
        } else {
          this.actions.sound('spark');
          this.actions.source(target.fromRoom, target.line);
        }
        break;
      }
      case 'exit': {
        this.cancelWalk();
        const popped = this.portalStack.pop();
        if (popped) {
          this.teleportActor(this.player, this.explorerMotor, popped.pos, popped.room);
          this.followPoint.copy(this.player.object.position);
          this.actions.sound('door-open');
          this.updateFlowVisuals();
          this.locatedKey = `${popped.room}:${popped.line}`;
          this.actions.locate?.(popped.room, popped.line);
          break;
        }
        const staticCaller = this.findStaticCaller(target.fromRoom);
        if (staticCaller) {
          this.teleportActor(this.player, this.explorerMotor, staticCaller.pos, staticCaller.room.name);
          this.followPoint.copy(this.player.object.position);
          this.actions.sound('door-open');
          this.updateFlowVisuals();
          this.locatedKey = `${staticCaller.room.name}:${staticCaller.line}`;
          this.actions.locate?.(staticCaller.room.name, staticCaller.line);
          break;
        }
        const curRoom = this.layout.rooms.find(r => r.name === target.fromRoom);
        if (curRoom) {
          const hallZ = this.layout.wings[curRoom.wing].z;
          const out = this.roomFlow
            ? roomEntrance(this.layout, curRoom) : { x: curRoom.x, z: hallZ };
          this.teleportActor(this.player, this.explorerMotor, out, curRoom.name);
          this.followPoint.copy(this.player.object.position);
          this.actions.sound('door-open');
          this.updateFlowVisuals();
        }
        break;
      }
      case 'resident':
        this.inspect({ frameIndex: (this.snapshot?.frames.length ?? 0) - 1 });
        break;
      case 'room':
        this.actions.sound('spark');
        if (target.code && target.line !== undefined && this.actions.inspectCode) {
          this.actions.inspectCode({ room: target.name, line: target.line, code: target.code });
        } else {
          this.editRoom(target.name);
        }
        break;
      case 'heap':
        this.actions.sound('spark');
        this.inspect({ frameIndex: (this.snapshot?.frames.length ?? 0) - 1, blockId: target.block.id });
        break;
    }
  };

  private drawPlots(): void {
    this.plots.clear();
    this.plotTargets = [];
    this.ghosts = [];
    const blocks = this.snapshot?.heap ?? [];
    const pages = Math.max(1, Math.ceil(blocks.length / PLOTS_PER_PAGE));
    this.page = Math.max(0, Math.min(pages - 1, this.page));
    const start = this.page * PLOTS_PER_PAGE;
    for (let i = start; i < Math.min(start + PLOTS_PER_PAGE, blocks.length); i++) {
      const block = blocks[i];
      const position = plotPosition(this.layout, i, start / 4);
      const leak = !block.freed && this.snapshot?.status === 'terminated';
      const status = block.freed ? 'Released' : leak ? 'Live at exit' : 'Allocated';
      const ground = prop(this.assets, 'plot', [1.42, 0.1, 1.55]);
      ground.position.set(position.x, -CRYPT_DEPTH, position.z);
      const head = new Group();
      head.add(prop(this.assets, block.freed ? 'broken' : 'cross', [0.78, block.freed ? 0.38 : 0.98]));
      head.position.set(position.x, -CRYPT_DEPTH, position.z - 0.61);
      this.plotTargets.push({ position, block, status, head });
      this.plots.add(ground, head);
      if (leak) {
        const ghost = prop(this.assets, 'ghost', [0.69]);
        ghost.position.set(position.x, -CRYPT_DEPTH + 0.45, position.z);
        this.plots.add(ghost);
        this.ghosts.push(ghost);
      }
    }
  }

  private nearestEditableStation(): {
    room: Room;
    line: number;
    propWorld: Point;
    summonWorld: Point;
  } | null {
    const p = this.player.object.position;
    const room = this.layout.rooms.find(r => contains(r.bounds, p.x, p.z));
    if (!room?.plan) return null;
    const stations = room.plan.stations;
    if (stations.length === 0) {
      const w = roomToWorld(this.layout, room, { x: 0, z: -3.0 });
      return { room, line: room.plan.startLine, propWorld: w, summonWorld: w };
    }
    let best = stations[0];
    let bestDist = Infinity;
    for (const st of stations) {
      const standW = roomToWorld(this.layout, room, st.stand);
      const propLocal = st.kind === 'return' ? { x: st.stand.x, z: st.stand.z - 0.48 } : st.prop;
      const propW = roomToWorld(this.layout, room, propLocal);
      const d = Math.min(Math.hypot(p.x - standW.x, p.z - standW.z), Math.hypot(p.x - propW.x, p.z - propW.z));
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    const propLocal = best.kind === 'return' ? { x: best.stand.x, z: best.stand.z - 0.48 } : best.prop;
    const propWorld = roomToWorld(this.layout, room, propLocal);
    const summonWorld = roomToWorld(this.layout, room, { x: best.stand.x, z: best.stand.z - 0.72 });
    return { room, line: best.line, propWorld, summonWorld };
  }

  attackTarget = (keepBody = false): void => {
    if (this.follow) return;
    const p = this.player.object.position;
    const hit = this.nearestEditableStation();
    if (!hit || hit.room.plan?.stations.length === 0) return;
    const fxPos = new Vector3(hit.propWorld.x, 0.4, hit.propWorld.z);
    this.player.object.rotation.y = Math.atan2(fxPos.x - p.x, fxPos.z - p.z);
    this.player.play('inscribe', 0.65);
    this.actUntil = this.clock + 0.65;
    this.effects.fireBolt(p, fxPos, keepBody ? 0xf59e0b : 0xfb7185, 'collapse', this.clock);
    this.actions.sound(keepBody ? 'pry' : 'drop');
    this.actions.mutate?.({ kind: keepBody ? 'unwrap' : 'delete', room: hit.room.name, line: hit.line });
  };

  summonSnippet = (snippetId: SnippetId): void => {
    if (this.follow) return;
    const p = this.player.object.position;
    const hit = this.nearestEditableStation();
    if (!hit) return;
    const fxPos = new Vector3(hit.summonWorld.x, 0.3, hit.summonWorld.z);
    this.player.object.rotation.y = Math.atan2(fxPos.x - p.x, fxPos.z - p.z);
    this.player.play('inscribe', 0.55);
    this.actUntil = this.clock + 0.55;
    this.effects.fireBolt(p, fxPos, 0x2dd4bf, 'rise', this.clock);
    this.actions.sound('lift');
    this.actions.mutate?.({ kind: 'insert', room: hit.room.name, afterLine: hit.line, snippetId });
  };

  summonLines = (lines: readonly string[], wrap?: WrapSpec): void => {
    if (this.follow || (lines.length === 0 && !wrap)) return;
    const p = this.player.object.position;
    const hit = this.nearestEditableStation();
    if (!hit) return;
    const fxPos = new Vector3(hit.summonWorld.x, 0.3, hit.summonWorld.z);
    this.player.object.rotation.y = Math.atan2(fxPos.x - p.x, fxPos.z - p.z);
    this.player.play('inscribe', 0.55);
    this.actUntil = this.clock + 0.55;
    this.effects.fireBolt(p, fxPos, 0x2dd4bf, 'rise', this.clock);
    this.actions.sound('lift');
    this.actions.mutate?.({
      kind: 'insert',
      room: hit.room.name,
      afterLine: hit.line,
      lines,
      ...(wrap ? { wrap } : {}),
    });
  };

  // Flow mode: the guide moves along its route at a speed that finishes it within the walk
  // share of a step (half of it for each side of a door), not at walking pace.
  private advanceFlowRoute(dt: number): number {
    const route = this.residentRoute;
    const p = this.resident.object.position;
    if (route.length === 0) {
      this.pacedRoute = null;
      this.residentMotor.speed = 0;
      return 0;
    }
    if (route !== this.pacedRoute) {
      this.pacedRoute = route;
      let length = 0;
      let fx = p.x, fz = p.z;
      for (const point of route) {
        length += Math.hypot(point.x - fx, point.z - fz);
        fx = point.x;
        fz = point.z;
      }
      const leg = this.doorArrival !== null || this.doorRoom !== undefined ? 0.5 : 1;
      this.flowPace = Math.max(FLOW_MIN_PACE, length / (this.flowStep * FLOW_WALK_SHARE * leg));
    }
    let budget = this.flowPace * dt;
    let heading: number | null = null;
    while (budget > 0 && route.length > 0) {
      const next = route[0];
      const dx = next.x - p.x;
      const dz = next.z - p.z;
      const gap = Math.hypot(dx, dz);
      if (gap > 0.001) heading = Math.atan2(dx, dz);
      if (gap <= budget) {
        p.x = next.x;
        p.z = next.z;
        budget -= gap;
        route.shift();
      } else {
        p.x += dx / gap * budget;
        p.z += dz / gap * budget;
        budget = 0;
      }
    }
    if (heading !== null) {
      const rotation = this.resident.object.rotation;
      rotation.y = this.motion.matches ? heading : steerFacing(rotation.y, heading, dt * 2).heading;
    }
    this.residentMotor.speed = route.length > 0 ? this.flowPace : 0;
    if (route.length === 0) this.doorRoom = this.doorArrival !== null ? this.doorRoom : undefined;
    return this.residentMotor.speed;
  }

  // Moves the execution guide's place, heading and visibility to another look.
  private swapGuide(next: ManorActor): void {
    const from = this.resident;
    if (next === from) return;
    next.object.position.copy(from.object.position);
    next.object.rotation.copy(from.object.rotation);
    next.object.visible = from.object.visible;
    from.object.visible = false;
    this.resident = next;
  }

  // The explorer takes the guide's place and heading (a flow stopped), so the camera, which
  // follows the guide now and the explorer next, does not move.
  // Called after a flow, so the guide has a place even when it is hidden by now.
  handoffExplorer(): void {
    this.cancelWalk();
    this.keys.clear();
    const from = this.resident.object;
    this.player.object.position.set(from.position.x, 0, from.position.z);
    this.player.object.rotation.y = from.rotation.y;
    this.explorerMotor.speed = 0;
    const room = this.layout.rooms.find(r => contains(r.bounds, from.position.x, from.position.z));
    if (room) this.unlocked.add(room.name);
    this.confineExplorer(room?.name);
  }

  // The room and line where code placed now would go, for the block range picker.
  editTarget(): { room: string; line: number } | null {
    if (this.follow) return null;
    const hit = this.nearestEditableStation();
    return hit ? { room: hit.room.name, line: hit.line } : null;
  }

  // Places a block at a target captured by editTarget(), so the explorer and aim stay put
  // while the range is picked.
  summonBlock = (block: BlockSpec, at: { room: string; line: number }): void => {
    if (this.follow) return;
    const room = this.layout.rooms.find(r => r.name === at.room);
    if (!room) return;
    const p = this.player.object.position;
    const station = room.plan ? stationForLine(room.plan, at.line) : undefined;
    const local = station ? { x: station.stand.x, z: station.stand.z - 0.72 } : { x: 0, z: -3.0 };
    const target = roomToWorld(this.layout, room, local);
    const fxPos = new Vector3(target.x, 0.3, target.z);
    this.player.object.rotation.y = Math.atan2(fxPos.x - p.x, fxPos.z - p.z);
    this.player.play('inscribe', 0.55);
    this.actUntil = this.clock + 0.55;
    this.effects.fireBolt(p, fxPos, 0x2dd4bf, 'rise', this.clock);
    this.actions.sound('lift');
    this.actions.mutate?.({ kind: 'insert', room: at.room, afterLine: at.line, block });
  };

  private keyDown = (e: KeyboardEvent): void => {
    // Ctrl/Cmd+Z undoes the last code edit made in the manor; with Shift (or Ctrl+Y) it redoes.
    if (e.target === this.host && !e.altKey && (e.metaKey || e.ctrlKey) &&
        (e.code === 'KeyZ' || e.code === 'KeyY')) {
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyY' || e.shiftKey) this.actions.redo?.();
      else this.actions.undo?.();
      return;
    }
    if (e.target !== this.host || e.altKey || e.metaKey || e.ctrlKey) return;
    if (this.studio && e.code !== 'KeyQ' && e.code !== 'KeyR') return;
    if (e.code === KEY_CODE.KeyE) {
      e.preventDefault();
      if (!e.repeat) this.interact();
    } else if (e.code === 'KeyX') {
      // X removes the targeted statement; Shift+X removes only its if / while and keeps the
      // body. Not Space (pressed by accident while walking) and not Delete, which is Backspace
      // on a Mac keyboard.
      e.preventDefault();
      if (!e.repeat) this.attackTarget(e.shiftKey);
    } else if (/^Digit[1-7]$/.test(e.code)) {
      const spec = CODE_SNIPPETS[Number(e.code[5]) - 1];
      if (spec) {
        e.preventDefault();
        if (!e.repeat) {
          if (this.actions.selectSnippet) this.actions.selectSnippet(spec.id);
          else this.summonSnippet(spec.id);
        }
      }
    } else if (e.code === 'KeyQ' || e.code === 'KeyR' || e.code === 'KeyF') {
      e.preventDefault();
      if (e.code === 'KeyF') this.resetCamera();
      else this.turnCamera(e.code === 'KeyQ' ? -Math.PI / 8 : Math.PI / 8);
    } else if (e.code === 'Escape' && this.walkRoute.length) {
      e.preventDefault();
      this.cancelWalk();
    } else if (KEYS.has(e.code)) {
      e.preventDefault();
      if ((this.follow || this.walkRoute.length) && !this.beginExploration()) return;
      if (this.active && !this.paused) {
        this.paused = true;
        this.actions.explore();
      }
      this.cancelWalk();
      this.keys.add(e.code);
    }
  };

  private keyUp = (e: KeyboardEvent): void => { this.keys.delete(e.code); };
  private clearInput = (): void => {
    this.keys.clear();
    this.explorerMotor.speed = 0;
  };

  private fit(): void {
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    const half = 5.15 / (this.zoom * this.orbitZoom);
    const span = half * this.width / this.height;
    Object.assign(this.camera, this.studio
      ? wardrobeFrustum(this.width, this.height, this.studioViewport, this.orbitZoom,
        this.studio.scale === 'game' ? 5.15 / (this.zoom * this.studio.orbitZoom) : undefined)
      : { left: -span, right: span, top: half, bottom: -half });
    this.camera.near = 0.1;
    this.camera.far = 70;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  private advanceRoute(
    actor: ManorActor, motor: Motor, path: Point[], walk: Gait, collide: boolean, dt: number,
  ): number {
    const p = actor.object.position;
    while (path[0] && Math.hypot(path[0].x - p.x, path[0].z - p.z) < ARRIVAL_RADIUS) path.shift();
    // A hallway can have several markers on the same line. Brake at corners, not at markers.
    while (path.length > 1) {
      const [corner, after] = path;
      const ax = corner.x - p.x, az = corner.z - p.z;
      const bx = after.x - corner.x, bz = after.z - corner.z;
      const span = Math.hypot(ax, az) * Math.hypot(bx, bz);
      if (span > 0 && ax * bx + az * bz < span * 0.999) break;
      path.shift();
    }
    const next = path[0];
    if (!next) {
      motor.speed = 0;
      return 0;
    }
    const dx = next.x - p.x;
    const dz = next.z - p.z;
    const gap = Math.hypot(dx, dz);
    const inCorridor = Math.abs(dx) > Math.abs(dz)
      ? this.layout.wings.some(wing => contains(wing.bounds, p.x, p.z, 0.2))
      : this.layout.spines.some(spine => contains(spine, p.x, p.z, 0.2));
    const canJog = inCorridor && gap > (motor.speed >= WALK_TO_RUN ? 2.25 : 4.25);
    const pace = canJog ? GAITS.run.speed : GAITS[walk].speed;
    return this.drive(actor, motor, dx / gap, dz / gap, pace, gap, collide, dt);
  }

  private drive(
    actor: ManorActor, motor: Motor, x: number, z: number,
    pace: number, distance: number, collide: boolean, dt: number,
  ): number {
    const rotation = actor.object.rotation;
    const steering = steerFacing(rotation.y, Math.atan2(x, z), dt);
    rotation.y = steering.heading;
    const target = Math.min(pace, speedBeforeStop(distance)) * steering.alignment;
    motor.speed = approachSpeed(motor.speed, target, dt);
    motor.x = x;
    motor.z = z;
    if (dt <= 0) return 0;
    const stride = Math.min(motor.speed * dt * steering.alignment, distance);
    const travelled = this.move(actor, x * stride, z * stride, collide);
    const speed = travelled / dt;
    if (travelled + 0.001 < stride) motor.speed = Math.min(motor.speed, speed);
    return speed;
  }

  private canStand(actor: ManorActor, x: number, z: number): boolean {
    const pit = this.trap.location;
    const area = actor === this.player ? this.explorerArea : null;
    if (area ? !walkableInArea(this.layout, area, x, z) : !walkable(this.layout, this.open, x, z)) {
      return false;
    }
    if (!pit || actor === this.resident || Math.abs(x - pit.x) > 1.1 || Math.abs(z - pit.z) > 1.1) return true;
    const current = actor.object.position;
    // If the opening appeared beneath an exploring player, let them retreat out.
    return Math.abs(current.x - pit.x) < 1.1 && Math.abs(current.z - pit.z) < 1.1 &&
      Math.hypot(x - pit.x, z - pit.z) > Math.hypot(current.x - pit.x, current.z - pit.z);
  }

  private move(actor: ManorActor, dx: number, dz: number, collide: boolean): number {
    const p = actor.object.position;
    const x = !collide || this.canStand(actor, p.x + dx, p.z) ? dx : 0;
    p.x += x;
    const z = !collide || this.canStand(actor, p.x, p.z + dz) ? dz : 0;
    p.z += z;
    p.y = floorHeight(this.layout, p.x, p.z);
    return Math.hypot(x, z);
  }

  private findTarget(): void {
    const following = this.follow && this.resident.object.visible;
    const { x, z } = following ? this.resident.object.position : this.player.object.position;
    let distance = 1.54;
    let candidate: Target | undefined;
    const room = this.layout.rooms.find(item => contains(item.bounds, x, z));
    const wing = wingAt(this.layout, { x, z });
    let where = room ? room.name + '()' : wing === 0 ? 'Entry corridor' : 'Wing ' + (wing + 1) + ' corridor';
    if (contains(this.layout.crypt, x, z)) where = 'Heap graveyard';
    else if (contains(this.layout.stairs, x, z)) where = 'Crypt stairs';
    else if (contains(this.layout.garden, x, z)) where = 'Walled garden';

    // Doors lead to corridors, so there is nothing to open while corridors are hidden.
    for (const { room: door } of this.roomFlow ? NO_DOORS : this.building?.doors ?? NO_DOORS) {
      const gap = Math.hypot(x - door.x, z - door.door.z);
      if (gap >= distance) continue;
      distance = gap;
      const verb = this.unlocked.has(door.name) ? 'Close' : 'Open';
      candidate = { kind: 'door', label: verb + ' ' + door.name + '() door', name: door.name };
    }
    if (room?.plan) {
      let nearestLine: number | undefined;
      let nearestDist = Infinity;
      for (const st of room.plan.stations) {
        const standWorld = roomToWorld(this.layout, room, st.stand);
        const standGap = Math.hypot(x - standWorld.x, z - standWorld.z);
        if (standGap < nearestDist) {
          nearestDist = standGap;
          nearestLine = st.line;
        }
        const pos = st.kind === 'return'
          ? roomToWorld(this.layout, room, { x: st.stand.x, z: st.stand.z - 0.48 })
          : roomToWorld(this.layout, room, st.prop);
        const gap = Math.hypot(x - pos.x, z - pos.z);
        if (gap >= distance) continue;
        distance = gap;
        if (st.kind === 'call' && st.callTarget) {
          const destRoom = this.resolveCallRoom(st.callTarget);
          if (destRoom) {
            candidate = {
              kind: 'call',
              label: `Enter ${destRoom.name}() portal · L${st.line}`,
              fromRoom: room.name,
              targetRoom: destRoom.name,
              line: st.line,
              returnPos: standWorld,
            };
            continue;
          }
        }
        if (st.kind === 'return') {
          if (st.callTarget) {
            const destRoom = this.resolveCallRoom(st.callTarget);
            if (destRoom) {
              candidate = {
                kind: 'call',
                label: `${st.label} → Enter ${destRoom.name}() · L${st.line}`,
                fromRoom: room.name,
                targetRoom: destRoom.name,
                line: st.line,
                returnPos: standWorld,
              };
              continue;
            }
          }
          const back = this.portalStack.at(-1);
          const caller = back?.room ?? this.findStaticCaller(room.name)?.room.name;
          candidate = {
            kind: 'exit',
            label: caller ? `${st.label} → ${caller}() · L${st.line}` : `${st.label} · L${st.line}`,
            fromRoom: room.name,
            line: st.line,
          };
          continue;
        }
        candidate = {
          kind: 'room',
          label: `L${st.line} · ${st.label}`,
          name: room.name,
          line: st.line,
          code: st.code,
        };
      }
      const nextLoc = `${room.name}:${nearestLine ?? ''}`;
      if (this.locatedKey === null) {
        this.locatedKey = nextLoc;
      } else if (nextLoc !== this.locatedKey && !this.walkingToCursor) {
        this.locatedKey = nextLoc;
        this.actions.locate?.(room.name, nearestLine);
      }
    } else if (room) {
      const nextLoc = `${room.name}:`;
      if (this.locatedKey === null) {
        this.locatedKey = nextLoc;
      } else if (nextLoc !== this.locatedKey && !this.walkingToCursor) {
        this.locatedKey = nextLoc;
        this.actions.locate?.(room.name);
      }
      if (Math.hypot(x - room.bench.x, z - room.bench.z) < distance) {
        candidate = { kind: 'room', label: 'Edit ' + room.name + '() workbench', name: room.name };
        distance = Math.hypot(x - room.bench.x, z - room.bench.z);
      }
    }
    const resident = this.resident.object.position;
    const near = Math.hypot(resident.x - x, resident.z - z);
    if (this.residentRoom && near < Math.min(distance, 1.15)) {
      candidate = { kind: 'resident', label: 'Inspect execution resident', name: this.residentRoom };
      distance = near;
    }
    for (const plot of this.plotTargets) {
      const gap = Math.hypot(x - plot.position.x, z - plot.position.z);
      if (gap >= distance) continue;
      distance = gap;
      candidate = {
        kind: 'heap', block: plot.block, status: plot.status,
        label: `Block #${plot.block.id} · ${plot.block.size} B · ${plot.block.allocFn}:${plot.block.allocLine}`,
      };
    }
    if (following) {
      candidate = room && !this.isInTransit()
        ? { kind: 'resident', label: 'Inspect ' + room.name + '() values', name: room.name }
        : undefined;
    }
    this.target = candidate;
    const heaps = this.snapshot?.heap.length ?? 0;
    const pages = Math.max(1, Math.ceil(heaps / PLOTS_PER_PAGE));
    const offer = candidate?.kind === 'heap'
      ? candidate.label + ' · ' + candidate.status : candidate?.label ?? '';
    const player = this.player.object.position;
    const playerWing = following ? wingAt(this.layout, player) : wing;
    const playerRoom = following
      ? this.layout.rooms.find(item => contains(item.bounds, player.x, player.z))?.name : room?.name;
    const executionDestination = this.isInTransit() && this.residentRoom ? this.residentRoom : '';
    const route = this.follow ? this.residentRoute : this.walkRoute;
    const pit = this.trap.location;
    const map: ManorMapPosition = {
      player: { x: player.x, z: player.z },
      guide: this.resident.object.visible ? { x: resident.x, z: resident.z } : null,
      heading: this.yaw,
      route: route.map(point => ({ x: point.x, z: point.z })),
      hazard: pit ? { x: pit.x, z: pit.z } : null,
    };
    const aimHit = this.follow ? null : this.nearestEditableStation();
    const aim = aimHit ? {
      room: aimHit.room.name, line: aimHit.line, deletable: (aimHit.room.plan?.stations.length ?? 0) > 0,
    } : null;
    const key = JSON.stringify([
      aim?.room, aim?.line, aim?.deletable,
      this.phase(), this.paused, this.snapshot?.step, where, offer, this.page, heaps, this.destination, playerWing, playerRoom, executionDestination,
      Math.round(player.x * 10), Math.round(player.z * 10),
      Math.round(resident.x * 10), Math.round(resident.z * 10),
      Math.round(map.heading * 10), route.length, pit !== null, this.follow,
      this.resident.object.visible, this.chainSource,
    ]);
    if (key !== this.hudKey || this.hudSnapshot !== this.snapshot) {
      this.hudKey = key;
      this.hudSnapshot = this.snapshot;
      this.actions.hud({
        phase: this.phase(), paused: this.paused, shownStep: this.snapshot?.step ?? 0,
        shownSnapshot: this.snapshot, shownExecution: this.shownExecution,
        where, wing: playerWing, room: playerRoom, viewedRoom: room?.name,
        destination: this.destination,
        offer, page: this.page, pages, heaps, executionDestination, map, aim,
        overflow: this.roomStage.overflowLabel,
        roomLayout: this.chain?.layout ?? null,
      });
    }
  }

  private frame = (ms: number): void => {
    const wallTime = ms / 1000;
    const wallDelta = Math.min(0.065, Math.max(0, wallTime - this.lastFrameTime));
    const dt = traceDelta(wallDelta, this.playbackRate, this.paused || this.studio !== null);
    this.lastFrameTime = wallTime;
    this.clock += dt;
    this.manualClock += wallDelta;
    const time = this.clock;
    if (!this.building) return;

    const player = this.player.object.position;
    const resident = this.resident.object.position;
    for (const door of this.building.doors) {
      const placed = this.roomFlow ? this.placed.get(door.room.name) : undefined;
      const { x, z } = placed?.door ?? door.room.door;
      const guide = this.walkRoute.length > 0 && Math.hypot(x - player.x, z - player.z) < 1.5;
      const npc = this.resident.object.visible && Math.hypot(x - resident.x, z - resident.z) < 1.35;
      const occupied = Math.abs(x - player.x) < 0.9 && Math.abs(z - player.z) < 0.19;
      // While corridors are hidden, doors stay shut and open only as the guide comes in.
      const open = this.roomFlow
        ? npc : this.unlocked.has(door.room.name) || guide || npc || occupied;
      door.panel.rotation.y = MathUtils.damp(door.panel.rotation.y, open ? -1.4 : 0, 14, wallDelta);
      if (open) this.open.add(door.room.name);
      else this.open.delete(door.room.name);
    }

    const forward = Number(this.keys.has(KEY_CODE.KeyW) || this.keys.has(KEY_CODE.ArrowUp));
    const back = Number(this.keys.has(KEY_CODE.KeyS) || this.keys.has(KEY_CODE.ArrowDown));
    const left = Number(this.keys.has(KEY_CODE.KeyA) || this.keys.has(KEY_CODE.ArrowLeft));
    const right = Number(this.keys.has(KEY_CODE.KeyD) || this.keys.has(KEY_CODE.ArrowRight));
    const dx = right - left, dz = back - forward;
    const jog = this.keys.has(KEY_CODE.ShiftLeft) || this.keys.has(KEY_CODE.ShiftRight);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const input = Math.hypot(dx, dz);
    const explorer = this.explorerMotor;
    let explorerSpeed = 0;
    if (input > 0) {
      const pace = jog ? GAITS.run.speed : GAITS.walk.speed;
      explorerSpeed = this.drive(this.player, explorer, (dx * cos + dz * sin) / input,
        (dz * cos - dx * sin) / input, pace, Infinity, true, wallDelta);
    } else if (this.walkRoute.length) {
      explorerSpeed = this.advanceRoute(
        this.player, explorer, this.walkRoute, 'walk', true, wallDelta);
    } else if (explorer.speed > 0) {
      explorerSpeed = this.drive(
        this.player, explorer, explorer.x, explorer.z, 0, Infinity, true, wallDelta,
      );
    }
    if (!this.walkRoute.length) {
      this.destination = '';
      this.walkingToCursor = false;
    }
    let residentSpeed = 0;
    if (!this.trap.occupied) {
      // Fast playback still samples collisions and corners in small simulation steps.
      if (this.flowMode) residentSpeed = this.advanceFlowRoute(dt);
      else {
        for (let remaining = dt; remaining > 0; remaining -= 0.04) {
          residentSpeed = this.advanceRoute(
            this.resident, this.residentMotor, this.residentRoute,
            // Room-flow routes stay inside rooms by construction, and a room the stack just
            // left is no longer in the layout while the guide walks out of it.
            'residentWalk', !this.roomFlow, Math.min(0.04, remaining),
          );
        }
      }
    }
    if (!this.paused && this.doorArrival !== null && this.residentRoute.length === 0 && !this.trap.occupied) {
      // At the door: it opens, the guide's light dims, and the guide comes out of the other
      // room's door and walks on.
      if (this.doorAt === null) {
        this.doorAt = time;
        this.actions.sound('door-open');
      }
      const doorPause = this.flowMode ? Math.min(DOOR_PAUSE, this.flowStep * FLOW_PREPARE_SHARE * 2) : DOOR_PAUSE;
      if (this.motion.matches || time - this.doorAt >= doorPause) {
        const arrive = this.doorArrival;
        this.doorArrival = null;
        this.doorAt = null;
        this.teleportActor(this.resident, this.residentMotor, arrive[0], this.doorRoom);
        this.chainView?.release(time);
        this.residentRoute = arrive.slice(1);
        this.actions.sound('door-close');
      }
    }
    if (!this.paused && this.execution !== null && this.executionAt === null &&
      !this.isInTransit()) {
      this.preparedAt ??= time;
      const prepare = this.flowMode ? Math.min(PREPARE_SECONDS, this.flowStep * FLOW_PREPARE_SHARE) : PREPARE_SECONDS;
      if (time - this.preparedAt >= prepare) {
        this.applyPending();
        this.startExecution(this.execution);
      }
    }
    if (this.studio) {
      explorerSpeed = this.studio.preview === 'run' ? GAITS.run.speed
        : this.studio.preview === 'walk' ? GAITS.walk.speed : 0;
      this.player.play(this.studio.preview);
    } else if (explorerSpeed > 0.035 || this.manualClock >= this.actUntil) {
      this.player.play(explorerSpeed > WALK_TO_RUN ? 'run' : explorerSpeed > 0.035 ? 'walk' : 'idle');
    }
    this.animateExecution(time);
    this.chainView?.update(time, this.motion.matches);
    if (this.active && this.replaySnapshot && this.snapshot?.error && !this.isInTransit()) {
      this.trap.show(this.snapshot.error, this.building.hatches.get(this.residentRoom ?? ''), resident, time);
    }
    resident.y = floorHeight(this.layout, resident.x, resident.z) +
      this.trap.update(time, dt, this.motion.matches);
    this.resident.object.rotation.z = this.motion.matches ? 0 : resident.y * 0.1;
    if (residentSpeed > WALK_TO_RUN) this.resident.play('run');
    else if (residentSpeed > 0.035) this.resident.play(this.flowMode ? 'walk' : 'residentWalk');
    else {
      this.resident.play(this.pose ?? (this.flowMode ? 'idle' : 'resident'));
      if (this.pose) {
        const facing = Math.atan2(this.eventOrigin.x - resident.x, this.eventOrigin.z - resident.z);
        const rotation = this.resident.object.rotation;
        rotation.y = steerFacing(rotation.y, facing, dt).heading;
      }
    }
    if (this.player.animate(wallDelta, explorerSpeed, this.motion.matches, this.studio !== null)
      && !this.follow && !this.studio)
      this.actions.sound('wood-step');
    if (this.resident.object.visible &&
      this.resident.animate(dt, residentSpeed, this.motion.matches) && this.follow)
      this.actions.sound('wood-step');

    const focus = !this.studio && this.follow && this.resident.object.visible ? resident : player;
    this.player.object.visible =
      this.studio !== null || !this.follow || !this.resident.object.visible;
    this.viewTarget.copy(focus);
    if (!this.studio && this.follow && !this.isInTransit() &&
      this.snapshot?.frames.length && !this.trap.occupied) {
      this.viewTarget.lerp(this.roomStage.target, 0.3);
    }
    this.followPoint.lerp(this.viewTarget, this.motion.matches ? 1 : 1 - Math.exp(-6 * wallDelta));
    this.viewTarget.copy(this.followPoint);
    // Keep the camera above the opening while the guide falls below the floor.
    this.viewTarget.y = floorHeight(this.layout, focus.x, focus.z);
    this.viewTarget.y += this.studio ? 0.92 : 0.68;
    const response = this.motion.matches ? 1 : 1 - Math.exp(-13 * wallDelta);
    this.yaw = MathUtils.lerp(this.yaw, this.desiredYaw, response);
    const pitch = !this.studio && this.follow && this.trap.occupied
      ? Math.max(0.92, this.desiredPitch) : this.desiredPitch;
    this.pitch = MathUtils.lerp(this.pitch, pitch, response);
    const orbit = 12.6;
    const horizontal = Math.cos(this.pitch) * orbit;
    this.camera.position.copy(this.viewTarget);
    this.camera.position.x += Math.sin(this.yaw) * horizontal;
    this.camera.position.y += Math.sin(this.pitch) * orbit;
    this.camera.position.z += Math.cos(this.yaw) * horizontal;
    this.camera.lookAt(this.viewTarget);
    this.camera.updateMatrixWorld();
    this.roomStage.update(dt, this.motion.matches, this.camera);
    this.headScreen.copy(focus);
    this.headScreen.y += 1.95;
    this.headScreen.project(this.camera);
    this.feetScreen.copy(focus).project(this.camera);
    const viewWidth = this.camera.right - this.camera.left;
    const viewHeight = this.camera.top - this.camera.bottom;
    for (const sign of this.building.signs) {
      sign.visible = true;
      sign.material.depthTest = false;
      sign.getWorldPosition(this.labelScreen).project(this.camera);
      const width = (sign.scale.x + 0.6) / viewWidth;
      const height = sign.scale.y / viewHeight;
      const coversCharacter = Math.abs(this.labelScreen.x - this.headScreen.x) < width &&
        this.labelScreen.y > this.feetScreen.y - height &&
        this.labelScreen.y < this.headScreen.y + height;
      const opacity = coversCharacter ? 0.12 : 1;
      sign.material.opacity = this.motion.matches ? opacity
        : MathUtils.damp(sign.material.opacity, opacity, 14, wallDelta);
    }
    this.cameraRay.origin.set(focus.x, floorHeight(this.layout, focus.x, focus.z) + 0.82, focus.z);
    this.cameraRay.direction.copy(this.camera.position).sub(this.cameraRay.origin).normalize();
    for (const cutaway of this.building.cutaways) {
      let obscured = this.cameraRay.intersectBox(cutaway.bounds, this.intersection) !== null &&
        this.intersection.distanceToSquared(this.cameraRay.origin) < orbit * orbit;
      if (this.follow && !this.isInTransit() && this.snapshot?.frames.length) {
        this.cameraRay.origin.copy(this.roomStage.target);
        this.cameraRay.direction.copy(this.camera.position).sub(this.cameraRay.origin).normalize();
        obscured ||= this.cameraRay.intersectBox(cutaway.bounds, this.intersection) !== null &&
          this.intersection.distanceToSquared(this.cameraRay.origin) < orbit * orbit;
        this.cameraRay.origin.set(focus.x, floorHeight(this.layout, focus.x, focus.z) + 0.82, focus.z);
        this.cameraRay.direction.copy(this.camera.position).sub(this.cameraRay.origin).normalize();
      }
      const cx = (cutaway.bounds.min.x + cutaway.bounds.max.x) / 2 - focus.x;
      const cz = (cutaway.bounds.min.z + cutaway.bounds.max.z) / 2 - focus.z;
      const foreground = Math.hypot(cx, cz) < 6.3 && cx * Math.sin(this.yaw) + cz * Math.cos(this.yaw) > 0.4;
      const opacity = obscured || foreground ? 0.08 : 1;
      cutaway.opacity = this.motion.matches ? opacity : MathUtils.damp(cutaway.opacity, opacity, 12, wallDelta);
      for (const material of cutaway.materials) {
        material.opacity = cutaway.opacity;
        material.transparent = cutaway.opacity < 0.985;
        material.depthWrite = !material.transparent;
      }
    }
    this.signal.position.set(resident.x, resident.y + 0.7, resident.z + 0.2);
    // The guide's light goes out for a moment while it passes through a door.
    this.signal.intensity = this.resident.object.visible && this.doorAt === null ? 1.75 : 0;
    this.moon.target.position.copy(this.followPoint);
    this.moon.position.copy(this.followPoint).add(LIGHT_OFFSET);
    const cameraX = this.followPoint.x;
    const activeRooms = new Set<string>();
    const playerInRoom = this.layout.rooms.find(r => contains(r.bounds, player.x, player.z))?.name;
    if (playerInRoom) activeRooms.add(playerInRoom);
    if (this.resident.object.visible) {
      const residentInRoom = this.layout.rooms.find(r => contains(r.bounds, resident.x, resident.z))?.name;
      if (residentInRoom) activeRooms.add(residentInRoom);
      if (this.residentRoom && this.follow) activeRooms.add(this.residentRoom);
    }
    for (const roomName of this.open) activeRooms.add(roomName);
    let newlyBuilt = false;
    for (const [name, interior] of this.building.interiors) {
      const visible = activeRooms.has(name);
      if (visible && !interior.built) {
        interior.ensureBuilt();
        newlyBuilt = true;
      }
      interior.group.visible = visible;
    }
    if (newlyBuilt) {
      this.placeLamps();
      this.updateFlowVisuals();
    }
    const editHit = !this.follow ? this.nearestEditableStation() : null;
    if (editHit) {
      const hasStations = (editHit.room.plan?.stations.length ?? 0) > 0;
      const pulse = this.motion.matches ? 1 : 0.92 + Math.sin(time * 5) * 0.08;
      this.targetReticle.visible = hasStations;
      if (hasStations) {
        this.targetReticle.position.set(editHit.propWorld.x, 0, editHit.propWorld.z);
        this.targetReticle.scale.setScalar(pulse);
      }
      this.summonReticle.visible = true;
      this.summonReticle.position.set(editHit.summonWorld.x, 0, editHit.summonWorld.z);
      this.summonReticle.scale.setScalar(pulse);
    } else {
      this.targetReticle.visible = false;
      this.summonReticle.visible = false;
    }
    for (const bay of this.building.bays) {
      // While debugging or in a flow a function room shows when it is on the call chain.
      const onChain = bay.room === undefined || (this.chainView?.showsRoom(bay.room) ?? false);
      bay.group.visible = this.roomFlow
        ? !bay.corridor && onChain
        : Math.abs(cameraX - bay.x) < 25 + bay.half &&
          Math.abs(this.followPoint.z - bay.z) < 25 + bay.depth / 2;
    }
    const stageLamps = this.building.lamps;
    for (let i = 0; i < this.lamps.length; i++) {
      const lamp = this.lamps[i];
      let best: Vector3 | undefined;
      let score = Infinity;
      for (const point of stageLamps) {
        let used = false;
        for (let prior = 0; prior < i; prior++) used ||= this.lamps[prior].position.equals(point);
        if (used || (this.roomFlow && !this.lampShows(point))) continue;
        const next = point.distanceToSquared(this.followPoint);
        if (next < score) { best = point; score = next; }
      }
      if (best) lamp.position.copy(best);
      lamp.intensity = best ? 11 + (this.motion.matches ? 0 : 1.8 * Math.sin(time * 8 + i)) : 0;
    }
    const guide = this.follow ? this.residentRoute : this.walkRoute;
    const next = guide.find(point => Math.hypot(point.x - focus.x, point.z - focus.z) > 0.55);
    if (next) this.waypoint.set(next.x, floorHeight(this.layout, next.x, next.z), next.z);
    this.effects.update(this.lamps, focus, next ? this.waypoint : undefined, time, this.motion.matches);
    for (const [index, ghost] of this.ghosts.entries()) {
      ghost.position.y = -CRYPT_DEPTH + 0.52 + (this.motion.matches ? 0 : Math.sin(time * 1.7 + index) * 0.16);
      ghost.rotation.y = this.yaw;
    }
    this.dust.position.set(cameraX, 0, this.followPoint.z);
    this.dust.rotation.y = this.motion.matches ? 0 : time * 0.043;
    if (wallTime - this.lastTargetAt > 0.09) {
      this.findTarget();
      this.lastTargetAt = wallTime;
    }
    this.host.dataset.presentation = this.paused ? 'paused' : this.phase();
    this.host.dataset.shownStep = String(this.snapshot?.step ?? 0);
    this.host.dataset.view = this.studio ? 'wardrobe' : 'orbit';
    this.host.dataset.roomFlow = String(this.roomFlow);
    this.host.dataset.characterMotion = this.player.currentMotion;
    this.host.dataset.guideMotion = this.resident.currentMotion;
    this.host.dataset.wardrobe = String(this.studio !== null);
    this.host.dataset.wardrobeLighting = this.studio?.lighting ?? '';
    this.host.dataset.wardrobeScale = this.studio?.scale ?? '';
    if (this.studio) {
      this.renderWardrobe();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.frameRendered?.();
    this.frameRendered = undefined;
  };

  private renderWardrobe(): void {
    this.hiddenInStudio.length = 0;
    this.studioVisibility.length = 0;
    for (const child of this.scene.children) {
      if (child === this.player.object || child === this.dressingStage || child instanceof Light)
        continue;
      this.hiddenInStudio.push(child);
      this.studioVisibility.push(child.visible);
      child.visible = false;
    }
    const background = this.scene.background;
    const fog = this.scene.fog;
    const skyIntensity = this.sky.intensity;
    const skyColor = this.sky.color.getHex();
    const groundColor = this.sky.groundColor.getHex();
    const moonIntensity = this.moon.intensity;
    const moonColor = this.moon.color.getHex();
    if (this.studio?.lighting === 'studio') {
      this.sky.intensity = 2.8;
      this.sky.color.setHex(0xd4d7ef);
      this.sky.groundColor.setHex(0x51414a);
      this.moon.intensity = 2.6;
      this.moon.color.setHex(0xf1dcca);
    }
    this.scene.background = STUDIO_BACKGROUND;
    this.scene.fog = null;
    this.dressingStage.position.copy(this.player.object.position);
    this.dressingStage.visible = true;
    this.renderer.render(this.scene, this.camera);
    this.dressingStage.visible = false;
    this.scene.background = background;
    this.scene.fog = fog;
    this.sky.intensity = skyIntensity;
    this.sky.color.setHex(skyColor);
    this.sky.groundColor.setHex(groundColor);
    this.moon.intensity = moonIntensity;
    this.moon.color.setHex(moonColor);
    for (let i = 0; i < this.hiddenInStudio.length; i++) {
      this.hiddenInStudio[i].visible = this.studioVisibility[i];
    }
  }

  dispose(): void {
    this.abort.abort();
    this.assets.dispose();
    this.resize.disconnect();
    this.renderer.setAnimationLoop(null);
    this.renderer.domElement.remove();
    this.renderer.dispose();
    this.moon.shadow.dispose();
    this.dust.geometry.dispose();
    this.dust.material.dispose();
    this.effects.dispose();
    this.trap.dispose();
    this.roomStage.dispose();
    this.player.dispose();
    this.resident.dispose();
    this.clearBuilding();
    disposeModels(this.scene);
  }
}

const START_YAW = Math.atan2(4.35, 9.3);
const START_PITCH = 0.66;
const LIGHT_OFFSET = new Vector3(-4, 11, -6);
