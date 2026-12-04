import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Snapshot } from '../interp/types.ts';
import type { ManorMapHandle } from '../state/manor-cue.ts';
import { ManorInspectionPanel } from './manor-inspection.tsx';
import type { ManorInspection } from './manor-stage-model.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import type { NextInstruction } from '../state/manor-debug.ts';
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
import {
  CODE_SNIPPETS, type CodeMutation, returnValueOf, type SnippetId, unwrapPlan, withReturnValue,
} from './code-patch.ts';
import { ManorRangePicker, type RangeRequest } from './manor-range-picker.tsx';
import { ManorCodeView } from './manor-code-view.tsx';
import { ManorFunctionComposer } from './manor-function-composer.tsx';
import { ManorCallSearch } from './manor-call-search.tsx';
import { ManorIncludeComposer } from './manor-include-composer.tsx';
import type { IncludeTarget } from '../state/include-add.ts';
import { callSignature, callTarget, type CallTarget } from './call-search.ts';
import type { FunctionFile, FunctionSpec } from '../state/function-create.ts';
import { icons } from '../shell/icons.tsx';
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
  nextInstruction: NextInstruction | null;
  animateTransition: boolean;
  frameSource: (snapshot: Snapshot, index: number) => NextInstruction | null;
  stepBlockedReason?: string;
  sourcePreview?: string;
  sourceName?: string;
  progress: {
    atBreakpoint: boolean;
    canStepBack: boolean;
    reviewing: boolean;
    advancedBy: number;
    total: number | null;
    nextLine: number | null;
    onStepIn: () => void;
    onStepOver: () => void;
    onStepOut: () => void;
    onContinue: () => void;
    continueLabel: string;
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
  view: {
    focused: boolean;
    editing: boolean;
    sourceEditorOpen: boolean;
    onCloseSourceEditor: () => void;
    onFocus: () => void;
    onToggleSound: () => void;
    onZoom: (delta: number) => void;
    onReset: () => void;
  };
  // Room & line containing the editor cursor (edit or debug-explore mode); explorer walks there
  // without stealing focus from the editor.
  cursorRoom?: string | null;
  cursorLine?: number | null;
  // Automatically follows execution while in debug play view.
  followExecution?: boolean;
  // A flow plays without trace controls; stopping hands the guide's place to the explorer.
  flow?: boolean;
  flowStepMs?: number;
  onDrawn: () => void;
  onSource: (fn: string, line?: number, file?: string) => void;
  onEdit: (room: string, name?: string, file?: string) => void;
  onDismissEdit: () => void;
  onExplore: () => void;
  onFollow: () => void;
  onPause: () => void;
  onLocate?: (fn: string, line?: number) => void;
  onMutateCode?: (op: CodeMutation) => void;
  sourceReadOnly: boolean;
  // The statement the explorer aims at while editing (null when not aiming).
  onAim?: (aim: ManorAimTarget | null) => void;
  // Undo / redo of edits made in the manor; undefined when there is nothing to undo / redo.
  onUndoCode?: () => void;
  onRedoCode?: () => void;
  // Writable project files the "new function" window (hotbar 8) can add to.
  functionFiles?: readonly FunctionFile[];
  // Writes a new function; returns why it could not, or null. Its room is entered once it appears.
  onCreateFunction?: (fileId: string, spec: FunctionSpec) => string | null;
  // Writable project C / header files the "Include" form (hotbar 9) can add to, and every
  // project header path it offers.
  includeTargets?: readonly IncludeTarget[];
  projectHeaders?: readonly string[];
  // Adds `#include <header>` (system) or `#include "header"`; returns why it could not, or null.
  onAddInclude?: (fileId: string, header: string, system: boolean) => string | null;
  onRemoveInclude?: (fileId: string, line: number) => string | null;
  // Headers clang can find through `#include <…>`; undefined without the bridge.
  searchHeaders?: (query: string) => Promise<string[] | null>;
  onReady: (handle: ManorPlayHandle | null) => void;
}

