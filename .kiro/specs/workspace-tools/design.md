# Design Document

## Overview

이 설계는 `workspace-tools` 요구사항(`requirements.md`)을 구현하기 위한 구조를 정한다. 범위는 게임 화면(Map_Area 안쪽 그리기)을 뺀 나머지 전부다: 폴더 분리(작업 1), 공통 상태(`src/state/`), 에디터 데코레이션, 실행 툴바와 단축키, 파일/탐색기, 레이아웃, 게임 연결 지점, 콘솔/수첩/타임라인/도움말이다.

핵심 원칙은 README.ko.md의 "진실은 한 곳"이다. 지금 `app.tsx`가 `useState`로 들고 있는 `Session`을 `src/state/`의 단일 스토어로 옮기고, 모든 Panel은 그 스토어를 구독만 하거나 액션 함수를 호출한다. `session.ts`의 순수 `Controller`(`createSession`/`advance`/`runToEnd`/`reset`/`select`/`resume`)는 그대로 재사용하고, 스토어는 그 위에 파일·브레이크포인트·레이아웃·실행 로그 선택을 더한 상태를 얹는다.

새 라이브러리는 추가하지 않는다. `@codemirror/lint`는 `codemirror` basicSetup의 전이 의존성으로 `pnpm-lock.yaml`에 이미 존재하지만 `package.json`의 직접 의존성이 아니므로, import하려면 먼저 `package.json`에 선언해야 한다 — **승인 필요**. 승인 전까지는 수제 진단 `StateField`로 대체한다(섹션 "에디터 데코레이션 - 진단" 참조). IndexedDB 래퍼(`idb` 등)나 상태 관리 라이브러리(zustand 등)도 추가하지 않는다 — 직접 만든 pub/sub 스토어와 `React.useSyncExternalStore`(React 19 내장)로 충분하다.

## Architecture

```mermaid
flowchart TB
  subgraph Panels["src/panels/ (React)"]
    ED[editor/]
    TB[toolbar]
    CO[console]
    NB[notebook]
    TL[timeline]
    EX[explorer]
    HP[help]
  end
  subgraph Game["src/game/ (Phaser, 이번 spec은 그리기만 유지)"]
    GM[map-scene.ts 등]
  end
  subgraph State["src/state/ (순수 TS, 진실의 원천)"]
    ST[store.ts<br/>getState·subscribe·actions]
    SS[session-actions.ts<br/>session.ts 호출]
    BP[breakpoints.ts]
    DI[diagnostics.ts]
    FS[files/ persistence·examples·fs-access]
    GA[game-api.ts 읽기 전용 구독 API]
  end
  subgraph Interp["src/interp/ (순수 TS)"]
    IN[parser·interpreter·types]
  end

  Panels -- "읽기: useSyncExternalStore<br/>쓰기: dispatch 함수 호출" --> ST
  Game -- "읽기: game-api 구독<br/>(Panel을 import하지 않음)" --> GA
  GA --> ST
  ST --> SS --> IN
  ST --> BP
  ST --> DI --> IN
  ST --> FS
```

A1(인터프리터·상태는 React/Phaser/CodeMirror/DOM 비의존), A2(game과 panels는 서로 import 금지, 둘 다 state를 통해서만), A3(phaser는 game/에서만, `@codemirror/*`는 panels/editor/에서만), A4(공유 타입은 state/와 interp/types.ts에만)를 그대로 따른다.

## Target 폴더 구조 (작업 1)

지금 `src/`는 평평하다. 작업 1에서 아래로 나누고, 이후 작업은 이 구조 위에서 진행한다. 파일 이름은 kebab-case를 유지한다(S4). 이동은 git mv에 준하는 방식(smart_relocate 등)으로 하여 import 경로가 같이 바뀌도록 한다.

```
src/
  interp/                      (변경 없음)
    parser.ts, interpreter.ts, types.ts

  state/                       (신설)
    store.ts                   # 단일 스토어: getState, subscribe, dispatch 계열 액션
    types.ts                   # WorkspaceState와 그 조각 타입 (A4: 2개 이상 폴더가 쓰는 타입)
    session-actions.ts         # session.ts의 Controller를 감싸는 액션 (step over/in/out, continue, reset, resume)
    session.ts                 # 오늘의 src/session.ts를 그대로 이동 (Controller, firstChangedLine, findResumePoint)
    breakpoints.ts             # 브레이크포인트 추가/삭제, 편집에 따른 이동(라인 매핑)
    diagnostics.ts             # 파싱 에러 + 미지원 구문 사전 스캔 → 진단 목록 계산 (순수)
    executed-lines.ts          # Run_Log + Selected_Step → 실행된 줄 집합 (순수 셀렉터)
    changed-lines.ts           # 실행 시작 소스 vs 현재 에디터 텍스트 → 변경된 줄 집합 (firstChangedLine 일반화)
    path-containment.ts        # 폴더 루트 밖 경로 거부 (순수)
    game-api.ts                # Requirement 10의 읽기 전용 구독 API (A2 경계의 game 쪽 출입구)
    bench.ts                   # 오늘의 src/bench.ts를 이동 (RewindBench는 state가 소유하는 Run_Log에 대해 동작)
    timeline-events.ts         # 오늘의 src/timeline-events.ts를 이동 (describeStep, buildEvents, liveHeapBytes)
    files/
      persistence.ts           # 원시 IndexedDB 래퍼 (파일 텍스트, 폴더 핸들)
      examples.ts               # examples/interp/*.c 레지스트리 (Vite ?raw import)
      new-file-template.ts     # 빈 main 템플릿 문자열
      fs-access.ts              # File System Access API 호출 + 로컬 타입 선언
      webkitdirectory.ts        # <input webkitdirectory> 폴백 읽기
    *.test.ts                  # 아래 "테스트 이동" 참고

  panels/                      (신설, React)
    toolbar/
      toolbar.tsx
      shortcuts.ts              # KeyboardEvent.code 매칭 테이블과 전역 keydown 리스너 (순수 매칭 함수 + 훅)
    editor/
      editor.tsx                # 오늘의 src/editor.tsx 이동, @codemirror/* 전용 구역 (A3)
      decorations/
        next-line.ts
        executed-lines.ts
        value-widgets.ts
        breakpoint-gutter.ts
        error-mark.ts
        diagnostics-field.ts     # 파싱 에러 + 미지원 구문 밑줄/거터 마크 (hand-made, lint 미승인 전제)
        changed-lines.ts
      read-only.ts               # EditorState.readOnly / EditorView.editable compartment 헬퍼
    console/
      console.tsx
    notebook/
      notebook.tsx
    timeline/
      timeline.tsx               # 오늘의 src/timeline.tsx 이동
    explorer/
      explorer.tsx
      folder-picker.ts            # showDirectoryPicker 호출은 fs-access.ts로 위임, 이 파일은 UI만
    help/
      help.tsx
    layout/
      workspace-layout.tsx        # Panel 배치, 분할선 드래그, progress/explore 프리셋
      layout-model.ts              # 리사이즈·Narrow_Window 계산 (순수 함수, state/에 둘 수도 있으나 레이아웃은 React 전용 상태이므로 panels/layout/에 둔다)

  game/                         (신설)
    map-model.ts                 # 오늘의 src/map-model.ts 이동
    map-scene.ts                 # 오늘의 src/map-scene.ts 이동
    map-view.tsx                 # 오늘의 src/map-view.tsx 이동 (phaser는 여기서만, A3)
    *.test.ts

  test-support/                 (변경 없음, 위치 유지)
    mutate-source.ts

  app.tsx                       # 조립만: WorkspaceLayout + Panel들 + MapView를 배치, 자체 상태 없음
  main.tsx                      # 변경 없음
  example-program.ts            # state/files/examples.ts가 대체하지만, 호환을 위해 당분간 재-export하거나
                                 # 작업 1에서 바로 state/files/examples.ts로 흡수하고 이 파일은 삭제
  styles.css                     # 변경 없음 (레이아웃 CSS는 아래 "레이아웃" 절 참고)
  vite-env.d.ts                  # 변경 없음
```

### 파일 이동표 (오늘 → 목표)

| 오늘 | 목표 | 비고 |
|---|---|---|
| `src/session.ts` | `src/state/session.ts` | 내용 불변, import 경로만 갱신 |
| `src/bench.ts` | `src/state/bench.ts` | |
| `src/timeline-events.ts` | `src/state/timeline-events.ts` | Requirement 10의 Run_Event 파생과 공유 |
| `src/map-model.ts` | `src/game/map-model.ts` | |
| `src/map-scene.ts` | `src/game/map-scene.ts` | |
| `src/map-view.tsx` | `src/game/map-view.tsx` | |
| `src/editor.tsx` | `src/panels/editor/editor.tsx` | 데코레이션은 `decorations/`로 분리 |
| `src/inspector.tsx` | `src/panels/notebook/notebook.tsx` | 이름을 Glossary의 Notebook에 맞춘다 |
| `src/timeline.tsx` | `src/panels/timeline/timeline.tsx` | |
| `src/interp/*` | 그대로 | 이동 없음 |
| `src/app.tsx` | 그대로(내용만 축소) | Session을 state/store.ts로 이전 |

### 테스트 이동

`pnpm test`는 `node --test "src/**/*.test.ts"`로, 이 glob은 하위 폴더 전부를 포함하므로 이동 후에도 그대로 매치된다(`package.json` 변경 없음).

| 오늘 | 목표 |
|---|---|
| `src/interpreter.test.ts` | `src/interp/interpreter.test.ts` |
| `src/parser.test.ts` | `src/interp/parser.test.ts` |
| `src/session.test.ts` | `src/state/session.test.ts` |
| `src/timeline-events.test.ts` | `src/state/timeline-events.test.ts` |
| `src/map-model.test.ts` | `src/game/map-model.test.ts` |

