import {
  BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, LineBasicMaterial, LineLoop, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import { curbCells, solidRuns } from './flow-grid.ts';
import { CRYPT_DEPTH, type Layout, type Point, ROOM_GAP, type Room } from './manor-layout.ts';
import { prop } from './manor-models.ts';
import type { ManorAssets, Model, Size } from './manor-models.ts';
import type { RoomPlan, RoomStation, StationKind } from './room-plan.ts';

export interface Door {
  room: Room;
  panel: Object3D;
  cutaway: Material[];
  opacity: number;
}

export interface BranchVisual {
  readonly room: string;
  readonly headerLine: number;
  readonly thenMats: MeshStandardMaterial[];
  readonly elseMats: MeshStandardMaterial[];
  readonly thenGate: Group;
  readonly elseGate: Group;
}

export interface VariableBadge {
  readonly room: string;
  readonly varName: string;
  readonly line: number;
  readonly sprite: Sprite;
  readonly baseLabel: string;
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
  return: 'EXIT',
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
    // Subtle dark-glass pill so 3D architecture stays front and center
    ctx.fillStyle = highlight ? 'rgba(14, 28, 36, 0.9)' : 'rgba(10, 13, 22, 0.72)';
    ctx.beginPath();
    ctx.roundRect(4, 4, 272, 68, 12);
    ctx.fill();
    ctx.strokeStyle = highlight ? accent : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = highlight ? 3.5 : 2;
    ctx.stroke();

    // Small muted accent dot + tag
    ctx.fillStyle = accent;
    ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, 16, 23, 248);

    // Clean code/value text
    ctx.fillStyle = highlight ? '#f8fafc' : '#cbd5e1';
    ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(title, 16, 51, 248);
  }
  return canvas;
}

// Subtle camera-facing 3D label that never obscures the manor architecture.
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

export function createPlaque(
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
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 22px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(subtitle, 18, 67, 244);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// One straight piece of the code road: a flat stone slab from A to B, plus a round slab at
// B so the corners of the path stay closed.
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

// A thin glowing line down the middle of a branch road; lit when that arm is taken.
function addRoadGlow(parent: Group, points: readonly Point[], roomX: number, material: MeshStandardMaterial): void {
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.02) continue;
    const strip = new Mesh(new BoxGeometry(0.14, 0.012, len), material);
    strip.position.set(roomX + (a.x + b.x) / 2, 0.045, (a.z + b.z) / 2);
    strip.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    parent.add(strip);
  }
}

