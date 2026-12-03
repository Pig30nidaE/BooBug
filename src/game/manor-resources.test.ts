import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Bone, BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Texture,
} from 'three';
import { disposeModels } from './manor-resources.ts';

test('shared geometry, materials and maps dispose once across overlapping retired roots', () => {
  const geometry = new BoxGeometry();
  const map = new Texture();
  const standard = new MeshStandardMaterial({ map, normalMap: map, alphaMap: map });
  const basic = new MeshBasicMaterial({ map });
  const first = new Mesh(geometry, [standard, basic]);
  const second = new Mesh(geometry, standard);
  const group = new Group();
  group.add(first, second);
  const calls = new Map<object, number>();
  for (const resource of [geometry, map, standard, basic]) {
    calls.set(resource, 0);
    resource.addEventListener('dispose', () => {
      calls.set(resource, (calls.get(resource) ?? 0) + 1);
    });
  }

  disposeModels(group, first, second, group);

  assert.deepEqual([...calls.values()], [1, 1, 1, 1]);
  assert.equal(standard.map, map);
  assert.equal(first.geometry, geometry);
});

test('shared skinned meshes release bone textures once and clear references', () => {
  const skeleton = new Skeleton([new Bone()]);
  skeleton.computeBoneTexture();
  const texture = skeleton.boneTexture;
  assert(texture);
  let disposed = 0;
  texture.addEventListener('dispose', () => { disposed++; });
  const geometry = new BoxGeometry();
  const material = new MeshStandardMaterial();
  const first = new SkinnedMesh(geometry, material);
  const second = new SkinnedMesh(geometry, material);
  first.bind(skeleton);
  second.bind(skeleton);

  disposeModels(first, second);

  assert.equal(disposed, 1);
  assert.equal(skeleton.boneTexture, null);
  assert.equal(skeleton.previousBoneTexture, null);
});

test('cloned skeletons release current and previous bone textures once', () => {
  const first = new Skeleton([new Bone()]);
  const second = first.clone();
  first.computeBoneTexture();
  second.computeBoneTexture();
  const current = first.boneTexture;
  const previous = second.boneTexture;
  assert(current);
  assert(previous);
  assert.notEqual(current, previous);
  first.previousBoneTexture = previous;
  const calls = new Map([[current, 0], [previous, 0]]);
  for (const texture of calls.keys()) {
    texture.addEventListener('dispose', () => {
      calls.set(texture, (calls.get(texture) ?? 0) + 1);
    });
  }
  const geometry = new BoxGeometry();
  const material = new MeshStandardMaterial({ map: current });
  const firstMesh = new SkinnedMesh(geometry, material);
  const secondMesh = new SkinnedMesh(geometry, material);
  firstMesh.bind(first);
  secondMesh.bind(second);

  disposeModels(firstMesh, secondMesh);

  assert.deepEqual([...calls.values()], [1, 1]);
  assert.equal(first.boneTexture, null);
  assert.equal(first.previousBoneTexture, null);
  assert.equal(second.boneTexture, null);
});
