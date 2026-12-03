import { useState } from 'react';
import { wingAt } from './manor-layout.ts';
import type { Layout, Point } from './manor-layout.ts';

export interface ManorMapPosition {
  player: Point;
  guide: Point | null;
  heading: number;
  route: readonly Point[];
  hazard: Point | null;
}

interface Props {
  layout: Layout;
  position: ManorMapPosition;
  following: boolean;
  activeRoom: string | undefined;
  fault: string | null;
  // False while debugging or in a flow: only rooms, the garden and the crypt are drawn.
  corridors: boolean;
  onRoom: (name: string) => void;
  onGraveyard: () => void;
  onClose: () => void;
}

export function ManorMinimap({
  layout, position, following, activeRoom, fault, corridors, onRoom, onGraveyard, onClose,
}: Props) {
  const [selectedWing, setSelectedWing] = useState<number | null>(null);
  const focus = following && position.guide ? position.guide : position.player;
  const wing = Math.min(layout.wings.length - 1, selectedWing ?? wingAt(layout, focus));
  // Without corridors the rooms of the call chain stand anywhere: frame all of them at once.
  const chain = !corridors && layout.rooms.length > 0;
  const outside = [layout.garden, layout.stairs, layout.crypt].some(area =>
    focus.x >= area.left && focus.x <= area.right && focus.z >= area.back && focus.z <= area.front);
  const inCrypt = chain ? outside && focus.z > 6 : selectedWing === null && focus.z > 6;
  const span = {
    left: Math.min(...layout.rooms.map(room => room.bounds.left)) - 3,
    right: Math.max(...layout.rooms.map(room => room.bounds.right)) + 3,
    back: Math.min(...layout.rooms.map(room => room.bounds.back)) - 3,
    front: Math.max(...layout.rooms.map(room => room.bounds.front)) + 3,
  };
  const left = inCrypt || !chain ? layout.west - 3 : span.left;
  const width = inCrypt || !chain ? layout.east - left + 6 : span.right - span.left;
  const back = inCrypt ? 5 : chain ? span.back : layout.wings[wing].z - 11;
  const height = inCrypt ? 19 : chain ? span.front - span.back : 22;
  const here = layout.rooms.find(room => (chain || room.wing === wing) &&
    focus.x >= room.bounds.left && focus.x <= room.bounds.right &&
    focus.z >= room.bounds.back && focus.z <= room.bounds.front)?.name;
  const route = [focus, ...position.route].map(point => point.x + ',' + point.z).join(' ');
  return (
    <aside className="manor-minimap" aria-label="Live minimap">
      <header>
        <strong>Minimap <span>N ↑</span></strong>
        <button autoFocus type="button" aria-label="Close minimap" onClick={onClose}>Close</button>
      </header>
        {!chain && <div className="minimap-level">
          <button type="button" aria-label="Previous wing" disabled={wing === 0}
            onClick={() => setSelectedWing(wing - 1)}>←</button>
          <span>{inCrypt ? 'Heap garden' : 'Wing ' + (wing + 1) + ' / ' + layout.wings.length}</span>
          <button type="button" aria-label="Next wing" disabled={wing >= layout.wings.length - 1}
            onClick={() => setSelectedWing(wing + 1)}>→</button>
          {selectedWing !== null && <button type="button" onClick={() => setSelectedWing(null)}>Locate</button>}
        </div>}
        <svg id="manor-minimap-map" viewBox={`${left} ${back} ${width} ${height}`}
          role="group" aria-label="Rooms and current route">
          {[...corridors ? [...layout.wings.map(wing => wing.bounds), ...layout.spines] : [],
            layout.garden, layout.stairs, layout.crypt].map((area, index) => (
            <rect key={index} className="minimap-passage" x={area.left} y={area.back}
              width={area.right - area.left} height={area.front - area.back} />
          ))}
          {layout.rooms.filter(room => (chain || room.wing === wing) && !inCrypt).map(room => (
            <g key={room.name} role="button" tabIndex={0} aria-label={'Minimap: walk to ' + room.name}
              className="minimap-room" data-running={activeRoom === room.name}
              onClick={() => onRoom(room.name)} onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onRoom(room.name);
                }
              }}>
              <title>{room.name}() · Walk here</title>
              <rect x={room.bounds.left} y={room.bounds.back}
                width={room.bounds.right - room.bounds.left}
                height={room.bounds.front - room.bounds.back} rx={0.4} />
              <text x={room.bounds.left + 1.25} y={room.bounds.back + 1.8}
                style={{ fontSize: width / 22 }}>{room.slot + 1}</text>
              <path className="minimap-door" d={Math.abs(Math.sin(room.yaw)) < 0.5
                ? `M${room.door.x - 0.7},${room.door.z} h1.4` : `M${room.door.x},${room.door.z - 0.7} v1.4`} />
            </g>
          ))}
          <g role="button" tabIndex={0} className="minimap-room" aria-label="Minimap: walk to graveyard"
            onClick={onGraveyard} onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onGraveyard(); }
            }}>
            <rect x={layout.crypt.left} y={layout.crypt.back} width={9.6} height={12} />
            <text x={layout.east} y={17}>Heap</text>
          </g>
          {position.route.length > 0 && <polyline className="minimap-route" points={route} />}
          <circle className="minimap-player" cx={position.player.x} cy={position.player.z} r={0.65} />
          {position.guide && <path className="minimap-guide"
            transform={`translate(${position.guide.x} ${position.guide.z})`}
            d="M0,-0.9 L0.85,0 L0,0.9 L-0.85,0 Z" />}
          <path className="minimap-view" transform={`translate(${focus.x} ${focus.z}) rotate(${-position.heading * 180 / Math.PI})`}
            d="M-1.2,-1.8 L0,-3 L1.2,-1.8" />
          {position.hazard && <g className="minimap-hazard" role="img" aria-label={fault ?? 'Fault'}
            transform={`translate(${position.hazard.x} ${position.hazard.z})`}>
            <circle r={1.25} /><text y={0.48}>!</text>
          </g>}
        </svg>
        <div className="minimap-legend"><span>● You</span><span>◆ Execution</span><span>! Fault</span></div>
        <small className="minimap-location">
          {here ? here + '()' : inCrypt ? 'Heap garden' : corridors ? 'Corridor' : ''}
        </small>
        <small>Room numbers · full names in Floor plan</small>
    </aside>
  );
}
