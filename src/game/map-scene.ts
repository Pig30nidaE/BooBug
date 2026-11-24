// Phaser scene that draws a MapModel as a 2.5D map with the existing Pixelbolt atlas
// (public/assets/lantern-crypt.*, served by Vite as assets/). It only draws; it never changes
// interpreter state. Tile math follows desktop/dungeon.js: a tile is a 32x16 diamond and
// worldPoint(u, v) = ((u - v) * 16, (u + v) * 8) is its top corner.
import Phaser from 'phaser';
import type { Snapshot } from '../interp/types.ts';
import { buildMapModel, type MapModel, type MapRoom } from './map-model.ts';

export const MAP_WIDTH = 760;
export const MAP_HEIGHT = 520;

const ATLAS = 'crypt';
const ATLAS_JSON = 'crypt-json';
const ZOOM = 2;
const ROOM_TILES = 4;
const ROOM_GAP_TILES = 2;
const GROUND_MARGIN_TILES = 1;
const WALK_MS_PER_TILE = 55;
const ACTIVE_TINT = 0x9effd0;
const LABEL_STYLE = {
  fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  fontSize: '12px',
  color: '#e0e6f5',
};

interface Point {
  x: number;
  y: number;
}

interface Tile {
  u: number;
  v: number;
}

interface AtlasAnimations {
  animations: Record<string, { frames: string[]; loop: boolean; duration: number }>;
}

function roomTile(room: MapRoom): Tile {
  const step = ROOM_TILES + ROOM_GAP_TILES;
  return { u: room.col * step, v: room.row * step };
}

function roomCenter(room: MapRoom): Tile {
  const t = roomTile(room);
  return { u: t.u + ROOM_TILES / 2 - 0.5, v: t.v + ROOM_TILES / 2 - 0.5 };
}

function hash(u: number, v: number, mod: number): number {
  return Math.abs(u * 53 + v * 23) % mod;
}

export class MapScene extends Phaser.Scene {
  private roomNames: readonly string[] = [];
  private links: readonly [string, string][] = [];
  private snapshot: Snapshot | null = null;
  private ready = false;
  private zoom = 1;
  private origin: Point = { x: 0, y: 0 };
  private drawn: Phaser.GameObjects.GameObject[] = [];
  private resident: Phaser.GameObjects.Sprite | null = null;
  private residentShadow: Phaser.GameObjects.Ellipse | null = null;
  private residentRoom: string | null = null;
  onHover: ((text: string | null) => void) | null = null;

  constructor() {
    super('map');
  }

  preload(): void {
    this.load.atlas(ATLAS, 'assets/lantern-crypt.png', 'assets/lantern-crypt.atlas.json');
    this.load.json(ATLAS_JSON, 'assets/lantern-crypt.atlas.json');
  }

  create(): void {
    const data = this.cache.json.get(ATLAS_JSON) as AtlasAnimations;
    for (const [key, anim] of Object.entries(data.animations)) {
      this.anims.create({
        key,
        frames: anim.frames.map((frame) => ({ key: ATLAS, frame })),
        frameRate: (anim.frames.length * 1000) / anim.duration,
        repeat: anim.loop ? -1 : 0,
      });
    }
    this.residentShadow = this.add.ellipse(0, 0, 22, 9, 0x000000, 0.4).setVisible(false);
    this.resident = this.add.sprite(0, 0, ATLAS, 'thread-idle0').setOrigin(0.5, 1);
    this.resident.setScale(ZOOM).setVisible(false).play('thread-idle');
    this.ready = true;
    this.cameras.main.setZoom(this.zoom);
    this.redraw();
  }

  setRooms(names: readonly string[], links: readonly [string, string][] = []): void {
    this.roomNames = names;
    this.links = links;
    this.redraw();
  }

  private hover(text: string | null): void {
    this.onHover?.(text);
  }

  setZoom(zoom: number): void {
    this.zoom = zoom;
    if (this.ready) this.cameras.main.setZoom(zoom);
  }

  showSnapshot(s: Snapshot): void {
    this.snapshot = s;
    this.redraw();
  }

  // Screen position of the top corner of tile (u, v).
  private point(u: number, v: number): Point {
    return {
      x: this.origin.x + (u - v) * 16 * ZOOM,
      y: this.origin.y + (u + v) * 8 * ZOOM,
    };
  }

  private center(t: Tile): Point {
    const p = this.point(t.u, t.v);
    return { x: p.x, y: p.y + 8 * ZOOM };
  }

  // Bottom-centered atlas sprite, matching dungeon.js sprite(name, x, y).
  private sprite(frame: string, x: number, bottom: number, depth: number) {
    const s = this.add.image(x, bottom, ATLAS, frame).setOrigin(0.5, 1).setScale(ZOOM);
    s.setDepth(depth);
    this.drawn.push(s);
    return s;
  }

  private animated(anim: string, x: number, bottom: number, depth: number) {
    const s = this.add.sprite(x, bottom, ATLAS).setOrigin(0.5, 1).setScale(ZOOM);
    s.setDepth(depth).play(anim);
    this.drawn.push(s);
    return s;
  }

