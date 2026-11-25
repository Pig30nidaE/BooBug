import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MANOR_ASSET_ROOT, parseManorClips, type ManorClip } from './manor-assets.ts';
import './manor-gallery.css';

type Rect = { x: number; y: number; w: number; h: number };
type Atlas = { frames: Record<string, { frame: Rect }>; meta: { size: { w: number; h: number } } };
type Sound = { file: string; loop: boolean };
type Entry =
  | { kind: 'frame'; key: string; group: string; frame: Rect }
  | { kind: 'clip'; key: string; clip: ManorClip }
  | { kind: 'sound'; key: string; sound: Sound };
type Library = { atlas: Atlas; entries: Entry[] };

const ASSET_URL = import.meta.env.BASE_URL + MANOR_ASSET_ROOT;
const ATLAS_URL = ASSET_URL + 'manor.png';
const TABS = { frame: 'Frames', clip: 'Animations', sound: 'Sounds' } as const;
const KINDS = Object.keys(TABS) as Entry['kind'][];
const FUTURE_PREVIEWS = {
  Arrays: ['value/array', 'value/array-selected', 'value/array-guard',
    'tile/bridge-center', 'memory/array-end'],
  Pointers: ['pointer/rope-source', 'pointer/rope-target', 'pointer/rope-straight',
    'pointer/rope-bend', 'pointer/rope-frayed', 'memory/loose-rope', 'memory/sunk-plank',
    'rope-bind', 'rope-unbind'],
  Hazards: ['memory/null', 'memory/puddle', 'hazard/sealed-vitrine',
    'hazard/assert-curse', 'puddle-splash', 'petrify', 'electric'],
  Threads: ['hazard/house-active', 'hazard/house-zombie', 'hazard/house-crowd',
    'hazard/deadlock', 'crew-wait', 'crew-walk', 'crew-possessed', 'deadlock'],
} satisfies Record<string, readonly string[]>;
const PREVIEW_TOPICS = Object.keys(FUTURE_PREVIEWS) as (keyof typeof FUTURE_PREVIEWS)[];

async function readJson(file: string): Promise<unknown> {
  const response = await fetch(ASSET_URL + file);
  if (!response.ok) throw new Error(`Could not load ${file} (${response.status}).`);
  return response.json();
}

async function loadLibrary(): Promise<Library> {
  const image = new Image();
  image.src = ATLAS_URL;
  const [atlasData, motion] = await Promise.all([
    readJson('manor.json'), readJson('motion.json'), image.decode(),
  ]);
  const atlas = atlasData as Atlas;
  const animation = parseManorClips(motion, (key) => Object.hasOwn(atlas.frames, key));
  if (animation === null) throw new Error('Invalid animation manifest.');
  const { sound } = motion as { sound: Record<string, Sound> };
  const entries: Entry[] = [];
  for (const [key, { frame }] of Object.entries(atlas.frames)) {
    entries.push({ kind: 'frame', key, frame, group: key.split('/')[0] });
  }
  for (const [key, clip] of animation.clips) entries.push({ kind: 'clip', key, clip });
  for (const [key, asset] of Object.entries(sound)) {
    entries.push({ kind: 'sound', key, sound: asset });
  }
  return { atlas, entries };
}

function Sprite({ atlas, frame, large = false }: { atlas: Atlas; frame: Rect; large?: boolean }) {
  const { w, h } = atlas.meta.size;
  // Percentage offsets keep the exact crop when CSS scales the preview down.
  const scale = large
    ? Math.max(1, Math.min(8, Math.floor(Math.min(480 / frame.w, 300 / frame.h))))
    : Math.min(2, 120 / frame.w, 64 / frame.h);
  return (
    <span
      aria-hidden="true"
      className="sprite"
      style={{
        width: frame.w * scale,
        aspectRatio: frame.w / frame.h,
        backgroundImage: `url("${ATLAS_URL}")`,
        backgroundSize: `${100 * w / frame.w}% ${100 * h / frame.h}%`,
        backgroundPosition: `${100 * frame.x / (w - frame.w)}% ${100 * frame.y / (h - frame.h)}%`,
      }}
    />
  );
}

