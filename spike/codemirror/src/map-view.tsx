import Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from './interp/types.ts';
import { MAP_HEIGHT, MAP_WIDTH, MapScene } from './map-scene.ts';

export interface MapViewProps {
  rooms: readonly string[];
  links: readonly [string, string][];
  snapshot: Snapshot;
  // Called after the scene has been asked to draw, for rewind timing.
  onDrawn?: () => void;
  // Gives the scene to the parent for the rewind benchmark.
  onScene?: (scene: MapScene | null) => void;
}

export function MapView({ rooms, links, snapshot, onDrawn, onScene }: MapViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<MapScene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (host.current === null) return undefined;
    const created = new MapScene();
    let game: Phaser.Game | null = null;
    try {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        width: MAP_WIDTH,
        height: MAP_HEIGHT,
        backgroundColor: '#120f1a',
        pixelArt: true,
        scene: created,
      });
      scene.current = created;
      onScene?.(created);
    } catch (err) {
      console.error(err);
      setFailed(true);
    }
    return () => {
      scene.current = null;
      onScene?.(null);
      game?.destroy(true);
    };
    // The game is created once; onScene is read at mount time.
  }, []);

  useEffect(() => {
    scene.current?.setRooms(rooms, links);
  }, [rooms, links]);

  useEffect(() => {
    scene.current?.showSnapshot(snapshot);
    onDrawn?.();
  }, [snapshot, onDrawn]);

  if (failed) return <p className="map-failed">Map failed to start</p>;
  return <div className="map" ref={host} />;
}