// Subtle warm/cool floor torchlight sconce material for taken vs untaken branch corridors.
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
  roomName: string,
  roomX: number,
  station: RoomStation,
  lamps: Vector3[],
  varBadges: VariableBadge[],
): void {
  const x = roomX + station.prop.x;
  const z = station.prop.z;
  const accent = KIND_ACCENT[station.kind];
  const tag = `${KIND_TAG[station.kind]} L${station.line}`;

  switch (station.kind) {
    case 'decl':
    case 'assign': {
      // Variable workbench/pedestal
      const desk = prop(assets, 'desk', [0.82, 0.54, 0.5]);
      desk.position.set(x, 0, z);
      parent.add(desk);
      const candle = prop(assets, 'candle', [0.15, 0.26]);
      candle.position.set(x - 0.24, 0.54, z - 0.08);
      parent.add(candle);
      const sign = createBillboard(tag, station.label, accent, 1.05, 0.29);
      sign.position.set(x, 1.08, z);
      parent.add(sign);
      if (station.varName) {
        varBadges.push({
          room: roomName,
          varName: station.varName,
          line: station.line,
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
      const lantern = prop(assets, 'lantern', [0.24]);
      lantern.position.set(x - 0.62, 0.04, z - 0.22);
      parent.add(lantern);
      const sign = createBillboard(tag, station.label, accent, 1.08, 0.3);
      sign.position.set(x, 0.92, z);
      parent.add(sign);
      break;
    }
    case 'free': {
      const marker = prop(assets, 'broken', [0.44, 0.38]);
      marker.position.set(x, 0.04, z);
      parent.add(marker);
      const sign = createBillboard(tag, station.label, accent, 1.05, 0.29);
      sign.position.set(x, 0.92, z);
      parent.add(sign);
      break;
    }
    case 'loop': {
      const post = prop(assets, 'lantern', [0.38]);
      post.position.set(x, 0.05, z);
      parent.add(post);
      lamps.push(new Vector3(x, 0.56, z));
      const sign = createBillboard(tag, station.label, accent, 1.18, 0.32);
      sign.position.set(x, 1.1, z);
      parent.add(sign);
      break;
    }
    case 'branch': {
      // Crossroads lectern/shrine right in front of the twin corridor fork
      const shrine = prop(assets, 'shrine', [0.72, 0.72]);
      shrine.position.set(x, 0.02, z);
      parent.add(shrine);
      const sign = createBillboard(tag, station.label, accent, 1.24, 0.34);
      sign.position.set(x, 1.28, z);
      parent.add(sign);
      break;
    }
    case 'call': {
      // Inner doorway leading into the called function's room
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
      break;
    }
    case 'return': {
      // Separate return exit arch at the back of the room
      const exitArch = prop(assets, 'gardenArch', [1.46, 1.68, 0.38]);
      exitArch.position.set(x, 0, z);
      parent.add(exitArch);
      const pad = new Mesh(
        new RingGeometry(0.3, 0.44, 28),
        new MeshBasicMaterial({ color: 0xf472b6, side: DoubleSide, transparent: true, opacity: 0.72 }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x, 0.04, z);
      parent.add(pad);
      const sign = createBillboard(
        `EXIT L${station.line}`,
        station.label,
        '#f472b6',
        1.18,
        0.34,
        true,
      );
      sign.position.set(x, 1.94, z);
      parent.add(sign);
      break;
    }
  }
}

function buildRoomInterior(
  assets: ManorAssets,
  group: Group,
  room: Room,
  plan: RoomPlan,
  lamps: Vector3[],
  branchVisuals: BranchVisual[],
  varBadges: VariableBadge[],
): void {
  const x = room.x;

  // Entrance floor plaque right inside the front doorway.
  const range = `L${plan.startLine}–${plan.endLine} · ${plan.stations.length} lines`;
  const titlePlaque = createPlaque(`IN: ${plan.room}()`, range, '#76e4ca', 1.95, 0.62);
  titlePlaque.position.set(x, 0.03, -2.55);
  group.add(titlePlaque);

  // The road is the only lit floor: everything off the corridors is a dark, sunken-looking
  // floor, and a low curb runs along every corridor edge. An if visibly splits the road, a
  // dead-end lane visibly stops, and nothing blocks the view.
  const grid = plan.grid;
  const runs = solidRuns(grid);
  const m = new Matrix4();
  if (runs.length > 0) {
    const dark = new InstancedMesh(new BoxGeometry(1, 1, 1), OFF_PATH_MATERIAL, runs.length);
    runs.forEach((run, i) => {
      m.makeScale(run.width, 0.02, grid.cell);
      m.setPosition(x + run.x, 0.012, run.z);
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
      m.setPosition(x + c.x, CURB_HEIGHT / 2, c.z);
      curb.setMatrixAt(i, m);
    });
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);
  }

  // Candles along the corridors so the walker never steps into the dark: one at every branch
  // lane entrance, one at every loop corner (below), and one every few stations.
  for (const branch of plan.branches) {
    for (const lane of [branch.thenPoint, branch.elsePoint]) {
      lamps.push(new Vector3(x + lane.x, 1.1, lane.z));
    }
  }
  plan.stations.forEach((st, i) => {
    if (i % 3 === 0) lamps.push(new Vector3(x + st.stand.x, 1.2, st.stand.z));
  });

  // The code path on the floor: stepping stones along every flow segment.
  for (const edge of plan.edges) {
    addRoad(assets, group, x + edge.a.x, edge.a.z, x + edge.b.x, edge.b.z);
  }

  // Each loop (`while`/`for`/`do`): its return lane is part of the path above; a lantern marks
  // the corner where the lane turns back to the header.
  for (const loop of plan.loops) {
    const corner = prop(assets, 'lantern', [0.34]);
    corner.position.set(x + loop.corner.x, 0.02, loop.corner.z);
    group.add(corner);
    lamps.push(new Vector3(x + loop.corner.x, 0.5, loop.corner.z));
  }

  // Each `if / else` (and `switch`) is a fork in the road: the signpost (the header station)
  // stands in the split, the then road bends left and the else road bends right, each with
  // a glowing centre line and a TRUE / FALSE sign. The taken road lights up, the other dims.
  for (const branch of plan.branches) {
    // Dark base colour: the road's colour comes from its glow, so an untaken road fades out.
    const thenMat = new MeshStandardMaterial({
      color: 0x0b1220, emissive: 0x38bdf8, emissiveIntensity: 0.3, roughness: 0.6,
    });
    const elseMat = new MeshStandardMaterial({
      color: 0x0b1220, emissive: 0xf59e0b, emissiveIntensity: 0.25, roughness: 0.6,
    });
    addRoadGlow(group, branch.thenPath, x, thenMat);
    addRoadGlow(group, branch.elsePath, x, elseMat);

    // Flow runs toward -z in a down column and +z in an up column.
    const dir = Math.sign(branch.thenPoint.z - branch.origin.z) || -1;
    const signZ = branch.thenPoint.z + dir * 0.2;
    const thenSign = createBillboard('TRUE', 'then', '#38bdf8', 0.62, 0.2);
    thenSign.position.set(x + branch.thenPoint.x, 0.72, signZ);
    const elseSign = createBillboard('FALSE', 'else', '#f59e0b', 0.62, 0.2);
    elseSign.position.set(x + branch.elsePoint.x, 0.72, signZ);
    group.add(thenSign, elseSign);

    const thenGlow = makeBranchLanternGlow(0x38bdf8, 0.25);
    thenGlow.mesh.position.set(x + branch.thenPoint.x, 0.05, branch.thenPoint.z);
    const elseGlow = makeBranchLanternGlow(0xf59e0b, 0.2);
    elseGlow.mesh.position.set(x + branch.elsePoint.x, 0.05, branch.elsePoint.z);
    group.add(thenGlow.mesh, elseGlow.mesh);

    branchVisuals.push({
      room: room.name,
      headerLine: branch.headerLine,
      thenMats: [thenMat, thenGlow.material],
      elseMats: [elseMat, elseGlow.material],
      // No gates any more; the groups stay so the world can keep animating them harmlessly.
      thenGate: new Group(),
      elseGate: new Group(),
    });
  }

  // Place each code line's distinct 3D prop + camera-facing billboard.
  for (const station of plan.stations) {
    buildStationVisual(assets, group, room.name, x, station, lamps, varBadges);
  }
}

export function buildManor(
  assets: ManorAssets,
  layout: Layout,
  plans?: ReadonlyMap<string, RoomPlan>,
) {
  const root = new Group();
  const bays: { x: number; group: Group }[] = [];
  const doors: Door[] = [];
  const lamps: Vector3[] = [];
  const branchVisuals: BranchVisual[] = [];
  const varBadges: VariableBadge[] = [];
  const { east, rooms } = layout;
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
  const wall = (parent: Group, x: number, z: number, w: number, turn = 0, h = 2.9) =>
    place(parent, h < 1.5 ? 'lowWall' : 'wall', x, 0, z, [w, h, 0.37], turn);

  for (const [i, room] of rooms.entries()) {
    const x = room.x;
    const half = room.half;
    const depth = room.bounds.front - room.bounds.back;
    const midZ = (room.bounds.front + room.bounds.back) / 2;
    const backZ = room.bounds.back;
    const group = new Group();
    root.add(group);
    bays.push({ x, group });
    // Back wall: the window in the middle, wall pieces out to the side walls.
    const backPiece = Math.max(0.2, half - 1.65);
    // Front wall: the doorway in the middle, low wall pieces out to the side walls.
    const frontPiece = Math.max(0.2, half - 1.435 + 0.03);
    place(group, 'tree', x - half - 0.1, -0.6, 4.4, [3.4, 3.9], i * 1.3);
    place(group, 'iron', x, -0.23, 2.65, [half * 2 + 0.2, 0.85, 0.2]);
    floor(group, 'stone', x, 0, 0, half * 2 + ROOM_GAP, 4);
    floor(group, 'wood', x, 0, midZ, half * 2, depth);
    wall(group, x - 1.65 - backPiece / 2, backZ, backPiece);
    wall(group, x + 1.65 + backPiece / 2, backZ, backPiece);
    place(group, 'window', x, 0, backZ, [3.3, 2.9, 0.42]);
    wall(group, x - half, midZ, depth, Math.PI / 2, 1.12);
    wall(group, x + half, midZ, depth, Math.PI / 2, 0.85);
    wall(group, x - 1.435 - frontPiece / 2 + 0.03, -2, frontPiece, 0, 0.6);
    wall(group, x + 1.435 + frontPiece / 2 - 0.03, -2, frontPiece, 0, 0.6);
    const frame = place(group, 'doorway', x, 0, -2, [2.87, 2.8, 0.47]);
    place(group, 'column', x - half, 0, backZ, [0.72, 3.15]);
    place(group, 'column', x + half, 0, backZ, [0.72, 3.15]);
    const pivot = new Group();
    pivot.position.set(x - 0.86, 0, -1.96);
    group.add(pivot);
    place(pivot, 'iron', 0.86, 0, 0, [1.72, 1.92, 0.17]);
    const cutaway: Material[] = [];
    for (const part of [frame, pivot]) {
      part.traverse(object => {
        if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
        const material = object.material.clone();
        material.transparent = true;
        object.material = material;
        cutaway.push(material);
      });
    }
    doors.push({ room, panel: pivot, cutaway, opacity: 1 });

    const plan = plans?.get(room.name);
    if (plan && plan.stations.length > 0) {
      buildRoomInterior(assets, group, room, plan, lamps, branchVisuals, varBadges);
      lamp(group, x - half + 0.7, 0, -2.5);
      for (let lz = -7.5; lz > backZ + 1.4; lz -= 6) {
        lamp(group, x - half + 0.55, 0, lz);
        lamp(group, x + half - 0.55, 0, lz);
      }
      lamp(group, x + half - 0.7, 0, backZ + 0.7);
    } else {
      place(group, i % 2 ? 'kitchen' : 'desk', x, 0, -7.5, [2.4, 1.07, 1.04]);
      place(group, 'shelf', x - 2.8, 0, -7.2, [1.75, 1.85, 0.52], -Math.PI / 2);
      place(group, 'chair', x + 2.5, 0, -8.45, [0.65], -0.65);
      place(group, i % 2 ? 'banner' : 'blueBanner', x + 2.7, 0.95, -9.53, [0.98, 1.6]);
      lamp(group, x + 0.74, 1.05, -7.42);
      lamp(group, x - 2.7, 0, -2.5);
    }
    place(group, 'lantern', x - 2.6, 0.1, 1.65, [0.41]);
    lamps.push(new Vector3(x - 2.6, 0.58, 1.65));
  }

  const outdoor = new Group();
  root.add(outdoor);
  bays.push({ x: east, group: outdoor });
  floor(outdoor, 'stone', east + 0.75, 0, 0, 5.5, 4);
  floor(outdoor, 'dirt', east, 0, 4, 7, 4);
  place(outdoor, 'gardenArch', east, 0, 2.28, [3.4, 2.95, 0.68]);
  place(outdoor, 'tree', east - 3.4, -0.2, 4.5, [3.6, 5.3]);
  place(outdoor, 'tree', east + 3.8, -0.4, 7.4, [4.6, 6.4], 1.1);
  place(outdoor, 'pumpkin', east - 1.24, 0, 2.85, [0.62]);
  place(outdoor, 'pumpkin', east + 1.3, 0, 2.88, [0.47]);
  place(outdoor, 'fence', east + 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'fence', east - 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'stairs', east, -CRYPT_DEPTH, 8, [3, CRYPT_DEPTH, 4]);
  place(outdoor, 'gardenArch', east, -CRYPT_DEPTH, 10.25, [3.4, 2.7, 0.72]);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 13, 9.6, 6);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 19, 9.6, 6);
  place(outdoor, 'tree', east + 5.3, -CRYPT_DEPTH - 0.45, 17.5, [4.1, 5.8], -0.8);
  place(outdoor, 'tree', east - 5.4, -CRYPT_DEPTH - 0.45, 21, [3.8, 5]);
  place(outdoor, 'shrine', east + 2.95, -CRYPT_DEPTH, 11.9, [1.55, 1.4]);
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
  return { root, bays, doors, lamps, branchVisuals, varBadges };
}

export function plotPosition(layout: Layout, index: number, firstRow: number): Point {
  return { x: layout.east + (index % 4 - 1.5) * 1.9, z: 14.3 + (Math.floor(index / 4) - firstRow) * 2.5 };
}
