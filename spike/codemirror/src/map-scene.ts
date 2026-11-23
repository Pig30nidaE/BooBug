// Phaser scene that draws a MapModel as a 2.5D (isometric) map.
// It only draws; it never changes interpreter state.
import Phaser from 'phaser';
import type { Snapshot } from './interp/types.ts';
import { buildMapModel, type MapModel } from './map-model.ts';

export const MAP_WIDTH = 760;
export const MAP_HEIGHT = 520;

const TILE_W = 48;
const TILE_H = 24;
const ROOM_TILES = 4;
const ROOM_GAP_TILES = 2;
const GROUND_MARGIN_TILES = 2;
const WALL = 14;
const CUBE = 9;
const WALK_MS = 320;
const COLORS = {
  ground: 0x1b2030,
  groundLine: 0x262d40,
  roomTop: 0x3a4152,
  roomTopActive: 0x3f6db5,
  roomLeft: 0x272c39,
  roomRight: 0x20242f,
  roomLine: 0x4b5468,
  roomLineActive: 0x6f9be0,
  shadow: 0x000000,
  body: 0xf28c28,
  head: 0xffd7a8,
  item: 0x9aa4b5,
  leak: 0xd64545,
};
const TEXT_STYLE = {
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: '13px',
  color: '#e8ecf3',
};

interface Point {
  x: number;
  y: number;
}

// Tile coordinates to screen coordinates, before centering.
function iso(tx: number, ty: number): Point {
  return { x: ((tx - ty) * TILE_W) / 2, y: ((tx + ty) * TILE_H) / 2 };
}

function roomTile(col: number, row: number): Point {
  const step = ROOM_TILES + ROOM_GAP_TILES;
  return { x: col * step, y: row * step };
}

