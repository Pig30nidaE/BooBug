import {
  AnimationMixer, Box3, Group, LoopOnce, Mesh, MeshStandardMaterial, Vector3,
} from 'three';
import type { AnimationAction, AnimationClip, Object3D, Scene } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { dressExplorer } from './manor-costume.ts';
import { crossedContact, GAITS } from './manor-locomotion.ts';
import type { Gait } from './manor-locomotion.ts';

const MODELS = {
  stone: 'dungeon/tile_large', wood: 'dungeon/wood_large_dark',
  wall: 'dungeon/wall', lowWall: 'dungeon/wall_half',
  window: 'dungeon/wall_archedwindow_gated', doorway: 'dungeon/wall_doorway_sides',
  column: 'dungeon/pillar_decorated',
  desk: 'dungeon/table_medium_tablecloth_decorated_B',
  kitchen: 'dungeon/table_medium_decorated_A', shelf: 'dungeon/shelf_large',
  chair: 'dungeon/chair', candle: 'dungeon/candle_lit',
  banner: 'dungeon/banner_patternA_red', blueBanner: 'dungeon/banner_patternA_blue',
  stairs: 'dungeon/stairs_long', dirt: 'dungeon/floor_dirt_large',
  gardenArch: 'halloween/arch', pumpkin: 'halloween/pumpkin_orange_jackolantern',
  tree: 'halloween/tree_dead_large_decorated', fence: 'halloween/fence',
  shrine: 'halloween/shrine_candles', coffin: 'halloween/coffin_decorated',
  cross: 'kenney/gravestone-cross', broken: 'kenney/gravestone-broken',
  round: 'kenney/gravestone-round', lantern: 'kenney/lantern-candle',
  plot: 'kenney/grave', iron: 'kenney/iron-fence', ghost: 'kenney/character-ghost',
  medallion: 'dungeon/floor_tile_small_decorated', torch: 'dungeon/torch_lit',
  chest: 'dungeon/chest', shield: 'dungeon/sword_shield_broken',
  mausoleum: 'halloween/crypt', yellowPumpkin: 'halloween/pumpkin_yellow_jackolantern',
  memorial: 'halloween/plaque_candles', bench: 'halloween/bench_decorated',
  standingLight: 'halloween/lantern_standing', orangePine: 'halloween/tree_pine_orange_medium',
};
export type Model = keyof typeof MODELS;

const CLIPS = {
  idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop',
  interact: 'Interact', resident: 'Idle_Lantern_Loop', residentWalk: 'Walk_Carry_Loop',
  inscribe: 'Spell_Simple_Shoot', gather: 'PickUp_Table', dispel: 'Spell_Simple_Exit',
  signal: 'Idle_Rail_Call', flinch: 'Hit_Chest',
  // From Universal Animation Library 2: opening a chest, being thrown back by a fault, tossing
  // a freed block away, nodding or shaking the head at a branch, waiting at a breakpoint.
  openChest: 'Chest_Open', knockback: 'Hit_Knockback', toss: 'OverhandThrow',
  affirm: 'Yes', refuse: 'Idle_No_Loop', wait: 'Idle_FoldArms_Loop',
};
type Motion = keyof typeof CLIPS;

function isGait(motion: Motion | undefined): motion is Gait {
  return motion === 'walk' || motion === 'run' || motion === 'residentWalk';
}

export async function loadManorAssets() {
  const loader = new GLTFLoader();
  const folder = import.meta.env.BASE_URL + 'assets/manor-3d/';
  const names = Object.keys(MODELS) as Model[];
  const [scenes, first, second, character] = await Promise.all([
    Promise.all(names.map(model => loader.loadAsync(folder + MODELS[model] + '.glb'))),
    loader.loadAsync(folder + 'ual1.glb'), loader.loadAsync(folder + 'ual2.glb'),
    loader.loadAsync(folder + 'character.glb'),
  ]);
  const assets = new Map<Model, { object: Group; size: Vector3; center: Vector3 }>();
  names.forEach((name, index) => {
    const scene = scenes[index].scene;
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    center.y = box.min.y;
    scene.traverse(object => {
      if (object instanceof Mesh) {
        object.castShadow = !['stone', 'wood', 'dirt', 'plot', 'medallion'].includes(name);
        object.receiveShadow = true;
      }
    });
    assets.set(name, { object: scene, size, center });
  });
  const clips = new Map([...first.animations, ...second.animations].map(clip => [clip.name, clip]));
  disposeModels(second.scene);
  return { assets, clips, rig: first.scene, explorer: character.scene };
}

