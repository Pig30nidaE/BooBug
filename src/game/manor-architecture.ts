import {
  BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group,
  LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import { CRYPT_DEPTH, type Layout, type Point, type Room } from './manor-layout.ts';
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
  canvas.width = 320;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rounded dark card
    ctx.fillStyle = highlight ? 'rgba(18, 42, 48, 0.96)' : 'rgba(12, 16, 28, 0.92)';
    ctx.beginPath();
    ctx.roundRect(4, 4, 312, 96, 14);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = highlight ? 6 : 4;
    ctx.stroke();

    // Kind pill on top-left
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(14, 14, 92, 28, 8);
    ctx.fill();
    ctx.fillStyle = '#090d16';
    ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, 60, 29, 86);

    // Main text below
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 16, 70, 288);
  }
  return canvas;
}

// Camera-facing 3D billboard sign so code constructs and live values stay legible at 100% zoom.
export function createBillboard(
  tag: string,
  title: string,
  accent: string,
  scaleX = 1.65,
  scaleY = 0.54,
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

// Thick 3D floor road strip connecting point A to point B (used for paths & Y-shaped if/else forks).
function makeFloorStrip(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  color: number,
  emissiveIntensity = 0.25,
): { mesh: Mesh; material: MeshStandardMaterial } {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.max(0.05, Math.hypot(dx, dz));
  const material = new MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    roughness: 0.55,
    metalness: 0.1,
  });
  const mesh = new Mesh(new BoxGeometry(width, 0.045, len), material);
  mesh.position.set((ax + bx) / 2, 0.025, (az + bz) / 2);
  mesh.rotation.y = Math.atan2(dx, dz);
  mesh.receiveShadow = true;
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
      // Variable workbench/pedestal: visually unmistakable as a variable/data slot.
      const desk = prop(assets, 'desk', [0.88, 0.56, 0.54]);
      desk.position.set(x, 0, z);
      parent.add(desk);
      const candle = prop(assets, 'candle', [0.16, 0.28]);
      candle.position.set(x - 0.26, 0.56, z - 0.1);
      parent.add(candle);
      const sign = createBillboard(tag, station.label, accent, 1.48, 0.48);
      sign.position.set(x, 1.24, z);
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
      // Outlined floor bay where malloc() lays a glowing byte-scaled heap plank.
      const hw = 0.62;
      const hd = 0.4;
      const outline = new BufferGeometry();
      outline.setAttribute(
        'position',
        new Float32BufferAttribute(
          [
            x - hw, 0.035, z - hd,
            x + hw, 0.035, z - hd,
            x + hw, 0.035, z + hd,
            x - hw, 0.035, z + hd,
          ],
          3,
        ),
      );
      parent.add(new LineLoop(outline, new LineBasicMaterial({ color: 0x2dd4bf })));
      const lantern = prop(assets, 'lantern', [0.26]);
      lantern.position.set(x - 0.65, 0.04, z - 0.24);
      parent.add(lantern);
      const sign = createBillboard(tag, station.label, accent, 1.55, 0.5);
      sign.position.set(x, 1.05, z);
      parent.add(sign);
      break;
    }
    case 'free': {
      const marker = prop(assets, 'broken', [0.46, 0.42]);
      marker.position.set(x, 0.04, z);
      parent.add(marker);
      const sign = createBillboard(tag, station.label, accent, 1.5, 0.48);
      sign.position.set(x, 1.05, z);
      parent.add(sign);
      break;
    }
    case 'loop': {
      const post = prop(assets, 'lantern', [0.42]);
      post.position.set(x, 0.06, z);
      parent.add(post);
      lamps.push(new Vector3(x, 0.6, z));
      const sign = createBillboard(tag, station.label, accent, 1.72, 0.54);
      sign.position.set(x, 1.28, z);
      parent.add(sign);
      break;
    }
    case 'branch': {
      // Decision crossroads altar
      const shrine = prop(assets, 'shrine', [0.78, 0.78]);
      shrine.position.set(x, 0.04, z);
      parent.add(shrine);
      const sign = createBillboard(tag, station.label, accent, 1.78, 0.56);
      sign.position.set(x, 1.48, z);
      parent.add(sign);
      break;
    }
    case 'call': {
      // "Room inside a room": an actual doorway + glowing blue portal floor leading into the callee room!
      const doorway = prop(assets, 'doorway', [1.42, 1.62, 0.36]);
      doorway.position.set(x, 0, z);
      doorway.rotation.y = station.prop.x < 0 ? Math.PI / 2 : 0;
      parent.add(doorway);
      const portal = new Mesh(
        new BoxGeometry(0.92, 0.06, 0.62),
        new MeshStandardMaterial({
          color: 0x3b82f6,
          emissive: 0x60a5fa,
          emissiveIntensity: 0.72,
          roughness: 0.25,
        }),
      );
      portal.position.set(x, 0.03, z);
      parent.add(portal);
      const sign = createBillboard(
        `ENTER L${station.line}`,
        `${station.callTarget ?? 'fn'}()`,
        '#60a5fa',
        1.78,
        0.58,
        true,
      );
      sign.position.set(x, 2.02, z);
      parent.add(sign);
      break;
    }
    case 'return': {
      // Separate return exit door at the far end of the room (distinct from front entrance!)
      const exitArch = prop(assets, 'gardenArch', [1.48, 1.72, 0.38]);
      exitArch.position.set(x, 0, z);
      parent.add(exitArch);
      const pad = new Mesh(
        new RingGeometry(0.32, 0.5, 28),
        new MeshBasicMaterial({ color: 0xf472b6, side: DoubleSide }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x, 0.06, z);
      parent.add(pad);
      const banner = prop(assets, 'blueBanner', [0.5, 0.95]);
      banner.position.set(x + 0.65, 0.35, z);
      parent.add(banner);
      const sign = createBillboard(
        `EXIT L${station.line}`,
        station.label,
        '#f472b6',
        1.72,
        0.56,
        true,
      );
      sign.position.set(x, 2.05, z);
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

  // Thick 3D circular track for each loop so `while`/`for` reads immediately as a ring road.
  for (const loop of plan.loops) {
    const segs = 28;
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0x = x + loop.center.x + Math.cos(a0) * loop.radiusX;
      const p0z = loop.center.z + Math.sin(a0) * loop.radiusZ;
      const p1x = x + loop.center.x + Math.cos(a1) * loop.radiusX;
      const p1z = loop.center.z + Math.sin(a1) * loop.radiusZ;
      const seg = makeFloorStrip(p0x, p0z, p1x, p1z, 0.42, 0x7c3aed, 0.36);
      group.add(seg.mesh);
    }
    const hub = createBillboard('LOOP', `L${loop.headerLine}`, '#c084fc', 1.25, 0.42);
    hub.position.set(x + loop.center.x, 0.72, loop.center.z);
    group.add(hub);
  }

  // Physical Y-shaped corridor fork for each `if / else` branch:
  // a central divider wall separates the LEFT (TRUE) corridor and RIGHT (FALSE) corridor,
  // with iron gates at each corridor entrance so the untaken path stays visibly barred.
  for (const branch of plan.branches) {
    const ox = x + branch.origin.x;
    const oz = branch.origin.z;
    const tx = x + branch.thenPoint.x;
    const tz = branch.thenPoint.z;
    const ex = x + branch.elsePoint.x;
    const ez = branch.elsePoint.z;
    const mx = x + branch.mergePoint.x;
    const mz = branch.mergePoint.z;

    // Central divider wall splitting the room into two separate corridors
    const wallFrontZ = oz - 0.65;
    const wallBackZ = mz + 0.75;
    const wallLen = Math.max(1.8, wallFrontZ - wallBackZ);
    const wallMidZ = (wallFrontZ + wallBackZ) / 2;
    const divider = prop(assets, 'lowWall', [wallLen, 1.38, 0.36]);
    divider.position.set(x, 0, wallMidZ);
    divider.rotation.y = Math.PI / 2;
    group.add(divider);

    const frontPillar = prop(assets, 'column', [0.54, 1.85]);
    frontPillar.position.set(x, 0, wallFrontZ);
    const backPillar = prop(assets, 'column', [0.54, 1.85]);
    backPillar.position.set(x, 0, wallBackZ);
    group.add(frontPillar, backPillar);

    // Side wing stubs framing the left (TRUE) and right (FALSE) corridor entries
    const leftStub = prop(assets, 'lowWall', [1.15, 1.15, 0.3]);
    leftStub.position.set(x - 3.22, 0, wallFrontZ);
    const rightStub = prop(assets, 'lowWall', [1.15, 1.15, 0.3]);
    rightStub.position.set(x + 3.22, 0, wallFrontZ);
    group.add(leftStub, rightStub);

    // Animated iron gates across each branch corridor entrance (swing open on taken arm, stay shut on untaken arm)
    const thenGate = new Group();
    thenGate.position.set(x - 0.3, 0, wallFrontZ);
    const thenIron = prop(assets, 'iron', [2.25, 1.45, 0.16]);
    thenIron.position.set(-1.12, 0, 0);
    thenGate.add(thenIron);
    group.add(thenGate);

    const elseGate = new Group();
    elseGate.position.set(x + 0.3, 0, wallFrontZ);
    const elseIron = prop(assets, 'iron', [2.25, 1.45, 0.16]);
    elseIron.position.set(1.12, 0, 0);
    elseGate.add(elseIron);
    group.add(elseGate);

    const thenIn = makeFloorStrip(ox, oz, tx, tz, 0.56, 0x0ea5e9, 0.3);
    const thenOut = makeFloorStrip(tx, tz, mx, mz, 0.56, 0x0ea5e9, 0.3);
    const elseIn = makeFloorStrip(ox, oz, ex, ez, 0.56, 0xf59e0b, 0.25);
    const elseOut = makeFloorStrip(ex, ez, mx, mz, 0.56, 0xf59e0b, 0.25);
    group.add(thenIn.mesh, thenOut.mesh, elseIn.mesh, elseOut.mesh);

    const trueSign = createBillboard('TRUE', 'THEN ↙', '#38bdf8', 1.22, 0.4);
    trueSign.position.set(x - 1.5, 1.72, wallFrontZ);
    const falseSign = createBillboard('FALSE', '↘ ELSE', '#fbbf24', 1.22, 0.4);
    falseSign.position.set(x + 1.5, 1.72, wallFrontZ);
    group.add(trueSign, falseSign);

    branchVisuals.push({
      room: room.name,
      headerLine: branch.headerLine,
      thenMats: [thenIn.material, thenOut.material],
      elseMats: [elseIn.material, elseOut.material],
      thenGate,
      elseGate,
    });
  }

  // Subtle floor runner connecting entrance to first station and along the spine.
  if (plan.spine.length >= 1) {
    const first = plan.spine[0];
    group.add(makeFloorStrip(x, -2.2, x + first.x, first.z, 0.28, 0x475569, 0.14).mesh);
    for (let i = 0; i < plan.spine.length - 1; i += 1) {
      const a = plan.spine[i];
      const b = plan.spine[i + 1];
      if (Math.hypot(b.x - a.x, b.z - a.z) < 4.8) {
        group.add(makeFloorStrip(x + a.x, a.z, x + b.x, b.z, 0.22, 0x475569, 0.14).mesh);
      }
    }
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
    const depth = room.bounds.front - room.bounds.back;
    const midZ = (room.bounds.front + room.bounds.back) / 2;
    const backZ = room.bounds.back;
    const group = new Group();
    root.add(group);
    bays.push({ x, group });
    place(group, 'tree', x - 3.9, -0.6, 4.4, [3.4, 3.9], i * 1.3);
    place(group, 'iron', x, -0.23, 2.65, [7.8, 0.85, 0.2]);
    floor(group, 'stone', x, 0, 0, 8, 4);
    floor(group, 'wood', x, 0, midZ, 7.6, depth);
    wall(group, x - 2.72, backZ, 2.15);
    wall(group, x + 2.72, backZ, 2.15);
    place(group, 'window', x, 0, backZ, [3.3, 2.9, 0.42]);
    wall(group, x - 3.8, midZ, depth, Math.PI / 2, 1.12);
    wall(group, x + 3.8, midZ, depth, Math.PI / 2, 0.85);
    wall(group, x - 2.59, -2, 2.32, 0, 0.6);
    wall(group, x + 2.59, -2, 2.32, 0, 0.6);
    const frame = place(group, 'doorway', x, 0, -2, [2.87, 2.8, 0.47]);
    place(group, 'column', x - 3.8, 0, backZ, [0.72, 3.15]);
    place(group, 'column', x + 3.8, 0, backZ, [0.72, 3.15]);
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
      lamp(group, x - 3.1, 0, -2.5);
      for (let lz = -7.5; lz > backZ + 1.4; lz -= 6) {
        lamp(group, x - 3.25, 0, lz);
        lamp(group, x + 3.25, 0, lz);
      }
      lamp(group, x + 3.1, 0, backZ + 0.7);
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
