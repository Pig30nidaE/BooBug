# Design: Live Sync (에디터 ↔ 게임 실시간 반영)

> **전제가 바뀌어 다시 쓸 예정이다. 이 문서를 근거로 코드를 짜지 않는다.**
> 프로젝트 방향이 VSCodium + `workbench/` 확장, clang + LLDB, Monaco로 바뀌었다. 기준은 README다.

## 0. 바뀐 전제 (2026-11-20)

프로젝트 방향을 CodeEditor 브랜치 구조(Code-OSS 기반 macOS 앱, clang + LLDB, Monaco)로 바꿨다. 이 섹션이 아래 1장 이후 내용보다 우선한다. 아래에서 해석기, CodeMirror, Phaser, Web Worker를 전제로 한 부분은 다시 써야 한다.

| 전제 | 내용 |
|---|---|
| 기준 문서 | VS Code TextDocument다. BooBug IDE 화면과 VS Code Style 화면이 같은 문서를 본다 |
| 패치 확정 | VS Code `WorkspaceEdit`로 한다. 확인이 필요한 수정으로 표시해 변경 미리보기를 쓴다 |
| 런타임 행동 | free, kill, reap, close를 LLDB 세션에서 실제로 적용할 수 있는지 검토가 필요하다 (정해야 함) |
| 실행·재현 | 결정적 재시뮬레이션 대신 LLDB 기록(리플레이)을 기준으로 한다. 소스가 바뀌면 기록이 무효가 된다 (CodeEditor README: "Changing project source during a session invalidates that recording and requires a fresh build.") |
| 시작점 | CodeEditor의 `applyRoomEdit` 흐름: 원본 파일·버전을 확인한 뒤 적용 |

지금 CodeEditor 코드 (`workbench/extension.cjs`, 읽기만 함):

- `requestEdit`: 고른 방의 범위·버전·지시로 packet을 만들고 `onDidRequestEdit`를 보내고 클립보드에 복사한다.
- `applyRoomEdit`(= `propose`): 모달 창으로 "Apply"를 묻고, 버전·원본 텍스트·고른 방이 그대로인지 확인한 뒤 `WorkspaceEdit.replace` + `workspace.applyEdit`로 적용한다.
- 지금은 변경 미리보기(확인이 필요한 수정 표시)가 아니라 모달 확인을 쓴다. 위 "패치 확정" 전제로 바꾸는 일이 2.2 작업이다.
- 디버그 중 프로젝트 파일이 바뀌면 `onDidChangeTextDocument`에서 디버그 세션을 멈춘다.


## 1. 핵심 원칙

1. **진실은 하나**: 소스 텍스트가 유일한 진실이다. 프로그램 모델은 항상 "소스 텍스트 + 미리보기 패치"에서 계산된다. 게임이 모델을 직접 고치지 않는다.
2. **두 종류의 게임 행동을 분리한다**
   - 코드를 바꾸는 행동 → **패치** (미리보기 → 확정 시 텍스트 편집)
   - 지금 상태만 바꾸는 행동 → **런타임 행동** (기록만 하고 코드는 안 바뀜)
3. **결정적 재시뮬레이션**: 모델이 바뀌면 엔진을 처음부터(또는 체크포인트부터) 같은 시드로 현재 틱까지 다시 돌린다. 교육용 예제는 작아서 수십 ms 안에 끝난다. 이렇게 하면 "실행 중 코드 교체"를 흉내 낼 필요가 없다.
4. **ID가 안정적이어야 반영이 자연스럽다**: 편집해도 방과 주민이 깜빡이지 않도록 함수·문장에 안정적인 ID를 붙인다.

## 2. 구성 요소