55개 기존 테스트의 단언은 바뀌지 않는다. import 경로만 새 위치에 맞춰 고친다(Requirement 11.4). `src/interp/interpreter.test.ts`의 "interpreter modules import no UI or Node code" 테스트는 대상 디렉터리가 이동 전과 동일(`src/interp/`)이므로 수정이 필요 없다. 같은 패턴의 정적 import 검사를 `src/state/`(A1), `src/game/`·`src/panels/`(A2 상호 금지), `phaser`/`@codemirror/*` 위치(A3)에도 새로 추가한다(Requirement 10.7, 10.8 커버).

작업 1이 끝나면 `pnpm exec tsc --noEmit`과 `pnpm build`가 통과해야 한다(Requirement 11.5). `scripts/examples-regression.ts`는 `src/interp/`를 상대 경로로 import하므로 이동 대상이 아니라 영향받지 않는다.

## Components and Interfaces

### 공통 상태 (`src/state/store.ts`)

스토어는 외부 라이브러리 없이 손으로 만든 pub/sub다. `getState()`는 동기 동결 스냅샷을 반환하고, `subscribe(listener)`는 상태가 바뀔 때마다(참조가 바뀔 때) listener를 호출하고 해제 함수를 반환한다. React 19의 `useSyncExternalStore(subscribe, getState)`로 Panel이 구독한다.

```ts
// src/state/types.ts
export interface WorkspaceFile {
  readonly id: string;                 // 안정 ID (경로+origin 기반, 파일명 변경과 구분)
  readonly name: string;                // 예: "leak.c"
  readonly origin: 'example' | 'user' | `folder:${string}`; // folder:<folderId>
  readonly kind: 'c' | 'h';
  readonly text: string;                // 현재 편집 중 텍스트 (스토어가 가진 단일 진실)
  readonly savedText: string;           // 마지막으로 저장/로드된 텍스트 (더티 판정 기준, Requirement 3.16/4.25)
  readonly readOnly: boolean;           // .h 파일, Read_Only_Folder, 권한 거절
}

export interface FolderSource {
  readonly id: string;
  readonly name: string;
  readonly writable: boolean;           // Writable_Folder 여부
  readonly handleStored: boolean;       // 핸들을 IndexedDB에 보관했는지 (Requirement 3.20)
  readonly permissionGranted: boolean;  // 재방문 시 질의 결과 (Requirement 3.19)
}

export interface Diagnostic {
  readonly line: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly source: 'parse' | 'unsupported'; // Requirement 4.3 vs 4.4 구분
}

export interface WorkspaceState {
  readonly files: readonly WorkspaceFile[];
  readonly folders: readonly FolderSource[];
  readonly openFileId: string | null;
  readonly session: Session | null;       // session.ts의 Session (program, log, selected) 또는 파싱 실패 시 null
  readonly sourceErrorAtOpen: SourceError | null; // 파싱이 안 돼 세션을 못 만든 경우
  readonly breakpoints: ReadonlySet<number>;      // 줄 번호 집합, 열린 파일 기준
  readonly cursor: { line: number; selection: SelectionTarget | null };
  readonly runStartSource: string | null;         // 현재 run_log가 시작된 시점의 소스 (changed-lines 계산 기준)
  readonly output: readonly string[];             // printf 누적 출력 (Interpreter_Pointers 전까지는 항상 빈 배열)
  readonly notice: string | null;
}

export type SelectionTarget =
  | { kind: 'variable'; name: string }
  | { kind: 'heapBlock'; id: number }
  | { kind: 'stackFrame'; index: number };
```

`Session`, `Snapshot`, `Program`, `SourceError`는 `interp/types.ts`와 오늘의 `session.ts`에 이미 있는 타입을 재사용한다(A4 — 두 곳 이상에서 쓰는 타입을 또 선언하지 않는다).

```ts
// src/state/store.ts
export interface Store {
  getState(): WorkspaceState;
  subscribe(listener: () => void): () => void; // React useSyncExternalStore와 바로 호환
}

export function createStore(initial: WorkspaceState): Store & { dispatch: Dispatch };
```

`dispatch`는 하나의 reducer가 아니라, 의도를 드러내는 액션 함수 모음으로 노출한다(단일 `dispatch(action)`보다 호출부가 읽기 쉽고, Redux류 보일러플레이트가 없다):

```ts
export interface Actions {
  openFile(id: string): void;
  createFile(): void;
  closeOpenFile(): void;
  saveOpenFile(): Promise<void>;              // Mod+S: 폴더 파일은 디스크에, 아니면 savedText 갱신
  editOpenFile(text: string): void;           // 디바운스된 자동 저장은 files/persistence.ts가 구독해서 처리
  stepOver(): void;
  stepIn(): void;
  stepOut(): void;
  continue_(): void;
  runToEnd(): void;
  reset(): void;
  resumeWithEdits(): void;
  select(step: number): void;
  toggleBreakpoint(line: number): void;
  setCursor(line: number, selection: SelectionTarget | null): void;
  openFolder(): Promise<void>;
  deleteFile(id: string): void;
  renameFile(id: string, name: string): void;
}
```

Panel은 `editOpenFile`처럼 액션만 호출하고 `session.ts`를 직접 import하지 않는다. `session-actions.ts`가 `Controller`(`createController()`)를 한 번 만들어 들고, 액션 함수 안에서 `CTRL.advance(session)` 등을 호출해 새 `Session`을 만들고 `WorkspaceState.session`에 반영한다. 오늘 `app.tsx`의 `CTRL`, `rewindTo`, `onReset`, `onResume` 로직이 그대로 이쪽으로 옮겨진다.

#### 파생 값은 셀렉터로, 저장하지 않는다

store는 "정규형" 상태만 갖고, 화면이 쓰는 값은 호출할 때마다 계산하는 순수 함수로 둔다(React의 `useMemo`가 패널 쪽에서 캐싱):

| 파생 값 | 셀렉터 | 근거 |
|---|---|---|
| 실행된 줄 집합 | `executedLines(session, selectedStep)` (`state/executed-lines.ts`) | Run_Log를 재실행하지 않고 로그를 훑어 각 단계가 실행한 줄을 모은다 |
| 다음 실행 줄 | `peekNextLine(snapshot, program)` | 오늘의 `interp/interpreter.ts`를 그대로 재사용 |
| 현재 프레임 변수 | `session.log[selected].frames.at(-1)?.vars` | 이미 Snapshot에 있다. 계산 불필요 |
| 변경된 줄(실행 시작 후) | `changedLines(runStartSource, file.text)` (`state/changed-lines.ts`, `firstChangedLine`의 다중 줄 버전) | Requirement 4.21 |
| 진단 목록 | `computeDiagnostics(text)` (`state/diagnostics.ts`) | 파싱 에러 + 미지원 구문 사전 스캔 결과를 합친다. Requirement 4.3/4.4/4.19 |
| 더티 여부 | `file.text !== file.savedText` | Requirement 3.16/4.22/4.25에 공통으로 쓰는 하나의 불변식 |
| Run_Event 목록 | `buildEvents(session.log, session.program)` (`state/timeline-events.ts`, 이동만 함) | 8.2/8.5/10.5 공통 |
| 실행 위치(함수명, 줄) | `currentLocation(snapshot, program)` | Requirement 10.1 |

이 표의 각 행은 "값을 어디서 한 번 계산하는가"를 하나로 고정해, Notebook·Editor·Console·Timeline이 서로 다른 값을 보여주는 사고를 막는다.

### Panel이 상태를 읽고 쓰는 방법

```tsx
// src/panels/notebook/notebook.tsx (예시)
import { useSyncExternalStore } from 'react';
import { store } from '../../state/store.ts';

export function Notebook() {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const session = state.session;
  // ... session.log[session.selected] 로부터 테이블 렌더링
}
```

스토어 인스턴스(`store`)는 `state/store.ts`가 모듈 스코프에서 한 번 만들어 export한다(오늘 `app.tsx`의 모듈 스코프 `const CTRL = createController()`와 같은 패턴). 테스트에서는 `createStore(initialState)`로 격리된 인스턴스를 만들어 쓴다.

### 에디터가 상태를 읽고 쓰는 방법

CodeMirror는 "문서의 소유자"를 하나로 둬야 한다(그렇지 않으면 되감기와 커서 위치가 서로 덮어쓴다). 원칙:

- **타이핑하는 동안**: CodeMirror의 `EditorState.doc`가 유일한 진실이다. `EditorView.updateListener`가 `docChanged`일 때만 `actions.editOpenFile(text)`를 호출해 스토어에 반영한다(오늘 `editor.tsx`가 이미 이렇게 한다).
- **스토어 → 자동 저장**: `editOpenFile`은 디바운스 없이 스토어의 `file.text`를 즉시 갱신하고, `state/files/persistence.ts`가 스토어를 구독해 "마지막 변경 후 500 ms 동안 더 이상 바뀌지 않았을 때" IndexedDB에 쓴다(`setTimeout` 재설정 패턴, 디바운스 로직은 persistence.ts 안의 순수하지 않은 작은 함수 하나로 한정). 이 디바운스는 문서 소유권과 무관하므로 에디터 쪽에는 영향이 없다.
- **스토어가 문서를 바꿔야 하는 경우**(파일 전환, Reset, Resume with edits가 새 로그를 만든 뒤에도 텍스트 자체는 이미 에디터가 갖고 있던 값이라 보통 재주입이 필요 없음, 외부에서 폴더 파일이 갱신된 경우는 범위 밖): `EditorView.dispatch({ changes: { from: 0, to: doc.length, insert: newText } })`로 문서를 교체한다. 이때 `updateListener`가 다시 `editOpenFile`을 부르면 **같은 텍스트로 같은 값을 쓰는 것**이라 무한 루프가 아니라 멱등 쓰기로 끝난다. 그래도 불필요한 디바운스 타이머 재시작을 막기 위해 `editOpenFile`은 `text === file.text`일 때 조기 반환한다(피드백 루프 차단).
- **파일별 `EditorState` 보존**: 파일 전환 시 전체 `EditorView`를 새로 만들지 않는다. `Map<fileId, EditorState>`를 Editor 컴포넌트가 (store 밖, 컴포넌트 로컬) `useRef`로 들고, 전환 시 `view.setState(savedState ?? EditorState.create({ doc: file.text, extensions }))`로 교체한다. 이렇게 하면 undo 히스토리(`@codemirror/commands`의 history)가 파일별로 살아남는다. 탭을 닫지 않는 한(이번 spec에는 탭 닫기가 없다) 이 Map은 계속 자란다 — 열린 파일 수가 작으므로(500개 제한, Requirement 3.9) 메모리 우려는 작다.
- **읽기 전용**: `EditorState.readOnly`와 `EditorView.editable`은 서로 다른 축이다(`readOnly`는 트랜잭션 자체를 막고, `editable`은 contenteditable만 끈다). `.h` 파일과 권한 없는 Read_Only_Folder 파일은 `Compartment`로 감싸 `readOnly.of(true)`와 `editable.of(false)`를 함께 적용한다(Requirement 4.26). 파일 전환 시 `view.dispatch({ effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(file.readOnly)) })`로 전환한다.

