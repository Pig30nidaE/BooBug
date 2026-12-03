// Draws a call chain: moves each function room's group to its chain place, adds clones for
// rooms left lower on the stack by recursion, grows new rooms from the entrance and folds rooms
// the stack has left once the guide is out of them.
import type { Group, Object3D } from 'three';
import type { Room } from './manor-layout.ts';
import type { RoomChain } from './manor-room-chain.ts';

const GROW_SECONDS = 0.45;
const FOLD_SECONDS = 0.35;
const LOW = 0.04;

interface Shown {
  readonly key: string;
  readonly fn: string;
  object: Group;
  live: boolean;
  room: Room;
  // 'grow' and 'fold' animate from `since`; 'held' waits for the guide to leave before folding.
  motion: 'still' | 'grow' | 'held' | 'fold';
  since: number;
}

function ease(t: number): number {
  return 1 - (1 - t) ** 3;
}

function place(object: Object3D, room: Room): void {
  object.position.set(room.originX, 0, room.originZ);
  object.rotation.set(0, room.yaw, 0);
}

export class RoomChainView {
  private readonly shown = new Map<string, Shown>();
  // Function rooms whose own group is on the chain now.
  private readonly liveRooms = new Set<string>();
  private readonly folding: Shown[] = [];

  private readonly root: Group;
  private readonly groups: ReadonlyMap<string, Group>;
  private readonly base: ReadonlyMap<string, Room>;

  constructor(root: Group, groups: ReadonlyMap<string, Group>, base: ReadonlyMap<string, Room>) {
    this.root = root;
    this.groups = groups;
    this.base = base;
  }

  showsRoom(name: string): boolean {
    return this.liveRooms.has(name);
  }

  // Shows `chain` (null: back to the edit layout). `animate` false places and removes at once.
  apply(chain: RoomChain | null, animate: boolean, time: number): void {
    const next = new Map<string, { fn: string; room: Room; live: boolean }>();
    if (chain) {
      const top = new Map<string, string>();
      for (const instance of chain.instances) top.set(instance.room.name, instance.key);
      for (const instance of chain.instances) {
        const fn = instance.room.name;
        next.set(instance.key, { fn, room: instance.room, live: top.get(fn) === instance.key });
      }
    }
    // Rooms the stack left: fold a copy where they were (the own group may move on).
    for (const [key, entry] of this.shown) {
      if (next.has(key)) continue;
      this.shown.delete(key);
      if (!chain || !animate) {
        this.drop(entry);
        continue;
      }
      if (entry.live) {
        const copy = entry.object.clone();
        place(copy, entry.room);
        copy.scale.copy(entry.object.scale);
        this.root.add(copy);
        entry.object = copy;
        entry.live = false;
      }
      entry.motion = 'held';
      entry.since = time;
      this.folding.push(entry);
    }
    this.liveRooms.clear();
    for (const [key, want] of next) {
      const group = this.groups.get(want.fn);
      if (!group) continue;
      let entry = this.shown.get(key);
      if (entry && entry.live !== want.live) {
        // A recursive call or return swaps the own group and a copy without animating.
        if (!entry.live) entry.object.removeFromParent();
        entry.object = want.live ? group : this.copy(group, want.room);
        entry.live = want.live;
      }
      if (!entry) {
        const object = want.live ? group : this.copy(group, want.room);
        entry = {
          key, fn: want.fn, object, live: want.live, room: want.room,
          motion: animate ? 'grow' : 'still', since: time,
        };
        this.shown.set(key, entry);
        if (animate) entry.object.scale.set(1, LOW, LOW);
      }
      entry.room = want.room;
      place(entry.object, want.room);
      if (!animate) {
        entry.motion = 'still';
        entry.object.scale.set(1, 1, 1);
      }
      if (want.live) this.liveRooms.add(want.fn);
    }
    if (!chain) {
      // Edit mode: every room back in its place, at full size.
      for (const [name, group] of this.groups) {
        const room = this.base.get(name);
        if (room) place(group, room);
        group.scale.set(1, 1, 1);
      }
    }
    if (!animate) for (const entry of this.folding) this.drop(entry);
    if (!animate) this.folding.length = 0;
    this.root.updateMatrixWorld(true);
  }

  // The guide is out of the rooms the stack left, so they may fold now.
  release(time: number): void {
    for (const entry of this.folding) {
      if (entry.motion !== 'held') continue;
      entry.motion = 'fold';
      entry.since = time;
    }
  }

  // Advances the grow and fold animations. Returns true while any room changes size.
  update(time: number, reducedMotion: boolean): boolean {
    let moving = false;
    for (const entry of this.shown.values()) {
      if (entry.motion !== 'grow') continue;
      const t = reducedMotion ? 1 : Math.min(1, (time - entry.since) / GROW_SECONDS);
      const s = LOW + (1 - LOW) * ease(t);
      entry.object.scale.set(1, s, s);
      if (t >= 1) entry.motion = 'still';
      else moving = true;
    }
    for (let i = this.folding.length - 1; i >= 0; i--) {
      const entry = this.folding[i];
      if (entry.motion !== 'fold') continue;
      const t = reducedMotion ? 1 : Math.min(1, (time - entry.since) / FOLD_SECONDS);
      const s = 1 - (1 - LOW) * ease(t);
      entry.object.scale.set(1, s, s);
      if (t >= 1) {
        this.drop(entry);
        this.folding.splice(i, 1);
      } else moving = true;
    }
    return moving;
  }

  dispose(): void {
    for (const entry of this.shown.values()) if (!entry.live) entry.object.removeFromParent();
    for (const entry of this.folding) entry.object.removeFromParent();
    this.shown.clear();
    this.folding.length = 0;
    this.liveRooms.clear();
  }

  private copy(group: Group, room: Room): Group {
    const copy = group.clone();
    copy.visible = true;
    place(copy, room);
    this.root.add(copy);
    return copy;
  }

  // A copy leaves the scene; an own group stays (its bay hides it while it is off the chain).
  private drop(entry: Shown): void {
    if (!entry.live) entry.object.removeFromParent();
    else entry.object.scale.set(1, 1, 1);
  }
}
