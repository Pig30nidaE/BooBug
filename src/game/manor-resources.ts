import { Mesh, SkinnedMesh, Texture } from 'three';
import type { Object3D, Skeleton } from 'three';

// Pass every retired root together: cloned models can share geometry, maps and skeletons.
export function disposeModels(...roots: Object3D[]): void {
  const resources = new Set<{ dispose(): void }>();
  const skeletons = new Set<Skeleton>();
  const bitmaps = new Set<ImageBitmap>();
  for (const root of roots) {
    root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      resources.add(object.geometry);
      if (object instanceof SkinnedMesh) skeletons.add(object.skeleton);
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        resources.add(material);
        for (const value of Object.values(material)) {
          if (!(value instanceof Texture)) continue;
          resources.add(value);
          const image: unknown = value.image;
          if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)
            bitmaps.add(image);
        }
      }
    });
  }
  const boneTextures = new Set<Texture>();
  for (const skeleton of skeletons) {
    for (const field of ['boneTexture', 'previousBoneTexture'] as const) {
      const texture = skeleton[field];
      if (!texture) continue;
      resources.delete(texture);
      if (boneTextures.has(texture)) skeleton[field] = null;
      else boneTextures.add(texture);
    }
    skeleton.dispose();
  }
  for (const resource of resources) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}