```ts
// src/panels/editor/read-only.ts
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

export const readOnlyCompartment = new Compartment();
export const editableCompartment = new Compartment();

export function readOnlyExtensions(readOnly: boolean) {
  return [
    readOnlyCompartment.of(EditorState.readOnly.of(readOnly)),
    editableCompartment.of(EditorView.editable.of(!readOnly)),
  ];
}
```

## 에디터 데코레이션

각 절은 CodeMirror 메커니즘과 파일을 명시한다. 모두 `src/panels/editor/decorations/`에 둔다(A3: `@codemirror/*`는 panels/editor/에서만).

### 다음 실행 줄 강조 (Requirement 4.20)
오늘 `editor.tsx`에 있는 `setHighlight`/`highlightField`(`StateEffect` + `StateField<DecorationSet>`, `Decoration.line`)를 그대로 옮긴다. 변경점은 입력 소스뿐이다: 오늘은 `highlightLine`/`highlightKind` prop, 새 구조에서는 스토어의 `currentLocation` 셀렉터 값을 Editor가 구독해 같은 `StateEffect`를 dispatch한다.

### 실행된 줄 vs 아직 실행 안 된 줄 (명암, Requirement 4.6/4.7)
`StateField<DecorationSet>`(`executed-lines.ts`) 하나를 더 둔다. `Decoration.line({ class: 'cm-not-executed' })`를 "실행되지 않은 줄"에 적용하고(기본이 "실행됨"인 밝은 상태이므로 반대쪽만 표시가 더 싸다), `Selected_Step`이 바뀔 때 `state/executed-lines.ts`의 `executedLines(session, selected)` 결과(줄 번호 `Set<number>`)를 `StateEffect`로 흘려 `StateField.update`에서 `Decoration.set`을 다시 만든다. 문서 변경에는 `tr.changes`로 `next.map(tr.changes)` 하여 줄 위치를 따라가게 한다.

### 줄 끝 변수 값 위젯 (Requirement 4.8/4.9)
`ViewPlugin`이 `EditorView.decorations`를 제공하며, 보이는 범위(`view.visibleRanges`)의 각 줄에서 "그 줄이 변수를 쓰는지"를 소스 AST(`Stmt`)로 판별해 `Decoration.widget({ widget: new ValueWidget(text), side: 1 })`를 줄 끝에 붙인다. 표시 문자열은 `session.log[selected].frames.at(-1).vars`에서 가져온다(오늘 없음, 신규). `ViewPlugin`을 쓰는 이유는 위젯이 스크롤에 따라 보이는 범위만 계산해야 해서 `StateField`보다 뷰 생명주기에 맞는 `ViewPlugin.fromClass`가 자연스럽기 때문이다. NULL/미초기화/해제됨 값(Interpreter_Pointers 의존, Requirement 4.9)은 `Snapshot`에 포인터 상태가 들어온 뒤 같은 위젯이 색 클래스만 바꾈 수 있도록 위젯 생성 함수에 `kind: 'int' | 'null' | 'uninit' | 'freed'`를 넘기는 자리만 지금 만들어 둔다(`interp/types.ts`가 해당 상태를 추가할 때까지는 항상 `'int'`).

### 브레이크포인트 거터 (Requirement 4.10/4.11)
`gutter({ class: 'cm-breakpoint-gutter', markers: ..., domEventHandlers: { click: ... } })`를 쓴다(`@codemirror/view`의 `gutter`/`GutterMarker`). 클릭 핸들러는 CodeMirror 상태를 바꾸지 않고 `actions.toggleBreakpoint(line)`만 호출한다 — 브레이크포인트 자체의 진실은 스토어(`WorkspaceState.breakpoints: Set<number>`)에 있다. 거터는 스토어를 구독해 받은 줄 집합으로 `GutterMarker` 배열을 다시 계산하는 `StateField`(`breakpoint-gutter.ts`)를 하나 더 둔다.

편집으로 줄이 밀릴 때(Requirement 4.11)는 CodeMirror가 아니라 **스토어**가 책임진다: `state/breakpoints.ts`의 `mapBreakpoints(breakpoints, changeSummary)`가 "삽입/삭제된 줄 수"를 받아 각 브레이크포인트 줄을 이동시키고, 해당 문장이 사라졌으면(삭제된 구간에 포함되면) 제거한다. `changeSummary`는 CodeMirror의 `ChangeSet`을 직접 쓰지 않고, 줄 단위로 단순화한 `{ fromLine, toLine, insertedLineCount }[]`로 변환해 넘긴다 — 이렇게 하면 `state/`가 `@codemirror/state`를 import하지 않아도 된다(A1 유지). 변환은 `panels/editor/editor.tsx`의 `updateListener`에서 `tr.changes.iterChanges`로 만들어 액션에 넘긴다.

### 런타임 에러 줄 표시 (Requirement 4.13, 기존 유지)
오늘의 `MARKS.error`(`Decoration.line({ class: 'cm-error-line' })`)를 그대로 쓴다. 한 줄 설명은 `Snapshot.error.message`를 가져와 거터 마커의 `title` 속성이나 줄 끝 위젯으로 보여준다(새로 추가, Requirement 4.13의 "one-line explanation").

### 파싱 에러 밑줄 + 메시지, 미지원 구문 경고 (Requirement 4.3/4.4/4.5/4.19)
`@codemirror/lint`는 **승인 필요**(위 Overview 참고). 승인 전 폴백은 손으로 만든 진단 `StateField`다:

```ts
// src/panels/editor/decorations/diagnostics-field.ts
// state/diagnostics.ts의 Diagnostic[] 을 받아 Decoration.mark로 밑줄을 긋는다.
// error → 빨강 밑줄 + 거터 마크, warning(미지원 구문) → 경고색 밑줄 + 거터 마크 (Requirement 4.19)
```

`state/diagnostics.ts`(`computeDiagnostics(text)`)가 하는 일 두 가지:
1. `parseProgram(text)`가 실패하면 그 `SourceError`를 `source: 'parse'` 진단으로 변환한다(Requirement 4.4).
2. 파싱 성공/실패와 무관하게 **사전 스캔**으로 미지원 키워드를 찾는다: 토큰 수준 정규식(`\bfor\b`, `#include`, `\bchar\b`, `\*`, `\+\+`, `--`, `scanf`, `printf`, `struct` 등)로 줄 단위 매치를 찾고, 매치된 위치가 `//` 주석이나 문자열 리터럴 안이면 제외한다(간단한 줄 단위 전처리로 충분 — 해석기가 문자열 리터럴 자체를 아직 지원하지 않으므로 복잡한 어휘 분석은 불필요). 이것이 파서의 에러 분류와 분리된 이유는, 파서가 처음 만나는 토큰에서만 멈추는 반면 사전 스캔은 파일 전체의 모든 미지원 구문을 한 번에 보여줄 수 있기 때문이다(Requirement 4.3은 "underline it"이라고만 하므로 파서가 도달하지 못한 뒷부분도 보여줘야 자연스럽다).

Editor는 텍스트가 바뀔 때마다(디바운스 없이, 계산이 가벼우므로 즉시) `computeDiagnostics`를 호출해 `StateEffect`로 흘린다. "500 ms 안에 갱신"(Requirement 4.5) 요구는 즉시 계산이면 자동으로 만족한다; 측정 결과 계산이 무거워지면(대형 파일) 이 지점에서 디바운스를 추가할 자리로 비워 둔다.

### 거터의 문제 줄 마크 (Requirement 4.19)
diagnostics-field와 breakpoint-gutter는 서로 다른 거터 열을 쓴다(CodeMirror는 거터를 여러 개 나란히 그릴 수 있다). 문제 마크는 `computeDiagnostics` 결과를 그대로 재사용하므로 별도 계산이 없다.

### 실행 시작 후 변경된 줄 표시 (Requirement 4.21)
`state/changed-lines.ts`의 `changedLines(runStartSource, currentText)`가 반환하는 `Set<number>`를 받아 `Decoration.line({ class: 'cm-changed-since-run' })`로 표시하는 작은 `StateField`를 둔다. 로직은 `session.ts`의 `firstChangedLine`과 같은 줄 비교를 하되, 첫 번째 지점만이 아니라 달라진 모든 줄을 모은다(한 번의 `diff`로 둘 다 구현 가능하지만, 변경 범위가 넓어질수록 "모든 변경 줄"이 사용자에게 더 유용하다).

### 미적용 편집 알림 (Requirement 4.22)
데코레이션이 아니라 스토어 더티 플래그(`file.text !== file.savedText` 대신, 이 요구사항은 "run의 source와 다름"이 기준이므로 `file.text !== runStartSource`)를 Editor 바깥의 토스트(App 레벨 UI, 오늘 `app.tsx`의 `dirty` 토스트와 동일한 자리)로 보여준다. Editor 자신은 이 값을 계산하지 않고 상위 Panel 조립(`app.tsx` 또는 `workspace-layout.tsx`)이 셀렉터 결과를 받아 렌더링한다.