```mermaid
flowchart LR
  subgraph Main[메인 스레드]
    ED[EditorPane<br/>CodeMirror 6]
    ST[(SyncStore<br/>Zustand)]
    PM[PatchManager]
    RA[RuntimeActionLog]
    SA[SimAdapter]
    DEC[DecorationController]
  end
  subgraph Worker[Web Worker]
    PA[Parser<br/>web-tree-sitter + C]
    EX[ModelExtractor]
    ID[StableIdResolver]
  end
  GAME[게임 렌더러<br/>Phaser 2D 탑뷰<br/>다른 팀원]
  SIM[SimEngine<br/>다른 팀원]

  ED -- 텍스트 변경(디바운스) --> ST
  ST -- 소스+패치 --> PA --> EX --> ID -- ProgramModel --> ST
  ST --> SA --> SIM
  SIM -- 스냅샷 --> GAME
  GAME -- 게임 행동 --> ST
  ST --> PM
  ST --> RA
  ST --> DEC --> ED
```

| 구성 요소 | 책임 |
|---|---|
| **EditorPane** | CodeMirror 6 에디터. `EditorView.updateListener`로 받은 문서 변경을 디바운스(150ms)해서 스토어로 보낸다. 패치 확정 시 `view.dispatch({ changes })` 트랜잭션으로 실제 편집을 넣는다 |
| **Parser (Worker)** | web-tree-sitter + tree-sitter-c WASM으로 C 소스를 파싱한다. 오류 노드를 진단 정보로 모은다 |
| **ModelExtractor (Worker)** | 문법 트리에서 함수, 호출, 관심 동작을 뽑아 ProgramModel을 만든다 |
| **StableIdResolver (Worker)** | 이전 모델과 비교해 함수·문장 ID를 최대한 유지한다 |
| **SyncStore** | 모든 상태의 중심. 소스, 모델, 패치, 런타임 행동 기록, 선택, 진단 정보를 가진다 |
| **PatchManager** | 패치 생성·미리보기·확정·거절·위치 재계산 |
| **RuntimeActionLog** | 런타임 행동을 틱과 함께 기록하고 재시뮬레이션 때 다시 넣는다 |
| **SimAdapter** | 시뮬레이션 엔진과의 유일한 연결 지점. 엔진 인터페이스가 바뀌어도 여기만 고친다 |
| **DecorationController** | 실행 중인 줄, 주민 위치, 패치 미리보기, 임시 처치 표시, 오류를 에디터에 그린다 |

## 3. 데이터 구조

```ts
// ---------- 프로그램 모델 ----------
type SourceRange = { file: string; startLine: number; startCol: number; endLine: number; endCol: number };

type StmtKind =
  | "call" | "fork" | "exit" | "wait"
  | "thread_create" | "thread_join"
  | "lock" | "unlock"
  | "malloc" | "free" | "open" | "close"
  | "branch" | "loop" | "return" | "other";

interface StmtNode {
  id: string;            // 안정 ID (5장 참고)
  kind: StmtKind;
  range: SourceRange;
  text: string;          // 정규화된 문장 텍스트 (공백 정리)
  callee?: string;       // kind === "call"일 때 호출 대상 함수 이름
  args?: string[];       // 인자 텍스트 그대로
  assignsTo?: string;    // 예: pid = fork() 의 "pid", p = malloc() 의 "p"
  children?: StmtNode[]; // branch/loop 안쪽
  fromPatchId?: string;  // 미리보기 패치에서 온 문장이면 패치 ID
}

interface FunctionNode {
  id: string;            // "file::name"
  name: string;
  range: SourceRange;
  body: StmtNode[];
}

interface Diagnostic { range: SourceRange; message: string; severity: "error" | "warning" }

interface ProgramModel {
  version: number;           // 모델이 바뀔 때마다 +1
  sourceHash: string;
  functions: FunctionNode[];
  entry: string;             // 보통 "main"
  diagnostics: Diagnostic[];
  valid: boolean;            // 오류 때문에 이전 모델을 유지 중이면 false
}

// ---------- 패치 ----------
type PatchStatus = "preview" | "committed" | "rejected" | "orphaned";

interface Patch {
  id: string;
  op: "insert" | "replace" | "delete";
  anchor: { fnId: string; stmtId: string; position: "before" | "after" | "self" };
  anchorFingerprint: string; // 위치를 잃었을 때 다시 찾기 위한 지문 (문장 텍스트 해시 + 앞뒤 문장)
  text: string;              // 넣을 코드. 예: "waitpid(-1, NULL, WNOHANG);"
  origin: "game" | "llm" | "user";
  status: PatchStatus;
  createdAtTick: number;
}

// ---------- 런타임 행동 ----------
type RuntimeAction =
  | { kind: "free";  tick: number; allocationId: string }
  | { kind: "kill";  tick: number; actorId: string; signal: "SIGKILL" | "SIGTERM" }
  | { kind: "reap";  tick: number; actorId: string }
  | { kind: "close"; tick: number; fdId: string };

// ---------- 선택 ----------
type Selection =
  | { source: "editor"; range: SourceRange }
  | { source: "game"; target: { type: "room"; fnId: string } | { type: "actor"; actorId: string } };
```