  private bounds(model: MapModel): { cols: number; rows: number } {
    let cols = 1;
    let rows = 1;
    for (const room of model.rooms) {
      cols = Math.max(cols, room.col + 1);
      rows = Math.max(rows, room.row + 1);
    }
    return { cols, rows };
  }

  private layout(model: MapModel): void {
    const { cols, rows } = this.bounds(model);
    const step = ROOM_TILES + ROOM_GAP_TILES;
    const maxU = cols * step - ROOM_GAP_TILES;
    const maxV = rows * step - ROOM_GAP_TILES;
    // Diamond spanned by the rooms: left (0, maxV), right (maxU, 0), top (0, 0), bottom.
    const minX = -maxV * 16 * ZOOM;
    const maxX = maxU * 16 * ZOOM;
    const minY = -40;
    const maxY = (maxU + maxV) * 8 * ZOOM;
    this.origin = {
      x: Math.round(MAP_WIDTH / 2 - (minX + maxX) / 2),
      y: Math.round(MAP_HEIGHT / 2 - (minY + maxY) / 2),
    };
  }

  private roomAt(model: MapModel, u: number, v: number): MapRoom | undefined {
    return model.rooms.find((room) => {
      const t = roomTile(room);
      return u >= t.u && u < t.u + ROOM_TILES && v >= t.v && v < t.v + ROOM_TILES;
    });
  }

  // Corridor tiles: from room A's center along u, then along v to room B's center.
  private route(a: MapRoom, b: MapRoom): Tile[] {
    const from = roomCenter(a);
    const to = roomCenter(b);
    const fu = Math.round(from.u);
    const fv = Math.round(from.v);
    const tu = Math.round(to.u);
    const tv = Math.round(to.v);
    const tiles: Tile[] = [];
    for (let u = fu; u !== tu; u += Math.sign(tu - fu)) tiles.push({ u, v: fv });
    for (let v = fv; v !== tv; v += Math.sign(tv - fv)) tiles.push({ u: tu, v });
    tiles.push({ u: tu, v: tv });
    return tiles;
  }

  private redraw(): void {
    if (!this.ready || this.snapshot === null) return;
    const model = buildMapModel(this.snapshot, this.roomNames);
    this.layout(model);
    for (const obj of this.drawn) obj.destroy();
    this.drawn = [];
    this.hover(null);
    this.drawGround(model);
    for (const room of model.rooms) this.drawRoom(room);
    this.drawItems(model);
    this.placeResident(model);
  }

  private drawGround(model: MapModel): void {
    const corridor = new Set<string>();
    for (const [a, b] of this.links) {
      const ra = model.rooms.find((r) => r.name === a);
      const rb = model.rooms.find((r) => r.name === b);
      if (ra === undefined || rb === undefined) continue;
      for (const t of this.route(ra, rb)) corridor.add(`${t.u},${t.v}`);
    }
    const { cols, rows } = this.bounds(model);
    const step = ROOM_TILES + ROOM_GAP_TILES;
    const endU = cols * step - ROOM_GAP_TILES + GROUND_MARGIN_TILES;
    const endV = rows * step - ROOM_GAP_TILES + GROUND_MARGIN_TILES;
    for (let u = -GROUND_MARGIN_TILES; u < endU; u++) {
      for (let v = -GROUND_MARGIN_TILES; v < endV; v++) {
        if (this.roomAt(model, u, v) !== undefined) continue;
        const p = this.point(u, v);
        const frame = corridor.has(`${u},${v}`)
          ? `processionStone${hash(u, v, 3)}`
          : `leafLoam${hash(u, v, 3)}`;
        this.sprite(frame, p.x, p.y + 16 * ZOOM, -10_000 + u + v);
      }
    }
  }

  private drawRoom(room: MapRoom): void {
    const t = roomTile(room);
    for (let du = 0; du < ROOM_TILES; du++) {
      for (let dv = 0; dv < ROOM_TILES; dv++) {
        const u = t.u + du;
        const v = t.v + dv;
        const p = this.point(u, v);
        const floor = this.sprite(`isoFloor${hash(u, v, 4)}`, p.x, p.y + 16 * ZOOM, -5000 + u + v);
        if (room.active) floor.setTint(ACTIVE_TINT);
        // Back walls on the two far edges, rims on the two near edges.
        if (dv === 0) {
          const wall = (du + 2 * dv) % 3 === 1 ? 'chapelWallright' : 'isoWallright';
          this.sprite(wall, p.x, p.y + 8 * ZOOM, u + v - 0.55);
        }
        if (du === 0) {
          const wall = (du + 2 * dv) % 3 === 1 ? 'chapelWallleft' : 'isoWallleft';
          this.sprite(wall, p.x, p.y + 8 * ZOOM, u + v - 0.55);
        }
        if (du === ROOM_TILES - 1) this.sprite('isoRimright', p.x, p.y + 16 * ZOOM, u + v + 0.8);
        if (dv === ROOM_TILES - 1) this.sprite('isoRimleft', p.x, p.y + 16 * ZOOM, u + v + 0.8);
      }
    }
    // Torches on the back corners.
    const left = this.point(t.u, t.v + ROOM_TILES - 1);
    const right = this.point(t.u + ROOM_TILES - 1, t.v);
    this.animated('burn', left.x - 6 * ZOOM, left.y + 4 * ZOOM, t.u + t.v + ROOM_TILES - 1);
    this.animated('burn', right.x + 6 * ZOOM, right.y + 4 * ZOOM, t.u + t.v + ROOM_TILES - 1);

    const top = this.point(t.u, t.v);
    const label = this.add
      .text(top.x, top.y - 26 * ZOOM, `${room.name}()`, LABEL_STYLE)
      .setOrigin(0.5, 1)
      .setPadding(5, 2, 5, 2)
      .setBackgroundColor(room.active ? '#00d26e' : '#131824')
      .setColor(room.active ? '#070a10' : '#e0e6f5')
      .setDepth(9000);
    this.drawn.push(label);
  }