### 캐럿/선택 보고 (Requirement 4.23, 4.24)
`EditorView.updateListener`가 `update.state.selection`이 바뀌면 `actions.setCursor(line, selection)`을 호출한다(`selection`은 변수명 위에 캐럿이 있을 때만 채움 — 변수명 판별은 토큰 수준 매칭으로 충분). Notebook의 호출 스택 클릭(4.24)은 반대 방향으로, `actions`가 아니라 Editor가 노출하는 명령형 헬퍼(`scrollToLine(view, line)`, `panels/editor/editor.tsx`가 export)를 Notebook이 직접 부르지 않고, 스토어에 `cursor` 요청을 쓰면 Editor가 그 변화를 구독해 스크롤한다(Panel ↔ Panel 직접 호출을 피해 A2 패턴을 일관되게 지킨다. game/과 panels/만이 아니라 panels/ 내부도 서로 직접 import하지 않는 편이 "상태는 한 곳" 원칙에 맞다. 단, A2 규칙 자체는 panels↔game만 명시하므로 이는 설계 관례이며 강제 규칙은 아니다).

## 실행 툴바와 단축키

모두 `session.ts`의 `Snapshot`/`Program` 레벨에서 동작하며, 해석기(`interp/`)는 바꾸지 않는다. 각 명령은 기존 `advance`(한 문장 실행)를 반복 호출해 중간 단계를 전부 Run_Log에 남긴다(오늘 `runToEnd`와 같은 패턴). 그래야 Timeline과 되감기가 중간 단계도 그대로 보여준다.

### 해석기의 호출 경계 (확인됨)

`src/session.test.ts`의 "advance, runToEnd and reset move through the example"가 이미 확인한다. step 0에서 `advance`를 한 번 하면 `log[1].frames.at(-1).fn === 'fill'`이다. 사용자 함수 호출문을 실행하는 그 한 단계가 피호출 프레임을 쌓고, 다음 스냅샷의 다음 문장은 피호출 함수의 첫 문장이다. 그래서 오늘의 `advance` 한 번은 **Step in**과 같다. 해석기를 바꿀 필요가 없다.

### 명령 정의

`depth(s)`는 `s.frames.length`다. 모든 명령은 시작 시점의 상태가 `running`이 아니면 세션을 바꾸지 않고 돌려준다.

| 명령 | 정의 | 멈추는 조건 |
|---|---|---|
| Step in | `advance` 한 번 | 항상 한 번 실행 후 멈춘다. 다음 문장이 호출이면 피호출 함수 안으로 들어가고, 호출이 아니면 Step과 같다 (요구사항 5.3, 5.4) |
| Step over ("Step") | `advance` 한 번. 깊이가 시작 깊이보다 커졌으면 시작 깊이로 돌아올 때까지 `advance` 반복 | 깊이 복귀, 상태가 `running`이 아님, 또는 다음에 실행할 줄이 브레이크포인트 (5.2) |
| Step out | 깊이가 시작 깊이보다 작아질 때까지 `advance` 반복 | 깊이 < 시작 깊이, 상태가 `running`이 아님(`main`에서 누르면 끝까지 실행, 5.6), 또는 다음 줄이 브레이크포인트 (5.5) |
| Continue | 다음 줄이 브레이크포인트가 될 때까지 `advance` 반복 | 다음 줄이 브레이크포인트, 상태가 `running`이 아님 (5.7) |
| Run to end | 끝날 때까지 `advance` 반복 | 상태가 `running`이 아님. 브레이크포인트를 무시한다 (5.8) |

**브레이크포인트 결정**: Step over와 Step out은 피호출 함수 안쪽에서도 브레이크포인트 줄이 다음 실행 줄이 되면 거기서 멈춘다. 일반적인 디버거와 같다. 이때 깊이는 시작 깊이보다 깊을 수 있다. 시작 위치가 브레이크포인트 줄이어도 첫 `advance`는 항상 실행하므로, 멈춘 자리에서 다시 눌러도 앞으로 나아간다. Continue도 같다.

```ts
// src/state/session-actions.ts (설계 수준 스케치)
function depth(s: Snapshot): number { return s.frames.length; }

function atBreakpoint(s: Session, program: Program, bps: ReadonlySet<number>): boolean {
  const next = peekNextLine(s.log[s.selected], program);
  return typeof next === 'number' && bps.has(next);
}

function stepIn(s: Session): Session { return CTRL.advance(s); }

function stepOver(s: Session, program: Program, bps: ReadonlySet<number>): Session {
  const startDepth = depth(s.log[s.selected]);
  let cur = CTRL.advance(s);
  while (isRunning(cur) && depth(cur.log[cur.selected]) > startDepth && !atBreakpoint(cur, program, bps)) {
    cur = CTRL.advance(cur);
  }
  return cur;
}

function stepOut(s: Session, program: Program, bps: ReadonlySet<number>): Session {
  const startDepth = depth(s.log[s.selected]);
  let cur = CTRL.advance(s);
  while (isRunning(cur) && depth(cur.log[cur.selected]) >= startDepth && !atBreakpoint(cur, program, bps)) {
    cur = CTRL.advance(cur);
  }
  return cur;
}

function continue_(s: Session, program: Program, bps: ReadonlySet<number>): Session {
  let cur = CTRL.advance(s);
  while (isRunning(cur) && !atBreakpoint(cur, program, bps)) cur = CTRL.advance(cur);
  return cur;
}
```

`Step in`이 `advance`와 같으므로 "다음 문장이 호출인지"를 따로 판별하는 코드는 필요 없다. 10,000단계 제한은 `advance`가 `error` 상태로 바꾸므로 위 반복은 반드시 끝난다.

### 디버거 단축키 (Requirement 5.9, 5.14, 5.15, 5.16) - O6 확인 대기

디버거 키와 모드 전환 키는 아직 정하지 않았다(요구사항 O6: F5/F10/F11 방식, 콘솔 명령 `c`/`n`/`s`/`finish`, 둘 다). 철회한 `Mod+\`, `Mod+'`, `Mod+;`, `Mod+Shift+;`, `Mod+Shift+\`는 쓰지 않는다. 키가 정해지기 전에는 버튼만 동작하고, 아래 구조만 정해 둔다.