## 4. 시뮬레이션 엔진과의 계약 (SimAdapter)

엔진은 다른 팀원이 만든다. 이 계약만 맞추면 서로 기다리지 않고 개발할 수 있다. 처음에는 계약을 만족하는 **가짜 엔진(StubSimEngine)**을 만들어 혼자 개발·테스트한다.

```ts
interface SimSnapshot {
  tick: number;
  actors: Array<{
    id: string;                // 예: "proc:101" 또는 "thread:101.2"
    kind: "process" | "thread";
    state: "running" | "blocked" | "exited" | "zombie" | "orphan";
    fnId: string;              // 지금 있는 방
    stmtId: string;            // 지금 실행 중인 문장
    parentId?: string;
    controlledBy: "player" | "npc";
  }>;
  allocations: Array<{ id: string; createdByStmtId: string; ownerActorId: string; reachable: boolean; freed: boolean }>;
  events: Array<{ tick: number; type: string; actorId?: string; stmtId?: string }>; // 이번 구간에 일어난 일
  paused: boolean;             // 시간 정지 중인지
}

interface SimEngine {
  load(model: ProgramModel, opts: { seed: number }): void;
  // 처음부터 targetTick까지 결정적으로 재생. 런타임 행동을 해당 틱에 끼워 넣는다
  replayTo(targetTick: number, actions: RuntimeAction[]): SimSnapshot;
  step(ticks: number): SimSnapshot;          // 평소 진행
  apply(action: RuntimeAction): SimSnapshot; // 지금 틱에 즉시 적용
  currentTick(): number;
}
```

SimAdapter가 하는 일:
- 모델 버전이 바뀌면 `load(model, {seed})` 후 `replayTo(현재틱, 기록된 행동)`을 호출한다.
- 스냅샷을 스토어에 넣고, 게임 렌더러와 DecorationController가 구독한다.
- 엔진이 없거나 오류를 내면 마지막 스냅샷을 유지하고 오류를 스토어에 기록한다.

## 5. 안정 ID 규칙 (StableIdResolver)

편집 후에도 같은 대상이면 같은 ID를 유지해야 방과 주민이 깜빡이지 않고, 패치 위치도 유지된다.

- **함수 ID**: `파일경로::함수이름`. 이름이 바뀌면 새 함수로 본다(MVP 범위).
- **문장 ID**: `함수ID#경로해시` 형태로 처음 부여하고, 다음 모델에서는 아래 순서로 이전 ID를 이어받는다.
  1. 같은 함수 안에서 정규화된 텍스트가 같고 순서상 가장 가까운 문장
  2. 같은 종류(kind)이고 앞뒤 문장의 텍스트가 같은 문장
  3. 둘 다 아니면 새 ID
- 이 규칙은 순수 함수로 만들어 단위 테스트한다: `resolveIds(prevModel, nextModel) => nextModelWithIds`.

