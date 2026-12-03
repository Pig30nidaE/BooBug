import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Snapshot } from '../interp/types.ts';
import type { ManorMapHandle } from '../state/manor-cue.ts';
import { frameValues, valueLabel } from '../state/manor-execution.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import { manorHazard } from '../state/manor-hazard.ts';
import type { RoomPurpose } from '../state/manor-rooms.ts';
import { PLAYBACK_RATES } from '../state/manor-presentation.ts';
import type { PlaybackRate } from '../state/manor-presentation.ts';
import type { CharacterPreview, WardrobeDocument } from '../state/character-style.ts';
import { CharacterWardrobe } from './character-wardrobe.tsx';
import { readWardrobeDocument, saveWardrobeDocument } from './character-storage.ts';
import { ManorMinimap } from './manor-minimap.tsx';
import type { Layout } from './manor-layout.ts';
import { manorLayout } from './manor-layout.ts';
import { ManorWorld } from './manor-world.ts';
import type { InspectedStation, ManorAimTarget, ManorHud } from './manor-world.ts';
import { buildRoomPlan, type RoomPlan, type RoomSource } from './room-plan.ts';
import { CODE_SNIPPETS, type CodeMutation, type SnippetId, unwrapPlan } from './code-patch.ts';
import { ManorRangePicker, type RangeRequest } from './manor-range-picker.tsx';
import { ManorCodeView } from './manor-code-view.tsx';
import './manor-play.css';

export interface ManorPlayHandle extends Pick<ManorMapHandle, 'resetView' | 'showSnapshot'> {
  isPresenting(): boolean;
}

interface Props {
  rooms: readonly string[];
  roomSources?: readonly RoomSource[];
  purposes: ReadonlyMap<string, RoomPurpose>;
  snapshot: Snapshot;
  activeLine?: number | null;
  execution: ExecutionBeat | null;
  sourcePreview?: string;
  progress: {
    atBreakpoint: boolean;
    reviewing: boolean;
    advancedBy: number;
    total: number | null;
    nextLine: number | null;
    onStep: () => void;
    onNextChange: () => void;
    onBack: () => void;
  } | null;
  canAnimate: boolean;
  animating: boolean;
  onToggleAnimation: () => void;
  playbackRate: PlaybackRate;
  onPlaybackRate: (rate: PlaybackRate) => void;
  executionMode: string;
  zoom: number;
  mode: 'day' | 'night';
  muted: boolean;
  // Room & line containing the editor cursor (edit or debug-explore mode); explorer walks there
  // without stealing focus from the editor.
  cursorRoom?: string | null;
  cursorLine?: number | null;
  // Automatically follows execution while in debug play view.
  followExecution?: boolean;
  // A flow plays (flow mode): no trace buttons; when it stops the explorer takes the guide's place.
  flow?: boolean;
  // Time for one flow step; the manor fits the walk and action into it.
  flowStepMs?: number;
  onDrawn: () => void;
  onSource: (fn: string, line?: number, file?: string) => void;
  onEdit: (room: string, name?: string, file?: string) => void;
  onDismissEdit: () => void;
  onExplore: () => void;
  onLocate?: (fn: string, line?: number) => void;
  onMutateCode?: (op: CodeMutation) => void;
  // The statement the explorer aims at while editing (null when not aiming).
  onAim?: (aim: ManorAimTarget | null) => void;
  // Undo / redo of edits made in the manor; undefined when there is nothing to undo / redo.
  onUndoCode?: () => void;
  onRedoCode?: () => void;
  onInspect: (text: string) => void;
  onReady: (handle: ManorPlayHandle | null) => void;
  onFallback: () => void;
}

