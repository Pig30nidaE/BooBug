import { Box3, Group, Mesh, Vector3 } from 'three';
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