## 6. 주요 흐름

### 6.1 에디터 수정 → 게임

```mermaid
sequenceDiagram
  participant E as EditorPane
  participant S as SyncStore
  participant W as Worker(Parser+Extractor+Id)
  participant A as SimAdapter
  participant G as Game
  E->>S: onChange (150ms 디바운스)
  S->>W: parse(source, previewPatches, prevModel)
  W-->>S: ProgramModel (version+1, valid, diagnostics)
  alt valid
    S->>A: modelChanged(model)
    A->>A: load + replayTo(currentTick, actions)
    A-->>S: snapshot
    S-->>G: snapshot 구독자에게 전달
  else 문법 오류
    S->>E: 오류 표시 (이전 모델 유지)
    S-->>G: 해당 함수 "불안정" 표시
  end
```

- 패치를 모델에 넣는 방법: Worker는 **소스 텍스트를 바꾸지 않고**, 파싱 후 모델 단계에서 미리보기 패치의 문장을 해당 위치에 끼워 넣는다(`fromPatchId` 표시). 그래서 소스와 줄 번호는 그대로 유지된다.
- 진행 중인 파싱이 있는데 새 입력이 오면 이전 결과는 버린다(요청 번호로 구분).

### 6.2 게임에서 주문서 붙이기 → 에디터 + 게임

1. 게임이 `createPatch({ fnId, stmtId, position: "after", text })`를 호출한다.
2. PatchManager가 지문을 계산하고 `status: "preview"`로 저장한다.
3. DecorationController가 CodeMirror의 **블록 위젯 데코레이션**(`Decoration.widget({ block: true })`)으로 해당 줄 아래에 흐린 미리보기 코드를 그린다. 소스는 그대로다.
4. 스토어가 Worker에 재분석을 요청한다(소스는 같고 패치만 추가). 새 모델이 엔진에 반영되어 효과가 즉시 보인다.
5. 확정: PatchManager가 anchor를 현재 소스의 줄·열로 바꾼 뒤 `view.dispatch({ changes, userEvent: "input.live-sync" })`로 실제 텍스트를 넣는다. 이 트랜잭션은 CodeMirror의 undo 기록(`@codemirror/commands`의 history)에 들어간다. 패치는 `committed`가 되고 미리보기는 지워진다. 이후 6.1 흐름으로 자연스럽게 재분석된다.
6. 거절: `rejected`로 바꾸고 미리보기를 지우고 재분석한다.

### 6.3 패치 위치 재계산

모델이 바뀔 때마다 모든 `preview` 패치에 대해:
1. `anchor.stmtId`가 새 모델에 있으면 그대로 둔다.
2. 없으면 `anchorFingerprint`로 같은 함수 안에서 다시 찾는다.
3. 그래도 없으면 `orphaned`로 바꾸고, 모델에서 빼고, 게임과 에디터에 알린다.

### 6.4 런타임 행동

1. 게임이 `applyRuntimeAction(action)`을 호출한다.
2. RuntimeActionLog에 틱과 함께 기록하고 SimAdapter가 `apply(action)`을 부른다.
3. DecorationController가 관련 줄(예: 그 메모리를 할당한 `malloc` 문장)에 "임시 처치" 표시를 한다.
4. 재시뮬레이션 때는 기록을 `replayTo`에 넘겨 같은 틱에 다시 적용한다.
5. 스테이지 재시작 시 기록을 비운다.

### 6.5 선택 동기화와 실행 줄 표시

- 에디터 커서 이동 → 커서 위치가 들어 있는 함수를 찾아 `select({source:"editor", range})` → 게임이 해당 방 강조.
- 게임에서 선택 → `select({source:"game", target})` → 에디터가 `EditorView.scrollIntoView(pos, { y: "center" })`로 해당 범위를 가운데에 보인 뒤 강조.
- 서로 다시 이벤트를 쏘는 무한 반복을 막기 위해 선택에는 `source`를 담고, 자기가 보낸 선택은 무시한다.
- 스냅샷이 올 때마다: 플레이어 스레드의 `stmtId` → 줄 강조(파란색). 시간 정지 중이면 모든 주민의 줄을 여백 아이콘으로 표시(색은 가족=프로세스별).