- `src/panels/toolbar/shortcuts.ts`는 순수 매칭 함수 `matchShortcut(e)`와 `SHORTCUTS` 표(O6 결정 전에는 빈 배열)를 가진다. 표의 항목은 `{ code, mod, shift, action }`이고 `action`은 `'continue' | 'stepOver' | 'stepIn' | 'stepOut' | 'modeToggle'`이다. 글자·기호 키는 `KeyboardEvent.code`로 맞춰 한글 입력 모드에서도 동작한다(5.15).
- 안 1(F 키)을 고르면 `window`에 `capture: true`로 `keydown`을 붙이고 `preventDefault`를 부른다. 이 리스너는 에디터 단축키(아래 "에디터 단축키")와 다르게 에디터 포커스와 무관하게 동작한다(5.9).
- 안 2(콘솔 명령)를 고르면 콘솔 입력 칸이 `c`/`n`/`s`/`finish`를 같은 액션으로 연결한다.
- 선택한 키는 에디터 목록 A·B와 겹치지 않아야 하고 `Mod+Enter`와 `Mod+Shift+\`는 쓰지 않는다. `matchShortcut` 속성 테스트에서 `SHORTCUTS`와 `EDITOR_SHORTCUTS`(아래)의 조합이 겹치지 않는지도 확인한다.
- 버튼 비활성(5.10)과 "세션이 행동을 받지 않는 동안 무시"(5.16)는 같은 가드 함수(`canAct(action, snapshot)`)를 단축키 리스너와 Toolbar 버튼의 `disabled`가 공유한다.

## 에디터 단축키 (Requirement 4.28–4.33)

에디터 단축키는 전역 리스너가 아니라 **CodeMirror keymap 확장**으로 만든다. 에디터에 키보드 포커스가 있을 때만 동작하고(4.32), 포커스가 없으면 앱이 처리하지 않아 브라우저 기본 동작이 일어난다. 마우스 호버만으로는 켜지지 않는다.

- **목록 A**(4.28)는 `basicSetup`이 이미 켠 keymap이다(실행 취소, 주석, 찾기, 줄 이동, 줄 복사·삭제, 들여쓰기, 짝 괄호, 다중 커서, 접기, `Esc` 후 `Tab`). 다시 바인딩하지 않는다. 작업 2에서 각 키가 실제로 동작하는지 확인하고, 안 되는 것이 있으면 `codemirror`가 export하는 keymap만 켠다.
- **목록 B**(4.29)는 `src/panels/editor/editor-keymap.ts`에 `keymap.of([...])`를 `Prec.high`로 감싸 둔다. 이렇게 하면 `basicSetup` keymap과 키가 겹쳐도 B가 먼저 처리한다. 각 바인딩은 `run(view)`에서 스토어 액션만 호출하고 `true`를 돌려 기본 동작을 막는다.

  | 키 | 핸들러 | 호출 |
  |---|---|---|
  | `Mod-s` | `saveOpenFile` | `actions.saveOpenFile()`. 쓸 수 있는 폴더 파일이면 핸들로 디스크에 쓰고, 아니면 `savedText`만 갱신해 작업 공간 저장소에 저장한다. 핸들러가 `true`를 돌려 `preventDefault`가 되므로 브라우저 "페이지 저장"이 열리지 않는다(4.30). 에디터 포커스가 없으면 이 핸들러가 불리지 않는다 |
  | `Mod-Alt-b` | `toggleBreakpointAtCaret` | 캐럿 줄을 구해 거터 클릭과 같은 `actions.toggleBreakpoint(line)`을 부른다(4.31) |
  | `Mod-Alt-n` | `newFile` | `actions.createFile()` |
  | `Mod-Alt-w` | `closeFile` | `actions.closeOpenFile()` |
  | `Mod-Alt-o` | `openFolder` | `actions.openFolder()` |

  `Mod-Alt-n`, `Mod-Alt-w`는 브라우저가 `Mod+N`, `Mod+W`를 페이지에서 막을 수 없게 해 두었기 때문에 `Alt`를 더했다. 일부 유럽 Windows 배열은 `Ctrl+Alt`를 AltGr로 쓰므로 그 배열에서는 B의 `Mod+Alt` 키가 동작하지 않을 수 있다(한국어·영어 배열은 괜찮다). 도움말에 이 점을 적는다.
- `src/state/`는 `@codemirror/*`를 import하지 않으므로(A1) 위 액션은 `state/`에 있고, keymap은 `panels/editor/`에만 있다(A3). `closeOpenFile`은 열린 파일을 닫고 `openFileId`를 다른 파일이나 `null`로 바꾼다.
- 도움말과 문서가 같은 목록을 쓰도록 `src/state/shortcut-list.ts`에 `EDITOR_SHORTCUTS`(`{ group: 'A' | 'B', action, keys }[]`)를 둔다. 도움말이 이 목록을 읽고, 작업 2·3에서 에디터 확인 때 같은 목록을 쓴다(4.33, 9.7). 이 파일은 키 문자열만 가지며 CodeMirror를 import하지 않는다.

## 구현 순서

작업 목록(`tasks.md`)의 순서는 다음과 같다. 파일·폴더는 에디터와 함께 진행한다(2026-11-24 결정). 1 폴더 분리와 스토어 뼈대, 2 에디터 기본 편집과 목록 A 확인과 `Mod+S`, 3 파일·폴더(영속성, 예제, 탐색기, 폴더 열기, 파일 이름·읽기 전용, `Mod+Alt+N/W/O`), 4 에디터 문제 표시, 5 에디터 실행 표시(브레이크포인트와 `Mod+Alt+B` 포함), 6 실행 중 편집과 연결, 7 레이아웃(탐색기 포함), 8 툴바와 디버거 키(O6 대기), 9 콘솔, 10 수첩, 11 타임라인, 12 도움말, 13 게임 연결 지점, 14 체크포인트, 15 있으면 좋음.

## 파일

### 영속성 (`src/state/files/persistence.ts`)
`idb` 같은 래퍼 없이 원시 `indexedDB.open(...)`을 쓴다. 데이터베이스 하나(`boobug-workspace`), 오브젝트 스토어 두 개:

- `files`: key는 `WorkspaceFile.id`, value는 `{ name, origin, kind, text, savedText }`.
- `folderHandles`: key는 `FolderSource.id`, value는 `FileSystemDirectoryHandle`(구조화 복제 가능 — Chrome/Edge는 핸들을 IndexedDB에 저장하는 것을 지원한다).

```ts
export interface Persistence {
  loadAll(): Promise<{ files: WorkspaceFile[]; folders: FolderSource[] }>;
  saveFile(file: WorkspaceFile): Promise<void>;
  deleteFile(id: string): Promise<void>;
  saveFolderHandle(id: string, handle: FileSystemDirectoryHandle): Promise<void>;
}
```

쓰기 실패(저장소 쿼터 초과 등)는 `try/catch`로 잡아 `QuotaExceededError` 등을 `Result<void>`로 바꿔 돌려주고, 호출부(액션)가 `notice`를 "Could not save. Download the file to keep your work."로 설정한다(Requirement 2.7).

디바운스는 persistence 모듈이 스토어를 구독해서 수행한다(에디터가 아니라 — 에디터는 이미 스토어에 즉시 쓰기 때문에, 디바운스를 한 곳에 두면 다른 쓰기 경로(파일 생성 등)에도 일관되게 적용된다):

```ts
// 의사코드
let timer: ReturnType<typeof setTimeout> | null = null;
let lastText: string | null = null;
store.subscribe(() => {
  const file = currentOpenFile(store.getState());
  if (file === null || file.text === lastText) return;
  lastText = file.text;
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => persistence.saveFile(file), 500);
});
```

### 예제 레지스트리 (`src/state/files/examples.ts`)
Vite의 `?raw` import로 빌드 시점에 문자열을 인라인한다(새 라이브러리 없음, Vite 내장 기능):

```ts
import clean from '../../../examples/interp/clean.c?raw';
import leak from '../../../examples/interp/leak.c?raw';
import lanternSample from '../../../examples/interp/lantern-sample.c?raw';

export const EXAMPLES: readonly { name: string; text: string }[] = [
  { name: 'clean.c', text: clean },
  { name: 'leak.c', text: leak },
  { name: 'lantern-sample.c', text: lanternSample },
];
```

오늘의 `EXAMPLE_SOURCE`(`src/example-program.ts`)는 `lantern-sample.c`와 같은 내용으로 통합하거나(중복 제거), 다르면 둘 다 유지하고 기본 열림 파일만 지정한다 — 작업 단계에서 두 내용을 diff해 확정한다. NULL 예제(Requirement 2.2)는 `Interpreter_Pointers`가 NULL을 지원하기 전까지 목록에 추가하지 않는다(요구사항 자체가 WHERE로 조건부).

### 새 파일 템플릿 (`src/state/files/new-file-template.ts`)
```ts
export const NEW_FILE_TEMPLATE = 'int main() {\n  return 0;\n}\n';
```

### File System Access API (`src/state/files/fs-access.ts`)
TS 7의 `lib.dom.d.ts`가 `showDirectoryPicker`/`FileSystemDirectoryHandle` 타입을 아직 포함하지 않을 수 있으므로, 최소 타입을 이 파일에 로컬로 선언한다(별도 `@types` 패키지 설치 없음 — 새 라이브러리 승인 불필요, 단순 타입 선언):

```ts
// 이 파일이 쓰는 만큼만 선언한다. 전체 스펙을 따라가지 않는다.
interface FileSystemPermissionDescriptor { mode?: 'read' | 'readwrite'; }
interface FileSystemHandle {
  readonly kind: 'file' | 'directory';
  readonly name: string;
  queryPermission(desc?: FileSystemPermissionDescriptor): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission(desc?: FileSystemPermissionDescriptor): Promise<'granted' | 'denied' | 'prompt'>;
}
interface FileSystemFileHandle extends FileSystemHandle {
  readonly kind: 'file';
  getFile(): Promise<File>;
  createWritable(): Promise<FileSystemWritableFileStream>;
}
interface FileSystemDirectoryHandle extends FileSystemHandle {
  readonly kind: 'directory';
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
}
interface FileSystemWritableFileStream {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
declare global {
  interface Window {
    showDirectoryPicker?(options?: { mode?: 'read' | 'readwrite' }): Promise<FileSystemDirectoryHandle>;
  }
}
```

`openFolder()`는 `window.showDirectoryPicker`가 있으면 그것을 호출해 `requestPermission({ mode: 'readwrite' })`로 Writable_Folder를 만들고(3.4), 없으면 `state/files/webkitdirectory.ts`가 감춰진 `<input type="file" webkitdirectory>`를 만들어 클릭을 트리거하고 `change` 이벤트의 `FileList`를 읽어 Read_Only_Folder로 만든다(3.5). 두 경로 모두 `.c`/`.h`만 남기고(3.7), 500개/5 MB에서 자른다(3.9, 아래 "경로 포함 검사" 옆에 함께 두는 순수 함수 `limitEntries(entries, { maxFiles: 500, maxBytes: 5_000_000 })`).

재방문 시(3.19) `handle.queryPermission({ mode: 'readwrite' })`로 재질의하고, `'granted'`가 아니면 Explorer가 "Grant access" 액션만 보여주고 파일을 읽지 않는다. 핸들을 저장할 수 없는 폴백 업로드(3.20)는 `FolderSource.handleStored = false`로 표시해 Explorer가 "Open the folder again to restore it."을 보여준다.

### 경로 포함 검사 (`src/state/path-containment.ts`, Requirement 3.21)
```ts
// root 디렉터리 핸들 아래에서만 경로를 허용한다. '..'나 절대 경로, 심볼릭 우회를 모두 거부한다.
export function isPathContained(root: string, candidate: string): boolean;
```
File System Access API 자체는 핸들 기반이라(경로 탈출이 API 설계상 거의 불가능 — `entries()`는 그 디렉터리 내부만 순회한다) 실제 위험은 "표시용 상대 경로 문자열을 합성해서 다시 파일 시스템 호출에 쓰는" 코드를 짤 때 생긴다. 이 함수는 그런 합성 경로(예: 사용자가 만든 파일 이름에 `../`가 들어간 경우)를 걸러내는 순수 문자열/세그먼트 검사로 구현하고, `renameFile`/`createFile`이 호출한다.

### 다운로드 (Requirement 3.11)
```ts
// 브라우저 네이티브 API만 사용: Blob + URL.createObjectURL + <a download> 클릭
export function downloadText(filename: string, text: string): void;
```

## 레이아웃

오늘 `styles.css`는 `.dock { width: 480px; flex-shrink: 0; }`로 코드 패널을 고정 폭으로 두어, 600~1280px 좁은 창에서 Map_Area가 음수 폭이 되는 결함이 있다(Requirement 1.8이 그 리그레션을 못으로 박아 둔 것). 고정폭을 CSS Grid 기반 유연한 레이아웃으로 바꾼다.

```css
/* 개념 스케치. 실제 클래스 이름과 세부값은 작업 단계에서 정한다. */
.workbench {
  display: grid;
  grid-template-columns: minmax(240px, 1fr) 6px minmax(240px, 1fr);
  /* 각 트랙이 최소 240px를 보장하므로 Narrow_Window(600px)에서도 두 트랙 + 6px 분할선 <= 600px */
}
```

탐색기도 같은 그리드의 한 트랙이며 Narrow_Window에서 에디터와 맵을 가리지 않도록 기본은 접힌 상태이거나 최소 폭(120 px)을 지킨다. 핵심 규칙: **고정 px 폭을 패널에 직접 주지 않는다.** 대신 각 트랙에 `minmax(120px, ...)`(Requirement 1.3의 최소 120px와 1.5의 Narrow_Window 비겹침을 동시에 만족)를 쓰고, 트랙 사이의 분할선(`.splitter`)은 `layout-model.ts`가 계산한 `fr` 비율 또는 px 값을 인라인 스타일로 그리드 템플릿에 주입한다(드래그 중에는 `onPointerMove`가 `layout-model.ts`의 순수 함수로 다음 크기를 계산해 `setState`).

```ts
// src/panels/layout/layout-model.ts
export interface LayoutInput {
  windowWidth: number;
  mapRatio: number;      // 0..1, Map_Area가 차지하는 비율 (progress 모드 기본 0.6+)
  mode: 'progress' | 'explore';
}