export function ManorPlay({
  rooms, roomSources = [], purposes, snapshot, activeLine = null, execution,
  nextInstruction, animateTransition, frameSource, stepBlockedReason, sourcePreview, sourceName,
  progress, canAnimate, animating, onToggleAnimation,
  zoom, mode, muted, view, cursorRoom = null, cursorLine = null, followExecution = false,
  flow = false, flowStepMs = 900,
  onDrawn, onSource, onPause, onFollow, onLocate, onMutateCode, sourceReadOnly, onAim, onUndoCode, onRedoCode, onReady,
  functionFiles = [], onCreateFunction, includeTargets = [], projectHeaders = [], onAddInclude,
  onRemoveInclude, searchHeaders,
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
  const follow = followExecution;
  const [panel, setPanel] = useState<'tools' | 'stack' | 'trace' | 'values' | 'map' | 'minimap' | null>(null);
  const [codeToolsVisibility, setCodeToolsVisibility] = useState<'auto' | 'shown' | 'hidden'>('auto');
  const mapOpen = panel === 'map';
  const details = panel === 'values';
  const tools = panel === 'tools';
  const minimap = panel === 'minimap';
  const stackOpen = panel === 'stack';
  const traceOpen = panel === 'trace';
  const codeToolsOpen = !flow && !view.editing &&
    (codeToolsVisibility === 'shown' || codeToolsVisibility === 'auto' && !follow && !sourceReadOnly);
  const traceButton = useRef<HTMLButtonElement>(null);
  const codeToolsButton = useRef<HTMLButtonElement>(null);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const stackButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState('');
  const [inspection, setInspection] = useState<{ snapshot: Snapshot; target: ManorInspection } | null>(null);
  const inspectionButton = useRef<HTMLButtonElement>(null);
  const inspectionReturn = useRef<HTMLElement | null>(null);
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
  const [functionOpen, setFunctionOpen] = useState(false);
  const [includeOpen, setIncludeOpen] = useState(false);
  // A function just created; the explorer walks into its room once the room exists.
  const pendingRoom = useRef<string | null>(null);
  const [hud, setHud] = useState<ManorHud>({
    phase: 'ready', paused: false, shownStep: 0, where: '', wing: 0, room: undefined, destination: '', offer: '', page: 0, pages: 1, heaps: 0,
    executionDestination: '', shownExecution: null, overflow: '', aim: null,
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
  // Every project function as a call target for the call composer's search.
  const callTargets = useMemo<CallTarget[]>(() => {
    const fileOf = new Map<string, string>();
    for (const file of functionFiles) for (const fn of file.functions) fileOf.set(fn.room, file.label);
    return roomSources.map(src => callTarget(src, fileOf.get(src.room)));
  }, [roomSources, functionFiles]);
  // The return line being edited, with its function's return type; null for other lines.
  const returnEdit = useMemo(() => {
    if (!inspectedStation || returnValueOf(inspectedStation.code) === null) return null;
    const target = callTargets.find(item => item.room === inspectedStation.room);
    const returnType = target?.returnType || 'int';
    const value = draftCode.trim();
    const problem = returnType === 'void'
      ? value === '' ? null : `${inspectedStation.room}() returns void, so return takes no value.`
      : value === '' ? `${inspectedStation.room}() returns ${returnType}; give a value.` : null;
    // The station code drops comments; rewrite the raw line so a trailing `//` comment stays.
    const source = roomSources.find(src => src.room === inspectedStation.room);
    const raw = source?.lines[inspectedStation.line - source.startLine]?.trim();
    const line = raw !== undefined && returnValueOf(raw) !== null ? raw : inspectedStation.code;
    return {
      returnType, line, problem,
      signature: target ? callSignature(target) : `${inspectedStation.room}()`,
    };
  }, [inspectedStation, callTargets, draftCode, roomSources]);
  const focusManor = () => host.current?.focus({ preventScroll: true });
  const selectPanel = (next: typeof panel = null) => {
    if (next !== null) view.onCloseSourceEditor();
    setPanel(next);
    setActiveSnippet(null);
    setRangeRequest(null);
    setInspectedStation(null);
  };
  const hideCodeTools = () => {
    setCodeToolsVisibility('hidden');
    setActiveSnippet(null);
    setRangeRequest(null);
    setInspectedStation(null);
    setFunctionOpen(false); setIncludeOpen(false);
  };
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
    if (rangeRequest !== null || !onMutateRef.current || follow || flow || view.editing || !hud.room) return;
    view.onCloseSourceEditor();
    setCodeToolsVisibility('shown');
    setInspectedStation(null);
    setFunctionOpen(false); setIncludeOpen(false);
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
      setCCallee('');
      setCArgs('');
      setCAssignTo('');
    } else if (id === 'return') {
      setCExpr(roomVars[0] ?? '0');
    }
  };
  openComposerRef.current = openComposer;
  const openFunctionRef = useRef<() => void>(() => {});
  openFunctionRef.current = () => {
    if (rangeRequest !== null || !onCreateFunction || follow || flow || view.editing || !hud.room) return;
    view.onCloseSourceEditor();
    setCodeToolsVisibility('shown');
    setInspectedStation(null);
    setActiveSnippet(null);
    setIncludeOpen(false);
    setFunctionOpen(open => !open);
  };
  const openIncludeRef = useRef<() => void>(() => {});
  openIncludeRef.current = () => {
    if (rangeRequest !== null || !onAddInclude || follow || flow || view.editing || !hud.room) return;
    view.onCloseSourceEditor();
    setCodeToolsVisibility('shown');
    setInspectedStation(null);
    setActiveSnippet(null);
    setFunctionOpen(false);
    setIncludeOpen(open => !open);
  };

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
        const fn = cCallee.trim() || '…';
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
  const shownExecution = hud.shownSnapshot ? hud.shownExecution : execution;
  const nextSourceLine = execution ? execution.line : snapshot.line ?? progress?.nextLine;
  const retainedSource = useRef({ snapshot, preview: sourcePreview, line: nextSourceLine });
  useEffect(() => {
    if (shownSnapshot === snapshot)
      retainedSource.current = { snapshot, preview: sourcePreview, line: nextSourceLine };
  }, [shownSnapshot, snapshot, sourcePreview, nextSourceLine]);
  const retained = retainedSource.current.snapshot === shownSnapshot ? retainedSource.current : undefined;
  const shownPreview = shownSnapshot === snapshot ? sourcePreview : retained?.preview;
  const sourceLine = shownExecution ? shownExecution.line
    : shownSnapshot.line ?? (shownSnapshot === snapshot ? nextSourceLine : retained?.line);
  const sourceFile = shownExecution ? shownExecution.file
    : shownSnapshot.file ?? shownSnapshot.frames.at(-1)?.file;
  const hazard = shownSnapshot.status === 'error' ? manorHazard(shownSnapshot.error) : null;
  const runningRoom = shownSnapshot.status === 'terminated' ? undefined : shownSnapshot.frames.at(-1)?.fn;
  const travelingTo = hud.phase === 'travel' && shownSnapshot.status === 'running'
    ? hud.executionDestination : '';
  const stack = shownSnapshot.frames.map(frame => frame.fn + '()');
  const hasTrace = progress !== null;
  const canEditHere = !follow && !flow && !view.editing && onMutateCode !== undefined && hud.room !== undefined;
  const reviewing = progress?.reviewing ?? false;
  const traceStatus = reviewing ? 'History' : shownSnapshot.status === 'terminated' ? 'Finished'
    : shownSnapshot.status === 'error' ? 'Stopped on error' : shownSnapshot === snapshot && progress?.atBreakpoint ? 'Breakpoint'
      : animating ? 'Playing' : 'Paused';
  const presentationBusy = hud.phase !== 'ready' || shownSnapshot !== snapshot;
  const safeNext = !presentationBusy && canAnimate ? nextInstruction : null;
  const focusExecution = () => {
    scene.current?.cancelWalk();
    onFollow();
    scene.current?.resetCamera();
  };
  const selectedInspection = inspection?.snapshot === shownSnapshot ? inspection.target
    : { frameIndex: shownSnapshot.frames.length - 1 };
  const openInspection = (target: ManorInspection = { frameIndex: shownSnapshot.frames.length - 1 },
    returnTo: HTMLElement | null = inspectionButton.current) => {
    scene.current?.setPaused(true);
    onPause();
    setInspectedStation(null); setActiveSnippet(null); setRangeRequest(null); setFunctionOpen(false); setIncludeOpen(false);
    setInspection({ snapshot: shownSnapshot, target });
    view.onCloseSourceEditor();
    inspectionReturn.current = returnTo;
    setPanel('values');
  };
  const closeInspection = () => {
    setPanel(null);
    inspectionReturn.current?.focus({ preventScroll: true });
  };


  useEffect(() => {
    if (!sourceReadOnly) return;
    setActiveSnippet(null);
    setRangeRequest(null);
    setFunctionOpen(false); setIncludeOpen(false);
  }, [sourceReadOnly]);
  useEffect(() => {
    setPanel(value => {
      if (!hasTrace && value === 'trace') return null;
      if ((!hasTrace || flow) && (value === 'stack' || value === 'values')) return null;
      return value;
    });
    setCodeToolsVisibility('auto');
  }, [hasTrace, flow]);

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) for (const sample of audio.current.values()) sample.pause();
  }, [muted]);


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
      hud: setHud, source: onSource, inspect: (snapshot, target) => {
        onPause();
        view.onCloseSourceEditor();
        setInspectedStation(null); setActiveSnippet(null); setRangeRequest(null); setFunctionOpen(false); setIncludeOpen(false);
        setInspection({ snapshot, target });
        inspectionReturn.current = host.current;
        setPanel('values');
      },
      locate: (fn, line) => {
        const next = { room: fn, line: line ?? null };
        lastLocated.current = next;
        lastCursor.current = next;
        onLocateRef.current?.(fn, line);
      },
      inspectCode: info => {
        view.onCloseSourceEditor();
        setActiveSnippet(null); setRangeRequest(null); setFunctionOpen(false); setIncludeOpen(false);
        setInspectedStation(info);
        // A return line edits only its value.
        setDraftCode(returnValueOf(info.code) ?? info.code);
      },
      selectSnippet: id => {
        openComposerRef.current(id);
      },
      composeFunction: () => openFunctionRef.current(),
      composeInclude: () => openIncludeRef.current(),
      undo: () => onUndoRef.current?.(),
      redo: () => onRedoRef.current?.(),
      mutate: op => {
        if (op.kind === 'delete') setInspectedStation(null);
        onMutateRef.current?.(op);
      }, explore: onExplore, fail,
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
          sample = new Audio(import.meta.env.BASE_URL + 'assets/manor-3d/audio/' + cue + '.wav');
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
  }, [onPause, onReady, onSource, onEdit, onExplore, view.onCloseSourceEditor, attempt]);

  useEffect(() => {
    scene.current?.setEditable(onMutateCode !== undefined);
  }, [state, onMutateCode]);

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

  // Hand off before showSnapshot clears the guide when a flow stops.
  const wasFlow = useRef(flow);
  useEffect(() => {
    if (wasFlow.current && !flow) {
      scene.current?.handoffExplorer();
      lastCursor.current = cursorRoom === null ? null : { room: cursorRoom, line: cursorLine };
    }
    wasFlow.current = flow;
  }, [flow, cursorRoom, cursorLine]);

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setRooms(rooms, purposes, roomPlans);
    scene.current?.showSnapshot(snapshot, {
      active: hasTrace,
      onDrawn,
      execution,
      animate: animateTransition && !reviewing,
      activeLine: activeLine ?? progress?.nextLine ?? null,
      instant: reviewing,
    });
  }, [state, rooms, purposes, roomPlans, snapshot, onDrawn, execution, hasTrace,
    reviewing, animateTransition, activeLine, progress?.nextLine]);
  useEffect(() => {
    if (follow || flow || view.editing || view.sourceEditorOpen) {
      setRangeRequest(null);
      setActiveSnippet(null);
      setFunctionOpen(false); setIncludeOpen(false);
      if (follow) setCodeToolsVisibility(value => value === 'shown' ? 'auto' : value);
      if (flow || view.editing || view.sourceEditorOpen) setInspectedStation(null);
      if (view.sourceEditorOpen) setPanel(null);
    }
  }, [follow, flow, view.editing, view.sourceEditorOpen]);
  useEffect(() => {
    const room = pendingRoom.current;
    if (state !== 'ready' || room === null || !rooms.includes(room)) return;
    pendingRoom.current = null;
    scene.current?.goTo(room);
  }, [state, rooms]);

  // The aimed statement is an if / while / for / do / { } that Shift+X can unwrap.
  const aimUnwraps = useMemo(() => {
    const aim = hud.aim;
    if (aim === null || !aim.deletable) return false;
    const source = roomSources.find(src => src.room === aim.room);
    return source !== undefined && unwrapPlan(source.lines, aim.line - source.startLine + 1) !== null;
  }, [hud.aim, roomSources]);
  const aimKey = hud.aim && !follow && !flow && (onMutateCode || sourceReadOnly)
    ? `${hud.aim.room}:${hud.aim.line}:${hud.aim.deletable}` : '';
  useEffect(() => {
    onAim?.(aimKey === '' ? null : hud.aim);
    // hud.aim is read through aimKey so a new object with the same aim does not report again.
  }, [aimKey, onAim]);

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setPresentation(follow, zoom, mode, flow, flowStepMs / 1000);
  }, [state, follow, zoom, mode, flow, flowStepMs]);

  useEffect(() => {
    if (state !== 'ready' || follow || flow || cursorRoom === null) return;
    if (lastCursor.current?.room === cursorRoom && lastCursor.current?.line === cursorLine) return;
    if (lastLocated.current?.room === cursorRoom && lastLocated.current?.line === cursorLine) {
      lastCursor.current = { room: cursorRoom, line: cursorLine };
      return;
    }
    lastCursor.current = { room: cursorRoom, line: cursorLine };
    scene.current?.walkToRoom(cursorRoom, cursorLine ?? undefined);
  }, [state, follow, flow, cursorRoom, cursorLine, rooms]);

  const adjustView = (yaw: number, pitch: number) => {
    scene.current?.turnCamera(yaw, pitch);
    host.current?.focus({ preventScroll: true });
  };
  const eventTitle = shownSnapshot.step === 0 ? (flow ? 'Ready to play' : 'Ready to debug') :
    shownExecution?.title ?? (shownSnapshot.status === 'error' ? 'Stopped on error' :
      shownSnapshot.status === 'terminated' ? 'Program finished' : 'Current event');
  const stepLabel = `Step ${shownSnapshot.step}${progress?.total == null ? '' : ' / ' + progress.total}`;
  const interactionControls = <>
    {hud.destination && !follow && <button type="button" className="manor-route" onClick={() => {
      scene.current?.cancelWalk();
      focusManor();
    }} aria-label={'Cancel route to ' + hud.destination} title={'Walking to ' + hud.destination}>
      <span>Walking to {hud.destination}</span><kbd>Esc</kbd>
    </button>}
    {!activeSnippet && !functionOpen && !includeOpen && !rangeRequest && inspectedStation === null && <>
      {hud.offer && !(follow && progress) && <button type="button" className="manor-offer"
        title={hud.offer} onClick={() => {
          scene.current?.interact();
          if (/door$/.test(hud.offer)) focusManor();
        }}><kbd>E</kbd> {hud.offer}</button>}
      {hud.where === 'Heap graveyard' && hud.pages > 1 && <div className="manor-plot-pages" aria-label="Graveyard pages">
        <button type="button" disabled={!hud.page} onClick={() => scene.current?.editPage(-1)}>Previous</button>
        <span>{hud.page + 1} / {hud.pages}</span>
        <button type="button" disabled={hud.page === hud.pages - 1}
          onClick={() => scene.current?.editPage(1)}>Next</button>
      </div>}
    </>}
  </>;

  return (
    <section className="map manor-play" aria-label="Haunted manor"
      data-details={details} data-wardrobe={wardrobe} onKeyDown={event => {
        if (event.key !== 'Escape') return;
        if (wardrobe) {
          event.preventDefault(); closeWardrobe();
        } else if (activeSnippet !== null || rangeRequest !== null || inspectedStation !== null) {
          event.preventDefault();
          setActiveSnippet(null); setRangeRequest(null); setInspectedStation(null);
          focusManor();
        } else if (panel !== null) {
          event.preventDefault();
          const target = details ? inspectionReturn.current : stackOpen ? stackButton.current :
            traceOpen ? traceButton.current : toolsButton.current;
          selectPanel();
          requestAnimationFrame(() => target?.focus({ preventScroll: true }));
        }
      }}>
      <div className="manor-toolbar" data-debug={hasTrace && !flow}>
        <div className="manor-status">
          {progress && !flow ? <section className="manor-stack" aria-label="Call stack and camera">
            <button ref={stackButton} type="button" className="manor-stack-toggle"
              aria-label="Call stack" aria-expanded={stackOpen} aria-controls="manor-call-stack"
              disabled={state !== 'ready' || view.editing}
              onClick={() => selectPanel(stackOpen ? null : 'stack')}
              title={`${follow ? 'Following execution' : 'Free exploration'} · ${stack.join(' → ') || 'No active frames'}`}>
              {icons.history}<span className="manor-view-status">{hud.where || runningRoom || 'Manor'}</span>
              <span aria-hidden="true">▾</span>
            </button>
          </section> : <span className="manor-location" title={hud.where}>{hud.where || 'Haunted manor'}</span>}
          {progress && !flow && <section className="manor-action" aria-label="Current action"
            data-phase={hud.phase} data-event={shownExecution?.kind ?? (hazard ? 'fault' : undefined)}>
            <button ref={traceButton} type="button" className="manor-trace-toggle"
              aria-label="Trace details" aria-expanded={traceOpen} aria-controls="manor-trace-details"
              disabled={state !== 'ready' || view.editing} onClick={() => selectPanel(traceOpen ? null : 'trace')}
              title={`Trace details: ${eventTitle} · ${stepLabel} · ${traceStatus}`}>
              <span className="manor-event-title">{eventTitle}</span>
              <span className="manor-step-label">{stepLabel}</span>
              <span aria-hidden="true">▾</span>
            </button>
          </section>}
        </div>
        {progress && !flow && <div className="manor-transport" aria-label="Trace playback">
          <button type="button" className="manor-icon" aria-label="Back one step" title="Back one step"
            disabled={!progress.canStepBack || view.editing} onClick={progress.onBack}>{icons.back}</button>
          <button className="manor-icon manor-next-step" type="button" aria-label="Step in" title="Step in (F11)"
            disabled={!canAnimate || view.editing} onClick={() => { focusExecution(); progress.onStepIn(); }}>{icons.stepIn}</button>
          <button className="manor-icon" type="button" aria-label="Step over" title="Step over (F10)"
            disabled={!canAnimate || view.editing} onClick={() => { focusExecution(); progress.onStepOver(); }}>{icons.step}</button>
          <button className="manor-icon" type="button" aria-label="Step out" title="Step out (Shift+F11)"
            disabled={!canAnimate || view.editing} onClick={() => { focusExecution(); progress.onStepOut(); }}>{icons.stepOut}</button>
          <button type="button" disabled={!canAnimate || view.editing} aria-label="Next change" title="Next change"
            onClick={() => { focusExecution(); progress.onNextChange(); }}>
            <span className="manor-label-full">Next change</span><span className="manor-label-short">Change</span>
          </button>
          <button type="button" disabled={!canAnimate || view.editing} aria-label={progress.continueLabel} title={`${progress.continueLabel} (F5)`}
            onClick={() => { focusExecution(); progress.onContinue(); }}>
            <span className="manor-label-full">{progress.continueLabel}</span>
            <span className="manor-label-short">{progress.continueLabel === 'Continue' ? 'Continue' : 'Run'}</span>
          </button>
          <button type="button" disabled={view.editing || !canAnimate && !animating} aria-label={animating ? 'Pause trace' : 'Play trace'}
            title={animating ? 'Pause trace' : 'Play trace'} aria-pressed={animating} onClick={() => {
            scene.current?.setPaused(animating);
            if (!animating) focusExecution();
            onToggleAnimation();
          }}><span className="manor-label-full">{animating ? 'Pause trace' : 'Play trace'}</span>
            <span className="manor-label-short">{animating ? 'Pause' : 'Play'}</span></button>
        </div>}
        <div className="manor-tools">
          {progress && !flow && <>
            <button ref={inspectionButton} className="manor-icon" type="button" aria-label="Inspect values"
              title={`Inspect values${hud.overflow ? ' · ' + hud.overflow : ''}`}
              aria-expanded={details} aria-controls="manor-inspection"
              disabled={view.editing}
              onClick={() => details ? closeInspection() : openInspection()}>{icons.inspect}</button>
            <button className="manor-icon" type="button" aria-label="Focus execution" title="Focus execution"
              disabled={view.editing} onClick={focusExecution}>⌖</button>
          </>}
          {!flow && <button ref={codeToolsButton} className="manor-code-toggle" type="button"
            aria-label="Code tools" title={sourceReadOnly ? 'Read-only example — open a project to edit' : 'Code tools (1–7)'}
            aria-expanded={codeToolsOpen && inspectedStation === null} aria-controls="manor-code-tools"
            disabled={state !== 'ready' || view.editing}
            onClick={() => {
              if (codeToolsOpen && inspectedStation === null) hideCodeTools();
              else {
                setInspectedStation(null);
                setCodeToolsVisibility('shown');
              }
            }}>
            {icons.code}<span>Code tools</span>
          </button>}
          <button className="manor-focus-game" type="button" aria-label={view.focused ? 'Restore panels' : 'Focus game'}
            title={view.focused ? 'Restore panels' : 'Focus game'} aria-pressed={view.focused}
            onClick={() => { if (!view.focused) selectPanel(); view.onFocus(); }}>⛶ <span>{view.focused ? 'Restore' : 'Focus'}</span></button>
          <button ref={toolsButton} type="button" aria-expanded={tools} aria-controls="manor-view-tools"
            disabled={state !== 'ready'} onClick={() => selectPanel(tools ? null : 'tools')}>View tools</button>
        </div>
      </div>
      <div className="manor-stage-body">
      <div className="manor-scene">
      <div
        ref={host}
        className="manor-viewport"
        tabIndex={wardrobe ? -1 : 0}
        role="region"
        aria-label="3D manor controls"
        aria-describedby={state === 'ready' && tools ? 'manor-controls' : undefined}
        onKeyDownCapture={event => {
          if (!sourceReadOnly) return;
          const editing = event.ctrlKey || event.metaKey
            ? event.code === 'KeyZ' || event.code === 'KeyY'
            : event.code === 'KeyX' || /^Digit[1-9]$/.test(event.code);
          if (editing) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onPointerDown={event => {
          if (!wardrobe) event.currentTarget.focus({ preventScroll: true });
        }}
      />
      {state === 'loading' && <p className="manor-loading" role="status">{loading}</p>}
      {state === 'error' && (
        <div className="manor-loading" role="alert">
          The 3D manor could not open. It needs WebGL; try another browser or turn on hardware
          acceleration.
          <button type="button" onClick={() => {
            setState('loading'); setAttempt(value => value + 1);
          }}>Try again</button>
        </div>
      )}
      {state === 'ready' && (
        <>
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
          {!wardrobe && !view.editing && <div className="manor-context">{interactionControls}</div>}
          {!wardrobe && !view.editing && inspectedStation !== null && <aside className="manor-edit-overlay manor-station-overlay" aria-label="Code line">
              <form
                className="manor-code-peek manor-code-edit"
                onSubmit={event => {
                  event.preventDefault();
                  if (returnEdit?.problem) return;
                  onMutateCode?.({
                    kind: 'replace',
                    room: inspectedStation.room,
                    line: inspectedStation.line,
                    code: returnEdit ? withReturnValue(returnEdit.line, draftCode) : draftCode,
                  });
                  setInspectedStation(null); focusManor();
                }}
              >
                <div className="manor-code-edit-head">
                  <span>{inspectedStation.room}() · L{inspectedStation.line}</span>
                  <button type="button" aria-label="Close code preview" onClick={() => {
                    setInspectedStation(null); focusManor();
                  }}>×</button>
                </div>
                {!follow && !flow && onMutateCode ? (
                  <>
                    {returnEdit && <small className="manor-return-hint">{returnEdit.signature}</small>}
                    {returnEdit ? <span className="manor-return-edit">
                      <code>return</code>
                      <input
                        autoFocus
                        type="text"
                        value={draftCode}
                        placeholder={returnEdit.returnType === 'void' ? 'no value' : 'value'}
                        list="manor-return-vars"
                        spellCheck={false}
                        onChange={event => setDraftCode(event.currentTarget.value)}
                        onKeyDown={event => {
                          if (event.key === 'Escape') {
                            setInspectedStation(null);
                            host.current?.focus({ preventScroll: true });
                          }
                        }}
                        aria-label="Return value"
                        aria-invalid={returnEdit.problem !== null}
                      />
                      <code>;</code>
                      <datalist id="manor-return-vars">
                        {roomVars.map(v => <option key={v} value={v} />)}
                      </datalist>
                    </span> : <input
                      type="text"
                      value={draftCode}
                      onChange={event => setDraftCode(event.currentTarget.value)}
                      aria-label="Edit C line"
                    />}
                    {returnEdit?.problem && <p className="manor-return-error" role="alert">{returnEdit.problem}</p>}
                    <div className="manor-code-edit-actions">
                      <button type="submit" className="manor-code-save"
                        disabled={Boolean(returnEdit?.problem)}>Apply</button>
                      <button type="button" className="manor-code-destroy" onClick={() => {
                        onMutateCode({
                          kind: 'delete',
                          room: inspectedStation.room,
                          line: inspectedStation.line,
                        });
                        setInspectedStation(null); focusManor();
                      }}>Delete</button>
                    </div>
                  </>
                ) : (
                  <pre>{inspectedStation.code}</pre>
                )}
              </form>
          </aside>}
          {!wardrobe && codeToolsOpen && inspectedStation === null &&
            <aside id="manor-code-tools" className="manor-edit-overlay"
              data-compact={activeSnippet === null && rangeRequest === null && !functionOpen && !includeOpen} aria-label="Code editing tools">
            <section className="manor-code-tools" aria-label="Code tools">
              {(activeSnippet || rangeRequest || functionOpen || includeOpen) && <header><strong>Code tools</strong><button type="button" aria-label="Close code tools" onClick={() => {
                hideCodeTools(); codeToolsButton.current?.focus({ preventScroll: true });
              }}>Close</button></header>}
              {!canEditHere && <p className="manor-code-hint">{sourceReadOnly
                ? 'Read-only example. Open a writable project to edit.'
                : follow ? 'Move to explore and edit the code.' : 'Move inside a function room to edit.'}</p>}
              {canEditHere && !rangeRequest && hud.aim && (() => {
                const aim = hud.aim;
                const source = roomSources.find(src => src.room === aim.room);
                return source ? <ManorCodeView source={source} line={aim.line} deletable={aim.deletable}
                  editable /> : null;
              })()}
              {canEditHere && rangeRequest && (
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
              {canEditHere && onAddInclude && onRemoveInclude && includeOpen && !rangeRequest && (
                <ManorIncludeComposer
                  files={includeTargets}
                  headers={projectHeaders}
                  defaultFileId={functionFiles.find(file => file.functions.some(fn => fn.room === hud.room))?.id}
                  searchHeaders={searchHeaders}
                  // The form stays open after a change, so several includes can be edited.
                  onAdd={onAddInclude}
                  onRemove={onRemoveInclude}
                  onCancel={() => {
                    setIncludeOpen(false);
                    focusManor();
                  }}
                />
              )}
              {canEditHere && onCreateFunction && functionOpen && !rangeRequest && (
                <ManorFunctionComposer
                  files={functionFiles}
                  existing={roomSources.map(src => src.fn)}
                  room={hud.room}
                  onCreate={(fileId, spec) => {
                    const failure = onCreateFunction(fileId, spec);
                    if (failure !== null) return failure;
                    pendingRoom.current = spec.name.trim();
                    setFunctionOpen(false); setIncludeOpen(false);
                    focusManor();
                    return null;
                  }}
                  onCancel={() => {
                    setFunctionOpen(false); setIncludeOpen(false);
                    focusManor();
                  }}
                />
              )}
              {canEditHere && activeSnippet && !rangeRequest && (
                <form
                  className="manor-composer"
                  onSubmit={event => {
                    event.preventDefault();
                    if (activeSnippet === 'call' && cCallee.trim() === '') return;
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
                      event.stopPropagation();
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
                        <ManorCallSearch targets={callTargets} room={hud.room} value={cCallee}
                          onChange={setCCallee}
                          onPick={target => {
                            setCCallee(target.fn);
                            setCArgs(target.paramNames.join(', '));
                            if (target.returnType === 'void') setCAssignTo('');
                          }} />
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
                  </div>
                  <div className="manor-composer-foot">
                    <code>{composed.lines.join(' ')}</code>
                    <div className="manor-composer-btns">
                      <button type="submit" className="manor-code-save"
                        disabled={activeSnippet === 'call' && cCallee.trim() === ''}>
                        {composedBlock ? 'Choose range' : 'Place'}
                      </button>
                      <button type="button" onClick={() => { setActiveSnippet(null); host.current?.focus({ preventScroll: true }); }}>Cancel</button>
                    </div>
                  </div>
                </form>
              )}
              {(!rangeRequest || !canEditHere) && onMutateCode && <div className="manor-hotbar" role="toolbar" aria-label="Code spell hotbar">
                {CODE_SNIPPETS.map(spec => (
                  <button
                    key={spec.id}
                    type="button"
                    aria-pressed={activeSnippet === spec.id}
                    data-active={activeSnippet === spec.id}
                    disabled={!canEditHere}
                    title={`Configure & place ${spec.label} (${spec.key})`}
                    onClick={() => openComposer(spec.id)}
                  >
                    <kbd>{spec.key}</kbd>
                    <strong>{spec.icon}</strong>
                    <span>{spec.label}</span>
                  </button>
                ))}
                {onCreateFunction && <button
                  type="button"
                  className="manor-hotbar-function"
                  aria-pressed={functionOpen}
                  data-active={functionOpen}
                  disabled={!canEditHere}
                  title="Create a new function and walk to its room (8)"
                  onClick={() => openFunctionRef.current()}
                >
                  <kbd>8</kbd>
                  <strong>f()</strong>
                  <span>Function</span>
                </button>}
                {onAddInclude && <button
                  type="button"
                  className="manor-hotbar-function"
                  aria-pressed={includeOpen}
                  data-active={includeOpen}
                  disabled={!canEditHere}
                  title="Add or remove #include lines (9)"
                  onClick={() => openIncludeRef.current()}
                >
                  <kbd>9</kbd>
                  <strong>#</strong>
                  <span>Include</span>
                </button>}
                <button
                  type="button"
                  className="manor-hotbar-attack"
                  disabled={!canEditHere}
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
                  disabled={!canEditHere || !aimUnwraps}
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
                  disabled={follow || onUndoCode === undefined}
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
                  disabled={follow || onRedoCode === undefined}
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
            </section>
            </aside>}
        </>
      )}
      </div>
          {state === 'ready' && !wardrobe && panel !== null &&
            <aside className="manor-utility" aria-label="Manor tools panel">
            {stackOpen && <div id="manor-call-stack" className="manor-stack-list">
              <header><strong>Call stack</strong><button type="button" onClick={() => {
                selectPanel(); stackButton.current?.focus({ preventScroll: true });
              }}>Close</button></header>
              {shownSnapshot.frames.length ? <ol>
                {shownSnapshot.frames.map((frame, index) => <li key={frame.id ?? index}
                  data-current={index === shownSnapshot.frames.length - 1}>
                  <button type="button" aria-label={`Inspect frame ${index + 1}: ${frame.fn}()`}
                    aria-pressed={details && selectedInspection.frameIndex === index}
                    onClick={() => openInspection({ frameIndex: index }, stackButton.current)}>
                    <span className="manor-stack-depth">{index + 1}</span>
                    <span><strong>{frame.fn}()</strong><small>{frame.id ? `Frame ${frame.id}` : `Depth ${index + 1}`}</small></span>
                    {index === shownSnapshot.frames.length - 1 && <em>Executing</em>}
                  </button>
                </li>)}
              </ol> : <p>No active frames</p>}
              {travelingTo && <p role="status">Traveling to {travelingTo}()</p>}
            </div>}
            {traceOpen && progress && <section id="manor-trace-details" className="manor-trace-details" aria-label="Trace details">
              <header><strong>Trace details</strong><button type="button" aria-label="Close trace details" onClick={() => {
                selectPanel(); traceButton.current?.focus({ preventScroll: true });
              }}>Close</button></header>
            <div className="manor-action-meta" aria-live="polite">
              <strong>{eventTitle}</strong>
              <span>{stepLabel}</span>
              {shownSnapshot !== snapshot && <span>Selected step {snapshot.step}</span>}
              {shownSnapshot === snapshot && progress.advancedBy > 1 &&
                <span>Advanced {progress.advancedBy} recorded steps</span>}
              <span className="manor-engine" title={executionMode}>Trace: {traceStatus}</span>
              {presentationBusy && <span>Scene: {hud.paused ? 'Paused' : hud.phase === 'travel' ? 'Moving' : 'Applying step'}</span>}
            </div>
            {shownExecution?.detail && <p className="manor-event-detail">{shownExecution.detail}</p>}
            <div className="manor-action-content">
              {shownSnapshot.step === 0 ? <span>{flow ? 'The flow is starting.' : 'Step in enters calls; Step over runs the next statement. Manual steps are immediate.'}</span> : <>
                <div className="manor-code-row">
                  <span>{shownExecution ? 'Last event' : 'Recorded state'}</span>
                  {shownExecution ? <>
                    <button className="manor-action-source" type="button" onClick={() => onSource(
                      shownExecution.room, sourceLine ?? undefined, sourceFile,
                    )} title={`Open source: ${sourceFile ?? sourceName ?? shownExecution.room}${sourceLine != null ? ':' + sourceLine : ''}`}>
                      {sourceFile ?? sourceName ?? shownExecution.room}
                      {sourceLine != null ? ':' + sourceLine : ''}</button>
                    {shownPreview && <code className="manor-source-line" title={shownPreview.trim()}>{shownPreview.trim()}</code>}
                  </> : <span>{runningRoom ? `${runningRoom}()` : 'No active frame'}</span>}
                </div>
                {shownExecution && shownExecution.changes.length > 0 && <div className="manor-change-strip" aria-label="Observed changes">
                  <span>Observed</span>
                  {shownExecution.changes.slice(0, 3).map(change => (
                    <span key={change.id} title={change.name + ': ' + (change.before ?? 'First observed') + ' → ' + change.after}>
                      <b>{change.name}</b> {change.before !== undefined ? change.before + ' → ' : ''}{change.after}
                    </span>
                  ))}
                  {!flow && shownExecution.changes.length > 3 && <button type="button"
                    onClick={() => openInspection(undefined, traceButton.current)}>All {shownExecution.changes.length} changes</button>}
                </div>}
              </>}
              {!flow && (safeNext ? <div className="manor-code-row manor-next-line">
                <span>Next to execute</span>
                <button className="manor-action-source" type="button"
                  onClick={() => onSource(safeNext.room, safeNext.line, safeNext.file)}
                  title={`Open source: ${safeNext.file ?? sourceName ?? safeNext.room}:${safeNext.line}`}>
                  {safeNext.file ?? sourceName ?? safeNext.room}:{safeNext.line}
                </button>
                {safeNext.source && <code className="manor-source-line" title={safeNext.source}>{safeNext.source}</code>}
              </div> : <span className="manor-next-hint">
                {presentationBusy ? 'Step to continue immediately, or let the scene finish.'
                  : shownSnapshot.status === 'error' ? 'Rewind or open the failing line.'
                  : shownSnapshot.status === 'terminated' ? 'Rewind to review the trace.'
                  : stepBlockedReason ?? (!canAnimate ? 'Execution is unavailable.' : 'Next instruction location is unavailable.')}
              </span>)}
            </div>
            {hazard && <div className="manor-action-error" role="alert">
              <strong>{hazard.title}</strong><span>{hazard.detail}</span>
              {!flow && <button type="button" onClick={progress.onBack}>Rewind before fault</button>}
              <button type="button" onClick={() => onSource(runningRoom ?? 'main', shownSnapshot.error?.line,
                shownSnapshot.error?.file ?? shownSnapshot.file)}>Open failing line</button>
            </div>}
              {!flow && presentationBusy && <>
                <button type="button" onClick={() => scene.current?.setPaused(!hud.paused)}>
                  {hud.paused ? 'Resume scene' : 'Pause scene'}</button>
                <button type="button" onClick={() => {
                  scene.current?.showSnapshot(snapshot, {
                    active: hasTrace, execution, animate: false, onDrawn,
                    activeLine: activeLine ?? progress?.nextLine ?? null,
                  });
                  requestAnimationFrame(() => traceButton.current?.focus({ preventScroll: true }));
                }}>Skip animation</button>
              </>}
            </section>}
            {tools && <div id="manor-view-tools" className="manor-tools-panel">
              <header><strong>View tools</strong><button type="button" onClick={() => {
                selectPanel(); toolsButton.current?.focus({ preventScroll: true });
              }}>Close</button></header>
              {progress && !flow && <>
                <button type="button" aria-expanded={details} aria-label="Show execution details"
                  onClick={() => openInspection(undefined, toolsButton.current)}>Execution details</button>
                <label className="manor-speed">Playback speed <select aria-label="Playback speed"
                  value={playbackRate} onChange={event => {
                    const rate = PLAYBACK_RATES.find(rate => String(rate) === event.currentTarget.value);
                    if (rate !== undefined) onPlaybackRate(rate);
                  }}>
                  {PLAYBACK_RATES.map(rate => <option key={rate} value={rate}>{rate}×</option>)}
                </select></label>
              </>}
              {!flow && <><button ref={wardrobeButton} type="button" aria-haspopup="dialog" onClick={() => {
                if (animating) onToggleAnimation();
                onDismissEdit();
                setActiveSnippet(null); setInspectedStation(null); setFunctionOpen(false); setIncludeOpen(false);
                setCharacterStyle(wardrobeDocument.active);
                setPreview('idle'); setWardrobe(true);
              }}>Wardrobe</button>
              <button type="button" onClick={() => {
                scene.current?.setPaused(true); onExplore();
                selectPanel();
                onEdit(hud.viewedRoom ?? hud.room ?? runningRoom ?? rooms[0] ?? 'main');
              }}>Edit room</button></>}
              <button type="button" aria-expanded={mapOpen} aria-controls="manor-floor-plan" onClick={() => {
                onDismissEdit(); selectPanel('map');
              }}>Floor plan</button>
              <button type="button" aria-pressed={minimap} onClick={() => {
                onDismissEdit(); selectPanel('minimap');
              }}>Minimap</button>
              {progress && !flow && <button type="button" aria-pressed={follow} onClick={() => follow ? onExplore() : focusExecution()}>
                Follow execution</button>}
              <button type="button" onClick={() => {
                scene.current?.goToGraveyard(); selectPanel();
              }}>Graveyard{hud.heaps ? ' · ' + hud.heaps : ''}</button>
              <button type="button" aria-label="Manor sound" aria-pressed={!muted} onClick={view.onToggleSound}>
                Sound {muted ? 'off' : 'on'}</button>
              <div className="manor-zoom" aria-label="Zoom controls">
                <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => view.onZoom(-1)}>−</button>
                <span>{Math.round(zoom * 100)}%</span>
                <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => view.onZoom(1)}>+</button>
              </div>
              <div className="manor-camera" aria-label="Camera controls">
                <button type="button" aria-label="Rotate camera left" onClick={() => adjustView(-Math.PI / 4, 0)}>↶</button>
                <button type="button" aria-label="Rotate camera right" onClick={() => adjustView(Math.PI / 4, 0)}>↷</button>
                <button type="button" aria-label="Raise camera" onClick={() => adjustView(0, 0.2)}>↑</button>
                <button type="button" aria-label="Lower camera" onClick={() => adjustView(0, -0.2)}>↓</button>
                <button type="button" aria-label="Reset manor camera" title="Reset view" onClick={view.onReset}>⌖</button>
              </div>
              <span id="manor-controls"><kbd>W A S D</kbd> Move <kbd>E</kbd> Use<br />
                Drag to orbit · Scroll to zoom</span>
            </div>}
            {progress && !flow && details && <ManorInspectionPanel snapshot={shownSnapshot} execution={shownExecution}
              selection={selectedInspection} source={frameSource(shownSnapshot, selectedInspection.frameIndex)}
              onSelect={target => setInspection({ snapshot: shownSnapshot, target })}
              onClose={closeInspection} onSource={onSource} onEdit={onEdit} />}
          {minimap && <ManorMinimap
            layout={map} position={hud.map} following={follow}
            activeRoom={runningRoom} fault={hazard?.title ?? null}
            onRoom={name => scene.current?.goTo(name)}
            onGraveyard={() => scene.current?.goToGraveyard()}
            onClose={() => { selectPanel(); toolsButton.current?.focus({ preventScroll: true }); }} />}
          {mapOpen && (
            <div id="manor-floor-plan" className="manor-floor-plan" aria-label="Floor plan">
              <div className="manor-plan-header">
                <strong>Floor plan</strong>
                <button type="button" aria-label="Close floor plan" onClick={() => {
                  selectPanel(); focusManor();
                }}>×</button>
              </div>
              <label className="manor-search">Find a function
                <input autoFocus type="search" value={search} placeholder="Full name…"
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
                        onClick={() => { selectPanel(); scene.current?.goTo(room.name); }}
                      >{room.slot + 1} · {room.name}()</button>
                    ))}
                    <div className="manor-hall" />
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => {
                selectPanel();
                scene.current?.goToGraveyard();
              }}>↓ Garden stairs · Heap graveyard</button>
            </div>
          )}
            </aside>}
      </div>
    </section>
  );
}