## 7. 기술 선택

| 영역 | 선택 | 이유 |
|---|---|---|
| 앱 | Vite + React + TypeScript 웹 앱 | 에디터와 게임을 한 페이지에 둔다. 언어는 TS 하나 |
| 게임 | Phaser 4 (2D 탑뷰, `pixelArt: true`) | 타일맵, 카메라, 캐릭터 이동, 트윈 기본 제공. React 안의 `<div>`에 캔버스로 붙인다 |
| 실행 | TS로 만든 C 해석기 (C 일부, Worker) | 메모리·변수·fork를 모두 볼 수 있고 결정적으로 다시 돌릴 수 있다 |
| 에디터 | CodeMirror 6 (`@codemirror/view`, `@codemirror/lang-cpp`, `@codemirror/lint`) | 작고 첫 로딩이 빠르다. 줄 데코레이션, 여백(gutter) 마커, 블록 위젯, 진단 표시, undo 기록을 제공 |
| 파서 | `web-tree-sitter` + `tree-sitter-c` WASM | 브라우저에서 빠르게 증분 파싱, 다른 언어 문법 추가가 쉬움 |
| Worker 통신 | Comlink | Worker 함수를 일반 비동기 함수처럼 호출 |
| 상태 | Zustand | React 밖(Phaser 씬)에서도 `subscribe`로 가볍게 구독 |
| 테스트 | Vitest + fast-check | 추출기는 예제 고정 테스트, ID 유지·패치 위치는 속성 기반 테스트 |

## 8. 성능 목표

| 경로 | 목표 |
|---|---|
| 입력 멈춤 → 새 모델 | 디바운스 150ms + 분석 50ms 이내 |
| 새 모델 → 게임 반영 | 재시뮬레이션 100ms 이내 (교육용 예제 기준) |
| 게임 행동 → 에디터 표시 | 100ms 이내 |
| 게임 프레임 | 분석과 재시뮬레이션 중에도 60fps 유지 (분석은 Worker) |

재시뮬레이션이 느려지면 엔진 쪽에 N틱마다 체크포인트를 두고 가장 가까운 체크포인트부터 다시 돌리는 방식으로 개선한다(엔진 팀원과 협의).

## 9. 오류 처리

| 상황 | 동작 |
|---|---|
| 문법 오류 | 이전 유효 모델 유지, 에디터에 빨간 밑줄, 게임에 해당 방 "불안정" 표시 |
| 인식 못 하는 문장 | `kind: "other"`로 처리, 경고 없음 |
| 패치 위치 잃음 | `orphaned`, 토스트 알림, 패치 목록에서 다시 붙이기 버튼 제공 |
| 엔진 오류 | 마지막 스냅샷 유지, 상단에 오류 표시, 다음 모델 변경 때 다시 시도 |
| Worker 응답 지연 | 오래된 요청 결과는 버림(요청 번호 비교) |

## 10. 범위 밖 (다른 팀원 또는 이후 단계)

- 시뮬레이션 엔진 내부(스케줄링, NPC 이동, 버그 판정, LLM이 고르는 실행 순서)
- 2D 탑뷰 렌더링(Phaser 씬)과 캐릭터 연출
- LLM 안내자 (단, LLM이 제안하는 수정도 `origin: "llm"` 패치로 같은 API를 쓴다)
- 실제 프로그램 실행·디버거 연결 (나중에 SimAdapter 뒤에 "실제 실행 엔진"을 꽂을 수 있게만 둔다)
- 여러 파일 동시 편집 (데이터 구조는 대비, UI는 파일 1개)