function Preview({ atlas, entry }: { atlas: Atlas; entry: Entry }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const clip = entry.kind === 'clip' ? entry.clip : null;
  useEffect(() => {
    if (!playing || clip === null) return;
    const timeout = window.setTimeout(() => {
      if (index + 1 < clip.frames.length) setIndex(index + 1);
      else if (clip.loop) setIndex(0);
      else setPlaying(false);
    }, clip.durationMs[index]);
    return () => window.clearTimeout(timeout);
  }, [clip, index, playing]);

  const frameKey = clip?.frames[index] ?? entry.key;
  const frame = atlas.frames[frameKey]?.frame;
  return (
    <section id="asset-preview" className="preview" aria-label="Asset preview">
      <h2>{entry.key}</h2>
      {entry.kind === 'sound' ? (
        <>
          <audio controls preload="none" src={ASSET_URL + entry.sound.file} loop={entry.sound.loop} />
          <p>{entry.sound.loop ? 'Loops until paused' : 'Plays once'}</p>
        </>
      ) : (
        <>
          <div className="preview-stage"><Sprite atlas={atlas} frame={frame} large /></div>
          <p className="frame-caption">{frameKey} · {frame.w} × {frame.h} px</p>
          {clip !== null && (
            <div className="clip-controls">
              <button type="button" onClick={() => {
                if (!playing && !clip.loop && index === clip.frames.length - 1) setIndex(0);
                setPlaying(!playing);
              }}>{playing ? 'Pause' : 'Play animation'}</button>
              <label>
                Frame {index + 1} / {clip.frames.length}
                <input type="range" min={0} max={clip.frames.length - 1} value={index}
                  onChange={(event) => {
                    setPlaying(false);
                    setIndex(event.currentTarget.valueAsNumber);
                  }} />
              </label>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Gallery({ library }: { library: Library }) {
  const { atlas, entries } = library;
  const [kind, setKind] = useState<Entry['kind']>('frame');
  const [selectedKey, setSelectedKey] = useState('map/night');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [topic, setTopic] = useState<keyof typeof FUTURE_PREVIEWS | null>(null);
  const previewKeys: readonly string[] | null = topic === null ? null : FUTURE_PREVIEWS[topic];
  const catalog = entries.filter((entry) => previewKeys === null || previewKeys.includes(entry.key));
  const byKind = catalog.filter((entry) => entry.kind === kind);
  const groups = [...new Set(
    entries.flatMap((entry) => entry.kind === 'frame' ? [entry.group] : []),
  )].sort();
  const shown = byKind.filter((entry) => entry.key.includes(query.trim().toLowerCase())
    && (group === '' || entry.kind !== 'frame' || entry.group === group));
  const selected = shown.find((entry) => entry.key === selectedKey) ?? shown[0];
  return (
    <main>
      <header>
        <div>
          <a href={import.meta.env.BASE_URL}>BooBug</a>
          <h1>Manor asset gallery</h1>
        </div>
        <a className="tour-link" href={`${import.meta.env.BASE_URL}?example=manor`}>
          Open C verification example
        </a>
      </header>
      <div className="filters preview-topics" aria-label="Preview topics">
        <button type="button" aria-pressed={topic === null}
          onClick={() => { setTopic(null); setQuery(''); setGroup(''); }}>
          All assets
        </button>
        {PREVIEW_TOPICS.map((name) => (
          <button type="button" key={name} aria-pressed={topic === name}
            onClick={() => {
              setTopic(name);
              setKind('frame');
              setQuery('');
              setGroup('');
            }}>
            {name}
          </button>
        ))}
        {topic !== null && <p>Asset preview. Interpreter support is planned.</p>}
      </div>
      <div className="gallery-layout">
        {selected === undefined
          ? <section id="asset-preview" className="preview">No matching assets</section>
          : <Preview key={`${kind}/${selected.key}`} atlas={atlas} entry={selected} />}
        <section className="catalog" aria-label="Asset catalog">
          <div className="tabs" aria-label="Asset types">
            {KINDS.map((tab) => (
              <button type="button" key={tab} aria-pressed={kind === tab} onClick={() => {
                setKind(tab);
                setQuery('');
                setGroup('');
              }} disabled={topic !== null && !catalog.some((entry) => entry.kind === tab)}>
                {TABS[tab]} <span>{catalog.filter((entry) => entry.kind === tab).length}</span>
              </button>
            ))}
          </div>
          <div className="filters">
            <input type="search" aria-label="Search asset names" placeholder="Search names"
              value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
            {kind === 'frame' && (
              <select aria-label="Frame group" value={group}
                onChange={(event) => setGroup(event.currentTarget.value)}>
                <option value="">All groups</option>
                {groups.map((name) => <option key={name}>{name}</option>)}
              </select>
            )}
          </div>
          <p className="results" aria-live="polite">{shown.length} of {byKind.length} shown</p>
          <div className={kind === 'sound' ? 'asset-list sound-list' : 'asset-list'}>
            {shown.map((entry) => (
              <button type="button" key={entry.key} aria-pressed={selected?.key === entry.key}
                onClick={() => {
                  setSelectedKey(entry.key);
                  if (matchMedia('(max-width: 760px)').matches) {
                    document.getElementById('asset-preview')?.scrollIntoView();
                  }
                }}>
                {entry.kind !== 'sound' && (
                  <span className="thumb">
                    <Sprite atlas={atlas} frame={entry.kind === 'frame'
                      ? entry.frame : atlas.frames[entry.clip.frames[0]].frame} />
                  </span>
                )}
                <span>{entry.key}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

const root = createRoot(document.getElementById('gallery')!);
loadLibrary().then((library) => root.render(<Gallery library={library} />)).catch((error: unknown) => {
  root.render(<p role="alert">{error instanceof Error ? error.message : 'Could not load assets.'}</p>);
});