export class MapScene extends Phaser.Scene {
  private roomNames: readonly string[] = [];
  private snapshot: Snapshot | null = null;
  private ready = false;
  private origin: Point = { x: 0, y: 0 };
  private world: Phaser.GameObjects.Container | null = null;
  private resident: Phaser.GameObjects.Container | null = null;
  private residentRoom: string | null = null;
  private tooltip: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('map');
  }

  create(): void {
    this.ready = true;
    this.world = this.add.container(0, 0);
    this.resident = this.makeResident();
    this.tooltip = this.add.text(12, MAP_HEIGHT - 26, '', TEXT_STYLE).setDepth(2000);
    this.redraw();
  }

  setRooms(names: readonly string[]): void {
    this.roomNames = names;
    this.redraw();
  }

  showSnapshot(s: Snapshot): void {
    this.snapshot = s;
    this.redraw();
  }

  private screen(tx: number, ty: number, lift = 0): Point {
    const p = iso(tx, ty);
    return { x: p.x + this.origin.x, y: p.y + this.origin.y - lift };
  }

  // Centers the whole map (rooms plus a ground margin) in the canvas.
  private layout(model: MapModel): void {
    let minX = 0;
    let maxX = 0;
    let minY = 0;
    let maxY = 0;
    for (const room of model.rooms) {
      const t = roomTile(room.col, room.row);
      for (const [dx, dy] of [
        [0, 0],
        [ROOM_TILES, 0],
        [ROOM_TILES, ROOM_TILES],
        [0, ROOM_TILES],
      ]) {
        const p = iso(t.x + dx, t.y + dy);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y - WALL);
        maxY = Math.max(maxY, p.y);
      }
    }
    this.origin = { x: MAP_WIDTH / 2 - (minX + maxX) / 2, y: MAP_HEIGHT / 2 - (minY + maxY) / 2 };
  }

  private redraw(): void {
    if (!this.ready || this.snapshot === null || this.world === null) return;
    const model = buildMapModel(this.snapshot, this.roomNames);
    this.layout(model);
    this.world.removeAll(true);
    this.tooltip?.setText('');
    this.drawGround(model);
    for (const room of model.rooms) this.drawRoom(room.name, room.col, room.row, room.active);
    this.drawItems(model);
    this.placeResident(model);
  }

  private diamond(tx: number, ty: number, w: number, lift = 0) {
    const a = this.screen(tx, ty, lift);
    const b = this.screen(tx + w, ty, lift);
    const c = this.screen(tx + w, ty + w, lift);
    const d = this.screen(tx, ty + w, lift);
    return [a, b, c, d].map((p) => new Phaser.Math.Vector2(p.x, p.y));
  }

  private drawGround(model: MapModel): void {
    const g = this.add.graphics();
    this.world?.add(g);
    let cols = 1;
    let rows = 1;
    for (const room of model.rooms) {
      cols = Math.max(cols, room.col + 1);
      rows = Math.max(rows, room.row + 1);
    }
    const step = ROOM_TILES + ROOM_GAP_TILES;
    const from = -GROUND_MARGIN_TILES;
    const toX = cols * step - ROOM_GAP_TILES + GROUND_MARGIN_TILES;
    const toY = rows * step - ROOM_GAP_TILES + GROUND_MARGIN_TILES;
    for (let tx = from; tx < toX; tx += 1) {
      for (let ty = from; ty < toY; ty += 1) {
        const pts = this.diamond(tx, ty, 1);
        g.fillStyle(COLORS.ground, 1);
        g.fillPoints(pts, true);
        g.lineStyle(1, COLORS.groundLine, 1);
        g.strokePoints(pts, true);
      }
    }
  }

  private drawRoom(name: string, col: number, row: number, active: boolean): void {
    const t = roomTile(col, row);
    const g = this.add.graphics();
    this.world?.add(g);
    const top = this.diamond(t.x, t.y, ROOM_TILES, WALL);
    const ground = this.diamond(t.x, t.y, ROOM_TILES);
    // Visible side faces: left (d -> c) and right (c -> b).
    g.fillStyle(COLORS.roomLeft, 1);
    g.fillPoints([top[3], top[2], ground[2], ground[3]], true);
    g.fillStyle(COLORS.roomRight, 1);
    g.fillPoints([top[2], top[1], ground[1], ground[2]], true);
    g.fillStyle(active ? COLORS.roomTopActive : COLORS.roomTop, 1);
    g.fillPoints(top, true);
    // Floor tiles on the top face.
    g.lineStyle(1, active ? COLORS.roomLineActive : COLORS.roomLine, 0.8);
    for (let i = 1; i < ROOM_TILES; i += 1) {
      const a = this.screen(t.x + i, t.y, WALL);
      const b = this.screen(t.x + i, t.y + ROOM_TILES, WALL);
      const c = this.screen(t.x, t.y + i, WALL);
      const d = this.screen(t.x + ROOM_TILES, t.y + i, WALL);
      g.lineBetween(a.x, a.y, b.x, b.y);
      g.lineBetween(c.x, c.y, d.x, d.y);
    }
    g.lineStyle(2, active ? COLORS.roomLineActive : COLORS.roomLine, 1);
    g.strokePoints(top, true);

    const back = this.screen(t.x, t.y, WALL);
    const label = this.add
      .text(back.x, back.y - 8, `${name}()`, TEXT_STYLE)
      .setOrigin(0.5, 1)
      .setPadding(4, 2, 4, 2)
      .setBackgroundColor(active ? '#2f5d9e' : '#262b38');
    this.world?.add(label);
  }

  private drawItems(model: MapModel): void {
    for (const item of model.items) {
      const room = model.rooms.find((r) => r.name === item.room);
      if (room === undefined) continue;
      const t = roomTile(room.col, room.row);
      // Items line up along the front-left edge of the room floor.
      const at = this.screen(t.x + 0.6 + item.slot * 0.9, t.y + ROOM_TILES - 0.6, WALL);
      const color = item.leak ? COLORS.leak : COLORS.item;
      const g = this.add.graphics();
      this.world?.add(g);
      const hw = CUBE;
      const hh = CUBE / 2;
      const h = CUBE * 1.4;
      const shade = Phaser.Display.Color.IntegerToColor(color);
      g.fillStyle(shade.clone().darken(30).color, 1);
      g.fillPoints(
        [
          new Phaser.Math.Vector2(at.x - hw, at.y - h),
          new Phaser.Math.Vector2(at.x, at.y + hh - h),
          new Phaser.Math.Vector2(at.x, at.y + hh),
          new Phaser.Math.Vector2(at.x - hw, at.y),
        ],
        true,
      );
      g.fillStyle(shade.clone().darken(45).color, 1);
      g.fillPoints(
        [
          new Phaser.Math.Vector2(at.x, at.y + hh - h),
          new Phaser.Math.Vector2(at.x + hw, at.y - h),
          new Phaser.Math.Vector2(at.x + hw, at.y),
          new Phaser.Math.Vector2(at.x, at.y + hh),
        ],
        true,
      );
      g.fillStyle(color, 1);
      g.fillPoints(
        [
          new Phaser.Math.Vector2(at.x, at.y - hh - h),
          new Phaser.Math.Vector2(at.x + hw, at.y - h),
          new Phaser.Math.Vector2(at.x, at.y + hh - h),
          new Phaser.Math.Vector2(at.x - hw, at.y - h),
        ],
        true,
      );
      const zone = this.add.zone(at.x, at.y - h / 2, hw * 2 + 4, h + hh * 2 + 4).setInteractive();
      zone.on('pointerover', () => this.tooltip?.setText(item.tooltip));
      zone.on('pointerout', () => this.tooltip?.setText(''));
      this.world?.add(zone);
      if (item.leak) {
        const tag = this.add.text(at.x + hw + 3, at.y - h - 6, 'LEAK', {
          ...TEXT_STYLE,
          fontSize: '11px',
          color: '#ff8a8a',
        });
        this.world?.add(tag);
      }
    }
  }

  private makeResident(): Phaser.GameObjects.Container {
    const shadow = this.add.ellipse(0, 0, 26, 10, COLORS.shadow, 0.4);
    const body = this.add.graphics();
    body.fillStyle(COLORS.body, 1);
    body.fillRoundedRect(-8, -30, 16, 22, 6);
    const head = this.add.circle(0, -37, 8, COLORS.head);
    const eyeL = this.add.circle(-3, -38, 1.5, 0x222222);
    const eyeR = this.add.circle(3, -38, 1.5, 0x222222);
    const figure = this.add.container(0, 0, [body, head, eyeL, eyeR]);
    this.tweens.add({
      targets: figure,
      y: -3,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    return this.add.container(0, 0, [shadow, figure]).setDepth(1000).setVisible(false);
  }

  private placeResident(model: MapModel): void {
    const resident = this.resident;
    if (resident === null) return;
    if (model.resident === null) {
      resident.setVisible(false);
      this.residentRoom = null;
      return;
    }
    const room = model.rooms.find((r) => r.name === model.resident?.room);
    if (room === undefined) return;
    const t = roomTile(room.col, room.row);
    const at = this.screen(t.x + ROOM_TILES / 2, t.y + ROOM_TILES / 2, WALL);
    this.tweens.killTweensOf(resident);
    if (!resident.visible || this.residentRoom === null) {
      resident.setPosition(at.x, at.y).setVisible(true);
    } else if (this.residentRoom !== room.name) {
      this.tweens.add({
        targets: resident,
        x: at.x,
        y: at.y,
        duration: WALK_MS,
        ease: 'Quad.easeInOut',
      });
    } else {
      resident.setPosition(at.x, at.y);
    }
    this.residentRoom = room.name;
  }
}
