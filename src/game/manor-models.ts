import {
  Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModels } from './manor-resources.ts';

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

const ESSENTIAL_MODELS: readonly Model[] = [
  'stone', 'wood', 'wall', 'lowWall', 'window', 'doorway', 'desk', 'kitchen', 'stairs', 'dirt',
  'cross', 'broken', 'round', 'lantern', 'plot', 'iron', 'ghost', 'medallion', 'chest',
];

export interface ManorLoadProgress {
  phase: 'essential' | 'decorative';
  loaded: number;
  total: number;
  failed: number;
}

interface ModelAsset {
  object: Group;
  size: Vector3;
  center: Vector3;
}

function modelAsset(object: Group, name?: Model): ModelAsset {
  object.updateMatrixWorld(true);
  const box = new Box3().setFromObject(object);
  const size = box.isEmpty() ? new Vector3(1, 1, 1) : box.getSize(new Vector3());
  const center = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3());
  if (!box.isEmpty()) center.y = box.min.y;
  object.traverse(part => {
    if (!(part instanceof Mesh)) return;
    part.castShadow = name !== undefined &&
      !['stone', 'wood', 'dirt', 'plot', 'medallion'].includes(name);
    part.receiveShadow = true;
  });
  return { object, size, center };
}

function fallbackModel(name: Model): Group {
  const object = new Group();
  // Missing decoration can disappear. Basic furniture retains its silhouette.
  if (['window', 'column', 'shelf', 'chair', 'bench'].includes(name)) {
    const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({
      color: name === 'window' ? 0x3a555c : 0x594a50, roughness: 0.95,
    }));
    box.position.y = 0.5;
    object.add(box);
  }
  return object;
}

function placeModel(asset: ModelAsset, root: Group, size: Size): void {
  root.clear();
  const model = asset.object.clone();
  model.position.sub(asset.center);
  root.add(model);
  const x = size[0] / Math.max(asset.size.x, 0.001);
  const y = size[1] === undefined ? x : size[1] / Math.max(asset.size.y, 0.001);
  const z = size[2] === undefined ? x : size[2] / Math.max(asset.size.z, 0.001);
  root.scale.set(x, y, z);
}

export async function loadManorAssets(options: {
  signal?: AbortSignal;
  onProgress?: (progress: ManorLoadProgress) => void;
} = {}) {
  const loader = new GLTFLoader();
  const folder = import.meta.env.BASE_URL + 'assets/manor-3d/';
  const names = Object.keys(MODELS) as Model[];
  const decorative = names.filter(name => !ESSENTIAL_MODELS.includes(name));
  const assets = new Map<Model, ModelAsset>();
  const owned = new Set<Group>();
  const instances = new Map<Model, { root: WeakRef<Group>; size: Size }[]>();
  const pending = new Set(decorative);
  let disposed = false;
  let decoration: Promise<void> | undefined;
  const progress: ManorLoadProgress = {
    phase: 'essential', loaded: 0, total: ESSENTIAL_MODELS.length + 2, failed: 0
  };
  const report = () => { if (!disposed) options.onProgress?.({ ...progress }); };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    options.signal?.removeEventListener('abort', dispose);
    instances.clear();
    disposeModels(...owned);
    owned.clear();
  };
  options.signal?.throwIfAborted();
  options.signal?.addEventListener('abort', dispose, { once: true });
  const load = async (path: string) => {
    const gltf = await loader.loadAsync(folder + path + '.glb');
    if (disposed) {
      disposeModels(gltf.scene);
      throw new DOMException('Manor loading was cancelled', 'AbortError');
    }
    owned.add(gltf.scene);
    return gltf;
  };
  report();
  try {
    const [first, character] = await Promise.all([
      load('ual1').then(value => { progress.loaded++; report(); return value; }),
      load('character').then(value => { progress.loaded++; report(); return value; }),
      ...ESSENTIAL_MODELS.map(async name => {
        const gltf = await load(MODELS[name]);
        assets.set(name, modelAsset(gltf.scene, name));
        progress.loaded++;
        report();
      }),
    ]);
    if (!first || !character) throw new Error('Missing manor actors');
    const clips = new Map(first.animations.map(clip => [clip.name, clip]));
    disposeModels(first.scene);
    owned.delete(first.scene);
    for (const name of decorative) {
      const fallback = fallbackModel(name);
      owned.add(fallback);
      assets.set(name, modelAsset(fallback, name));
    }
    return {
      assets, clips, explorer: character.scene, dispose,
      track(name: Model, root: Group, size: Size): void {
        if (!pending.has(name) || disposed) return;
        const waiting = instances.get(name) ?? [];
        waiting.push({ root: new WeakRef(root), size });
        instances.set(name, waiting);
      },
      decorate(): Promise<void> {
        if (decoration) return decoration;
        if (disposed) return Promise.resolve();
        progress.phase = 'decorative';
        progress.loaded = 0;
        progress.total = decorative.length + 1;
        report();
        // No optional failure rejects the usable manor, or leaves rejected promises unhandled.
        decoration = Promise.allSettled([
          ...decorative.map(async name => {
            try {
              const gltf = await load(MODELS[name]);
              const asset = modelAsset(gltf.scene, name);
              assets.set(name, asset);
              for (const instance of instances.get(name) ?? []) {
                const root = instance.root.deref();
                if (root) placeModel(asset, root, instance.size);
              }
            } finally {
              pending.delete(name);
              instances.delete(name);
            }
          }),
          load('ual2').then(second => {
            for (const clip of second.animations) clips.set(clip.name, clip);
            disposeModels(second.scene);
            owned.delete(second.scene);
          }),
        ].map(promise => promise.then(() => { progress.loaded++; report(); }, error => {
          progress.failed++;
          progress.loaded++;
          report();
          throw error;
        }))).then(() => { instances.clear(); });
        return decoration;
      }
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export type ManorAssets = Awaited<ReturnType<typeof loadManorAssets>>;
export type Size = readonly [number, number?, number?];

export function prop(assets: ManorAssets, name: Model, size: Size): Group {
  const asset = assets.assets.get(name);
  if (!asset) throw new Error('Missing model ' + name);
  const root = new Group();
  placeModel(asset, root, size);
  assets.track(name, root, size);
  return root;
}
