import Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../interp/types.ts';
import type { ManorCue, ManorMapHandle } from '../state/manor-cue.ts';
import { MAP_HEIGHT, MAP_WIDTH, ManorScene } from './manor-scene.ts';

interface MapViewProps {
  rooms: readonly string[];
  links: readonly [string, string][];
  visited: ReadonlySet<string>;
  snapshot: Snapshot;
  cue: ManorCue | null;
  mode: 'day' | 'night';
  muted: boolean;
  patchState: 'proposed' | 'rejected' | null;
  atBreakpoint: boolean;
  watching: boolean;
  route: 'choice' | 'loop' | null;
  zoom: number;
  onDrawn: () => void;
  onScene: (scene: ManorMapHandle | null) => void;
  onHover: (text: string | null) => void;
}

export function MapView({
  rooms, links, visited, snapshot, cue, mode, muted, patchState, atBreakpoint, watching,
  route, zoom, onDrawn, onScene, onHover,
}: MapViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ManorScene | null>(null);
  const lastCue = useRef<ManorCue | null>(null);
  const [failed, setFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (host.current === null) return undefined;
    const created = new ManorScene();
    created.onHover = onHover;
    created.onError = () => setFailed(true);
    let game: Phaser.Game | undefined;
    try {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        backgroundColor: '#211b2b',
        pixelArt: true,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
          width: MAP_WIDTH,
          height: MAP_HEIGHT,
        },
        scene: created,
      });
      scene.current = created;
      onScene(created);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
    return () => {
      scene.current = null;
      onScene(null);
      game?.destroy(true);
    };
  }, [onHover, onScene]);

  useEffect(() => {
    scene.current?.setZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    const activeCue = lastCue.current === cue ? null : cue;
    lastCue.current = cue;
    scene.current?.setPresentation({
      rooms, links, visited, mode, muted, reducedMotion, patchState, atBreakpoint, watching, route,
    });
    scene.current?.showSnapshot(snapshot, activeCue);
    onDrawn();
  }, [
    rooms, links, visited, snapshot, cue, mode, muted, reducedMotion, patchState,
    atBreakpoint, watching, route, onDrawn,
  ]);

  if (failed) return <p className="map-failed" role="alert">Manor assets failed to load</p>;
  return <div className="map" ref={host} aria-label="Haunted manor map" role="region" />;
}
