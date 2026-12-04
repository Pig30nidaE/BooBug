import {
  Box3, BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, LineBasicMaterial, LineLoop, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, RingGeometry, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import { curbCells, solidRuns } from './flow-grid.ts';
import { BAY, CRYPT_DEPTH, type Layout, type Point, type Room } from './manor-layout.ts';
import { prop } from './manor-models.ts';
import type { ManorAssets, Model, Size } from './manor-models.ts';
import type { RoomPlan, RoomStation, StationKind } from './room-plan.ts';
import { ROOM_PURPOSE_LABELS } from '../state/manor-rooms.ts';
import type { RoomPurpose } from '../state/manor-rooms.ts';

const WORK_AREAS: Record<RoomPurpose, readonly [string, string, string]> = {
  entry: ['INPUT', 'RESULT', 'VARIABLES & CALLS'],
  memory: ['SIZE', 'RETURN', 'ALLOCATE STORAGE'],
  control: ['CONDITION', 'RETURN', 'COMPARE & CHANGE'],
  output: ['VALUE', 'RETURN', 'WRITE OUTPUT'],
  study: ['INPUT', 'RETURN', 'EDIT FUNCTION'],
};

export interface Door {
  room: Room;
  panel: Object3D;
}

export interface Cutaway {
  bounds: Box3;
  materials: Material[];
  opacity: number;
}

export interface BranchVisual {
  readonly room: string;
  readonly headerLine: number;
  readonly thenMats: MeshStandardMaterial[];
  readonly elseMats: MeshStandardMaterial[];
}

export interface VariableBadge {
  readonly room: string;
  readonly varName: string;
  readonly line: number;
  readonly kind: StationKind;
  readonly sprite: Sprite;
  readonly baseLabel: string;
}

export interface ReturnBadge {
  readonly room: string;
  readonly line: number;
  readonly sprite: Sprite;
  readonly baseLabel: string;
  readonly staticCaller?: string;
}

export interface ManorBay {
  readonly x: number;
  readonly z: number;
  readonly half: number;
  readonly depth: number;
  readonly group: Group;
}

export interface LazyRoomInterior {
  readonly group: Group;
  built: boolean;
  ensureBuilt(): void;
  rebuild(nextPlan: RoomPlan, nextRoom: Room): void;
}

const ROAD_WIDTH = 0.78;
const CURB_HEIGHT = 0.28;
const CURB_MATERIAL = new MeshStandardMaterial({ color: 0x6b6f8c, roughness: 0.8 });
const OFF_PATH_MATERIAL = new MeshStandardMaterial({ color: 0x0c0e18, roughness: 1 });

const KIND_ACCENT: Record<StationKind, string> = {
  decl: '#38bdf8',
  assign: '#94a3b8',
  alloc: '#2dd4bf',
  free: '#f59e0b',
  loop: '#c084fc',
  branch: '#fbbf24',
  call: '#60a5fa',
  return: '#f472b6',
};

const KIND_TAG: Record<StationKind, string> = {
  decl: 'VAR',
  assign: 'SET',
  alloc: 'MALLOC',
  free: 'FREE',
  loop: 'LOOP',
  branch: 'IF',
  call: 'CALL',
  return: 'RETURN',
};

function drawBadgeCanvas(
  tag: string,
  title: string,
  accent: string,
  highlight = false,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = highlight ? 'rgba(14, 28, 36, 0.92)' : 'rgba(10, 13, 22, 0.78)';
    ctx.beginPath();
    ctx.roundRect(4, 4, 272, 68, 12);
    ctx.fill();
    ctx.strokeStyle = highlight ? accent : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = highlight ? 3.5 : 2;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, 16, 23, 248);

    ctx.fillStyle = highlight ? '#f8fafc' : '#cbd5e1';
    ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(title, 16, 51, 248);
  }
  return canvas;
}

export function createBillboard(
  tag: string,
  title: string,
  accent: string,
  scaleX = 1.12,
  scaleY = 0.31,
  highlight = false,
): Sprite {
  const canvas = drawBadgeCanvas(tag, title, accent, highlight);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new Sprite(material);
  sprite.scale.set(scaleX, scaleY, 1);
  return sprite;
}

export function updateBillboard(
  sprite: Sprite,
  tag: string,
  title: string,
  accent: string,
  highlight = false,
): void {
  const key = `${tag}\0${title}\0${accent}\0${highlight ? 1 : 0}`;
  if (sprite.userData.badgeKey === key) return;
  sprite.userData.badgeKey = key;
  const mat = sprite.material;
  if (!(mat instanceof SpriteMaterial)) return;
  const oldMap = mat.map;
  const canvas = drawBadgeCanvas(tag, title, accent, highlight);
  const nextMap = new CanvasTexture(canvas);
  nextMap.colorSpace = SRGBColorSpace;
  nextMap.needsUpdate = true;
  mat.map = nextMap;
  mat.needsUpdate = true;
  oldMap?.dispose();
}

