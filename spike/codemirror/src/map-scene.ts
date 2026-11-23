// Phaser scene that only draws a MapModel. It never changes interpreter state.
import Phaser from 'phaser';
import type { Snapshot } from './interp/types.ts';
import { buildMapModel, type MapModel } from './map-model.ts';

export const MAP_WIDTH = 640;
export const MAP_HEIGHT = 420;

const ROOM_W = 200;
const ROOM_H = 150;
const GAP = 10;
const ITEM_SIZE = 20;
const COLORS = {
  room: 0x2b2f3a,
  roomActive: 0x2f5d9e,
  border: 0x5a6274,
  resident: 0xf28c28,
  item: 0x9aa4b5,
  leak: 0xd64545,
};
const TEXT_STYLE = {
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: '14px',
  color: '#e8ecf3',
};

function roomOrigin(col: number, row: number): { x: number; y: number } {
  return { x: GAP + col * (ROOM_W + GAP), y: GAP + row * (ROOM_H + GAP) };
}

export class MapScene extends Phaser.Scene {
  private roomNames: readonly string[] = [];
  private snapshot: Snapshot | null = null;
  private ready = false;

  constructor() {
    super('map');
  }

  create(): void {
    this.ready = true;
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

  private redraw(): void {
    if (!this.ready || this.snapshot === null) return;
    this.children.removeAll(true);
    this.draw(buildMapModel(this.snapshot, this.roomNames));
  }

  private draw(model: MapModel): void {
    const graphics = this.add.graphics();
    const origins = new Map<string, { x: number; y: number }>();
    for (const room of model.rooms) {
      const { x, y } = roomOrigin(room.col, room.row);
      origins.set(room.name, { x, y });
      graphics.fillStyle(room.active ? COLORS.roomActive : COLORS.room, 1);
      graphics.fillRoundedRect(x, y, ROOM_W, ROOM_H, 10);
      graphics.lineStyle(2, COLORS.border, 1);
      graphics.strokeRoundedRect(x, y, ROOM_W, ROOM_H, 10);
      this.add.text(x + 10, y + 8, `${room.name}()`, TEXT_STYLE);
    }

    if (model.resident !== null) {
      const at = origins.get(model.resident.room);
      if (at !== undefined) {
        this.add.circle(at.x + ROOM_W / 2, at.y + ROOM_H / 2 - 10, 14, COLORS.resident);
      }
    }

    const tooltip = this.add.text(GAP, MAP_HEIGHT - 28, '', TEXT_STYLE).setDepth(10);
    for (const item of model.items) {
      const at = origins.get(item.room);
      if (at === undefined) continue;
      const x = at.x + 12 + item.slot * (ITEM_SIZE + 8);
      const y = at.y + ROOM_H - ITEM_SIZE - 12;
      const box = this.add
        .rectangle(x, y, ITEM_SIZE, ITEM_SIZE, item.leak ? COLORS.leak : COLORS.item)
        .setOrigin(0, 0)
        .setInteractive();
      box.on('pointerover', () => tooltip.setText(item.tooltip));
      box.on('pointerout', () => tooltip.setText(''));
      if (item.leak) {
        this.add.text(x + ITEM_SIZE + 4, y + 2, 'LEAK', { ...TEXT_STYLE, color: '#ff8a8a' });
      }
    }
  }
}