export type ManorAssets = Awaited<ReturnType<typeof loadManorAssets>>;
export type Size = readonly [number, number?, number?];

export function prop(assets: ManorAssets, name: Model, size: Size): Group {
  const asset = assets.assets.get(name);
  if (!asset) throw new Error('Missing model ' + name);
  const model = asset.object.clone();
  model.position.sub(asset.center);
  const root = new Group();
  root.add(model);
  const x = size[0] / asset.size.x;
  const y = size[1] === undefined ? x : size[1] / asset.size.y;
  const z = size[2] === undefined ? x : size[2] / asset.size.z;
  root.scale.set(x, y, z);
  return root;
}

export class ManorActor {
  readonly object = new Group();
  private readonly mixer: AnimationMixer;
  private action: AnimationAction | undefined;
  private motion: Motion | undefined;
  private readonly clips: Map<string, AnimationClip>;

  constructor(assets: ManorAssets, scene: Scene, resident: boolean) {
    const rig = clone(resident ? assets.rig : assets.explorer);
    const box = new Box3().setFromObject(rig);
    const scale = 1.57 / (box.max.y - box.min.y);
    rig.scale.multiplyScalar(scale);
    rig.position.y -= box.min.y * scale;
    rig.traverse(object => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        object.frustumCulled = false;
        if (resident) {
          object.material = new MeshStandardMaterial({
            color: 0x8adacf, emissive: 0x2b857f, emissiveIntensity: 0.7, roughness: 0.78,
          });
        }
      }
    });
    this.object.add(rig);
    if (resident) {
      const hand = rig.getObjectByName('hand_r');
      if (hand) {
        const lantern = prop(assets, 'lantern', [0.19]);
        this.object.add(lantern);
        this.object.updateMatrixWorld(true);
        hand.attach(lantern);
        lantern.position.set(0, 0, 0);
      }
    } else dressExplorer(this.object, rig);
    scene.add(this.object);
    this.mixer = new AnimationMixer(rig);
    this.clips = assets.clips;
    this.play(resident ? 'resident' : 'idle');
  }

  play(motion: Motion, duration?: number): void {
    if (this.motion === motion && duration === undefined) return;
    const clip = this.clips.get(CLIPS[motion]);
    if (!clip) throw new Error('Missing animation ' + CLIPS[motion]);
    const next = this.mixer.clipAction(clip);
    const phase = this.action && isGait(this.motion) && isGait(motion)
      ? this.action.time / this.action.getClip().duration : 0;
    if (next !== this.action) this.action?.fadeOut(0.15);
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).fadeIn(0.15);
    next.time = phase * clip.duration;
    if (duration !== undefined) next.setEffectiveTimeScale(clip.duration / duration);
    if (motion === 'interact' || motion === 'openChest' || duration !== undefined) {
      next.setLoop(LoopOnce, 1);
      next.clampWhenFinished = true;
    }
    next.play();
    this.motion = motion;
    this.action = next;
  }

  animate(dt: number, speed: number): boolean {
    const action = this.action;
    const gait = this.motion;
    if (!action || !isGait(gait)) {
      this.mixer.update(dt);
      return false;
    }
    const duration = action.getClip().duration;
    const phase = action.time / duration;
    action.setEffectiveTimeScale(speed / GAITS[gait].clipSpeed);
    this.mixer.update(dt);
    return crossedContact(gait, phase, action.time / duration);
  }
}

export function disposeModels(...roots: Object3D[]): void {
  const resources = new Set<{ dispose(): void }>();
  for (const root of roots) {
    root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      resources.add(object.geometry);
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        resources.add(material);
        if (material instanceof MeshStandardMaterial) {
          for (const map of [material.map, material.normalMap, material.roughnessMap,
            material.metalnessMap, material.aoMap, material.emissiveMap]) {
            if (map) resources.add(map);
          }
        }
      }
    });
  }
  for (const resource of resources) resource.dispose();
}