function createPlaque(
  title: string,
  subtitle: string,
  accent: string,
  width: number,
  depth: number,
): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(13, 17, 29, 0.92)';
    ctx.fillRect(4, 4, 272, 88);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 268, 84);
    ctx.fillStyle = accent;
    ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 18, 33, 244);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(subtitle, 18, 68, 244);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(new PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function addRoad(assets: ManorAssets, parent: Group, ax: number, az: number, bx: number, bz: number): void {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.02) return;
  const slab = prop(assets, 'stone', [ROAD_WIDTH, 0.035, len + 0.02]);
  slab.position.set((ax + bx) / 2, 0.004, (az + bz) / 2);
  slab.rotation.y = Math.atan2(bx - ax, bz - az);
  parent.add(slab);
  const joint = prop(assets, 'stone', [ROAD_WIDTH, 0.035, ROAD_WIDTH]);
  joint.position.set(bx, 0.004, bz);
  joint.rotation.y = Math.PI / 4;
  parent.add(joint);
}

function addRoadGlow(parent: Group, points: readonly Point[], material: MeshStandardMaterial): void {
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.02) continue;
    const strip = new Mesh(new BoxGeometry(0.14, 0.012, len), material);
    strip.position.set((a.x + b.x) / 2, 0.045, (a.z + b.z) / 2);
    strip.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    parent.add(strip);
  }
}

function makeBranchLanternGlow(color: number, emissiveIntensity: number): { mesh: Mesh; material: MeshStandardMaterial } {
  const material = new MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    roughness: 0.4,
    transparent: true,
    opacity: 0.85,
  });
  const mesh = new Mesh(new RingGeometry(0.18, 0.34, 20), material);
  mesh.rotation.x = -Math.PI / 2;
  return { mesh, material };
}

