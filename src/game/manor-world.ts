import {
  ACESFilmicToneMapping, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute,
  FogExp2, Group, HemisphereLight, MathUtils, OrthographicCamera, PCFShadowMap, PointLight,
  Points, PointsMaterial, Scene, Vector3, WebGLRenderer,
} from 'three';
import type { HeapBlock, Snapshot } from '../interp/types.ts';
import { KEY_CODE } from '../state/keys.ts';
import { buildManor, plotPosition } from './manor-architecture.ts';
import {
  contains, CRYPT_DEPTH, floorHeight, manorLayout, roomExit, roomRoute, walkable,
} from './manor-layout.ts';
import type { Point } from './manor-layout.ts';
import { disposeModels, loadManorAssets, ManorActor, prop } from './manor-models.ts';
import type { ManorAssets } from './manor-models.ts';

const KEYS = new Set<string>([
  KEY_CODE.KeyW, KEY_CODE.KeyA, KEY_CODE.KeyS, KEY_CODE.KeyD,
  KEY_CODE.ArrowUp, KEY_CODE.ArrowDown, KEY_CODE.ArrowLeft, KEY_CODE.ArrowRight,
  KEY_CODE.ShiftLeft, KEY_CODE.ShiftRight,
]);
const PLOTS_PER_PAGE = 12;
const MOTION = '(prefers-reduced-motion: reduce)';
const MOON = new Color(0x201e35);
const DUSK = new Color(0x403346);

type Target =
  | { kind: 'room'; label: string; name: string }
  | { kind: 'door'; label: string; name: string }
  | { kind: 'resident'; label: string; name: string }
  | { kind: 'heap'; label: string; block: HeapBlock; status: string };

export interface ManorHud {
  where: string;
  offer: string;
  page: number;
  pages: number;
  heaps: number;
}

interface Actions {
  hud: (state: ManorHud) => void;
  source: (fn: string, line?: number) => void;
  inspect: (text: string) => void;
  explore: () => void;
  fail: () => void;
}