  private drawItems(model: MapModel): void {
    for (const item of model.items) {
      const room = model.rooms.find((r) => r.name === item.room);
      if (room === undefined) continue;
      const t = roomTile(room);
      // Graves line up along the near-left edge of the room.
      const tile = { u: t.u + 1 + (item.slot % (ROOM_TILES - 1)), v: t.v + ROOM_TILES - 1 };
      const c = this.center(tile);
      const depth = tile.u + tile.v + 0.3;
      this.sprite('graveSoil', c.x, c.y + 8 * ZOOM, depth - 0.2);
      const grave = this.sprite('grave', c.x, c.y - 4 * ZOOM + 8 * ZOOM, depth);
      grave.setInteractive();
      grave.on('pointerover', () => this.hover(item.tooltip));
      grave.on('pointerout', () => this.hover(null));
      if (item.leak) {
        // Unreleased at exit: a ghost rises over the grave, as in the existing graveyard.
        const ghost = this.animated('ghost-idle', c.x + 8 * ZOOM, c.y - 6 * ZOOM, depth + 0.1);
        ghost.setInteractive();
        ghost.on('pointerover', () => this.hover(item.tooltip));
        ghost.on('pointerout', () => this.hover(null));
        const tag = this.add
          .text(c.x + 8 * ZOOM, c.y - 40 * ZOOM, 'LEAK', { ...LABEL_STYLE, color: '#f97316' })
          .setOrigin(0.5, 1)
          .setDepth(9000);
        this.drawn.push(tag);
      }
    }
  }

  private placeResident(model: MapModel): void {
    const sprite = this.resident;
    const shadow = this.residentShadow;
    if (sprite === null || shadow === null) return;
    this.tweens.killTweensOf([sprite, shadow]);
    if (model.resident === null) {
      sprite.setVisible(false);
      shadow.setVisible(false);
      this.residentRoom = null;
      return;
    }
    const target = model.rooms.find((r) => r.name === model.resident?.room);
    if (target === undefined) return;
    const goal = roomCenter(target);
    const goalPoint = this.center(goal);
    const from =
      this.residentRoom === null
        ? undefined
        : model.rooms.find((r) => r.name === this.residentRoom);
    this.residentRoom = target.name;
    if (from === undefined || from.name === target.name || !sprite.visible) {
      this.standAt(goal, goalPoint);
      return;
    }
    // Walk the corridor tile by tile with the matching stride animation.
    const path = this.route(from, target);
    let prev = roomCenter(from);
    const chain: Phaser.Types.Tweens.TweenBuilderConfig[] = [];
    for (const tile of path) {
      const du = tile.u - Math.round(prev.u);
      const dv = tile.v - Math.round(prev.v);
      const dir = du > 0 ? 'east' : du < 0 ? 'west' : dv > 0 ? 'south' : 'north';
      const p = this.center(tile);
      chain.push({
        targets: [sprite, shadow],
        x: p.x,
        y: p.y,
        duration: WALK_MS_PER_TILE,
        onStart: () => {
          if (sprite.anims.currentAnim?.key !== `stride-${dir}`) sprite.play(`stride-${dir}`);
          sprite.setDepth(tile.u + tile.v + 0.15);
        },
      });
      prev = tile;
    }
    chain.push({
      targets: [sprite, shadow],
      x: goalPoint.x,
      y: goalPoint.y,
      duration: WALK_MS_PER_TILE,
      onComplete: () => this.standAt(goal, goalPoint),
    });
    this.tweens.chain({ tweens: chain });
  }

  private standAt(tile: Tile, p: Point): void {
    const sprite = this.resident;
    const shadow = this.residentShadow;
    if (sprite === null || shadow === null) return;
    sprite.setPosition(p.x, p.y).setDepth(tile.u + tile.v + 0.15).setVisible(true);
    shadow.setPosition(p.x, p.y).setDepth(tile.u + tile.v + 0.1).setVisible(true);
    if (sprite.anims.currentAnim?.key !== 'thread-idle') sprite.play('thread-idle');
  }
}