// 항상 Editor와 Map_Area 모두 폭 > 0, 겹치지 않음, 각 120px 이상을 만족하는 폭 두 개를 반환한다.
// Narrow_Window(600~1280px)에서는 "60%/40% 비율"보다 "최소 120px 보장"이 우선한다.
export function computePanelWidths(input: LayoutInput): { mapWidth: number; dockWidth: number };

// 이전 레이아웃(previousDockWidth 등)이 criterion 5를 어기면 기본값으로 교체한다 (Requirement 1.9).
export function sanitizeLayout(previous: { dockWidth: number } | null, windowWidth: number): { dockWidth: number };
```

진행/탐색 모드(1.4)는 `mapRatio`를 0.6(progress, Map_Area >= 60%)과 0.4 이하(explore, Editor >= 60%)로 바꾸는 프리셋이다. 창 폭 변경(1.6)은 `window.addEventListener('resize', ...)`가 아니라 `ResizeObserver`(컨테이너 크기 변화에 더 정확하게 반응, 이미 브라우저 표준 — 새 라이브러리 아님)로 감지해 `computePanelWidths`를 다시 호출한다.

Phaser 캔버스는 이미 `Scale.FIT` + `Scale.CENTER_BOTH`를 쓰고 있다(`src/game/map-view.tsx`, 오늘의 `map-view.tsx` 33~40행대). 이 설정은 유지하고, 컨테이너(Map_Area) 자신의 폭이 그리드로부터 올바르게 받아지면 `Scale.FIT`이 나머지를 처리한다 — 1.8의 리그레션은 레이아웃 그리드 수정만으로 해결되고 Phaser 쪽 코드 변경은 필요 없다.

레이아웃 상태(Panel open/close, 각 트랙 크기, 모드)는 **스토어가 아니라 React 상태**로 둔다(`workspace-layout.tsx`의 `useState`/`useReducer`). 이유: 레이아웃은 인터프리터 실행이나 파일 내용과 무관한 순수 화면 배치이고, 게임(Map_Area 내부 그리기)이 알 필요도 없는 값이다(A2 경계와 무관). 다만 "있으면 좋은 기능"(Requirement 12.11, 레이아웃 저장)은 이번 spec의 MUST 범위 밖이므로 지금은 `localStorage` 연동을 만들지 않는다.

## 게임 연결 지점 (`src/state/game-api.ts`)

이번 spec은 Map_Area 안쪽 그리기를 바꾸지 않지만(Requirement 13.1), Requirement 10이 요구하는 읽기 전용 API는 지금 만든다. `game-api.ts`는 `store.ts` 위에 얇게 얹히는 조회/구독 함수만 노출하고, `src/game/`이 이 파일만 import한다(A2: game은 panels를 import하지 않는다).

```ts
export interface ExecutionLocation { fn: string; line: number | null; }
export type RunEventKind = 'call' | 'return' | 'malloc' | 'free' | 'error' | 'exit';
export interface RunEvent { kind: RunEventKind; step: number; }

export function getExecutionLocation(): ExecutionLocation;
export function getSelection(): SelectionTarget | null;
export function getBreakpoints(): ReadonlySet<number>;
export function getOutput(): readonly string[];

// selector가 반환하는 값이 바뀔 때만 listener를 부른다 (참조 동등성 비교).
export function subscribe<T>(selector: (state: WorkspaceState) => T, listener: (value: T) => void): () => void;

export function onBreakpointsChanged(listener: (line: number, kind: 'added' | 'removed') => void): () => void;
export function onRunEvent(listener: (event: RunEvent) => void): () => void; // 구독 해제 후 호출되지 않음
```

`onRunEvent`는 `state/timeline-events.ts`의 `buildEvents`/`describeStep`과 같은 파생 로직을 쓴다 — Timeline 패널이 보여주는 이벤트와 게임이 받는 이벤트가 어긋나지 않도록 **하나의 함수를 공유**한다(Requirement 10.6의 결정성과도 직결). `buildEvents`는 전체 로그를 매번 다시 훑는 대신, `game-api`의 구독 구현이 "새 로그 길이 - 이전 로그 길이"만큼만 `describeStep`을 호출해 증분 이벤트만 리스너에 전달한다(비용을 줄이기 위한 구현 디테일이며 관찰 가능한 이벤트 내용은 `buildEvents` 전체 재계산과 같아야 한다 — 아래 correctness property로 고정한다).

`game-api.ts`는 `react`/`phaser`/`@codemirror/*`/DOM 타입을 import하지 않는다(A1 — `state/` 전체에 적용되는 규칙이므로 `game-api.ts`도 예외가 아니다).

## 콘솔

`src/panels/console/console.tsx`는 스토어의 `output`(printf 출력, 지금은 항상 빈 배열 — Interpreter_Pointers 전까지 Requirement 6.1/6.5/6.6/6.10은 조건부로 숨겨진다)과 `session.log[selected]`의 `status`/`returnValue`/`error`/leak 목록만 포맷해서 보여주는 얇은 뷰다. 포맷 함수(`formatExit(snapshot)`, `formatError(error)`, `formatLeakWarning(blocks)`)는 `src/panels/console/format.ts`에 순수 함수로 분리해 단위 테스트를 붙인다(6.3, 6.4, 6.8). 에러 줄 클릭(6.7)은 `actions.setCursor`를 호출해 Editor가 스크롤하게 한다(위 "캐럿/선택 보고"와 같은 패턴). `status === 'running'`일 때는 종료 섹션을 렌더링하지 않는다(6.9).

## 수첩 (Notebook)

`src/panels/notebook/notebook.tsx`는 세 영역을 가진 탭 또는 세로 분할이다: Variables(현재 프레임의 `vars`), Stack(안쪽부터 `frames`를 역순으로), Heap(`heap` 배열, 블록별 id/size/allocLine/상태). `leak` 라벨(7.8/7.9)은 포인터 정보가 없는 오늘 범위에서는 "종료되었고 아직 `freed`가 아닌 블록"만으로 판정한다(7.9 조건과 동일), 포인터 지원 이후에는 "어떤 변수도 가리키지 않는 살아있는 블록"으로 조건이 넓어진다(7.8) — 두 조건 모두 같은 `isLeak(block, snapshot, pointerInfo?)` 함수 하나로 표현해 Interpreter_Pointers가 들어올 때 분기만 추가한다. 스택 항목 클릭(7.5)과 힙 행 클릭(7.10)은 `actions.setCursor`/`SelectionTarget`을 거친다.

## 타임라인

`src/panels/timeline/timeline.tsx`는 오늘의 `timeline.tsx`를 그대로 옮기고, 데이터 소스만 `state/timeline-events.ts`의 `buildEvents`(이동만 됨, 로직 불변)로 바꾼다. 점 색상은 `EventKind`별 고정 매핑(기존 `call`/`alloc`/`free`/`error`를 유지, `start`/`line`/`return`/`exit`은 요구사항이 명시한 4종 — `call`, `malloc`, `free`, `error` — 만 점으로 그린다, Requirement 8.2). 겹치는 점(8.6)은 같은 x 좌표 버킷에 쌓인 점들을 세로로 오프셋해 그리는 기존 혹은 신규 레이아웃 함수 하나로 처리한다.

## 도움말

`src/panels/help/help.tsx`는 `state/files/supported-features.ts`(신설, 작은 상수 목록)를 읽어 지원 범위(9.2), 제한(9.3), 미지원 목록(9.4), 단축키 표(9.7, `SHORTCUTS`를 그대로 재사용)를 렌더링하는 정적 화면이다. 이 상수 목록은 **Editor의 미지원-구문 경고가 쓰는 키워드 목록과 같은 소스**다(Requirement 9.5) — `state/diagnostics.ts`의 사전 스캔 패턴 목록과 `supported-features.ts`의 "미지원" 목록을 하나의 배열(`UNSUPPORTED_FEATURES: { keyword: string; label: string }[]`)로 합쳐 양쪽이 그 배열을 import한다. `F1`/닫기 시 포커스 복귀(9.1, 9.6)는 열기 전 `document.activeElement`를 저장해두는 일반적인 모달 포커스 트랩 패턴이다.

## Data Models

이번 spec이 새로 선언하는 타입은 모두 `src/state/types.ts`에 둔다(A4). `interp/types.ts`의 기존 타입(`Program`, `Snapshot`, `Frame`, `HeapBlock`, `SourceError`, `Result`)은 바꾸지 않고 그대로 가져다 쓴다.

```ts
// src/state/types.ts
export interface WorkspaceFile { /* 위 "공통 상태" 절 참고 */ }
export interface FolderSource { /* 위 "공통 상태" 절 참고 */ }
export interface Diagnostic { /* 위 "공통 상태" 절 참고 */ }
export interface WorkspaceState { /* 위 "공통 상태" 절 참고 */ }
export type SelectionTarget = /* 위 "공통 상태" 절 참고 */;

export interface LineChange {
  fromLine: number;
  toLine: number;          // 교체 전 범위, exclusive
  insertedLineCount: number;
}

