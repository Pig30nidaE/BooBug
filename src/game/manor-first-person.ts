import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  MathUtils, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3,
} from 'three';
import type { Layout, Point, Room } from './manor-layout.ts';
import { floorHeight } from './manor-layout.ts';

const TRAIL_LENGTH = 8;
const EYE_HEIGHT = 1.52;

function chevronGeometry() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    -0.25, 0, -0.14, 0, 0, 0.18, 0, 0, 0.02,
    -0.25, 0, -0.14, 0, 0, 0.02, -0.16, 0, -0.18,
    0.25, 0, -0.14, 0, 0, 0.02, 0, 0, 0.18,
    0.25, 0, -0.14, 0.16, 0, -0.18, 0, 0, 0.02,
  ], 3));
  return geometry;
}

export class ManorFirstPersonCamera extends PerspectiveCamera {
  private heading = 0;
  private pitch = -0.08;
  private pan = 0;
  private tilt = 0;
  private tracking = false;
  private initialized = false;

  constructor() {
    super(70, 1, 0.055, 75);
    this.rotation.order = 'YXZ';
  }

  resize(width: number, height: number, zoom: number) {
    this.aspect = width / height;
    this.fov = MathUtils.clamp(74 / Math.sqrt(zoom), 48, 94);
    this.updateProjectionMatrix();
  }

  turn(yaw: number, pitch: number) {
    if (this.tracking) this.pan += yaw;
    else this.heading += yaw;
    this.tilt = MathUtils.clamp(this.tilt + pitch, -0.74, 0.74);
  }

  get lookingAround(): boolean {
    return this.tracking && (this.pan !== 0 || this.tilt !== 0);
  }

  resetView() {
    this.initialized = false;
    this.pan = 0;
    this.tilt = 0;
  }

  updateView(eye: Point, room: Room | undefined, path: readonly Point[], follow: boolean,
    floor: number, pit: boolean, seconds: number, reduced: boolean,
    focus?: Readonly<{ x: number; y: number; z: number }>) {
    const next = path.find(p => Math.hypot(p.x - eye.x, p.z - eye.z) > 0.16);
    if (this.tracking !== follow) {
      if (!follow) {
        this.heading = this.rotation.y;
        this.pitch = this.rotation.x;
      }
      this.pan = 0;
      this.tilt = 0;
    }
    this.tracking = follow;
    const aim = next ?? (follow ? focus : undefined) ?? room?.bench;
    if (aim && (follow || !this.initialized || next)) {
      const blend = !this.initialized || reduced ? 1 : 1 - Math.exp(-9 * seconds);
      const target = Math.atan2(eye.x - aim.x, eye.z - aim.z);
      const angle = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += angle * blend;
      const pitch = pit ? -0.93 : next ? -0.08
        : Math.atan2((focus && aim === focus ? focus.y : floor + 0.8) - (floor + EYE_HEIGHT),
          Math.hypot(eye.x - aim.x, eye.z - aim.z));
      this.pitch += (pitch - this.pitch) * blend;
    }
    this.initialized = true;
    this.position.set(eye.x, floor + EYE_HEIGHT, eye.z);
    this.rotation.set(MathUtils.clamp(this.tilt + this.pitch, -1.35, 1.05),
      this.heading + this.pan, 0, 'YXZ');
    this.updateMatrixWorld();
  }
}

export class ManorFirstPerson {
  readonly camera = new ManorFirstPersonCamera();
  readonly scenery = new Group();
  private readonly marker = document.createElement('span');
  private readonly screen = new Vector3();
  private readonly transform = new Matrix4();
  private readonly trail = new InstancedMesh(chevronGeometry(),
    new MeshBasicMaterial({ color: 0x79f7ca, side: DoubleSide }), TRAIL_LENGTH);

  constructor(host: HTMLElement) {
    this.marker.className = 'manor-world-marker';
    this.marker.hidden = true;
    host.append(this.marker);
    this.scenery.visible = false;
    this.trail.frustumCulled = false;
    this.trail.count = 0;
    this.scenery.add(this.trail);
  }

  hide() {
    this.marker.hidden = true;
    this.scenery.visible = false;
  }

  route(eye: Vector3, path: readonly Point[], layout: Layout) {
    let from: Point = eye;
    let remaining = 0.72;
    let count = 0;
    for (const to of path) {
      const dx = to.x - from.x, dz = to.z - from.z;
      const length = Math.hypot(dx, dz);
      while (remaining < length && count < TRAIL_LENGTH) {
        const x = from.x + dx * remaining / length, z = from.z + dz * remaining / length;
        this.transform.makeRotationY(Math.atan2(dx, dz));
        this.transform.setPosition(x, floorHeight(layout, x, z) + 0.08, z);
        this.trail.setMatrixAt(count++, this.transform);
        remaining += 0.90;
      }
      if (count === TRAIL_LENGTH) break;
      remaining -= length;
      from = to;
    }
    this.trail.count = count;
    this.trail.instanceMatrix.needsUpdate = count > 0;
  }

  label(point: Point, height: number, label: string) {
    this.screen.set(point.x, height, point.z).project(this.camera);
    const { x, y, z } = this.screen;
    this.marker.hidden = !label || z < -1 || z > 1 || Math.abs(x) > 0.76 || y > 0.68 || y < -0.58;
    if (this.marker.hidden) return;
    this.marker.style.left = 50 + x * 50 + '%';
    this.marker.style.top = 50 - y * 50 + '%';
    if (this.marker.textContent !== label) this.marker.textContent = label;
  }

  dispose() {
    this.marker.remove();
    this.scenery.removeFromParent();
    this.trail.dispose();
    this.trail.geometry.dispose();
    this.trail.material.dispose();
  }
}