export function ManorPlay({
  rooms, roomSources = [], purposes, snapshot, activeLine = null, execution, sourcePreview, progress, canAnimate, animating, onToggleAnimation,
  zoom, mode, muted, cursorRoom = null, cursorLine = null, followExecution = false, flow = false, flowStepMs = 900,
  onDrawn, onSource, onLocate, onMutateCode, onAim, onUndoCode, onRedoCode, onInspect, onReady, onFallback,
  playbackRate, onPlaybackRate, executionMode, onEdit, onDismissEdit, onExplore,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ManorWorld | null>(null);
  const mutedRef = useRef(muted);
  const onLocateRef = useRef(onLocate);
  onLocateRef.current = onLocate;
  const onMutateRef = useRef(onMutateCode);
  onMutateRef.current = onMutateCode;
  const onUndoRef = useRef(onUndoCode);
  onUndoRef.current = onUndoCode;
  const onRedoRef = useRef(onRedoCode);
  onRedoRef.current = onRedoCode;
  const audio = useRef(new Map<string, HTMLAudioElement>());
  const soundTimes = useRef(new Map<string, number>());
  const lastCursor = useRef<{ room: string; line: number | null } | null>(null);
  const lastLocated = useRef<{ room: string; line: number | null } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState('Opening the manor…');
  const [follow, setFollow] = useState(followExecution);
  const [mapOpen, setMapOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [details, setDetails] = useState(false);
  const [search, setSearch] = useState('');
  const [inspection, setInspection] = useState('');
  const [wardrobe, setWardrobe] = useState(false);
  const [wardrobeDocument, setWardrobeDocument] = useState(readWardrobeDocument);
  const [characterStyle, setCharacterStyle] = useState(wardrobeDocument.active);
  const appliedWardrobe = useRef(wardrobeDocument);
  const [preview, setPreview] = useState<CharacterPreview>('idle');
  const wardrobeButton = useRef<HTMLButtonElement>(null);
  const [inspectedStation, setInspectedStation] = useState<InspectedStation | null>(null);
  const [draftCode, setDraftCode] = useState('');
  const [activeSnippet, setActiveSnippet] = useState<SnippetId | null>(null);
  const [cType, setCType] = useState('int');
  const [cName, setCName] = useState('x');
  const [cOp, setCOp] = useState('=');
  const [cExpr, setCExpr] = useState('0');
  const [cCond, setCCond] = useState('x > 0');
  const [cElseIfs, setCElseIfs] = useState<string[]>([]);
  const [cElse, setCElse] = useState(true);
  const [rangeRequest, setRangeRequest] = useState<RangeRequest | null>(null);
  const [cLoopKind, setCLoopKind] = useState<'while' | 'for'>('while');
  const [cCallee, setCCallee] = useState('');
  const [cArgs, setCArgs] = useState('');
  const [cAssignTo, setCAssignTo] = useState('');
  const [hud, setHud] = useState<ManorHud>({
    phase: 'ready', paused: false, shownStep: 0, where: '', wing: 0, room: undefined, destination: '', offer: '', page: 0, pages: 1, heaps: 0,
    executionDestination: '', aim: null,
    map: { player: { x: 0, z: 0 }, guide: null, heading: 0, route: [], hazard: null },
  });
  const planCacheRef = useRef(new Map<string, { sig: string; plan: RoomPlan }>());
  const roomPlans = useMemo<ReadonlyMap<string, RoomPlan>>(() => {
    const prev = planCacheRef.current;
    const nextCache = new Map<string, { sig: string; plan: RoomPlan }>();
    const out = new Map<string, RoomPlan>();
    for (const src of roomSources) {
      const sig = `${src.startLine}:${src.endLine}:${src.lines.join('\n')}`;
      const hit = prev.get(src.room);
      const plan = hit && hit.sig === sig ? hit.plan : buildRoomPlan(src);
      nextCache.set(src.room, { sig, plan });
      out.set(src.room, plan);
    }
    planCacheRef.current = nextCache;
    return out;
  }, [roomSources]);
  const roomVars = useMemo(() => {
    const plan = hud.room ? roomPlans.get(hud.room) : undefined;
    if (!plan) return [] as string[];
    const seen = new Set<string>();
    for (const st of plan.stations) {
      if (st.varName) seen.add(st.varName);
    }
    return [...seen];
  }, [hud.room, roomPlans]);
  const focusManor = () => host.current?.focus({ preventScroll: true });
  // Opens the range picker for a block with these bodies at the explorer's aim. Without a
  // room source (no flow plan) the block goes in empty.
  const openRange = (headers: readonly string[], labels: readonly string[], closing: string) => {
    const target = scene.current?.editTarget() ?? null;
    if (target === null) return;
    const source = roomSources.find(src => src.room === target.room);
    if (!source) {
      scene.current?.summonBlock({ segments: headers.map(header => ({ header, count: 0 })), closing }, target);
      return;
    }
    setActiveSnippet(null);
    setRangeRequest({
      room: target.room, afterLine: target.line, lines: source.lines, startLine: source.startLine,
      headers, labels, closing,
    });
  };
  const openComposerRef = useRef<(id: SnippetId) => void>(() => {});
  const openComposer = (id: SnippetId) => {
    if (rangeRequest !== null || !onMutateRef.current) return;
    if (id === 'block') {
      setActiveSnippet(null);
      openRange(['{'], ['block'], '}');
      return;
    }
    if (activeSnippet === id) {
      setActiveSnippet(null);
      host.current?.focus({ preventScroll: true });
      return;
    }
    const firstVar = roomVars[0] ?? 'x';
    const otherFn = rooms.find(r => r !== hud.room) ?? rooms[0] ?? 'helper';
    setActiveSnippet(id);
    if (id === 'var') {
      setCType('int');
      setCName(roomVars.includes('x') ? `v${roomVars.length + 1}` : 'x');
      setCExpr('0');
    } else if (id === 'set') {
      setCName(firstVar);
      setCOp('=');
      setCExpr(`${firstVar} + 1`);
    } else if (id === 'if') {
      setCCond(`${firstVar} > 0`);
      setCElseIfs([]);
      setCElse(true);
    } else if (id === 'while') {
      setCLoopKind('while');
      setCCond(`${firstVar} < 5`);
    } else if (id === 'call') {
      setCCallee(otherFn.includes(':') ? otherFn.slice(otherFn.indexOf(':') + 1) : otherFn);
      setCArgs('');
      setCAssignTo('');
    } else if (id === 'return') {
      setCExpr(roomVars[0] ?? '0');
    }
  };
  openComposerRef.current = openComposer;

  // Bodies of the block an if / loop composer makes; the range picker sets what each wraps.
  const composedBlock = useMemo<{ headers: string[]; labels: string[] } | null>(() => {
    const cond = cCond.trim() || '1';
    if (activeSnippet === 'if') {
      const headers = [`if (${cond}) {`];
      const labels = ['if body'];
      cElseIfs.forEach((ei, i) => {
        headers.push(`} else if (${ei.trim() || '1'}) {`);
        labels.push(cElseIfs.length > 1 ? `else if ${i + 1} body` : 'else if body');
      });
      if (cElse) {
        headers.push('} else {');
        labels.push('else body');
      }
      return { headers, labels };
    }
    if (activeSnippet === 'while') {
      return cLoopKind === 'for'
        ? { headers: ['for (int i = 0; i < 5; i++) {'], labels: ['for body'] }
        : { headers: [`while (${cond}) {`], labels: ['while body'] };
    }
    return null;
  }, [activeSnippet, cCond, cElseIfs, cElse, cLoopKind]);

  const composed = useMemo<{ lines: string[] }>(() => {
    if (!activeSnippet) return { lines: [] };
    const name = cName.trim() || 'x';
    const expr = cExpr.trim() || '0';
    if (composedBlock) return { lines: [...composedBlock.headers, '}'] };
    switch (activeSnippet) {
      case 'var':
        return { lines: [`${cType} ${name} = ${expr};`] };
      case 'set':
        return { lines: [`${name} ${cOp} ${expr};`] };
      case 'call': {
        const fn = cCallee.trim() || 'helper';
        const call = `${fn}(${cArgs.trim()})`;
        const dst = cAssignTo.trim();
        return { lines: [dst ? `${dst} = ${call};` : `${call};`] };
      }
      case 'return':
        return { lines: [`return ${expr};`] };
      default:
        return { lines: [] };
    }
  }, [activeSnippet, composedBlock, cType, cName, cOp, cExpr, cCallee, cArgs, cAssignTo]);
  const layoutRef = useRef<Layout | undefined>(undefined);
  const map = useMemo(() => {
    const next = manorLayout(rooms, layoutRef.current, roomPlans);
    layoutRef.current = next;
    return next;
  }, [rooms, roomPlans]);
  const shownSnapshot = hud.shownSnapshot ?? snapshot;
  const shownExecution = hud.shownStep === snapshot.step ? execution : null;
  const hazard = shownSnapshot.status === 'error' ? manorHazard(shownSnapshot.error) : null;
  const runningRoom = snapshot.status === 'terminated' ? undefined : snapshot.frames.at(-1)?.fn;
  const stack = shownSnapshot.frames.map(frame => frame.fn + '()');
  const stackPath = stack.length > 3
    ? [stack[0], '…', ...stack.slice(-2)].join(' → ') : stack.join(' → ');
  const liveHeap = shownSnapshot.heap.filter(block => !block.freed);
  const liveBytes = liveHeap.reduce((bytes, block) => bytes + block.size, 0);
  const stdout = shownSnapshot.stdout?.trimEnd();
  const latestOutput = stdout?.slice(stdout.lastIndexOf('\n') + 1);
  const hasTrace = progress !== null;
  const reviewing = progress?.reviewing ?? false;
  const traceStatus = reviewing ? 'History' : snapshot.status === 'terminated' ? 'Finished'
    : snapshot.status === 'error' ? 'Stopped on error' : progress?.atBreakpoint ? 'Breakpoint'
      : animating ? 'Playing' : 'Paused';

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) for (const sample of audio.current.values()) sample.pause();
  }, [muted]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => setCompact(element.clientWidth < 440);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!host.current) return;
    const controller = new AbortController();
    const samples = audio.current;
    const fail = () => {
      setCharacterStyle(appliedWardrobe.current.active);
      setWardrobe(false);
      setPreview('idle');
      setState('error');
    };
    void ManorWorld.open(host.current, {
      hud: setHud, source: onSource,
      locate: (fn, line) => {
        const next = { room: fn, line: line ?? null };
        lastLocated.current = next;
        lastCursor.current = next;
        onLocateRef.current?.(fn, line);
      },
      inspect: text => {
        setInspectedStation(null);
        onInspect(text); setInspection(text); setDetails(true);
      },
      inspectCode: info => {
        setInspection('');
        setInspectedStation(info);
        setDraftCode(info.code);
      },
      selectSnippet: id => {
        openComposerRef.current(id);
      },
      undo: () => onUndoRef.current?.(),
      redo: () => onRedoRef.current?.(),
      mutate: op => {
        if (op.kind === 'delete') setInspectedStation(null);
        onMutateRef.current?.(op);
      }, explore: () => { setFollow(false); onExplore(); }, fail,
      edit: onEdit,
      loading: status => setLoading(status.phase === 'essential'
        ? `Opening the manor · ${status.loaded} / ${status.total}`
        : status.failed ? `${status.failed} decorations replaced` : ''),
      sound: cue => {
        if (mutedRef.current) return;
        const now = performance.now();
        if (now - (soundTimes.current.get(cue) ?? -Infinity) <
          (cue === 'wood-step' ? 180 : 120)) return;
        soundTimes.current.set(cue, now);
        let sample = samples.get(cue);
        if (!sample) {
          sample = new Audio(import.meta.env.BASE_URL + 'assets/haunted-manor/audio/' + cue + '.wav');
          sample.volume = cue === 'wood-step' ? 0.18 : 0.32;
          samples.set(cue, sample);
        }
        sample.currentTime = 0;
        void sample.play().catch(() => {});
      },
    }, controller.signal).then(world => {
      if (controller.signal.aborted) {
        world.dispose();
        return;
      }
      scene.current = world;
      onReady({
        resetView: () => world.resetCamera(),
        showSnapshot: value => world.showSnapshot(value),
        isPresenting: () => world.isPresenting(),
      });
      setState('ready');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error('Manor could not start', error);
      fail();
    });
    return () => {
      controller.abort();
      for (const sample of samples.values()) sample.pause();
      samples.clear();
      soundTimes.current.clear();
      scene.current?.dispose();
      scene.current = null;
      onReady(null);
    };
  }, [onInspect, onReady, onSource, onEdit, onExplore, attempt]);

  useEffect(() => {
    scene.current?.setPlaybackRate(playbackRate);
  }, [state, playbackRate]);

  useEffect(() => {
    scene.current?.setCharacterStyle(characterStyle);
  }, [state, characterStyle]);

  useEffect(() => {
    scene.current?.setWardrobe(wardrobe);
  }, [state, wardrobe]);

  useEffect(() => {
    const element = host.current;
    const previewArea = element?.parentElement?.querySelector('.wardrobe-preview-space');
    if (!wardrobe || !element || !previewArea) return;
    const measure = () => {
      const hostBox = element.getBoundingClientRect();
      const box = previewArea.getBoundingClientRect();
      scene.current?.setWardrobeViewport({
        x: box.x - hostBox.x, y: box.y - hostBox.y,
        width: box.width, height: box.height,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(previewArea);
    measure();
    return () => {
      observer.disconnect();
      scene.current?.setWardrobeViewport(null);
    };
  }, [wardrobe, state]);

  const closeWardrobe = () => {
    setCharacterStyle(wardrobeDocument.active);
    setWardrobe(false);
    setPreview('idle');
    requestAnimationFrame(() => wardrobeButton.current?.focus({ preventScroll: true }));
  };
  const applyOutfit = (document: WardrobeDocument) => {
    appliedWardrobe.current = document;
    setWardrobeDocument(document);
    setCharacterStyle(document.active);
    return saveWardrobeDocument(document);
  };

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setRooms(rooms, purposes, roomPlans);
    scene.current?.showSnapshot(snapshot, {
      active: hasTrace,
      onDrawn,
      execution: reviewing ? null : execution,
      activeLine: activeLine ?? progress?.nextLine ?? null,
    });
  }, [state, rooms, purposes, roomPlans, snapshot, onDrawn, execution, hasTrace, reviewing, activeLine, progress?.nextLine]);

  // When a flow stops, the explorer steps into the guide's place and the camera stays put, and
  // the editor caret does not pull it away.
  const wasFlow = useRef(flow);
  useEffect(() => {
    if (wasFlow.current && !flow) {
      scene.current?.handoffExplorer();
      lastCursor.current = cursorRoom === null ? null : { room: cursorRoom, line: cursorLine };
    }
    wasFlow.current = flow;
  }, [flow, cursorRoom, cursorLine]);

  useEffect(() => {
    setFollow(followExecution);
  }, [followExecution]);

  useEffect(() => {
    if (follow) setRangeRequest(null);
  }, [follow]);

  // The aimed statement is an if / while / for / do / { } that Shift+X can unwrap.
  const aimUnwraps = useMemo(() => {
    const aim = hud.aim;
    if (aim === null || !aim.deletable) return false;
    const source = roomSources.find(src => src.room === aim.room);
    return source !== undefined && unwrapPlan(source.lines, aim.line - source.startLine + 1) !== null;
  }, [hud.aim, roomSources]);
  const aimKey = hud.aim && !follow && onMutateCode ? `${hud.aim.room}:${hud.aim.line}:${hud.aim.deletable}` : '';
  useEffect(() => {
    onAim?.(aimKey === '' ? null : hud.aim);
    // hud.aim is read through aimKey so a new object with the same aim does not report again.
  }, [aimKey, onAim]);

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setPresentation(follow, zoom, mode, flow, flowStepMs / 1000);
  }, [state, follow, zoom, mode, flow, flowStepMs]);

  useEffect(() => {
    if (state !== 'ready' || follow || cursorRoom === null) return;
    if (lastCursor.current?.room === cursorRoom && lastCursor.current?.line === cursorLine) return;
    if (lastLocated.current?.room === cursorRoom && lastLocated.current?.line === cursorLine) {
      lastCursor.current = { room: cursorRoom, line: cursorLine };
      return;
    }
    lastCursor.current = { room: cursorRoom, line: cursorLine };
    scene.current?.walkToRoom(cursorRoom, cursorLine ?? undefined);
  }, [state, follow, cursorRoom, cursorLine, rooms]);

  const adjustView = (yaw: number, pitch: number) => {
    scene.current?.turnCamera(yaw, pitch);
    host.current?.focus({ preventScroll: true });
  };

  return (
    <section className="map manor-play" aria-label="Haunted manor" data-compact={compact}
      data-details={details} data-wardrobe={wardrobe} onKeyDown={event => {
        if (wardrobe && event.key === 'Escape') {
          event.preventDefault();
          closeWardrobe();
        }
      }}>
      <div
        ref={host}
        className="manor-viewport"
        tabIndex={wardrobe ? -1 : 0}
        role="region"
        aria-label="3D manor controls"
        aria-describedby={state === 'ready' ? 'manor-controls' : undefined}
        onPointerDown={event => {
          if (!wardrobe) event.currentTarget.focus({ preventScroll: true });
        }}
      />
      {state === 'loading' && <p className="manor-loading" role="status">{loading}</p>}
      {state === 'error' && (
        <div className="manor-loading" role="alert">
          The 3D manor could not open.
          <button type="button" onClick={() => {
            setState('loading'); setAttempt(value => value + 1);
          }}>Try again</button>
          <button type="button" onClick={onFallback}>Open call map</button>
        </div>
      )}
      {state === 'ready' && (
        <>
          <button ref={wardrobeButton} className="manor-wardrobe-toggle" type="button"
            aria-haspopup="dialog" onClick={() => {
              if (animating) onToggleAnimation();
              onDismissEdit(); setMapOpen(false); setDetails(false);
              setActiveSnippet(null); setInspectedStation(null);
              setCharacterStyle(wardrobeDocument.active);
              setPreview('idle'); setWardrobe(true);
            }}>Wardrobe</button>
          {wardrobe && <CharacterWardrobe document={wardrobeDocument} preview={preview}
            onChange={setCharacterStyle} onApply={applyOutfit} onClose={closeWardrobe}
            onView={(yaw, pitch) => scene.current?.turnCamera(yaw, pitch)}
            onZoom={delta => scene.current?.zoomCharacter(delta)}
            onLighting={mode => scene.current?.setWardrobeLighting(mode)}
            onScale={mode => scene.current?.setWardrobeScale(mode)}
            onPreview={mode => {
              setPreview(mode); scene.current?.previewCharacter(mode);
            }} />}
          {loading && <small className="manor-load-note" role="status">{loading}</small>}
          {progress && <section className="manor-action" aria-label="Current action" data-phase={hud.phase}>
            <div className="manor-action-meta">
              <span>{hud.paused ? 'Paused presentation' : hud.phase === 'travel' ? 'Walking to target'
                : hud.phase === 'prepare' ? 'Preparing action' : hud.phase === 'apply' ? 'Applying change'
                  : hud.phase === 'result' ? 'Result' : traceStatus}</span>
              <span>Step {snapshot.step}</span>
              <span className="manor-engine">{executionMode}</span>
              <button type="button" aria-expanded={details}
                aria-label={details ? 'Hide execution details' : 'Show execution details'}
                onClick={() => {
                  onDismissEdit(); setDetails(value => !value); setMapOpen(false);
                }}>
                {details ? 'Close details' : 'Details'}
              </button>
            </div>
            <button className="manor-action-source" type="button" onClick={() => onSource(
              execution?.room ?? runningRoom ?? 'main', execution?.line ?? progress.nextLine ?? undefined,
              execution?.file ?? snapshot.file,
            )}>{execution?.room ?? runningRoom ?? 'main'}() · L{execution?.line ?? progress.nextLine ?? '—'}</button>
            <nav className="manor-call-path" aria-label="Recorded call path" title={stack.join(' → ')}>{stackPath}</nav>
            <strong>{hud.executionDestination ? (execution?.fromRoom ?? '') + '() → ' + hud.executionDestination + '()'
              : execution?.title ?? 'Ready for the next line'}</strong>
            {hud.shownStep !== snapshot.step ? <small>Showing step {hud.shownStep} until arrival and preparation finish</small>
              : execution && <div className="manor-change-strip" aria-label="Observed changes">
                {execution.changes.slice(0, compact ? 1 : 3).map(change => (
                  <span key={change.id} title={change.name + ': ' + (change.before ?? 'Observed') + ' → ' + change.after}>
                    <b>{change.name}</b> {change.before !== undefined ? change.before + ' → ' : ''}{change.after}
                  </span>
                ))}
                {execution.changes.length > (compact ? 1 : 3) && <button type="button"
                  onClick={() => setDetails(true)}>All {execution.changes.length} changes</button>}
                {!hazard && execution.changes.length === 0 && <span>{execution.detail || sourcePreview || 'Source step observed'}</span>}
              </div>}
            {hazard && hud.shownStep === snapshot.step && <div className="manor-action-error" role="alert">
              <strong>{hazard.title}</strong><span>{hazard.detail}</span>
              <button type="button" onClick={progress.onBack}>Rewind before fault</button>
              <button type="button" onClick={() => onSource(runningRoom ?? 'main', snapshot.error?.line,
                snapshot.error?.file ?? snapshot.file)}>Open failing line</button>
            </div>}
          </section>}
          <div className="manor-heading">
            <div className="manor-location">
              <span className="manor-kicker">
                {follow ? 'Execution guide' : hud.wing ? 'Wing ' + (hud.wing + 1) : 'Entry wing'}
              </span>
              <strong aria-live="polite">{hud.where}</strong>
            </div>
            {!follow && onMutateCode && !rangeRequest && !mapOpen && hud.aim && (() => {
              const aim = hud.aim;
              const source = roomSources.find(src => src.room === aim.room);
              return source ? <ManorCodeView source={source} line={aim.line} deletable={aim.deletable} /> : null;
            })()}
            {inspectedStation && (
              <form
                className="manor-code-peek manor-code-edit"
                onSubmit={event => {
                  event.preventDefault();
                  onMutateCode?.({
                    kind: 'replace',
                    room: inspectedStation.room,
                    line: inspectedStation.line,
                    code: draftCode,
                  });
                  setInspectedStation(null);
                  host.current?.focus({ preventScroll: true });
                }}
              >
                <div className="manor-code-edit-head">
                  <span>{inspectedStation.room}() · L{inspectedStation.line}</span>
                  <button type="button" aria-label="Close code preview" onClick={() => {
                    setInspectedStation(null);
                    host.current?.focus({ preventScroll: true });
                  }}>×</button>
                </div>
                {!follow && onMutateCode ? (
                  <>
                    <input
                      type="text"
                      value={draftCode}
                      onChange={event => setDraftCode(event.currentTarget.value)}
                      onKeyDown={event => {
                        if (event.key === 'Escape') {
                          setInspectedStation(null);
                          host.current?.focus({ preventScroll: true });
                        }
                      }}
                      aria-label="Edit C line"
                    />
                    <div className="manor-code-edit-actions">
                      <button type="submit" className="manor-code-save">Apply</button>
                      <button type="button" className="manor-code-destroy" onClick={() => {
                        onMutateCode({
                          kind: 'delete',
                          room: inspectedStation.room,
                          line: inspectedStation.line,
                        });
                        setInspectedStation(null);
                        host.current?.focus({ preventScroll: true });
                      }}>Delete</button>
                    </div>
                  </>
                ) : (
                  <pre>{inspectedStation.code}</pre>
                )}
              </form>
            )}
            {inspection && !inspectedStation && (
              <div className="manor-code-peek" role="status" aria-live="polite">
                <pre>{inspection}</pre>
                <button type="button" aria-label="Close code preview" onClick={() => setInspection('')}>×</button>
              </div>
            )}
            {progress && details && (
              <section className="manor-journal" aria-label="Execution in the manor"
                data-expanded={details}>
                <header className="manor-journal-step">
                  <strong>
                    Step {shownSnapshot.step}{progress.total === null ? '' : ' / ' + progress.total}
                  </strong>
                  <span>{traceStatus}</span>
                </header>
                {stackPath && (
                  <div className="manor-journal-stack" title={stack.join(' → ')}>
                    <span>Calls</span> {stackPath}
                  </div>
                )}
                {follow && hud.executionDestination && (
                  <div className="manor-journal-travel" role="status">
                    Walking to {hud.executionDestination}()
                  </div>
                )}
                {progress.advancedBy > 1 && (
                  <div className="manor-journal-skip">Advanced {progress.advancedBy} steps</div>
                )}
                {hud.shownStep !== snapshot.step ? <p>Waiting for arrival and preparation.</p>
                  : hazard ? <p>{snapshot.error?.message}</p> : execution ? (
                  <div className="manor-execution" data-event={execution.kind}>
                    <div className="manor-execution-copy">
                      <strong>{execution.title}</strong>
                      {sourcePreview && <code className="manor-execution-detail">{sourcePreview}</code>}
                      {execution.detail && (
                        <span className="manor-execution-detail">{execution.detail}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="manor-execution-place"
                      title={execution.file ?? execution.room + '()'}
                      onClick={() => onSource(execution.room, execution.line ?? undefined, execution.file)}
                    >
                      {execution.room}(){execution.line !== null ? ' · L' + execution.line : ''}
                      {' · Open source'}
                    </button>
                  </div>
                ) : progress.nextLine !== null && (
                  <div className="manor-journal-next">Next line {progress.nextLine}</div>
                )}
                <div className="manor-journal-heap">
                  <span>Heap</span>
                  <strong>{liveHeap.length} live · {liveBytes} B</strong>
                </div>
                {latestOutput && (
                  <div className="manor-journal-output">
                    <span>Output</span><code title={latestOutput}>{latestOutput}</code>
                  </div>
                )}
                {inspection && <p className="manor-inspection">{inspection}</p>}
                <details className="manor-recorded-values"><summary>All recorded values</summary>
                  {shownSnapshot.frames.map((frame, index) => <section key={frame.id ?? index}>
                    <strong>{frame.fn}() · Call {index + 1}</strong>
                    {Object.entries(frameValues(frame)).map(([name, value]) => <p key={name}>
                      <code>{name}: {value.type}</code><br />{valueLabel(value)}
                    </p>)}
                  </section>)}
                </details>
                {shownExecution && <ol className="manor-change-list"
                  aria-label="All observed changes">
                  {shownExecution.changes.map(change => <li key={change.id}>
                    <strong>{change.name}</strong>
                    <span>{change.before ?? 'First observed'} → {change.after}</span>
                    <small>{change.room}() · {change.frameId || change.kind}</small>
                  </li>)}
                </ol>}
              </section>
            )}
            {hud.destination && !follow && (
              <button type="button" className="manor-route" onClick={() => {
                scene.current?.cancelWalk();
                host.current?.focus({ preventScroll: true });
              }} aria-label={'Cancel route to ' + hud.destination}>
                <span>Walking to {hud.destination}</span><kbd>Esc</kbd>
              </button>
            )}
          </div>
          {progress && !flow && <div className="manor-transport" aria-label="Trace playback">
            <button type="button" disabled={snapshot.step === 0} onClick={progress.onBack}>Back one step</button>
            <button type="button" disabled={!canAnimate || hud.phase !== 'ready' && !hud.paused}
              onClick={() => { scene.current?.setPaused(false); setFollow(true); progress.onStep(); }}>Next step</button>
            <button type="button" disabled={!canAnimate || hud.phase !== 'ready' && !hud.paused}
              onClick={() => {
                scene.current?.setPaused(false); setFollow(true); progress.onNextChange();
              }}>Next change</button>
            <button type="button" disabled={!canAnimate} aria-pressed={animating} onClick={() => {
              scene.current?.setPaused(animating); setFollow(true); onToggleAnimation();
            }}>{animating ? 'Pause trace' : 'Play trace'}</button>
            {(hud.paused || hud.phase !== 'ready') && !animating && <button type="button"
              onClick={() => scene.current?.setPaused(!hud.paused)}>{hud.paused ? 'Resume scene' : 'Pause scene'}</button>}
            <label className="manor-speed">Speed <select aria-label="Playback speed"
              value={playbackRate}
              onChange={event => {
                const rate = PLAYBACK_RATES.find(rate =>
                  String(rate) === event.currentTarget.value);
                if (rate !== undefined) onPlaybackRate(rate);
              }}>
              {PLAYBACK_RATES.map(rate => <option key={rate} value={rate}>{rate}×</option>)}
            </select></label>
          </div>}
          {!mapOpen && !details && <ManorMinimap key={compact ? 'compact' : 'wide'}
            compact={compact} layout={map} position={hud.map} following={follow}
            activeRoom={runningRoom} fault={hazard?.title ?? null}
            onRoom={name => { setFollow(false); scene.current?.goTo(name); }}
            onGraveyard={() => { setFollow(false); scene.current?.goToGraveyard(); }} />}
          <div className="manor-camera" aria-label="Camera controls">
            <button type="button" aria-label="Rotate camera left" onClick={() => adjustView(-Math.PI / 4, 0)}>↶</button>
            <button type="button" aria-label="Rotate camera right" onClick={() => adjustView(Math.PI / 4, 0)}>↷</button>
            <button type="button" aria-label="Raise camera" onClick={() => adjustView(0, 0.2)}>↑</button>
            <button type="button" aria-label="Lower camera" onClick={() => adjustView(0, -0.2)}>↓</button>
            <button type="button" aria-label="Reset manor camera" onClick={() => {
              scene.current?.resetCamera();
              host.current?.focus({ preventScroll: true });
            }}>⌖</button>
          </div>
          {!wardrobe && !follow && hud.room && onMutateCode && !mapOpen && (
            <>
              {rangeRequest && (
                <ManorRangePicker
                  key={`${rangeRequest.room}:${rangeRequest.afterLine}:${rangeRequest.headers.join('|')}`}
                  request={rangeRequest}
                  onConfirm={block => {
                    scene.current?.summonBlock(block, { room: rangeRequest.room, line: rangeRequest.afterLine });
                    setRangeRequest(null);
                    focusManor();
                  }}
                  onCancel={() => {
                    setRangeRequest(null);
                    focusManor();
                  }}
                />
              )}
              {activeSnippet && !rangeRequest && (
                <form
                  className="manor-composer"
                  onSubmit={event => {
                    event.preventDefault();
                    if (composedBlock) {
                      openRange(composedBlock.headers, composedBlock.labels, '}');
                      return;
                    }
                    if (composed.lines.length > 0) scene.current?.summonLines(composed.lines);
                    setActiveSnippet(null);
                    focusManor();
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      setActiveSnippet(null);
                      host.current?.focus({ preventScroll: true });
                    }
                  }}
                >
                  <div className="manor-composer-fields">
                    {activeSnippet === 'var' && (
                      <>
                        <select value={cType} onChange={e => setCType(e.target.value)} aria-label="Variable type">
                          <option value="int">int</option>
                          <option value="char">char</option>
                          <option value="float">float</option>
                          <option value="double">double</option>
                          <option value="int *">int *</option>
                        </select>
                        <input autoFocus value={cName} onChange={e => setCName(e.target.value)} placeholder="name" aria-label="Variable name" />
                        <span>=</span>
                        <input value={cExpr} onChange={e => setCExpr(e.target.value)} placeholder="value" aria-label="Initial value" />
                      </>
                    )}
                    {activeSnippet === 'set' && (
                      <>
                        <input autoFocus list="manor-room-vars" value={cName} onChange={e => setCName(e.target.value)} placeholder="var" aria-label="Target variable" />
                        <select value={cOp} onChange={e => setCOp(e.target.value)} aria-label="Operator">
                          <option value="=">=</option>
                          <option value="+=">+=</option>
                          <option value="-=">-=</option>
                          <option value="*=">*=</option>
                        </select>
                        <input value={cExpr} onChange={e => setCExpr(e.target.value)} placeholder="expr" aria-label="Expression" />
                      </>
                    )}
                    {activeSnippet === 'if' && (
                      <>
                        <span>if (</span>
                        <input autoFocus value={cCond} onChange={e => setCCond(e.target.value)} placeholder="condition" aria-label="Condition" />
                        <span>)</span>
                        <button
                          type="button"
                          className="manor-composer-add"
                          onClick={() => setCElseIfs(list => [...list, `${roomVars[0] ?? 'x'} == 0`])}
                        >+ else if</button>
                        <label className="manor-composer-check">
                          <input type="checkbox" checked={cElse} onChange={e => setCElse(e.target.checked)} />
                          else
                        </label>
                        {cElseIfs.map((ei, idx) => (
                          <span key={idx} className="manor-composer-elif">
                            <span>else if (</span>
                            <input
                              value={ei}
                              onChange={e => setCElseIfs(list => list.map((v, i) => (i === idx ? e.target.value : v)))}
                              placeholder="condition"
                              aria-label={`else if condition ${idx + 1}`}
                            />
                            <span>)</span>
                            <button
                              type="button"
                              aria-label="Remove else if"
                              onClick={() => setCElseIfs(list => list.filter((_, i) => i !== idx))}
                            >×</button>
                          </span>
                        ))}
                      </>
                    )}
                    {activeSnippet === 'while' && (
                      <>
                        <select value={cLoopKind} onChange={e => setCLoopKind(e.target.value as 'while' | 'for')} aria-label="Loop kind">
                          <option value="while">while</option>
                          <option value="for">for</option>
                        </select>
                        {cLoopKind === 'while' && (
                          <>
                            <span>(</span>
                            <input autoFocus value={cCond} onChange={e => setCCond(e.target.value)} placeholder="condition" aria-label="Loop condition" />
                            <span>)</span>
                          </>
                        )}
                      </>
                    )}
                    {activeSnippet === 'call' && (
                      <>
                        <input value={cAssignTo} onChange={e => setCAssignTo(e.target.value)} placeholder="var (optional)" aria-label="Assign result to" className="manor-composer-short" />
                        <span>=</span>
                        <input autoFocus list="manor-room-fns" value={cCallee} onChange={e => setCCallee(e.target.value)} placeholder="function" aria-label="Function name" />
                        <span>(</span>
                        <input value={cArgs} onChange={e => setCArgs(e.target.value)} placeholder="args" aria-label="Arguments" className="manor-composer-short" />
                        <span>)</span>
                      </>
                    )}
                    {activeSnippet === 'return' && (
                      <>
                        <span>return</span>
                        <input autoFocus list="manor-room-vars" value={cExpr} onChange={e => setCExpr(e.target.value)} placeholder="value" aria-label="Return value" />
                      </>
                    )}
                    <datalist id="manor-room-vars">
                      {roomVars.map(v => <option key={v} value={v} />)}
                    </datalist>
                    <datalist id="manor-room-fns">
                      {rooms.map(r => {
                        const fn = r.includes(':') ? r.slice(r.indexOf(':') + 1) : r;
                        return <option key={r} value={fn} />;
                      })}
                    </datalist>
                  </div>
                  <div className="manor-composer-foot">
                    <code>{composed.lines.join(' ')}</code>
                    <div className="manor-composer-btns">
                      <button type="submit" className="manor-code-save">
                        {composedBlock ? 'Choose range' : 'Place'}
                      </button>
                      <button type="button" onClick={() => { setActiveSnippet(null); host.current?.focus({ preventScroll: true }); }}>Cancel</button>
                    </div>
                  </div>
                </form>
              )}
              {!rangeRequest && <div className="manor-hotbar" role="toolbar" aria-label="Code spell hotbar">
                {CODE_SNIPPETS.map(spec => (
                  <button
                    key={spec.id}
                    type="button"
                    aria-pressed={activeSnippet === spec.id}
                    data-active={activeSnippet === spec.id}
                    title={`Configure & place ${spec.label} (${spec.key})`}
                    onClick={() => openComposer(spec.id)}
                  >
                    <kbd>{spec.key}</kbd>
                    <strong>{spec.icon}</strong>
                    <span>{spec.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="manor-hotbar-attack"
                  title="Delete the targeted statement (X)"
                  onClick={() => {
                    scene.current?.attackTarget();
                    host.current?.focus({ preventScroll: true });
                  }}
                >
                  <kbd>X</kbd>
                  <strong>⚔</strong>
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  className="manor-hotbar-attack manor-hotbar-unwrap"
                  title="Remove only the if / while / for of the targeted block and keep its body (Shift+X)"
                  disabled={!aimUnwraps}
                  onClick={() => {
                    scene.current?.attackTarget(true);
                    host.current?.focus({ preventScroll: true });
                  }}
                >
                  <kbd>⇧X</kbd>
                  <strong>{'{·}'}</strong>
                  <span>Unwrap</span>
                </button>
                <button
                  type="button"
                  className="manor-hotbar-undo"
                  title="Undo the last manor edit (Ctrl/Cmd+Z)"
                  disabled={onUndoCode === undefined}
                  onClick={() => {
                    onUndoCode?.();
                    host.current?.focus({ preventScroll: true });
                  }}
                >
                  <kbd>⌘Z</kbd>
                  <strong>↶</strong>
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  className="manor-hotbar-undo"
                  title="Redo (Ctrl/Cmd+Shift+Z)"
                  disabled={onRedoCode === undefined}
                  onClick={() => {
                    onRedoCode?.();
                    host.current?.focus({ preventScroll: true });
                  }}
                >
                  <kbd>⇧⌘Z</kbd>
                  <strong>↷</strong>
                  <span>Redo</span>
                </button>
              </div>}
            </>
          )}
          <div className="manor-hud">
            <div className="manor-hud-controls">
              <button type="button" onClick={() => {
                scene.current?.setPaused(true); onExplore();
                setMapOpen(false); setDetails(false);
                onEdit(hud.viewedRoom ?? hud.room ?? runningRoom ?? rooms[0] ?? 'main');
              }}>Edit room</button>
              <button type="button" aria-expanded={mapOpen} aria-controls="manor-floor-plan"
                onClick={() => {
                  onDismissEdit(); setMapOpen(value => !value); setDetails(false);
                }}>Floor plan</button>
              <button
                type="button"
                aria-pressed={follow}
                onClick={() => {
                  setFollow(value => !value);
                  host.current?.focus({ preventScroll: true });
                }}
              >Follow execution</button>
              <button
                type="button"
                onClick={() => scene.current?.goToGraveyard()}
              >Graveyard{hud.heaps ? ' · ' + hud.heaps : ''}</button>
            </div>
            <span id="manor-controls"><kbd>W A S D</kbd> Move <kbd>E</kbd> Use <span>Drag to orbit · Scroll to zoom</span></span>
          </div>
          {mapOpen && (
            <div id="manor-floor-plan" className="manor-floor-plan" aria-label="Floor plan" onKeyDown={event => {
              if (event.key !== 'Escape') return;
              setMapOpen(false);
              host.current?.focus({ preventScroll: true });
            }}>
              <div className="manor-plan-header">
                <strong>Floor plan</strong>
                <button type="button" aria-label="Close floor plan" onClick={() => {
                  setMapOpen(false);
                  host.current?.focus({ preventScroll: true });
                }}>×</button>
              </div>
              <label className="manor-search">Find a function
                <input type="search" value={search} placeholder="Full name…"
                  onChange={event => setSearch(event.currentTarget.value)} />
              </label>
              <p><span>You are here</span><span>Execution</span></p>
              <small>{map.rooms.filter(room => room.name.toLowerCase().includes(search.toLowerCase())).length} / {map.rooms.length} rooms</small>
              <div className="manor-wings" style={{ '--rooms-per-side': map.columns } as CSSProperties}>
                {map.wings.filter(wing => map.rooms.some(room => room.wing === wing.index &&
                  room.name.toLowerCase().includes(search.toLowerCase()))).map(wing => (
                  <div className="manor-wing" key={wing.index} data-current={hud.wing === wing.index}>
                    <div className="manor-wing-title">{wing.index ? 'Wing ' + (wing.index + 1) : 'Entry wing'}</div>
                    {map.rooms.filter(room => room.wing === wing.index && room.name.toLowerCase().includes(search.toLowerCase())).map(room => (
                      <button
                        key={room.name}
                        type="button"
                        title={room.name + '()'}
                        aria-label={'Walk to ' + room.name + '()'}
                        aria-current={hud.room === room.name ? 'location' : undefined}
                        data-running={runningRoom === room.name}
                        style={{ gridColumn: room.col + 1, gridRow: room.side === -1 ? 2 : 4 }}
                        onClick={() => { setMapOpen(false); scene.current?.goTo(room.name); }}
                      >{room.slot + 1} · {room.name}()</button>
                    ))}
                    <div className="manor-hall" />
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => {
                setMapOpen(false);
                scene.current?.goToGraveyard();
              }}>↓ Garden stairs · Heap graveyard</button>
            </div>
          )}
          {hud.offer && !mapOpen && (
            <button
              type="button"
              className="manor-offer"
              onClick={() => {
                scene.current?.interact();
                if (/door$/.test(hud.offer)) host.current?.focus({ preventScroll: true });
              }}
            ><kbd>E</kbd> {hud.offer}</button>
          )}
          {hud.where === 'Heap graveyard' && hud.pages > 1 && !mapOpen && (
            <div className="manor-plot-pages" aria-label="Graveyard pages">
              <button type="button" disabled={!hud.page} onClick={() => scene.current?.editPage(-1)}>
                Previous
              </button>
              <span>{hud.page + 1} / {hud.pages}</span>
              <button
                type="button"
                disabled={hud.page === hud.pages - 1}
                onClick={() => scene.current?.editPage(1)}
              >Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