export class ManorWorld {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly lamps = Array.from({ length: 4 }, () => new PointLight(0xff9e48, 0, 5.6, 1.8));
  private readonly signal = new PointLight(0x76e4ca, 0, 3.8, 2);
  private readonly sky = new HemisphereLight(0xb4b5ff, 0x5b2e43, 2.1);
  private readonly moon = new DirectionalLight(0xa4b7ff, 2.15);
  private readonly followPoint = new Vector3();
  private readonly viewTarget = new Vector3();
  private readonly keys = new Set<string>();
  private readonly unlocked = new Set<string>();
  private readonly open = new Set<string>();
  private readonly plots = new Group();
  private readonly fog = new FogExp2(MOON, 0.039);
  private readonly dust: Points<BufferGeometry, PointsMaterial>;
  private readonly resize: ResizeObserver;
  private readonly abort = new AbortController();
  private readonly motion = matchMedia(MOTION);
  private readonly assets: ManorAssets;
  private readonly actions: Actions;
  private readonly player: ManorActor;
  private readonly resident: ManorActor;
  private layout = manorLayout([]);
  private building: ReturnType<typeof buildManor> | undefined;
  private residentRoute: Point[] = [];
  private walkRoute: Point[] = [];
  private plotTargets: { position: Point; block: HeapBlock; status: string }[] = [];
  private target: Target | undefined;
  private snapshot: Snapshot | undefined;
  private host: HTMLElement;
  private roomNames: readonly string[] | undefined;
  private residentRoom: string | undefined;
  private follow = false;
  private mode: 'day' | 'night' = 'day';
  private zoom = 1;
  private width = 1;
  private height = 1;
  private clock = 0;
  private actUntil = 0;
  private page = 0;
  private hudKey = '';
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
    this.player = new ManorActor(assets, this.scene, false);
    this.resident = new ManorActor(assets, this.scene, true);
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
    window.addEventListener('keyup', this.keyUp, options);
    window.addEventListener('blur', this.clearInput, options);
    host.addEventListener('blur', this.clearInput, options);
    this.renderer.domElement.addEventListener('webglcontextlost', actions.fail, options);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.renderer.setAnimationLoop(this.frame);
  }

  static async open(host: HTMLElement, actions: Actions, signal: AbortSignal): Promise<ManorWorld> {
    const assets = await loadManorAssets();
    try {
      signal.throwIfAborted();
      return new ManorWorld(host, assets, actions);
    } catch (error) {
      disposeModels(assets.rig, assets.explorer, ...[...assets.assets.values()].map(asset => asset.object));
      throw error;
    }
  }

  setRooms(names: readonly string[]): void {
    if (this.roomNames === names) return;
    this.roomNames = names;
    if (this.layout.rooms.length === names.length &&
      names.every(name => this.layout.rooms.some(room => room.name === name))) return;
    this.layout = manorLayout(names);
    if (this.building) {
      for (const door of this.building.doors) {
        for (const material of door.cutaway) material.dispose();
      }
      this.building.root.removeFromParent();
    }
    this.building = buildManor(this.assets, this.layout);
    this.scene.add(this.building.root);
    this.residentRoom = undefined;
    this.residentRoute = [];
    this.walkRoute = [];
    this.unlocked.clear();
    this.open.clear();
    this.page = 0;
    this.resetView();
    this.drawPlots();
  }

  setPresentation(follow: boolean, zoom: number, mode: 'day' | 'night'): void {
    const wasFollow = this.follow;
    this.follow = follow;
    this.mode = mode;
    if (zoom !== this.zoom) {
      this.zoom = zoom;
      this.fit();
    }
    if (this.scene.background instanceof Color) this.scene.background.copy(mode === 'day' ? DUSK : MOON);
    this.fog.color.copy(mode === 'day' ? DUSK : MOON);
    // In Edit mode (day), only the caretaker (player) is shown.
    // In Debug Play (night + follow), the main thread (resident) IS the active character.
    // In Debug Explore (night + !follow), resident stays at the execution spot while player explores.
    const showResident = mode === 'night' && this.residentRoom !== undefined;
    this.resident.object.visible = showResident;
    this.player.object.visible = !(showResident && follow);
    if (wasFollow && !follow && showResident) {
      this.player.object.position.copy(this.resident.object.position);
    }
    if (follow && showResident) {
      this.followPoint.copy(this.resident.object.position);
    }
  }

  // Walkable stations inside a room so stepping within the same function visibly moves the main thread.
  private roomSpot(room: { x: number; z: number }, step: number): Point {
    const offsets: readonly [number, number][] = [
      [1.45, -5.6],
      [0.15, -5.3],
      [-1.35, -5.6],
      [0.2, -4.1],
      [1.45, -4.2],
    ];
    const [dx, z] = offsets[Math.abs(step) % offsets.length];
    return { x: room.x + dx, z };
  }

  showSnapshot(snapshot: Snapshot, onDrawn?: () => void): void {
    const last = this.snapshot;
    this.snapshot = snapshot;
    const topFrame = snapshot.status === 'terminated' ? undefined : snapshot.frames.at(-1);
    const top = topFrame?.fn;
    const fileBase = topFrame?.file?.split('/').pop();
    const room =
      top === undefined
        ? undefined
        : this.layout.rooms.find(
            (item) =>
              item.name === top ||
              (fileBase !== undefined && item.name === `${fileBase}:${top}`) ||
              item.name.endsWith(`:${top}`),
          ) ?? this.layout.rooms[0];
    const position = this.resident.object.position;
    const showResident = this.mode === 'night' && room !== undefined;
    this.resident.object.visible = showResident;
    this.player.object.visible = !(showResident && this.follow);
    if (room) {
      const targetSpot = this.roomSpot(room, snapshot.step);
      if (room.name !== this.residentRoom) {
        if (!this.residentRoom || !last || Math.abs(snapshot.step - last.step) > 8 || this.motion.matches) {
          this.residentRoute = [];
          position.set(targetSpot.x, 0, targetSpot.z);
          if (this.follow) this.followPoint.copy(position);
        } else {
          this.residentRoute = roomRoute(position, room);
          this.residentRoute.push(targetSpot);
        }
      } else if (last !== undefined && snapshot.step !== last.step) {
        // Stepping within the same function: walk to the next station inside the room.
        if (this.motion.matches || Math.abs(snapshot.step - last.step) > 8) {
          this.residentRoute = [];
          position.set(targetSpot.x, 0, targetSpot.z);
        } else {
          this.residentRoute = [targetSpot];
        }
      }
    } else {
      this.residentRoute = [];
    }
    this.residentRoom = room?.name;
    if (snapshot.heap !== last?.heap || snapshot.status !== last?.status) this.drawPlots();
    if (onDrawn) this.frameRendered = onDrawn;
  }

  // Places the explorer directly inside a function room (used when the editor cursor moves
  // to another function) without walking across the hall or stealing editor focus.
  placeInRoom(name: string): void {
    const room = this.layout.rooms.find(item => item.name === name);
    if (!room) return;
    this.walkRoute = [];
    this.keys.clear();
    this.player.object.position.set(room.x, 0, room.z);
    this.player.object.rotation.y = Math.PI * 0.16;
    this.followPoint.copy(this.player.object.position);
  }

  goTo(name: string, focus = true): void {
    this.actions.explore();
    const room = this.layout.rooms.find(item => item.name === name);
    if (room) {
      const from = this.player.object.position;
      // For faraway rooms in a multi-file project, step into the hall near the room's door
      // and walk through the doorway so editor-cursor navigation feels responsive.
      if (Math.abs(room.x - from.x) > 24 && from.z <= 2) {
        this.player.object.position.set(room.x - Math.sign(room.x - from.x) * 2.2, 0, 0);
        this.walkRoute = roomRoute(this.player.object.position, room);
      } else {
        const hall = { x: this.layout.east, z: 0 };
        this.walkRoute = from.z > 2
          ? [{ x: hall.x, z: from.z }, hall, ...roomRoute(hall, room)]
          : roomRoute(from, room);
      }
    }
    if (focus) this.host.focus({ preventScroll: true });
  }

  goToGraveyard(): void {
    this.actions.explore();
    const from = this.player.object.position;
    const east = this.layout.east;
    if (from.z > this.layout.crypt.back) {
      this.walkRoute = [{ x: east, z: from.z }, { x: east, z: 13.45 }];
    } else if (from.z > 2) {
      this.walkRoute = [{ x: east, z: from.z }, { x: east, z: 13.45 }];
    } else {
      this.walkRoute = [];
      if (from.z < -2) this.walkRoute.push(...roomExit(from));
      this.walkRoute.push({ x: east, z: 0 }, { x: east, z: 13.45 });
    }
    this.host.focus({ preventScroll: true });
  }

  resetView(): void {
    this.walkRoute = [];
    const spawn = this.layout.rooms[0];
    this.player.object.position.set(spawn?.x ?? 0, 0, spawn?.z ?? 0);
    this.player.object.rotation.y = Math.PI * 0.16;
    this.followPoint.copy(this.player.object.position);
  }

  editPage(delta: number): void {
    this.page += delta;
    this.drawPlots();
  }

  interact = (): void => {
    const target = this.target;
    if (!target) return;
    this.player.play('interact');
    this.actUntil = this.clock + 0.7;
    switch (target.kind) {
      case 'door':
        if (this.unlocked.has(target.name)) this.unlocked.delete(target.name);
        else this.unlocked.add(target.name);
        break;
      case 'resident':
      case 'room':
        this.actions.source(target.name);
        break;
      case 'heap':
        this.actions.inspect(target.label + ' · ' + target.status);
        this.actions.source(target.block.allocFn, target.block.allocLine);
        break;
    }
  };

  private drawPlots(): void {
    this.plots.clear();
    this.plotTargets = [];
    const blocks = this.snapshot?.heap ?? [];
    const pages = Math.max(1, Math.ceil(blocks.length / PLOTS_PER_PAGE));
    this.page = Math.max(0, Math.min(pages - 1, this.page));
    const start = this.page * PLOTS_PER_PAGE;
    for (let i = start; i < Math.min(start + PLOTS_PER_PAGE, blocks.length); i++) {
      const block = blocks[i];
      const position = plotPosition(this.layout, i, start / 4);
      const leak = !block.freed && this.snapshot?.status === 'terminated';
      const status = block.freed ? 'Released' : leak ? 'Live at exit' : 'Allocated';
      this.plotTargets.push({ position, block, status });
      const ground = prop(this.assets, 'plot', [1.42, 0.1, 1.55]);
      ground.position.set(position.x, -CRYPT_DEPTH, position.z);
      const head = prop(this.assets, block.freed ? 'broken' : 'cross', [0.78, block.freed ? 0.38 : 0.98]);
      head.position.set(position.x, -CRYPT_DEPTH, position.z - 0.61);
      this.plots.add(ground, head);
      if (leak) {
        const ghost = prop(this.assets, 'ghost', [0.69]);
        ghost.position.set(position.x, -CRYPT_DEPTH + 0.45, position.z);
        this.plots.add(ghost);
      }
    }
  }

  private keyDown = (e: KeyboardEvent): void => {
    if (e.target !== this.host || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.code === KEY_CODE.KeyE) {
      e.preventDefault();
      if (!e.repeat) this.interact();
    } else if (e.code === KEY_CODE.Space) {
      e.preventDefault();
    } else if (KEYS.has(e.code)) {
      e.preventDefault();
      if (this.follow || this.walkRoute.length) this.actions.explore();
      this.walkRoute.length = 0;
      this.keys.add(e.code);
    }
  };

  private keyUp = (e: KeyboardEvent): void => { this.keys.delete(e.code); };
  private clearInput = (): void => { this.keys.clear(); };

  private fit(): void {
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    const half = 5.15 / this.zoom;
    const span = half * this.width / this.height;
    Object.assign(this.camera, {
      left: -span, right: span, top: half, bottom: -half, near: 0.1, far: 70,
    });
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  private advanceRoute(actor: ManorActor, path: Point[], distance: number, collide: boolean): boolean {
    const next = path[0];
    if (!next) return false;
    const p = actor.object.position;
    const dx = next.x - p.x, dz = next.z - p.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 0.055) {
      path.shift();
      return false;
    }
    const step = Math.min(distance, gap) / gap;
    return this.move(actor, dx * step, dz * step, collide);
  }

  private move(actor: ManorActor, dx: number, dz: number, collide: boolean): boolean {
    const p = actor.object.position;
    const x = !collide || walkable(this.layout, this.open, p.x + dx, p.z) ? dx : 0;
    p.x += x;
    const z = !collide || walkable(this.layout, this.open, p.x, p.z + dz) ? dz : 0;
    p.z += z;
    p.y = floorHeight(this.layout, p.x, p.z);
    if (Math.abs(x) + Math.abs(z) > 0.0001) {
      const turn = Math.atan2(x, z) - actor.object.rotation.y;
      actor.object.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.32;
      return true;
    }
    return false;
  }

  private findTarget(): void {
    const following = this.follow && this.resident.object.visible;
    const { x, z } = following ? this.resident.object.position : this.player.object.position;
    let distance = 1.54;
    let candidate: Target | undefined;
    const room = this.layout.rooms.find(item => contains(item.bounds, x, z));
    let where = room ? room.name + '()' : 'Main corridor';
    if (z > this.layout.crypt.back) where = 'Heap graveyard';
    else if (z > this.layout.stairs.back) where = 'Crypt stairs';
    else if (z > this.layout.garden.back) where = 'Walled garden';

    for (const { room: door } of this.building?.doors ?? []) {
      const gap = Math.hypot(x - door.x, z - door.door.z);
      if (gap >= distance) continue;
      distance = gap;
      const verb = this.unlocked.has(door.name) ? 'Close' : 'Open';
      candidate = { kind: 'door', label: verb + ' ' + door.name + '() door', name: door.name };
    }
    if (room && Math.hypot(x - room.bench.x, z - room.bench.z) < distance) {
      candidate = { kind: 'room', label: 'Inspect ' + room.name + '() workbench', name: room.name };
      distance = Math.hypot(x - room.bench.x, z - room.bench.z);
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
    if (following) candidate = undefined;
    this.target = candidate;
    const heaps = this.snapshot?.heap.length ?? 0;
    const pages = Math.max(1, Math.ceil(heaps / PLOTS_PER_PAGE));
    const offer = candidate?.kind === 'heap'
      ? candidate.label + ' · ' + candidate.status : candidate?.label ?? '';
    const key = where + offer + this.page + heaps;
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.actions.hud({ where, offer, page: this.page, pages, heaps });
    }
  }

  private frame = (ms: number): void => {
    const time = ms / 1000;
    const dt = Math.min(0.035, time - this.clock);
    this.clock = time;
    if (!this.building) return;

    const player = this.player.object.position;
    const resident = this.resident.object.position;
    for (const door of this.building.doors) {
      const { x, z } = door.room.door;
      const guide = this.walkRoute.length > 0 && Math.abs(x - player.x) < 1.35;
      const npc = this.resident.object.visible && Math.hypot(x - resident.x, z - resident.z) < 1.35;
      const occupied = Math.abs(x - player.x) < 0.9 && Math.abs(z - player.z) < 0.32;
      const open = this.unlocked.has(door.room.name) || guide || npc || occupied;
      door.panel.rotation.y = MathUtils.damp(door.panel.rotation.y, open ? -1.4 : 0, 14, dt);
      if (open) this.open.add(door.room.name);
      else this.open.delete(door.room.name);
    }

    const forward = Number(this.keys.has(KEY_CODE.KeyW) || this.keys.has(KEY_CODE.ArrowUp));
    const back = Number(this.keys.has(KEY_CODE.KeyS) || this.keys.has(KEY_CODE.ArrowDown));
    const left = Number(this.keys.has(KEY_CODE.KeyA) || this.keys.has(KEY_CODE.ArrowLeft));
    const right = Number(this.keys.has(KEY_CODE.KeyD) || this.keys.has(KEY_CODE.ArrowRight));
    const dx = right - left, dz = back - forward;
    const jog = this.keys.has(KEY_CODE.ShiftLeft) || this.keys.has(KEY_CODE.ShiftRight);
    const speed = (jog ? 5.3 : 3.25) * dt / Math.max(1, Math.hypot(dx, dz));
    const walking = dx || dz ? this.move(this.player, dx * speed, dz * speed, true)
      : this.advanceRoute(this.player, this.walkRoute, 4.3 * dt, true);
    const executing = this.advanceRoute(this.resident, this.residentRoute, 5.7 * dt, false);
    if (walking || time >= this.actUntil) this.player.play(walking ? jog ? 'run' : 'walk' : 'idle');
    this.resident.play(executing ? 'residentWalk' : 'resident');
    this.player.mixer.update(dt);
    if (this.resident.object.visible) this.resident.mixer.update(dt);

    const focus = this.follow && this.resident.object.visible ? resident : player;
    this.followPoint.lerp(focus, this.motion.matches ? 1 : 1 - Math.exp(-6 * dt));
    this.viewTarget.copy(this.followPoint);
    this.viewTarget.y += 0.68;
    this.viewTarget.z -= 1.45;
    this.camera.position.copy(this.viewTarget);
    this.camera.position.addScaledVector(CAMERA_OFFSET, 1);
    this.camera.lookAt(this.viewTarget);
    const eye = this.camera.position;
    for (const door of this.building.doors) {
      const depth = door.room.door.z;
      const t = (depth - focus.z) / (eye.z - focus.z);
      const across = focus.x + (eye.x - focus.x) * t;
      const height = focus.y + 0.95 + (eye.y - focus.y - 0.95) * t;
      const obscured = t > 0 && t < 1 && height < 2.8 && Math.abs(across - door.room.x) < 1.55;
      const opacity = obscured ? 0.23 : 1;
      door.opacity = this.motion.matches ? opacity : MathUtils.damp(door.opacity, opacity, 12, dt);
      for (const material of door.cutaway) {
        material.opacity = door.opacity;
        material.depthWrite = door.opacity > 0.985;
      }
    }
    this.signal.position.set(resident.x, resident.y + 0.7, resident.z + 0.2);
    this.signal.intensity = this.resident.object.visible ? 1.75 : 0;
    this.moon.target.position.copy(this.followPoint);
    this.moon.position.copy(this.followPoint).add(LIGHT_OFFSET);
    const cameraX = this.followPoint.x;
    for (const bay of this.building.bays) bay.group.visible = Math.abs(cameraX - bay.x) < 22;
    const stageLamps = this.building.lamps;
    for (let i = 0; i < this.lamps.length; i++) {
      const lamp = this.lamps[i];
      let best: Vector3 | undefined;
      let score = Infinity;
      for (const point of stageLamps) {
        let used = false;
        for (let prior = 0; prior < i; prior++) used ||= this.lamps[prior].position.equals(point);
        if (used) continue;
        const next = point.distanceToSquared(this.followPoint);
        if (next < score) { best = point; score = next; }
      }
      if (best) lamp.position.copy(best);
      lamp.intensity = best ? 11 + (this.motion.matches ? 0 : 1.8 * Math.sin(time * 8 + i)) : 0;
    }
    this.dust.position.set(cameraX, 0, this.followPoint.z);
    this.dust.rotation.y = this.motion.matches ? 0 : time * 0.043;
    if (time - this.lastTargetAt > 0.09) {
      this.findTarget();
      this.lastTargetAt = time;
    }
    this.renderer.render(this.scene, this.camera);
    this.frameRendered?.();
    this.frameRendered = undefined;
  };

  dispose(): void {
    this.abort.abort();
    this.resize.disconnect();
    this.renderer.setAnimationLoop(null);
    this.renderer.domElement.remove();
    this.renderer.dispose();
    this.moon.shadow.dispose();
    this.dust.geometry.dispose();
    this.dust.material.dispose();
    disposeModels(this.scene, this.assets.rig, this.assets.explorer, ...[...this.assets.assets.values()].map(asset => asset.object));
  }
}

const CAMERA_OFFSET = new Vector3(4.35, 7.65, 9.3);
const LIGHT_OFFSET = new Vector3(-4, 11, -6);