function buildStationVisual(
  assets: ManorAssets,
  parent: Group,
  room: Room,
  hallZ: number,
  station: RoomStation,
  lamps: Vector3[],
  signs: Sprite[],
  varBadges: VariableBadge[],
  returnBadges: ReturnBadge[],
  staticCaller?: string,
): void {
  const x = station.prop.x;
  const z = station.prop.z;
  const accent = KIND_ACCENT[station.kind];
  const tag = `${KIND_TAG[station.kind]} L${station.line}`;
  const addLamp = (lx: number, ly: number, lz: number) => {
    lamps.push(new Vector3(room.x - room.side * lx, ly, hallZ - room.side * lz));
  };

  switch (station.kind) {
    case 'decl': {
      // Treasure chest along the road for variable declarations.
      const chest = prop(assets, 'chest', [0.58, 0.46]);
      chest.position.set(x, 0.02, z);
      parent.add(chest);
      const sign = createBillboard(tag, station.label, accent, 1.05, 0.29);
      sign.position.set(x, 0.96, z);
      parent.add(sign);
      signs.push(sign);
      if (station.varName) {
        varBadges.push({
          room: room.name,
          varName: station.varName,
          line: station.line,
          kind: station.kind,
          sprite: sign,
          baseLabel: station.label,
        });
      }
      break;
    }
    case 'assign': {
      const desk = prop(assets, 'desk', [0.82, 0.54, 0.5]);
      desk.position.set(x, 0, z);
      parent.add(desk);
      const candle = prop(assets, 'candle', [0.15, 0.26]);
      candle.position.set(x - 0.24, 0.54, z - 0.08);
      parent.add(candle);
      const sign = createBillboard(tag, station.label, accent, 1.05, 0.29);
      sign.position.set(x, 1.08, z);
      parent.add(sign);
      signs.push(sign);
      if (station.varName) {
        varBadges.push({
          room: room.name,
          varName: station.varName,
          line: station.line,
          kind: station.kind,
          sprite: sign,
          baseLabel: station.label,
        });
      }
      break;
    }
    case 'alloc': {
      const hw = 0.6;
      const hd = 0.38;
      const outline = new BufferGeometry();
      outline.setAttribute(
        'position',
        new Float32BufferAttribute(
          [
            x - hw, 0.03, z - hd,
            x + hw, 0.03, z - hd,
            x + hw, 0.03, z + hd,
            x - hw, 0.03, z + hd,
          ],
          3,
        ),
      );
      parent.add(new LineLoop(outline, new LineBasicMaterial({ color: 0x2dd4bf })));
      const chest = prop(assets, 'chest', [0.54, 0.42]);
      chest.position.set(x, 0.02, z);
      parent.add(chest);
      const lantern = prop(assets, 'lantern', [0.24]);
      lantern.position.set(x - 0.58, 0.04, z - 0.22);
      parent.add(lantern);
      const sign = createBillboard(tag, station.label, accent, 1.08, 0.3);
      sign.position.set(x, 0.96, z);
      parent.add(sign);
      signs.push(sign);
      if (station.varName) {
        varBadges.push({
          room: room.name,
          varName: station.varName,
          line: station.line,
          kind: station.kind,
          sprite: sign,
          baseLabel: station.label,
        });
      }
      break;
    }
    case 'free': {
      const marker = prop(assets, 'broken', [0.44, 0.38]);
      marker.position.set(x, 0.04, z);
      parent.add(marker);
      const sign = createBillboard(tag, station.label, accent, 1.05, 0.29);
      sign.position.set(x, 0.92, z);
      parent.add(sign);
      signs.push(sign);
      break;
    }
    case 'loop': {
      const post = prop(assets, 'lantern', [0.38]);
      post.position.set(x, 0.05, z);
      parent.add(post);
      addLamp(x, 0.56, z);
      const sign = createBillboard(tag, station.label, accent, 1.18, 0.32);
      sign.position.set(x, 1.1, z);
      parent.add(sign);
      signs.push(sign);
      break;
    }
    case 'branch': {
      const shrine = prop(assets, 'shrine', [0.72, 0.72]);
      shrine.position.set(x, 0.02, z);
      parent.add(shrine);
      const sign = createBillboard(tag, station.label, accent, 1.24, 0.34);
      sign.position.set(x, 1.28, z);
      parent.add(sign);
      signs.push(sign);
      break;
    }
    case 'call': {
      const doorway = prop(assets, 'doorway', [1.38, 1.58, 0.36]);
      doorway.position.set(x, 0, z);
      doorway.rotation.y = station.prop.x < 0 ? Math.PI / 2 : 0;
      parent.add(doorway);
      const portal = new Mesh(
        new BoxGeometry(0.84, 0.04, 0.54),
        new MeshStandardMaterial({
          color: 0x2563eb,
          emissive: 0x3b82f6,
          emissiveIntensity: 0.45,
          roughness: 0.35,
        }),
      );
      portal.position.set(x, 0.02, z);
      parent.add(portal);
      const sign = createBillboard(
        `ENTER L${station.line}`,
        `${station.callTarget ?? 'fn'}()`,
        '#60a5fa',
        1.18,
        0.34,
        true,
      );
      sign.position.set(x, 1.88, z);
      parent.add(sign);
      signs.push(sign);
      break;
    }
    case 'return': {
      // Place the return arch centered at the end of the road rather than offset to the left side.
      const rx = station.stand.x;
      const rz = station.stand.z - 0.48;
      const exitArch = prop(assets, 'gardenArch', [1.46, 1.68, 0.38]);
      exitArch.position.set(rx, 0, rz);
      parent.add(exitArch);
      const isTailCall = station.callTarget !== undefined;
      const padColor = isTailCall ? 0x60a5fa : 0xf472b6;
      const pad = new Mesh(
        new RingGeometry(0.3, 0.44, 28),
        new MeshBasicMaterial({ color: padColor, side: DoubleSide, transparent: true, opacity: 0.72 }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(rx, 0.04, rz);
      parent.add(pad);
      const exitTag = isTailCall
        ? `ENTER ${station.callTarget}() · L${station.line}`
        : staticCaller ? `RETURN → ${staticCaller}()` : `RETURN L${station.line}`;
      const sign = createBillboard(
        exitTag,
        station.label,
        isTailCall ? '#60a5fa' : '#f472b6',
        1.26,
        0.34,
        true,
      );
      sign.position.set(rx, 1.94, rz);
      parent.add(sign);
      signs.push(sign);
      if (!isTailCall) {
        returnBadges.push({
          room: room.name,
          line: station.line,
          sprite: sign,
          baseLabel: station.label,
          ...(staticCaller ? { staticCaller } : {}),
        });
      }
      break;
    }
  }
}

function buildFlowInterior(
  assets: ManorAssets,
  group: Group,
  room: Room,
  hallZ: number,
  plan: RoomPlan,
  lamps: Vector3[],
  signs: Sprite[],
  branchVisuals: BranchVisual[],
  varBadges: VariableBadge[],
  returnBadges: ReturnBadge[],
  staticCaller?: string,
): void {
  const addLamp = (lx: number, ly: number, lz: number) => {
    lamps.push(new Vector3(room.x - room.side * lx, ly, hallZ - room.side * lz));
  };

  // Entrance floor plaque right inside the front doorway.
  const range = `L${plan.startLine}–${plan.endLine} · ${plan.stations.length} lines`;
  const titlePlaque = createPlaque(`IN: ${plan.room}()`, range, '#76e4ca', 1.95, 0.62);
  titlePlaque.position.set(0, 0.03, -2.55);
  group.add(titlePlaque);

  // Dark sunken off-path floor + low curb along every corridor edge.
  const grid = plan.grid;
  const runs = solidRuns(grid);
  const m = new Matrix4();
  if (runs.length > 0) {
    const dark = new InstancedMesh(new BoxGeometry(1, 1, 1), OFF_PATH_MATERIAL, runs.length);
    runs.forEach((run, i) => {
      m.makeScale(run.width, 0.02, grid.cell);
      m.setPosition(run.x, 0.012, run.z);
      dark.setMatrixAt(i, m);
    });
    dark.receiveShadow = true;
    group.add(dark);
  }
  const curbs = curbCells(grid);
  if (curbs.length > 0) {
    const curb = new InstancedMesh(new BoxGeometry(1, 1, 1), CURB_MATERIAL, curbs.length);
    curbs.forEach((c, i) => {
      m.makeScale(grid.cell, CURB_HEIGHT, grid.cell);
      m.setPosition(c.x, CURB_HEIGHT / 2, c.z);
      curb.setMatrixAt(i, m);
    });
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);
  }

  for (const branch of plan.branches) {
    for (const lane of [branch.thenPoint, branch.elsePoint]) {
      addLamp(lane.x, 1.1, lane.z);
    }
  }
  plan.stations.forEach((st, i) => {
    if (i % 3 === 0) addLamp(st.stand.x, 1.2, st.stand.z);
  });

  // Continuous stone road along every flow segment.
  for (const edge of plan.edges) {
    addRoad(assets, group, edge.a.x, edge.a.z, edge.b.x, edge.b.z);
  }

  // Loop corner lanterns.
  for (const loop of plan.loops) {
    const corner = prop(assets, 'lantern', [0.34]);
    corner.position.set(loop.corner.x, 0.02, loop.corner.z);
    group.add(corner);
    addLamp(loop.corner.x, 0.5, loop.corner.z);
  }

  // Branch forks: glowing centre lines + TRUE / FALSE signs.
  for (const branch of plan.branches) {
    const thenMat = new MeshStandardMaterial({
      color: 0x0b1220, emissive: 0x38bdf8, emissiveIntensity: 0.3, roughness: 0.6,
    });
    const elseMat = new MeshStandardMaterial({
      color: 0x0b1220, emissive: 0xf59e0b, emissiveIntensity: 0.25, roughness: 0.6,
    });
    addRoadGlow(group, branch.thenPath, thenMat);
    addRoadGlow(group, branch.elsePath, elseMat);

    const dir = Math.sign(branch.thenPoint.z - branch.origin.z) || -1;
    const signZ = branch.thenPoint.z + dir * 0.2;
    const thenSign = createBillboard('TRUE', 'then', '#38bdf8', 0.62, 0.2);
    thenSign.position.set(branch.thenPoint.x, 0.72, signZ);
    const elseSign = createBillboard('FALSE', 'else', '#f59e0b', 0.62, 0.2);
    elseSign.position.set(branch.elsePoint.x, 0.72, signZ);
    group.add(thenSign, elseSign);
    signs.push(thenSign, elseSign);

    const thenGlow = makeBranchLanternGlow(0x38bdf8, 0.25);
    thenGlow.mesh.position.set(branch.thenPoint.x, 0.05, branch.thenPoint.z);
    const elseGlow = makeBranchLanternGlow(0xf59e0b, 0.2);
    elseGlow.mesh.position.set(branch.elsePoint.x, 0.05, branch.elsePoint.z);
    group.add(thenGlow.mesh, elseGlow.mesh);

    branchVisuals.push({
      room: room.name,
      headerLine: branch.headerLine,
      thenMats: [thenMat, thenGlow.material],
      elseMats: [elseMat, elseGlow.material],
    });
  }

  // Place each code line's 3D prop + billboard along the road.
  for (const station of plan.stations) {
    buildStationVisual(assets, group, room, hallZ, station, lamps, signs, varBadges, returnBadges, staticCaller);
  }
}

export function buildManor(
  assets: ManorAssets, layout: Layout, purposes: ReadonlyMap<string, RoomPurpose>,
) {
  const root = new Group();
  const bays: ManorBay[] = [];
  const doors: Door[] = [];
  const occluders: Object3D[] = [];
  const signs: Sprite[] = [];
  const lamps: Vector3[] = [];
  const hatches = new Map<string, Group>();
  const branchVisuals: BranchVisual[] = [];
  const varBadges: VariableBadge[] = [];
  const returnBadges: ReturnBadge[] = [];
  const interiors = new Map<string, LazyRoomInterior>();
  const mistGeometry = new PlaneGeometry(1, 1);
  const roomMist: { name: string; group: Group; material: ShaderMaterial }[] = [];
  const { east, rooms } = layout;
  const staticCallers = new Map<string, string>();
  for (const caller of rooms) {
    for (const st of caller.plan?.stations ?? []) {
      if ((st.kind !== 'call' && st.kind !== 'return') || !st.callTarget) continue;
      const target = rooms.find(r => r.name === st.callTarget || r.name.endsWith(':' + st.callTarget));
      if (target && !staticCallers.has(target.name)) {
        staticCallers.set(target.name, caller.name);
      }
    }
  }
  const place = (
    parent: Group, model: Model, x: number, y: number, z: number, size: Size, turn = 0,
  ) => {
    const object = prop(assets, model, size);
    object.position.set(x, y, z);
    object.rotation.y = turn;
    parent.add(object);
    return object;
  };
  const floor = (
    parent: Group, model: Model, x: number, y: number, z: number, w: number, depth: number,
  ) => place(parent, model, x, y - 0.17, z, [w, 0.17, depth]);
  const lamp = (parent: Group, x: number, y: number, z: number) => {
    place(parent, 'candle', x, y, z, [0.27, 0.48]);
    lamps.push(new Vector3(x, y + 0.51, z));
  };
  const cutaway = <T extends Object3D>(object: T): T => {
    occluders.push(object);
    return object;
  };
  const wall = (parent: Group, x: number, z: number, w: number, turn = 0, h = 2.9) =>
    cutaway(place(parent, h < 1.5 ? 'lowWall' : 'wall', x, 0, z, [w, h, 0.37], turn));

  for (const wing of layout.wings) {
    for (let left = wing.bounds.left; left < wing.bounds.right; left += BAY) {
      const width = Math.min(BAY, wing.bounds.right - left);
      const x = left + width / 2;
      const group = new Group();
      root.add(group);
      bays.push({ x, z: wing.z, half: width / 2, depth: 4, group });
      floor(group, 'stone', x, 0, wing.z, width, 4);
      place(group, 'medallion', x, 0.005, wing.z, [1.96, 0.026, 1.96]);
      if (!layout.rooms.some(room => room.wing === wing.index && room.side === -1 &&
          Math.abs(x - room.x) < room.half + 2)) {
        lamp(group, x, 0, wing.z - 1.55);
      }
    }
    for (const x of [layout.west, east]) {
      const group = new Group();
      root.add(group);
      bays.push({ x, z: wing.z, half: 2, depth: 4, group });
      const marker = manorSign(wing.index === 0 ? (x === east ? 'GARDEN ↓' : 'ENTRY WING') : 'WING ' + (wing.index + 1), true);
      marker.position.set(x, 2.28, wing.z);
      group.add(marker);
      signs.push(marker);
      place(group, 'standingLight', x + (x === east ? 1.55 : -1.55), 0, wing.z - 1.48, [0.38, 1.5]);
      lamps.push(new Vector3(x + (x === east ? 1.55 : -1.55), 1.37, wing.z - 1.48));
      if (wing.index === 0) continue;
      const prevZ = layout.wings[wing.index - 1].z;
      const span = prevZ - wing.z;
      const segments = Math.max(1, Math.ceil((span - 4) / 6));
      const segLen = (span - 4) / segments;
      for (let s = 0; s < segments; s++) {
        const z = wing.z + 2 + segLen * (s + 0.5);
        const crossing = new Group();
        root.add(crossing);
        bays.push({ x, z, half: 2, depth: segLen, group: crossing });
        floor(crossing, 'stone', x, 0, z, 4, segLen);
        for (const offset of [-2.05, 2.05]) {
          place(crossing, 'iron', x + offset, 0, z, [Math.max(1, segLen - 0.3), 0.66, 0.19], Math.PI / 2);
        }
        lamp(crossing, x - 1.54, 0, z);
      }
    }
  }

  for (const room of rooms) {
    const purpose = purposes.get(room.name) ?? 'study';
    const hallZ = layout.wings[room.wing].z;
    const x = 0;
    const half = room.half;
    const depth = room.depth;
    const backZ = -2 - depth;
    const midZ = -2 - depth / 2;
    const group = new Group();
    group.position.set(room.x, 0, hallZ);
    group.rotation.y = room.side === 1 ? Math.PI : 0;
    root.add(group);
    bays.push({ x: room.x, z: room.z, half, depth, group });
    // Horizontal layers stay inside the room and are depth-tested against its contents.
    // Each room owns its opacity, while all layers share one geometry.
    const mist = new Group();
    const mistMaterial = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: { strength: { value: 1 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float strength;
        varying vec2 vUv;
        void main() {
          vec2 edge = min(vUv, 1.0 - vUv);
          float softness = smoothstep(0.0, 0.08, edge.x) * smoothstep(0.0, 0.08, edge.y);
          float cloud = 0.88 + 0.12 * sin(vUv.x * 19.0 + sin(vUv.y * 13.0)) * cos(vUv.y * 17.0);
          gl_FragColor = vec4(0.035, 0.04, 0.075, strength * softness * cloud * 0.72);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    for (const height of [0.3, 1.15, 2.05, 3.0]) {
      const layer = new Mesh(mistGeometry, mistMaterial);
      layer.rotation.x = -Math.PI / 2;
      layer.position.set(0, height, midZ);
      layer.scale.set(half * 2 - 0.16, depth - 0.16, 1);
      mist.add(layer);
    }
    group.add(mist);
    const mistState = { name: room.name, group: mist, material: mistMaterial };
    group.userData.roomMist = mistState;
    roomMist.push(mistState);
    const material = purpose === 'memory' || purpose === 'control' ? 'stone' : 'wood';

    const backPiece = Math.max(0.2, half - 1.65);
    const frontPiece = Math.max(0.2, half - 1.435 + 0.03);

    if (room.plan) {
      floor(group, material, 0, 0, midZ, half * 2, depth);
      const hatchStub = new Group();
      group.add(hatchStub);
      hatches.set(room.name, hatchStub);
    } else {
      // Four floor sections leave a real shaft beneath the removable hatch.
      floor(group, material, -1.5125, 0, -5.9, 4.575, 7.8);
      floor(group, material, 3.1625, 0, -5.9, 1.275, 7.8);
      floor(group, material, 1.65, 0, -8.185, 1.75, 3.23);
      floor(group, material, 1.65, 0, -3.435, 1.75, 2.87);
      hatches.set(room.name, floor(group, material, 1.65, 0, -5.72, 1.75, 1.7));
      floor(group, 'dirt', 1.65, -2.9, -5.72, 1.75, 1.7);
      for (const z of [-6.62, -4.82]) {
        place(group, 'wall', 1.65, -2.9, z, [1.9, 2.9, 0.12]);
      }
      for (const hx of [0.725, 2.575]) {
        place(group, 'wall', hx, -2.9, -5.72, [0.12, 2.9, 1.8]);
      }
    }

    wall(group, x - 1.65 - backPiece / 2, backZ, backPiece);
    wall(group, x + 1.65 + backPiece / 2, backZ, backPiece);
    cutaway(place(group, 'window', x, 0, backZ, [3.3, 2.9, 0.42]));
    wall(group, x - half, midZ, depth, Math.PI / 2, 1.12);
    wall(group, x + half, midZ, depth, Math.PI / 2, 0.85);
    wall(group, x - 1.435 - frontPiece / 2 + 0.03, -2, frontPiece, 0, 0.6);
    wall(group, x + 1.435 + frontPiece / 2 - 0.03, -2, frontPiece, 0, 0.6);
    cutaway(place(group, 'doorway', x, 0, -2, [2.87, 2.8, 0.47]));
    place(group, 'column', x - half, 0, backZ, [0.72, 3.15]);
    place(group, 'column', x + half, 0, backZ, [0.72, 3.15]);
    const pivot = new Group();
    pivot.position.set(x - 0.86, 0, -1.96);
    group.add(pivot);
    place(pivot, 'iron', 0.86, 0, 0, [1.72, 1.92, 0.17]);
    cutaway(pivot);
    doors.push({ room, panel: pivot });
    const roomSign = manorSign(room.name + '()', false);
    roomSign.position.set(x, 2.54, -1.62);
    roomSign.scale.set(2.5, 0.625, 1);
    roomSign.userData.entranceSign = true;
    group.add(roomSign);
    signs.push(roomSign);

    const localLamp = (lx: number, ly: number, lz: number) => {
      place(group, 'candle', lx, ly, lz, [0.27, 0.48]);
      lamps.push(new Vector3(room.x - room.side * lx, ly + 0.51, hallZ - room.side * lz));
    };

    if (room.plan) {
      let currentPlan = room.plan;
      let currentRoom = room;
      const interiorGroup = new Group();
      interiorGroup.visible = false;
      group.add(interiorGroup);
      const staticCaller = staticCallers.get(room.name);
      const localSigns: Sprite[] = [];
      const clearLocal = () => {
        for (const s of localSigns) {
          s.material.map?.dispose();
          s.material.dispose();
          const idx = signs.indexOf(s);
          if (idx >= 0) signs.splice(idx, 1);
        }
        localSigns.length = 0;
        for (let i = branchVisuals.length - 1; i >= 0; i--) {
          if (branchVisuals[i].room === room.name) branchVisuals.splice(i, 1);
        }
        for (let i = varBadges.length - 1; i >= 0; i--) {
          if (varBadges[i].room === room.name) varBadges.splice(i, 1);
        }
        for (let i = returnBadges.length - 1; i >= 0; i--) {
          if (returnBadges[i].room === room.name) returnBadges.splice(i, 1);
        }
        interiorGroup.clear();
      };
      const entry: LazyRoomInterior = {
        group: interiorGroup,
        built: false,
        ensureBuilt() {
          if (this.built) return;
          this.built = true;
          const before = signs.length;
          buildFlowInterior(
            assets, interiorGroup, currentRoom, hallZ, currentPlan, lamps, signs,
            branchVisuals, varBadges, returnBadges, staticCaller,
          );
          for (let i = before; i < signs.length; i++) localSigns.push(signs[i]);
        },
        rebuild(nextPlan: RoomPlan, nextRoom: Room) {
          currentPlan = nextPlan;
          currentRoom = nextRoom;
          if (!this.built) return;
          clearLocal();
          this.built = false;
          if (interiorGroup.visible) this.ensureBuilt();
        },
      };
      interiors.set(room.name, entry);
      place(group, 'lantern', x - Math.min(2.6, half - 0.6), 0.1, 1.65, [0.41]);
      lamps.push(new Vector3(room.x + Math.min(2.6, half - 0.6) * room.side, 0.58, hallZ - 1.65 * room.side));
    } else {
      const [inputArea, returnArea, workArea] = WORK_AREAS[purpose];
      for (const [label, sx, sz] of [[inputArea, -2.6, -2.7], [returnArea, 2.6, -2.7], [workArea, 0, -8.9]] as const) {
        const marker = manorSign(label, true);
        marker.position.set(sx, 0.24, sz);
        marker.scale.set(1.6, 0.4, 1);
        group.add(marker);
        signs.push(marker);
        place(group, 'medallion', sx, 0.006, sz, [0.9, 0.02, 0.9]);
      }
      place(group, purpose === 'memory' ? 'kitchen' : 'desk', x, 0, -7.5, [2.4, 1.07, 1.04]);
      place(group, 'shelf', x - 3.23, 0, -7.2, [1.75, 1.85, 0.52], -Math.PI / 2);
      place(group, 'chair', x + 3.32, 0, -8.45, [0.65], -0.65);
      place(group, purpose === 'control' ? 'banner' : 'blueBanner', 2.7, 0.95, -9.53, [0.98, 1.6]);
      const plaque = manorSign(ROOM_PURPOSE_LABELS[purpose], true);
      plaque.position.set(0, 2.3, -9.32);
      plaque.scale.set(3.3, 0.825, 1);
      group.add(plaque);
      signs.push(plaque);
      if (purpose === 'memory') {
        place(group, 'lowWall', -2.75, 0, -8.9, [1.65, 0.72, 0.25]);
        for (const offset of [-2.8, 2.8]) {
          place(group, 'chest', offset, 0, -9.35, [0.8, 0.6]);
          place(group, 'cross', offset, 0.6, -9.4, [0.35, 0.5]);
        }
      } else if (purpose === 'control') {
        for (const side of [-1, 1]) {
          for (let step = 0; step < 4; step++) {
            place(group, 'medallion', side * (0.3 + step * 0.32), 0.012,
              -3.2 - step * 0.4, [0.55, 0.024, 0.55]);
          }
        }
        place(group, 'shield', -2.8, 0.15, -9.3, [1, 1.2]);
      } else if (purpose === 'output') {
        floor(group, 'stone', 0, 0.08, -8.9, 4.2, 1.2);
        place(group, 'bench', 0, 0.08, -9.2, [2.6, 0.75]);
      } else if (purpose === 'study') {
        place(group, 'shelf', 0, 0, -9.4, [3.2, 1.55, 0.5]);
      } else {
        place(group, 'medallion', 0, 0.012, -4.1, [2.35, 0.024, 2.35]);
      }
      localLamp(x + 0.74, 1.05, -7.42);
      localLamp(x - 2.7, 0, -2.5);
      place(group, 'torch', 2.95, 0.86, -9.53, [0.26, 0.76]);
      lamps.push(new Vector3(room.x - room.side * 2.95, 1.61, hallZ + room.side * 9.53));
      place(group, 'lantern', x - 2.6, 0.1, 1.65, [0.41]);
      lamps.push(new Vector3(room.x + 2.6 * room.side, 0.58, hallZ - 1.65 * room.side));
      if (room.name === 'main') {
        place(group, 'coffin', x - 3.1, 0, -4.25, [0.8, 0.32, 1.65], 0.15);
        place(group, 'pumpkin', x + 2.8, 0, -3.24, [0.64]);
      }
    }
  }

  const outdoor = new Group();
  root.add(outdoor);
  bays.push({ x: east, z: 10, half: 6, depth: 24, group: outdoor });
  floor(outdoor, 'dirt', east, 0, 4, 7, 4);
  place(outdoor, 'gardenArch', east, 0, 2.28, [3.4, 2.95, 0.68]);
  place(outdoor, 'tree', east - 3.4, -0.2, 4.5, [3.6, 5.3]);
  place(outdoor, 'tree', east + 3.8, -0.4, 7.4, [4.6, 6.4], 1.1);
  place(outdoor, 'orangePine', east + 4.5, -0.4, 4.0, [2.4, 3.7], 0.7);
  place(outdoor, 'pumpkin', east - 1.24, 0, 2.85, [0.62]);
  place(outdoor, 'yellowPumpkin', east + 1.3, 0, 2.88, [0.47]);
  place(outdoor, 'bench', east + 2.97, 0, 4.6, [1.8, 0.92], Math.PI / 2);
  place(outdoor, 'fence', east + 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'fence', east - 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'stairs', east, -CRYPT_DEPTH, 8, [3, CRYPT_DEPTH, 4]);
  place(outdoor, 'gardenArch', east, -CRYPT_DEPTH, 10.25, [3.4, 2.7, 0.72]);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 13, 9.6, 6);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 19, 9.6, 6);
  place(outdoor, 'tree', east + 5.3, -CRYPT_DEPTH - 0.45, 17.5, [4.1, 5.8], -0.8);
  place(outdoor, 'tree', east - 5.4, -CRYPT_DEPTH - 0.45, 21, [3.8, 5]);
  place(outdoor, 'shrine', east + 2.95, -CRYPT_DEPTH, 11.9, [1.55, 1.4]);
  place(outdoor, 'mausoleum', east, -CRYPT_DEPTH - 0.2, 22.5, [4.2, 4.3]);
  place(outdoor, 'memorial', east - 3.8, -CRYPT_DEPTH, 20.7, [1.22, 0.9]);
  place(outdoor, 'round', east - 3.6, -CRYPT_DEPTH, 12.5, [0.83]);
  for (const z of [12, 16, 20]) {
    for (const sign of [-1, 1]) {
      place(outdoor, 'iron', east + sign * 4.65, -CRYPT_DEPTH, z, [4, 1.3, 0.2], Math.PI / 2);
    }
  }
  for (const sign of [-1, 1]) {
    place(outdoor, 'pumpkin', east + 4.18 * sign, -CRYPT_DEPTH, 19.9, [0.72]);
    lamp(outdoor, east + 1.9 * sign, -CRYPT_DEPTH, 10.9);
    lamp(outdoor, east + 4.02 * sign, -CRYPT_DEPTH, 16.5);
  }
  root.updateMatrixWorld(true);
  const cutaways = occluders.map((part): Cutaway => {
    const materials: Material[] = [];
    part.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const cloned = (Array.isArray(object.material) ? object.material : [object.material])
        .map(material => material.clone());
      object.material = Array.isArray(object.material) ? cloned : cloned[0];
      materials.push(...cloned);
    });
    return { bounds: new Box3().setFromObject(part), materials, opacity: 1 };
  });
  return {
    root, bays, doors, cutaways, lamps, signs, hatches, branchVisuals, varBadges,
    returnBadges, interiors, roomMist, mistGeometry,
  };
}

export function manorSign(label: string, brass: boolean): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ink = canvas.getContext('2d')!;
  ink.font = '600 39px Georgia, serif';
  const width = Math.min(376, Math.ceil(ink.measureText(label).width) + 44);
  const left = (384 - width) / 2;
  ink.fillStyle = '#211b2a';
  ink.fillRect(left, 13, width, 70);
  ink.strokeStyle = brass ? '#daae69' : '#897186';
  ink.lineWidth = 2;
  ink.strokeRect(left + 3, 16, width - 6, 64);
  ink.fillStyle = brass ? '#ffdfa0' : '#f4ddbd';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillText(label, 192, 49, width - 28);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map, depthWrite: false, fog: true, toneMapped: false }));
  sprite.scale.set(3.6, 0.9, 1);
  return sprite;
}

export function plotPosition(layout: Layout, index: number, firstRow: number): Point {
  return { x: layout.east + (index % 4 - 1.5) * 1.9, z: 14.3 + (Math.floor(index / 4) - firstRow) * 2.5 };
}