export interface ResumeReport { /* session.ts의 기존 ResumeReport를 재사용, state/session.ts로 이동만 */ }
```

의존 관계는 `interp/types.ts` ← `state/*.ts` ← `panels/*.tsx`, `game/*.ts` 방향으로만 흐른다. `panels/`와 `game/`은 서로를 import하지 않고 각자 `state/`에서 타입과 함수를 가져온다(A1, A2, A4 동시 충족).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

아래 성질은 prework 분석(요구사항별 분류)을 거친 뒤, 서로 함의하거나 같은 불변식을 다른 말로 표현하는 항목을 통합한 결과다. 통합 근거는 각 성질 뒤에 적는다.

### Property 1: 더티 플래그는 텍스트 동등성과 정확히 일치한다
*For any* WorkspaceFile과 *for any* 그 파일에 적용한 임의의 편집 시퀀스에 대해, 편집 후 `file.text`가 `file.savedText`(탐색기 점, Requirement 3.16)와 다를 때, 그리고 오직 그때만, 더티 표시가 보이고, `file.text`가 현재 실행 중인 세션의 시작 소스(`runStartSource`, Requirement 4.22)와 다를 때, 그리고 오직 그때만, "Editor has unapplied edits" 알림이 보인다.
**Validates: Requirements 3.16, 4.22, 4.25**

(3.16과 4.25는 "더티 표시가 텍스트 비교와 일치한다"는 같은 성질의 두 가지 표현이므로 하나로 합쳤다. 4.22는 기준값이 다르므로 같은 성질 형태를 기준값만 바꿔 같은 Property 안에 두 절로 담았다.)

### Property 2: 파일 전환은 다른 파일의 편집을 보존한다
*For any* 두 개 이상의 WorkspaceFile과 *for any* 그 중 하나에 적용한 편집에 대해, 다른 파일로 전환했다가 원래 파일로 돌아오면 그 편집 내용이 그대로 남아 있다.
**Validates: Requirements 3.17**

### Property 3: 저장소 라운드트립
*For any* WorkspaceFile 집합(이름, origin, 텍스트가 임의로 생성됨)에 대해, 그 집합을 저장소에 쓰고 다시 읽으면 같은 파일 이름과 텍스트 집합을 복원한다.
**Validates: Requirements 2.6, 3.18, 11.10**

(2.6 "재로딩 시 복구", 3.18 "작업공간 전체 복구", 11.10 "저장소 라운드트립 성질 요구"는 모두 동일한 저장-복원 불변식이므로 하나로 합쳤다.)

### Property 4: 예제 원본은 편집으로 바뀌지 않는다
*For any* 예제 파일과 *for any* 그 예제에 적용한 임의의 편집에 대해, 편집은 별도의 사용자 복사본으로 저장되고, `EXAMPLES` 레지스트리에 있는 원본 텍스트는 변하지 않는다.
**Validates: Requirements 2.8**

### Property 5: 탐색기는 `.c`/`.h`만 나열한다
*For any* 임의의 파일 이름과 확장자 집합(Folder_Source 또는 webkitdirectory 결과를 흉내)에 대해, Explorer에 나열되는 파일은 모두 `.c` 또는 `.h` 확장자를 가지며, 다른 확장자는 하나도 나타나지 않는다.
**Validates: Requirements 3.7**

### Property 6: 폴더 크기 제한은 항상 지켜진다
*For any* 임의의 개수와 바이트 크기를 가진 파일 집합에 대해, `limitEntries`가 반환하는 목록은 파일 수가 500개를 넘지 않고 누적 바이트가 5 MB를 넘지 않으며, 잘렸을 때는 항상 알림이 함께 반환된다.
**Validates: Requirements 3.9**

### Property 7: 실행 소스는 열린 파일의 텍스트와 항상 같다
*For any* 임의의 WorkspaceFile 집합과 그 중 하나를 연 상태에 대해, 실행에 쓰이는 프로그램 소스는 그 열린 파일의 현재 텍스트를 파싱한 것과 같다(다른 파일의 텍스트가 섞이지 않는다).
**Validates: Requirements 3.14**

### Property 8: 경로 포함 검사
*For any* 루트 디렉터리 이름과 *for any* 상대 경로 문자열(정상 경로와 `../`를 포함한 탈출 시도 경로를 모두 생성)에 대해, `isPathContained`는 그 경로가 실제로 루트 밖으로 벗어날 때, 그리고 오직 그때만, false를 반환한다.
**Validates: Requirements 3.21, 11.8**

### Property 9: 사전 스캔 진단은 실제 소스의 미지원 키워드와 정확히 대응한다
*For any* 임의로 생성한 C 유사 소스 텍스트(지원 구문과 미지원 키워드를 섞어 생성)에 대해, `computeDiagnostics`가 `source: 'unsupported'`로 보고하는 줄 집합은 그 소스에서 실제로 미지원 키워드가 나타나는 줄 집합(주석과 무관한 위치)과 같다.
**Validates: Requirements 4.3, 4.19**

### Property 10: 진단은 항상 현재 텍스트로부터 다시 계산된 값과 같다
*For any* 소스 텍스트 시퀀스(연속 편집을 흉내)에 대해, 각 시점의 진단 목록은 그 시점 텍스트에 대해 `computeDiagnostics`를 독립적으로 호출한 결과와 항상 같다(캐시가 오래된 값을 남기지 않는다).
**Validates: Requirements 4.4, 4.5**

### Property 11: 실행된 줄 집합은 Selected_Step에 대해 단조적이고 정확하다
*For any* Run_Log와 *for any* 그 안의 Selected_Step에 대해, `executedLines(session, selected)`가 반환하는 줄 집합은 0부터 Selected_Step까지의 각 스냅샷이 실제로 실행을 담당했던 줄들의 합집합과 같고, Selected_Step이 커질수록 이 집합은 줄어들지 않는다(부분집합 관계가 유지된다).
**Validates: Requirements 4.6, 4.7**

### Property 12: 줄 끝 변수 값 위젯은 현재 프레임 값과 항상 일치한다
*For any* Run_Log의 임의의 단계에 대해, 그 단계에서 변수를 쓰는 줄에 표시되는 값은 그 단계 Snapshot의 현재 프레임(`frames.at(-1)`)이 가진 `int` 변수 값과 정확히 같다.
**Validates: Requirements 4.8**

### Property 13: 브레이크포인트는 편집을 따라 이동하거나 사라진다
*For any* 브레이크포인트 줄 집합과 *for any* 임의의 줄 삽입/삭제 편집 시퀀스에 대해, 편집 후 각 브레이크포인트는 자신이 걸려 있던 문장과 함께 이동하고, 그 문장이 삭제 범위에 포함되면 제거되며, 그 외의 경우 줄 번호는 삽입/삭제된 줄 수만큼만 정확히 이동한다.
**Validates: Requirements 4.11, 11.8**

### Property 14: 읽기 전용 파일은 편집을 받아들이지 않는다
*For any* 읽기 전용으로 표시된 WorkspaceFile과 *for any* 그 위에 시도한 임의의 편집 트랜잭션에 대해, 적용 후 파일 텍스트는 바뀌지 않는다.
**Validates: Requirements 4.26**

### Property 15: Step in은 advance 한 번이고, Step over는 시작 깊이로 돌아온다
*For any* 임의의 실행 중 Snapshot에 대해, Step in의 결과는 `advance` 한 번의 결과와 정확히 같고, 다음 문장이 사용자 함수 호출이면 결과의 가장 안쪽 프레임은 피호출 함수다. 브레이크포인트가 없을 때 Step over의 결과는 상태가 `running`이 아니거나 깊이가 시작 깊이 이하이며, 다음 문장이 호출이 아니면 Step in의 결과와 같다.
**Validates: Requirements 5.2, 5.3, 5.4**

### Property 16: Step out은 더 얕은 깊이, 종료, 또는 브레이크포인트에서 멈춘다
*For any* 임의의 실행 중 Snapshot(호출 깊이 d)에 대해, Step out 적용 후 결과는 깊이가 d보다 작거나, 상태가 `running`이 아니거나(`main`에서 누르면 종료), 다음 줄이 브레이크포인트다. Step over도 피호출 함수 안쪽 포함, 다음 줄이 브레이크포인트면 멈춘다.
**Validates: Requirements 5.2, 5.5, 5.6**

### Property 17: Continue는 Run to end와 같은 종착점에 도달한다(브레이크포인트 유무와 무관)
*For any* 소스 텍스트와 *for any* 브레이크포인트 줄 집합에 대해, step 0부터 Continue를 브레이크포인트에 멈출 때마다 반복해 끝까지 진행한 최종 Snapshot은 Run to end를 한 번 호출한 최종 Snapshot과 같고, 그 경로에서 멈춘 지점은 모두 프로그램 순서상 브레이크포인트가 걸린 줄이다.
**Validates: Requirements 5.7, 11.9**

(5.7의 "Continue는 브레이크포인트 직전에 멈춘다"와 11.9의 "반복된 Continue는 Run to end와 동등한 최종 상태"는 같은 메커니즘의 두 측면이므로 하나의 메타모픽 성질로 합쳤다.)

### Property 18: 되감은 뒤 진행하면 이후 기록이 버려진다
*For any* Run_Log와 *for any* 끝보다 앞선 Selected_Step에 대해, 그 지점에서 아무 step 액션(Step over/in/out, Continue, Run to end)을 호출하면 결과 로그는 Selected_Step까지의 접두사 뒤에 새 단계만 이어 붙고, 되감기 전 로그의 그 뒤 항목은 하나도 남지 않는다.
**Validates: Requirements 5.11**

### Property 19: 구독자는 변경마다 호출되고 해제 후에는 호출되지 않는다
*For any* 임의의 액션 호출 시퀀스에 대해, 구독 중인 리스너는 상태가 실제로 바뀐 횟수만큼 호출되고, 시퀀스 중간에 구독을 해제하면 해제 이후의 어떤 액션도 그 리스너를 다시 호출하지 않는다.
**Validates: Requirements 10.2, 10.9**

### Property 20: 게임 API가 보고하는 실행 위치와 선택 상태는 항상 최신 스토어 값과 같다
*For any* 임의의 액션 시퀀스 뒤에, `getExecutionLocation()`과 `getSelection()`이 반환하는 값은 그 시점 스토어 상태로부터 직접 계산한 값과 같다.
**Validates: Requirements 10.1, 10.3**

### Property 21: 브레이크포인트 변경 알림은 실제 변경 내용과 정확히 대응한다
*For any* 임의의 브레이크포인트 추가/삭제 호출 시퀀스에 대해, `onBreakpointsChanged` 리스너가 받는 `(line, kind)` 이벤트 시퀀스는 호출 시퀀스가 실제로 만든 추가/삭제 변경과 순서까지 정확히 같다.
**Validates: Requirements 10.4**

### Property 22: Run_Event는 Timeline과 게임 API에서 하나의 로직으로부터 똑같이 파생된다
*For any* Run_Log에 대해, `game-api.ts`의 `onRunEvent`가 전달하는 이벤트 시퀀스는 `buildEvents(log, program)`을 그 로그 전체에 대해 호출한 결과 중 `call`/`return`/`malloc`/`free`/`error`/`exit` 종류만 추려낸 것과 같고, 같은 소스와 같은 step 요청에 대해 매번 같은 시퀀스를 만든다.
**Validates: Requirements 8.2, 8.5, 10.5, 10.6**

(이 성질은 팀 규칙 Q3 — "같은 기록이면 같은 리플레이가 나와야 한다" — 의 테스트 요구도 함께 충족한다.)

(8.2/8.5의 "이벤트 점은 Run_Log로부터 계산된다"와 10.5/10.6의 "Run_Event 알림은 결정적이다"는 같은 파생 함수에 대한 성질이므로 하나로 합쳤다.)

### Property 23: 도움말의 미지원 목록과 에디터 경고는 같은 데이터에서 나온다
*For any* `UNSUPPORTED_FEATURES` 목록의 변경에 대해, Help_Screen이 보여주는 미지원 항목 집합과 `computeDiagnostics`가 참조하는 미지원 키워드 집합은 항상 같다.
**Validates: Requirements 9.5**

### Property 24: 레이아웃 계산은 항상 최소 폭과 비겹침을 지킨다
*For any* 임의의 창 폭(Narrow_Window 범위를 포함해 넓게 생성)과 *for any* 임의의 이전 레이아웃 값에 대해, `sanitizeLayout`과 `computePanelWidths`가 반환하는 Editor와 Map_Area의 폭은 각각 120 px 이상이고, 두 영역의 경계 박스는 겹치지 않으며, 둘의 합이 뷰포트 폭을 넘지 않는다.
**Validates: Requirements 1.3, 1.5, 1.6, 1.9**

(1.3의 "최소 120px", 1.5/1.6의 "Narrow_Window에서 비겹침과 반응형 재계산", 1.9의 "위반하는 이전 값은 기본값으로 교체"는 모두 같은 레이아웃 계산 함수가 지켜야 할 하나의 불변식이므로 합쳤다.)

### 통합 내역 요약 (Property Reflection)

처음 식별한 사례 중 다음을 통합했다: (3.16, 4.25) → Property 1; (2.6, 3.18, 11.10) → Property 3; (4.3, 4.19) → Property 9 (4.19는 Property 9가 만든 `source: 'unsupported'` 집합을 거터에 그대로 반사하므로 별도 성질이 필요 없다); (5.7, 11.9) → Property 17; (4.11, 11.8의 브레이크포인트 부분) → Property 13; (3.21, 11.8의 경로 부분) → Property 8; (8.2, 8.5, 10.5, 10.6, Q3) → Property 22; (1.3, 1.5, 1.6, 1.9) → Property 24. 나머지는 서로 독립적인 입출력 관계를 검증하므로 그대로 두었다.

## Error Handling

| 경우 | 처리 |
|---|---|
| 파싱 실패(새 소스 또는 편집 중) | `Result<Program>`의 `error: SourceError`를 그대로 `WorkspaceState.sourceErrorAtOpen`에 두고, 세션은 만들지 않는다(기존 `app.tsx`의 `onReset`/`onResume` 패턴 유지). 진단 필드는 같은 에러를 밑줄로도 보여준다 |
| 런타임 에러(`Snapshot.status === 'error'`) | 해석기가 이미 만든 `SourceError`를 Console과 Editor 에러 마크가 그대로 읽는다. 변경 없음 |
| IndexedDB 쓰기 실패 | `persistence.saveFile`이 `Result<void>`를 돌려주고, 실패 시 액션이 `notice`를 "Could not save. Download the file to keep your work."로 설정한다. 메모리상 텍스트는 그대로 유지한다(Requirement 2.7) |
| 폴더 권한 거절/만료 | `openFolder`가 실패하면 `FolderSource`를 만들지 않고 알림만 띄운다. 재방문 시 `queryPermission`이 `'granted'`가 아니면 파일을 읽지 않고 "Grant access" 액션만 보여준다(3.19) |
| 500개/5 MB 초과 | 에러가 아니라 `limitEntries`가 잘라낸 결과 + 알림 문구를 같은 값으로 반환한다(예외를 던지지 않는다) |
| 경로 탈출 시도 | `isPathContained`가 false면 해당 작업(생성/이름변경)을 막고 콜러가 에러 알림을 띄운다. 예외를 던지지 않고 boolean으로 거른다 |
| 10,000 스텝 한도 | 해석기가 이미 `SourceError`로 보고한다(변경 없음). Console이 그 메시지를 그대로 보여준다(5.12) |
| `showDirectoryPicker` 자체가 없는 브라우저 | 기능 감지(`typeof window.showDirectoryPicker === 'function'`)로 분기하고 예외를 기다리지 않는다 |
| `step`/`advance`를 종료/에러 상태에 호출 | `session-actions.ts`의 각 함수가 `status !== 'running'`이면 조기 반환해 세션을 바꾸지 않는다(오늘 `session.ts`의 `advance`와 같은 가드 패턴) |

## Testing Strategy

**단위 테스트**: 구체적 예시, 경계 조건, 통합 지점을 다룬다. 포맷 함수(Console/Help), UI 상호작용(단축키 우선순위, 괄호 자동완성, undo/redo — CodeMirror 내장 동작 확인), 브라우저 API 분기(`showDirectoryPicker` 유무에 따른 폴더 열기)가 여기 속한다. Node에서 돌 수 없는 DOM/CodeMirror/Phaser 상호작용은 수동 확인으로 대체한다 — 아래 "브라우저 자동화" 참고.

**속성 테스트**: 위 Correctness Properties 24개를 fast-check(4.11.0, 이미 의존성에 있음)로 구현한다. 각 테스트는 최소 100회 반복하고, 설계 문서의 속성을 참조하는 주석을 단다. 태그 형식: `// Feature: workspace-tools, Property N: <속성 문장>`.

속성 테스트가 쓸 생성기:
- `workspaceFileArb`: 임의의 이름/origin/텍스트를 가진 `WorkspaceFile`
- `sourceArb`/`editPairArb`(기존 `test-support/mutate-source.ts`를 재사용, 이동 없이 `src/state/`와 `src/game/` 양쪽 테스트가 상대 경로로 import)
- `lineEditArb`: 삽입/삭제 줄 수를 가진 `LineChange` 시퀀스 (브레이크포인트 매핑, Property 13)
- `pathArb`: 정상 상대 경로와 `../` 탈출 경로를 섞어 생성 (Property 8)
- `windowWidthArb`: 320~2560px 범위 (Property 24, Narrow_Window 600~1280을 포함해 더 넓게)
- `breakpointSetArb`: 프로그램의 실제 줄 번호 중 임의 부분집합 (Property 13, 17)

**적용 대상과 위치**:
- `src/state/*.test.ts`: Property 1, 2, 3(일부 — 저장은 mock IndexedDB), 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23
- `src/panels/layout/*.test.ts`: Property 24 (순수 계산 함수이므로 React 렌더링 없이 테스트 가능)
- `src/panels/editor/*.test.ts` 또는 `src/state/*.test.ts`: Property 12, 14 (CodeMirror `EditorState`를 headless로 만들어 트랜잭션 적용 결과만 확인 — jsdom 없이도 `@codemirror/state`는 Node에서 동작한다)

**브라우저 자동화에 대한 메모**: 과거 시제품은 `playwright-core` + 로컬 Chrome 스모크 검사를 썼으나, 저장소 루트 이전 과정에서 그 의존성이 삭제되었다(`decisions.md`의 2026-11-24 정리). 이번 spec에서 Playwright를 다시 추가하는 것은 **승인 필요**(새 라이브러리). 승인 전 폴백은 `pnpm dev`로 띄운 화면을 사람이 수동으로 확인하는 체크리스트다 — 레이아웃 리그레션(1.8), 단축키 우선순위(4.27, 5.9), 드래그 리사이즈(1.3) 같은 실제 브라우저 렌더링/포인터 이벤트가 필요한 항목이 여기 속한다. 이 항목들은 각 작업의 PR 설명(G5)에 "확인 방법"으로 수동 체크 절차를 적어 보완한다.

**회귀 보장**: `pnpm test`(55개 기존 테스트 + 새 테스트), `pnpm exec tsc --noEmit`, `pnpm build`가 각 작업 뒤에 통과해야 한다(Requirement 11.4, 11.5). `scripts/examples-regression.ts`는 해석기 동작이 바뀌지 않으므로 이번 spec에서는 그대로 통과해야 하고, 변경할 필요가 없다.

## 요약: 승인이 필요한 항목

| 항목 | 기본 폴백(승인 전) |
|---|---|
| `@codemirror/lint`를 `package.json`에 직접 의존성으로 추가 | 손으로 만든 진단 `StateField`(`diagnostics-field.ts`) |
| IndexedDB 래퍼(`idb` 등) | 원시 `indexedDB` API를 감싼 `state/files/persistence.ts` |
| 상태 관리 라이브러리(zustand 등) | 손으로 만든 pub/sub 스토어 + React 19 `useSyncExternalStore` |
| `playwright-core` 등 브라우저 자동화 재도입 | 수동 체크리스트, PR 설명에 확인 절차 기록 |

이 설계는 네 항목 모두 승인 없이도 동작하는 폴백으로 작성되었으므로, 승인이 없어도 작업 1부터 시작할 수 있다.
