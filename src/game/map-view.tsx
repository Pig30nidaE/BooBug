import Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../interp/types.ts';
import { MAP_HEIGHT, MAP_WIDTH, MapScene } from './map-scene.ts';

export interface MapViewProps {
  rooms: readonly string[];
  links: readonly [string, string][];
  snapshot: Snapshot;
  zoom: number;
  // Called after the scene has been asked to draw, for rewind timing.
  onDrawn?: () => void;
  // Gives the scene to the parent for the rewind benchmark.
  onScene?: (scene: MapScene | null) => void;
  // Hover text of a map item (block tooltip), or null when the pointer leaves.
  onHover?: (text: string | null) => void;
}

export function MapView(props: MapViewProps) {
  const { rooms, links, snapshot, zoom, onDrawn, onScene, onHover } = props;
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<MapScene | null>(null);
  const [failed, setFailed] = useState(false);
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;

  useEffect(() => {
    if (host.current === null) return undefined;
    const created = new MapScene();
    created.onHover = (text) => onHoverRef.current?.(text);
    let game: Phaser.Game | null = null;
    try {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        backgroundColor: '#070a10',
        transparent: true,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
          width: MAP_WIDTH,
          height: MAP_HEIGHT,
        },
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
    scene.current?.setZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    scene.current?.showSnapshot(snapshot);
    onDrawn?.();
  }, [snapshot, onDrawn]);

  if (failed) return <p className="map-failed">Map failed to start</p>;
  // Phaser blocks the default of pointerdown, so move focus here ourselves. This keeps
  // editor-only shortcuts (Mod+S and others) from firing after the user clicks the map.
  return (
    <div
      className="map"
      ref={host}
      tabIndex={-1}
      onPointerDownCapture={() => host.current?.focus({ preventScroll: true })}
    />
  );
}
