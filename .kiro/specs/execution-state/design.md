# Design: 실행 상태 레이어와 게임-에디터 실시간 동기화

## 1. 결정 요약

- 순서는 "LLM 추론 → 바로 보여 주기 → LLDB 스냅샷 실행으로 검증 → 값마다 일치·틀림 표시"다.
- LLM은 함수마다 문장별 상태(변수, 메모리), 함수 요약, 깨우는 조건을 추론한다. 추론과 코드 구조로 스냅샷 계획(어디서 멈추고 무엇을 읽을지)을 만든다.
- LLDB는 프로그램을 한 번 실행하며 스냅샷 계획의 지점에서 실제 값을 읽고 캐시한다(스냅샷 방식). 코드 변경, 스냅샷이 없는 문장, 시나리오 변경 때만 다시 돈다. rr(녹화·재생)은 Apple Silicon의 VM에서 돌지 않아 쓰지 않는다.
- LLM이 플레이 중에 디버거를 한 단계씩 조작하는 방식은 쓰지 않는다. 지연, 비용, 재현성 때문이다.
- 게임은 캐시만 읽는다. 추론과 스냅샷 실행은 백그라운드에서 돌고, 결과는 이벤트로 온다.
- 디버거와 LLM은 둘 다 인터페이스 뒤에 둔다.
  - 디버거는 `lldb`를 쓰고, `gdb`는 나중에 Linux용으로 붙일 수 있게만 둔다.
  - LLM은 API 2종과 CLI 3종을 쓸 수 있다. 데모는 Kiro CLI로 한다.
- 플레이어는 코드를 고치지 않고 문장·블록·호출·함수를 건너뛰어 볼 수 있다(10장). 임시 복사본을 변형해 빌드하므로 실제로 디버깅한 것처럼 보인다. 언제든 되돌린다.
- 외부 입력을 기다리는 프로그램은 LLDB에 붙인 채 뒤에서 계속 돌린다(상주 실행, 11장). 입력이 들어오면 관련 방이 깨어나고, 플레이어는 멈추지 않는다. 입력에 대해서도 LLM이 먼저 동작을 예측한다.
- 재생이 없으므로 실행할 때마다 부작용이 실제로 일어난다. 그래서 대상 프로그램은 매번 프로젝트 복사본에서 돌린다.
- 스냅샷 실행은 프로그램 전체를 다시 돌린다. 데모 프로그램은 작아서 비용이 작다. 아끼는 쪽은 LLM 추론이다. 바뀌지 않은 함수는 다시 추론하지 않는다.

### 기존 코드와의 관계

| 기존 | 이 설계에서 |
|---|---|
| `src/room-state.cjs` (함수·문장 추출, 정규화 해시, 문장별 상태 추론, 요약, early cutoff) | 추론 엔진으로 그대로 쓴다. 위치 모델, 스냅샷 계획, 건너뛰기 변형을 더하고, 메모리 캐시는 파일 캐시로 바꾼다 |
| `contracts/room-state.d.ts` | `contracts/execution-state.d.ts`로 대체한다 |
| `src/map-edit.cjs`, `contracts/map-edit.d.ts` | 그대로 쓴다. 게임에서 코드를 고치는 경로다 |
| `workbench/extension.cjs`의 `onDidChangeTextDocument`, `source-host.cjs` | 에디터 변경을 받는 입구로 쓴다 |
| `src/build.cjs` (clang `-g` 빌드, `xcrun -f lldb-dap`) | 빌드와 디버거 찾기에 그대로 쓴다 |
| `src/dap.cjs` (lldb-dap stdio 어댑터), `src/session.cjs` | `lldb` 백엔드의 바탕이다 |
| `native/trace.c`, `native/hooks.h` (`bb_sleep`, `bb_nanosleep` 등) | sleep 빨리 감기와 실행 경로 기록에 쓴다 |

## 2. 프로세스 구성

```mermaid
flowchart LR
  subgraph APP_A[A: VSCodium]
    WV[webview<br/>게임 + Monaco] <-- postMessage --> EXT[확장 호스트]
  end
  subgraph APP_B[B: Electron]
    RD[렌더러<br/>게임 + Monaco] <-- IPC --> MAIN[메인]
  end
  EXT <-- stdio JSON Lines --> ORC[오케스트레이터<br/>Node 자식 프로세스]
  MAIN <-- stdio JSON Lines --> ORC
  ORC --> CACHE[(.analysis-cache)]
  ORC <-- HTTPS / 자식 프로세스 --> LLM[LLM 제공자]
  ORC <-- DAP, stdio --> WK[디버거 워커<br/>lldb-dap 자식 프로세스]
  WK --> TGT[대상 프로그램<br/>프로젝트 복사본에서 실행]
```

| 프로세스 | 하는 일 | 하지 않는 일 |
|---|---|---|
| 게임 (webview / 렌더러) | 캐시된 방 상태를 그림. 이동·진입 이벤트를 보냄 | 디버거나 LLM을 직접 부르지 않음 (A1) |
| 호스트 (확장 호스트 / Electron 메인) | 에디터 원본 관리, 게임과 오케스트레이터 사이 메시지 전달, 에디터 강조 | 분석 작업을 직접 하지 않음 |
| 오케스트레이터 | 작업 큐, 캐시(단일 writer), LLM 호출, 워커 제어 | 화면 API(`vscode`, `electron`)를 쓰지 않음 (A3) |
| 디버거 워커 (`lldb-dap`) | 대상 프로그램 실행, 브레이크포인트에서 스냅샷 추출, 샘플링 | 플레이어의 프로젝트 폴더에서 실행하지 않음 |

- 오케스트레이터 코드는 `src/execution/` 아래 둔다. A와 B가 같은 코드를 쓴다.
- 호스트와 오케스트레이터는 stdin/stdout으로 한 줄에 JSON 하나씩 주고받는다(JSON Lines).
- 빌드는 오케스트레이터가 `src/build.cjs`로 한다. 디버거 워커는 오케스트레이터가 `lldb-dap`을 자식 프로세스로 띄우고 DAP(stdio)로 제어한다. 기존 `src/dap.cjs`의 어댑터를 쓴다.
- 사용자가 F5로 띄우는 디버그 세션과는 별개의 `lldb-dap`이다. 빌드 출력 폴더도 따로 쓴다.

## 3. 위치 모델

```ts
interface CodeLocation {
  file: string;            // 프로젝트 기준 상대 경로
  fn: string;              // 함수 이름
  stmt?: {
    hash: string;          // 공백·주석을 뺀 AST 토큰의 해시
    path: string;          // 함수 본문 안의 위치 경로, 예: "2.1"
    ordinal: number;       // 같은 함수 안에서 같은 해시를 가진 문장 중 몇 번째인지
  };
}
```

`stmt`가 없으면 함수 전체를 뜻한다. 위치를 찾는 순서는 아래와 같다.

1. 같은 함수에서 같은 `hash`와 같은 `ordinal`
2. 같은 `hash`이면서 `path`가 가장 가까운 것
3. 같은 `path`
4. 함수 시작. 이때 응답에 `moved: true`를 붙인다.

줄 번호는 위치에 넣지 않는다. 위치를 화면에 보일 때만 그때의 소스로 줄 번호를 계산한다.

## 4. 동기화 메시지 스키마

모든 메시지는 같은 봉투를 쓴다. A는 `postMessage`, B는 IPC, 호스트와 오케스트레이터 사이는 JSON Lines로 보낸다. 정의는 `contracts/execution-state.d.ts` 한 곳에 둔다. `RoomId`는 `contracts/map-edit.d.ts`와 같은 `<파일>::<함수>`다.

```ts
interface Envelope<T extends string, P> {
  v: 1;
  type: T;
  id: string;          // 요청과 응답을 잇는 ID
  revision: string;    // 코드 버전. 지난 버전의 메시지는 버린다
  payload: P;
}
```

### 게임 → 호스트

| type | payload | 뜻 |
|---|---|---|
| `player.moved` | `{ location: CodeLocation }` | 캐릭터가 방 안에서 움직임 |
| `room.entered` | `{ room: RoomId }` | 방에 들어감. 그 방의 요청이 가장 앞으로 감 |
| `room.left` | `{ room: RoomId }` | 방에서 나감. 그 방의 요청이 뒤로 감 |
| `room.waitMore` | `{ room: RoomId }` | 시간 상한을 넘긴 작업을 더 기다림 |
| `snapshot.select` | `{ room: RoomId, call: number, point: string }` | 같은 방의 다른 호출이나 지점을 봄 |
| `scenario.skip` | `{ target: SkipTarget }` | 건너뛰기 켬 |
| `scenario.unskip` | `{ target: SkipTarget }` | 건너뛰기 끔 |
| `scenario.reset` | `{}` | 모든 건너뛰기를 끄고 원래 코드로 |
| `input.compose` | `{ data: string, encoding: 'utf8' \| 'base64' }` | 보낼 입력을 써 봄. 보내기 전 LLM 예측을 요청 |
| `input.send` | `{ data: string, encoding: 'utf8' \| 'base64' }` | 상주 실행에 입력을 보냄 ("손님 보내기") |
| `input.replay` | `{ id: string }` | 히스토리의 입력을 다시 보냄 |

### 호스트 → 게임

| type | payload | 뜻 |
|---|---|---|
| `room.view` | `RoomView` | 방 상태 전체 또는 일부 |
| `room.pending` | `{ room: RoomId, reason: 'edited' \| 'inferring' \| 'verifying' }` | 갱신 중. 흔들리는 연출에 씀 |
| `run.status` | `{ phase: 'inferring' \| 'building' \| 'running' \| 'comparing' \| 'idle', progress?: number, limitMs?: number }` | 추론·스냅샷 실행 진행 상태 |
| `run.path` | `{ thread: number, rooms: RoomId[], via: 'call' \| 'thread' \| 'external' }` | 실행이 지나간 방 순서. 유령 연출에 씀 |
| `program.output` | `{ stream: 'stdout' \| 'stderr', text: string, at: number }` | 대상 프로그램 출력 |
| `run.notice` | `{ kind: 'timeout' \| 'deadlock' \| 'fastForward' \| 'error', rooms: RoomId[], text: string }` | 사람이 볼 알림 |
| `scenario.changed` | `{ scenario: string, skips: SkipTarget[], cached: boolean }` | 지금 시나리오. 캐시가 있으면 바로 `room.view`가 뒤따름 |
| `session.state` | `{ state: 'none' \| 'starting' \| 'waiting' \| 'busy' \| 'restarting', listen?: { host: string, port: number }[] }` | 상주 실행 상태와 기다리는 주소 |
| `input.arrived` | `{ id, arrival: number, from: string, preview: string, bytes: number, at: number }` | 외부 입력 도착 |
| `room.activated` | `{ room: RoomId, arrival: number, order: number, via: 'external' \| 'call' \| 'thread', at: number, predicted: 'match' \| 'unexpected' }` | 방에 불이 켜짐 |
| `input.done` | `{ arrival: number, rooms: RoomId[], missed: RoomId[], response?: string }` | 처리가 끝나 다시 기다림. `missed`는 예측했지만 안 깬 방 |
| `input.history` | `{ items: InputRecord[] }` | 입력 히스토리 (바뀔 때마다 전체 또는 바뀐 항목) |
| `input.predicted` | `{ id?: string, draft?: string, path: RoomId[], states: Record<RoomId, unknown>, revision: string }` | 입력에 대한 LLM 예측 (히스토리 항목 또는 보내기 전 입력) |

### 에디터 ↔ 호스트

| 방향 | type | payload |
|---|---|---|
| 에디터 → 호스트 | (A: `onDidChangeTextDocument`, B: `editSource`) | 원본 변경 |
| 호스트 → 에디터 | `editor.highlight` | `{ location: CodeLocation, style: 'player' \| 'ghost' \| 'pending' }` |
| 호스트 → 에디터 | `editor.skipped` | `{ ranges: { location: CodeLocation }[] }` 건너뛴 범위를 흐리게. 원본은 바꾸지 않음 |

### 호스트 ↔ 오케스트레이터

| type | payload |
|---|---|
| `project.open` | `{ root, files: { path, text }[], input: string, settings }` |
| `code.changed` | `{ files: { path, text }[] }` |
| `focus` | `{ room: RoomId \| null, location?: CodeLocation, dwellMs?: number }` (플레이어 위치. 보충 실행 판단에 씀) |
| `scenario.set` | `{ skips: SkipTarget[] }` |
| `request.cancel` | `{ id }` |
| 오케스트레이터 → 호스트 | 위 "호스트 → 게임" 메시지를 그대로 보내고, 호스트가 게임으로 전달한다 |

### 방 상태 데이터

```ts
type RoomKind = 'awake' | 'sleeping' | 'ruined' | 'frozen' | 'spinning' | 'heavy' | 'waiting';
type Source = 'recorded' | 'estimated' | 'static';

type Check = 'pending' | 'match' | 'mismatch' | 'notComparable' | 'unreached';

interface Value {
  text: string;            // 보여 줄 값. 틀림이면 실제 값
  type?: string;
  source: Source;          // estimated: LLM 추론, recorded: LLDB 실제 값
  check?: Check;           // source가 estimated일 때의 검증 결과
  estimate?: string;       // 틀림일 때 LLM이 말한 값
  changed?: boolean;
  truncated?: boolean;
}

interface Snapshot {
  point: string;              // 계획의 지점 ID
  location: CodeLocation;
  call: number;               // 이 함수의 몇 번째 호출인지 (0부터)
  hit: number;                // 이 지점에 몇 번째로 도달했는지
  thread: number;
  stack: { fn: string; location: CodeLocation }[];
  vars: Record<string, Value>;
  threads: { id: number; fn: string; state: 'running' | 'waiting' | 'exited' }[];
  clock: { order: number; sleptMs?: number };  // 실행 순서, 건너뛴 sleep 시간
  deterministic: boolean;     // 보충 실행·상주 실행이면 false일 수 있음
  arrival?: number;           // 상주 실행에서 받은 입력의 도착 번호
}

interface SkipTarget {
  kind: 'statement' | 'block' | 'call' | 'function';
  location: CodeLocation;  // 건너뛸 노드가 든 문장 (function이면 stmt 없음)
  node?: { hash: string; ordinal: number };  // 문장 안의 호출·블록 노드. 같은 해시 중 몇 번째인지
}

interface RoomView {
  room: RoomId;
  scenario: string;                     // 이 결과의 시나리오 ID. 빈 시나리오는 'base'
  kind: RoomKind;                       // 주 상태
  skipped?: 'function' | 'byCaller';    // 함수 전체를 건너뜀 / 부르는 쪽이 건너뛰어 실행되지 않음
  badges: RoomKind[];                   // 겹친 상태
  pending: boolean;
  calls: number;                        // 기록된 호출 수
  statements: {                         // 문장별 추론과 검증
    location: CodeLocation;
    vars: Record<string, Value>;
    heap: { name: string; status: 'allocated' | 'freed' | 'leaked' | 'unknown'; source: Source; check?: Check }[];
    note?: string;
  }[];
  verification: { status: 'pending' | 'running' | 'done' | 'skipped'; match: number; mismatch: number; unreached: number };
  snapshots: Snapshot[];                // 깨어 있는 방: 실제로 읽은 값
  description?: { text: string; source: 'estimated' };       // LLM 설명
  wake?: { hint: string; source: 'estimated' };              // 깨우는 조건
  progress?: { label: string; count: number; total?: number }; // 무거운 방
  sleepReason?: 'input' | 'external' | 'caller' | 'condition' | 'skipped';
  activity?: {                          // 상주 실행에서 깨어난 기록
    lastAt: number;
    count: number;
    arrivals: { arrival: number; at: number; snapshots: Snapshot[]; revision: string }[];  // 최근 10개
  };
  timing?: { ms: number; growth?: string };                    // 맴도는 방, 복잡도
}
```

## 5. 스냅샷 방식

LLDB는 계속 붙어 있지 않는다. 한 번 실행해서 스냅샷 묶음을 만들고 캐시에 둔다. 게임은 그 묶음만 읽는다. LLDB를 다시 돌리는 것은 아래 5.3의 조건일 때뿐이다.

### 5.1 처음 열 때: 추론 → 스냅샷 실행

```mermaid
sequenceDiagram
  participant H as 호스트
  participant O as 오케스트레이터
  participant L as LLM (Kiro CLI)
  participant W as lldb-dap
  H->>O: project.open
  O->>O: 함수·문장 추출, 정적 호출 그래프, 폐허 판정
  O-->>H: room.view (static)
  loop 함수마다, 플레이어 방 먼저, 불리는 쪽부터
    O->>L: 추론 (캐시에 없을 때만)
    L-->>O: 문장별 상태, 요약, 깨우는 조건
    O-->>H: room.view (estimated, 검증 대기)
  end
  O->>O: 스냅샷 계획 만들기, clang -g 빌드, 프로젝트 복사본
  O->>W: run(실행 파일, 입력 파일, 스냅샷 계획, 상한)
  W-->>O: 스냅샷 (멈춤 → 변수 읽기 → continue 반복), 출력, 실행 경로
  O->>O: 추론과 비교, 방 상태 분류, 캐시 저장
  O-->>H: room.view (일치·틀림·도달 못 함, awake / sleeping / frozen ...)
```

- 추론이 나오는 대로 방을 보여 준다. 플레이어는 실행을 기다리지 않는다.
- 스냅샷 실행은 모든 함수의 추론이 끝났을 때 한 번 돈다 (D6). 추론이 늦은 함수와 Kiro CLI가 없을 때는 기본 지점(6장)만으로 돈다.
- 지점에서 멈출 때마다 변수, 스택, 스레드를 읽고 바로 계속 실행한다. 멈춰 있는 시간은 짧게 유지한다.
- 실행할 때마다 프로젝트를 임시 폴더에 새로 복사하고, 그 폴더를 작업 폴더로 쓴다. 프로그램이 쓴 파일은 실행이 끝나면 지운다.

### 5.2 플레이 중

- 게임은 `room.view`로 받은 스냅샷과 추론만 그린다.
- 플레이어가 선 문장에 스냅샷이 있으면 그 스냅샷을 보여 준다. LLDB도 LLM도 부르지 않는다.
- 캐릭터 이동(`player.moved`)은 호스트에서 `editor.highlight`로도 바뀐다.

### 5.3 LLDB를 다시 돌리는 조건

| 조건 | 다시 돌리는 범위 | 그동안 보여 줄 것 |
|---|---|---|
| 코드 변경 | 바뀐 함수를 다시 추론하고, 프로그램 전체를 다시 실행 (9장) | 바뀐 방은 갱신 중, 새 추론이 오면 먼저 보여 줌 |
| 플레이어가 스냅샷이 없는 문장에 섬 | 그 함수의 빠진 지점만 넣어 다시 실행 (보충 실행) | 같은 호출의 바로 앞 스냅샷("앞 지점 값")과 그 문장의 추론 |
| 시나리오 변경 (캐시 없음) | 바뀐 함수를 다시 추론하고, 변형 빌드로 프로그램 전체를 다시 실행 (10장) | 영향받는 방은 갱신 중, 새 추론이 오면 먼저 보여 줌 |
| 입력 파일 변경 | 프로그램 전체 | 모든 방 갱신 중 |
| 외부 입력 도착 (상주 실행 중) | 다시 돌리지 않음. 붙어 있는 실행이 그대로 처리 (11장) | 관련 방에 불이 켜지고 값이 들어옴 |
| "더 기다리기" | 상한을 두 배로 늘려 같은 실행 | 얼어붙은 방 유지 |

다시 돌리지 않는 경우도 있다.
- 플레이어가 스냅샷이 있는 문장 사이를 오갈 때
- 잠든 방(실행이 들어오지 않은 함수)에 들어갈 때. 같은 코드와 입력이면 다시 실행해도 들어오지 않는다. 추론과 깨우는 조건만 보여 준다.
- 폐허가 된 방에 들어갈 때
- 이미 캐시가 있는 시나리오로 바꾸거나 되돌릴 때

### 5.4 보충 실행

- "스냅샷이 없는 문장"은 실행이 들어온 함수(awake)의 문장 중, 지금 고른 호출에서 스냅샷이 없는 문장이다.
- 플레이어가 그 문장에 300ms 넘게 머물면 보충 실행을 요청한다. 지나가기만 하면 요청하지 않는다.
- 한 번에 그 함수의 빠진 문장을 모두(상한 8개) 넣는다. 같은 함수에서 또 빈 곳이 나오지 않게 하기 위해서다.
- 보충 실행은 한 번에 하나만 돈다. 도는 동안 새 요청이 오면 모아 두었다가 다음 한 번에 넣는다. 코드가 바뀌어 전체 실행이 시작되면 보충 실행은 취소한다.
- 보충 실행은 다른 실행이라 스레드 순서와 시간이 처음과 다를 수 있다.
  - 그래서 보충 계획에 그 함수의 진입 지점을 함께 넣고, 처음 실행의 진입 스냅샷과 비교한다.
  - 다르면 그 스냅샷에 `deterministic: false`를 붙이고 `run.notice`로 알린다.
- 결과는 원래 스냅샷 묶음에 더해 캐시한다. 다음에 같은 문장에 서면 다시 돌리지 않는다.

## 6. 추론과 스냅샷 계획

### 추론 응답

LLM은 함수마다 아래 모양으로 답한다. `src/room-state.cjs`의 응답 모양에 깨우는 조건과 입력 가정을 더한 것이다.

```ts
interface FunctionInference {
  summary: { returns: string; params: string[]; effects: string[]; mayReturnNull: boolean };
  states: Record<string /* 문장 ID */, {
    vars: Record<string, string>;     // 구체적인 값 또는 서술
    heap: { name: string; status: 'allocated' | 'freed' | 'leaked' | 'unknown'; bytes?: string }[];
    note?: string;
  }>;
  wake?: string;                      // 이 함수가 불리려면 무엇이 바뀌어야 하는지
  input?: string;                     // 이 추론이 가정한 입력 (입력 파일 내용 요약)
}
```

프롬프트에는 입력 파일 내용을 넣는다. 그래야 LLM이 실제 실행과 같은 입력을 가정한다.

### 스냅샷 계획

오케스트레이터가 만든다. LLM을 다시 부르지 않는다.

```ts
interface SnapshotPlan {
  fn: string;
  points: {
    id: string;                       // 문장 ID
    at: CodeLocation;                 // 이 문장 다음 문장 직전에 멈춘다 (= 이 문장 실행 직후)
    why: 'entry' | 'declaration' | 'call' | 'return' | 'inference' | 'gap';
    vars: string[];                   // 읽을 변수. 비면 보이는 지역 변수 전부
    maxHits: number;                  // 반복문 안이면 3 이하
  }[];
}
```

지점은 아래를 합쳐 만든다.

| `why` | 지점 |
|---|---|
| `entry` | 함수 진입 직후 |
| `declaration` | 초기값이 있는 변수 선언 직후 |
| `call` | 함수 호출이 들어 있는 문장 직후 |
| `return` | 각 `return` 직전 |
| `inference` | 추론에서 구체적인 값을 낸 문장 직후 |
| `gap` | 보충 실행에서 플레이어가 선 문장 (5.4) |

- 변수 선언과 함수 호출은 상태를 바꾸는 곳이라 처음부터 스냅샷을 둔다. 그래서 플레이어가 그 문장을 지나쳐도 보충 실행이 필요 없다.
- 추론 상태는 "문장 실행 직후"의 상태다. 그래서 다음 문장의 첫 줄에 멈춘다. 마지막 문장이면 함수의 닫는 `}` 줄에 멈춘다.
- 지점은 함수마다 상한 12개다. 넘으면 `entry`, `return`, `declaration`, `call`, `inference` 순으로 남긴다.
- 반복문 안의 지점은 `maxHits` 3이다. 추론과의 비교는 첫 번째 도달 값과 한다.

## 7. 검증 비교 규칙

| LLM 값 | 실제 값 | 결과 |
|---|---|---|
| 정수 (`3`, `-1`, `0x10`) | 정수 | 수로 같으면 일치 |
| 문자 (`'a'`, `97`) | 문자 | 코드가 같으면 일치 |
| `true` / `false` | 불리언 또는 0/1 | 같으면 일치 |
| `NULL`, `0` (포인터) | 포인터 | 둘 다 NULL이면 일치, 하나만 NULL이면 틀림 |
| 포인터 서술 ("buf를 가리킴") | NULL 아닌 포인터 | 비교 불가 |
| 문자열 (`"abc"`) | `char *`, 배열 | 앞에서부터 NUL까지의 내용이 같으면 일치 |
| 그 밖의 서술 ("n, 인자에 따라") | 무엇이든 | 비교 불가 |
| (예측 안 함) | 읽은 값 | `recorded`로 더함 |
| 어떤 값 | 지점에 도달 못 함 | 도달 못 함 |

- 메모리 상태(`heap`)는 추적 훅(`bb_allocate`, `bb_release`) 기록과 비교한다. 같은 이름의 변수가 가리키는 블록이 할당 중인지, 해제됐는지를 본다.
- 비교는 오케스트레이터에서만 한다. 게임은 결과만 받는다.
- 틀린 값을 다음 추론에 돌려주지 않는다 (질문 16).

## 8. 방 상태 전이

```mermaid
stateDiagram-v2
  [*] --> static: 프로젝트 열기
  static --> ruined: 어디서도 부르지 않음
  static --> inferred: 추론 도착
  inferred --> verifying: 스냅샷 실행 시작
  verifying --> awake: 실행이 들어옴
  verifying --> sleeping: 들어오지 않음
  verifying --> frozen: 시간 상한에서 끊김
  verifying --> spinning: 같은 상태 반복 / 오래 걸림
  verifying --> waiting: 외부 입력을 기다림 (상주 실행)
  sleeping --> awake: 외부 입력으로 활성화
  waiting --> pending: 코드 수정 (다시 띄우기)
  awake --> pending: 코드 수정
  sleeping --> pending: 코드 수정
  frozen --> pending: 코드 수정 또는 더 기다리기
  spinning --> pending: 코드 수정
  pending --> inferred: 다시 추론 (바뀐 함수만)
  ruined --> static: 호출이 생김
```

- `inferred`와 `verifying`은 게임에 주 상태로 보내지 않는다. 주 상태는 아직 `sleeping`으로 두고, `verification.status`로 알린다.
- `heavy`는 주 상태가 아니라 badge다. 반복 횟수가 기준(기본 10,000회)을 넘으면 붙는다.
- 주 상태 우선순위는 frozen > spinning > waiting > awake > sleeping > ruined다 (질문 7).
- `pending`은 `room.pending` 이벤트로만 보낸다. 끝나면 `room.view`의 `pending: false`로 푼다.

## 9. 코드 수정 시 증분 갱신

```mermaid
sequenceDiagram
  participant E as 에디터
  participant H as 호스트
  participant O as 오케스트레이터
  participant L as LLM
  participant W as lldb-dap
  E->>H: 원본 변경
  H->>O: code.changed (500ms 디바운스)
  O->>O: 바뀐 함수와 처음 바뀐 최상위 문장 찾기
  O-->>H: room.pending (바뀐 함수)
  O->>L: 바뀐 함수만 다시 추론 (앞부분 재사용)
  O->>O: 요약 비교: 같으면 전파 중단, 다르면 부르는 함수도 다시 추론
  O-->>H: room.view (estimated)
  O->>W: 지금 시나리오로 프로그램 전체 스냅샷 실행
  W-->>O: 스냅샷
  O->>O: 방마다 스냅샷 해시 비교, 추론과 비교
  O-->>H: room.view (스냅샷이 바뀐 방, 상태가 바뀐 방만)
```

- 스냅샷 실행은 프로그램 전체를 다시 돌린다. 실제 값을 얻으려면 피할 수 없다.
- 갱신할 방은 다시 실행한 결과에서 스냅샷 해시가 바뀐 방이다. 고친 함수보다 실행 순서가 앞인 방은 입력이 같으므로 보통 같은 해시가 나온다 (질문 4).
- 건너뛰기 목록은 코드가 바뀌어도 위치 모델(3장)로 다시 찾는다. 찾지 못한 건너뛰기는 끄고 `run.notice`로 알린다.
- 앞의 스냅샷 실행이 아직 돌고 있으면 취소하고 새로 시작한다. 같은 버전의 요청이 여러 번 와도 한 번만 돈다.

## 10. 건너뛰기 시나리오

원본 코드는 바꾸지 않는다. 시나리오는 "원본 버전 + 건너뛰기 목록"이고, ID는 `hash(revision, 정렬한 건너뛰기 목록)`이다. 빈 목록은 `base`다.

### 흐름

```mermaid
sequenceDiagram
  participant G as 게임
  participant H as 호스트
  participant O as 오케스트레이터
  participant L as LLM
  participant W as lldb-dap
  G->>H: scenario.skip(target)
  H->>O: scenario.set(skips)
  H-->>H: editor.skipped (흐리게 표시)
  alt 이 시나리오 캐시가 있음
    O-->>H: scenario.changed(cached: true), room.view (캐시)
  else 없음
    O-->>H: scenario.changed(cached: false), room.pending (영향받는 방)
    O->>O: 임시 복사본 변형, 빌드 확인
    O->>L: 영향받는 함수 다시 추론 (건너뛴 곳은 "실행 안 함"으로 알림)
    L-->>O: 전체 흐름 추론
    O-->>H: room.view (estimated)
    O->>W: 변형 빌드로 스냅샷 실행
    W-->>O: 스냅샷
    O-->>H: room.view (검증 결과)
  end
```

- 빌드를 먼저 확인하는 이유는, 빌드가 안 되는 건너뛰기에 LLM 비용을 쓰지 않기 위해서다.
- 영향받는 함수는 세 부류다.
  - 건너뛴 곳이 든 함수
  - 함수 전체를 건너뛰었다면 그 함수를 부르는 함수
  - 다시 추론한 함수의 요약이 바뀌어 위로 전파되는 함수 (early cutoff)
- 시나리오를 바꾸는 동안 앞 시나리오의 작업이 남아 있으면, 추론은 끝까지 돌려 캐시에 남기고 스냅샷 실행은 취소한다.

### 변형 규칙

변형은 오케스트레이터가 tree-sitter AST에서 임시 복사본에만 한다.

| 건너뛸 것 (`kind`) | 바꾸는 방법 |
|---|---|
| `statement` | 그 문장을 `;`로 |
| `statement` 중 초기값이 있는 선언 | 초기값만 뺀다: `int x = f();` → `int x;` |
| `block` (`if`, `for`, `while`, `do`, `switch`, `{ }`) | 통째로 `;` |
| `call` | 호출 식을 `((T)0)`로. `T`는 호출하는 함수의 반환형이다. 반환형이 `void`이고 식 문장이면 `;` |
| `function` | 본문을 `{ return (T)0; }`로. `void`면 `{}` |

- 바꾼 글에는 원래 범위만큼 줄바꿈을 채운다. 그래서 건너뛴 곳 뒤의 줄 번호가 원본과 같다.
- 반환형이 구조체인 호출과 함수는 정적 영값 변수(`static T bb_zero_N;`)를 파일 끝에 두고 그 값을 쓴다. 파일 끝에 두는 것도 앞 줄 번호를 바꾸지 않기 위해서다.
- 건너뛴 곳이 겹치면(블록 안의 문장을 또 건너뜀) 바깥 것만 적용한다. 목록에는 둘 다 남겨서, 바깥 것을 끄면 안쪽 것이 살아난다.
- 반환형을 알 수 없는 호출(선언이 없는 함수 등)은 건너뛸 수 없다고 알린다.
- 변형한 코드가 빌드되지 않으면 `run.notice(error)`로 이유를 보내고 그 건너뛰기를 목록에서 뺀다.

### 추론과 캐시

- 함수 추론 키에 "이 함수 안의 건너뛰기 목록"을 넣는다. 불리는 함수의 건너뛰기는 그 함수의 요약을 통해 반영된다. 그래서 early cutoff가 그대로 동작한다.
- 프롬프트의 대상 함수 블록에서 건너뛴 범위를 `/* SKIPPED: ... */`로 표시하고, 건너뛴 호출은 "반환값 0으로 가정"이라고 적는다.
- 스냅샷 묶음 키는 `hash(빌드에 들어간 원본, 시나리오 ID, 입력 해시, 백엔드 버전, 스냅샷 계획 해시)`다.
- 시나리오를 끄거나 되돌리면 그 시나리오의 캐시를 그대로 쓴다. 이미 본 조합은 다시 실행하지 않는다.

### 화면에 보낼 것

- 함수 전체를 건너뛴 방은 `skipped: 'function'`이다. 그 함수를 부르는 쪽이 건너뛰어서 실행되지 않은 방은 `skipped: 'byCaller'`다.
- 두 경우 모두 주 상태는 `sleeping`이고, 방에 들어가서 건너뛰기를 끌 수 있다.
- 초기값을 뺀 선언의 변수는 실제 값이 쓰레기일 수 있다. 값에 "초기화되지 않음" 표시를 붙인다.

## 11. 외부 입력과 상주 실행

집 안을 자유롭게 다니는 동안 밖에서 입력이 들어오면, 그 입력이 지나간 방들에 불이 켜진다. 플레이어도 프로그램도 멈추지 않는다.

### 상주 실행으로 넘기기

- 스냅샷 실행이 시간 상한에 걸렸을 때 스레드 스택을 본다.
  - 모든 스레드가 `accept`, `recv`, `read`(소켓), `poll`, `select`, `kevent`에 있고 CPU를 거의 쓰지 않으면 끝내지 않는다. 그 실행을 그대로 상주 실행으로 넘긴다.
  - CPU를 계속 쓰면 기다리는 것이 아니라 맴도는 방(15장)이다.
- 기다리는 주소를 `lsof -a -p <pid> -iTCP -sTCP:LISTEN`으로 찾아 `session.state`로 보낸다. `127.0.0.1`이 아니면 `run.notice`로 알린다 (R17.11).
- 그 함수가 든 방은 `waiting`이다. 그 입력으로만 불리는 방은 `sleeping`이고 `sleepReason: 'external'`이다.

### 입력이 들어왔을 때

```mermaid
sequenceDiagram
  participant X as 밖 (curl, nc, 게임의 손님 보내기)
  participant P as 대상 프로그램 (상주, lldb-dap에 붙음)
  participant O as 오케스트레이터
  participant L as LLM
  participant G as 게임
  X->>P: 연결, 데이터
  P-->>O: 추적 훅: recv 데이터, 함수 enter/exit
  O-->>G: input.arrived
  O->>L: 이 입력의 동작 예측 (캐시에 없을 때, 비동기)
  loop 함수에 들어갈 때마다
    O-->>G: room.activated (불 켜짐)
    P-->>O: 브레이크포인트에서 값 읽기 → 바로 계속
    O-->>G: room.view (그 방의 최신 상태)
  end
  P-->>O: 다시 기다림
  L-->>O: 예측 (늦게 와도 됨)
  O-->>G: input.done (예측과 비교: 일치·예상 못 함·빗나감)
```

- 활성화는 추적 훅으로 안다. `native/trace.c`는 함수에 들어가고 나올 때 기록을 남긴다. 오케스트레이터는 이 기록을 `workbench/trace.cjs`처럼 짧은 간격으로 읽는다. 그래서 값을 읽지 않아도 어떤 방이 깼는지 바로 안다.
- 변수 값은 브레이크포인트에서 읽고 바로 계속 실행한다. 멈춰 두지 않는다. 지점마다 hit 수는 도착 번호마다 새로 센다(`maxHits` 3).
- 받은 데이터와 보낸 응답은 추적 훅으로 기록한다. `native/hooks.h`에 `accept`, `recv`, `read`, `send`, `write`를 감싸는 함수를 더한다. 이 함수들은 소켓일 때만 기록한다. 기록은 입력당 64KB까지다 (질문 20).
- 도착 번호는 `accept`가 돌아올 때, 또는 이미 열린 연결에서 `recv`가 데이터를 받을 때 하나 늘린다. 그 뒤 다시 기다리는 함수로 돌아올 때까지의 enter 기록이 그 입력의 경로다.
- 스레드로 처리하는 서버는 여러 입력이 겹칠 수 있다. 스레드 ID로 도착 번호를 나눈다.

### LLM 예측

입력에 대해서도 LLM이 먼저 동작을 예측한다. 예측의 쓰임은 세 가지다.

| 언제 | 무엇을 | 결과 |
|---|---|---|
| 플레이어가 보낼 입력을 써 볼 때 (`input.compose`) | 이 입력으로 깨어날 방과 각 방의 상태 | `input.predicted(draft)`. 보내기 전에 보여 줌 |
| 실제 입력이 도착했을 때 | 같은 예측 (비동기) | 실제 경로와 비교해 `room.activated.predicted`, `input.done.missed` |
| 프로그램을 다시 띄운 뒤 히스토리를 볼 때 | 새 코드에서 그 입력이 어떻게 동작할지 | `input.predicted(id)`. 다시 보내기 전에 보여 줌 |

- 프롬프트는 받은 데이터, 기다리는 함수에서 시작하는 호출 그래프, 그 길의 함수 요약, 처리 함수 코드를 담는다. 함수 추론(6장)의 요약과 캐시를 다시 쓴다.
- 캐시 키는 `hash(받은 데이터, 길에 있는 함수들의 추론 키, 프롬프트 버전, 제공자, 모델)`이다. 같은 입력과 같은 코드면 다시 묻지 않는다.
- 실제 도착 때는 비교를 위해서만 부른다. 비용을 줄이려고, 같은 데이터가 다시 오면 캐시를 쓴다.
- 히스토리 예측은 플레이어가 히스토리를 열 때 최근 3개만 먼저 만들고, 나머지는 고를 때 만든다.

### 입력 히스토리

```ts
interface InputRecord {
  id: string;
  arrival: number;
  revision: string;          // 받았을 때의 코드 버전
  scenario: string;
  at: number;
  from: string;              // "127.0.0.1:53122"
  chunks: { data: string; encoding: 'base64' }[];   // 받은 순서대로
  response?: string;
  path: RoomId[];            // 실제로 깨운 함수
  stale: boolean;            // 지금 코드 버전과 다름
}
```

- 히스토리는 오케스트레이터가 캐시에 저장한다(`objects/`, `index.json`의 `inputs`). 프로젝트당 최근 50개를 남긴다.
- 다시 띄워도 지우지 않는다. 버전이 바뀌면 `stale: true`로 표시한다.
- 다시 보내기(`input.replay`)는 오케스트레이터가 상주 실행의 주소로 연결을 열고, 받은 조각을 같은 순서로 보낸다. 조각 사이 시간 간격은 지키지 않는다 (질문 21). 다시 보낸 입력은 새 도착 번호를 받고 히스토리에 새 항목으로 남는다.
- 자동으로 다시 보내지 않는다. 플레이어가 고른다 (R17.8).

### 다시 띄우기

- 코드 변경, 건너뛰기, 보충 실행이 필요하면 상주 실행을 끝내고 새 빌드로 스냅샷 실행부터 다시 한다. 다시 기다리는 상태가 되면 상주 실행으로 넘긴다.
- 그동안 `session.state(restarting)`을 보내고, 방의 `activity`는 지우지 않고 `revision`으로 구분한다.
- 사용자가 F5로 같은 실행 파일을 디버그하면 포트가 겹친다. 확장 호스트가 `debug.onDidStartDebugSession`을 받으면 상주 실행을 끝내고, `onDidTerminateDebugSession` 뒤에 다시 띄운다.
- 상주 실행은 한 번에 하나다. 시간 상한은 두지 않는다. 대신 CPU 사용과 RSS를 주기적으로 보고, 넘으면 끝낸다.

## 12. 캐시

### 파일 구조

```
.analysis-cache/
  index.json
  objects/
    3f/3f9a...e1.json
    a0/a07c...4b.json
  tmp/            # 쓰기용 임시 파일
```

```jsonc
// index.json
{
  "version": 1,
  "files": { "src/main.c": { "mtime": 1793948988728, "size": 17521, "hash": "..." } },
  "inferences": {
    "<함수 추론 키>": "objects/…"            // 문장별 상태, 요약, 깨우는 조건
  },
  "functions": {
    "<파일>::<함수>": {                      // 함수마다 마지막 추론. 앞부분 재사용과 처음 분석 판단(D11)에 씀
      "key": "<함수 추론 키>",
      "headHash": "…", "depsHash": "…",
      "statements": [{ "id": "0", "hash": "…" }]
    }
  },
  "inputs": ["objects/…"],                   // 입력 히스토리 (최근 50개)
  "scenarios": {
    "base": {
      "revision": "…",
      "skips": [],
      "snapshots": "objects/…",               // 스냅샷 묶음 (보충 실행 결과도 더해짐)
      "status": "complete"
    }
  }
}
```

객체 파일 하나는 `{ kind, key, createdAt, provider?, model?, data }`이다. 파일 이름은 그 내용의 해시다.

### 키

| 객체 | 키에 들어가는 것 |
|---|---|
| 함수 추론 | 함수 본문의 정규화 AST, 이 함수 안의 건너뛰기, 진입 시 상태 요약, 부르는 함수들의 요약, 쓰는 타입·구조체·전역·매크로, 입력 해시(입력을 직접 읽는 함수만), 제공자 ID, 모델 ID, 프롬프트 버전 |
| 스냅샷 묶음 | 빌드에 들어간 원본 전체, 시나리오 ID, 입력 해시, 빌드 옵션, 백엔드 ID와 버전, 스냅샷 계획 해시 |
| 방 설명 | 함수 추론 키 + 그 방 스냅샷 내용의 해시 |
| 입력 예측 | 받은 데이터, 길에 있는 함수들의 추론 키, 프롬프트 버전, 제공자, 모델 |

- "진입 시 상태 요약"은 스냅샷이 있으면 첫 호출의 진입 스냅샷 요약이고, 없으면 `unknown`이다.
  - 이 값은 스냅샷 실행 뒤에 바뀐다. 그래서 진입 상태가 바뀐 함수는 다음 추론 때 다시 묻는다. 처음 열 때 한 번 더 묻지 않도록, 스냅샷 실행 직후에는 다시 추론하지 않는다.
- "입력을 직접 읽는 함수"는 `main`과, `read`, `scanf`, `fgets`, `getline`, `recv`를 부르는 함수다. 나머지 함수는 진입 시 상태 요약으로 입력의 영향을 받는다. 그래서 입력을 바꿔도 영향받는 방만 다시 추론한다.
- 같은 함수 추론 키 안에서 문장별 상태는 `room-state.cjs`처럼 처음 바뀐 최상위 문장 앞까지 다시 쓴다.

### 쓰기와 정리

- 오케스트레이터만 쓴다. 객체는 `tmp/`에 쓴 뒤 `rename`으로 옮긴다. `index.json`도 같은 방식으로 바꾼다.
- 시작할 때 `files`의 mtime과 크기를 비교해, 같으면 그 파일을 다시 파싱하지 않는다.
- `gc`는 `index.json`에서 가리키지 않는 객체와, 남은 `tmp/` 파일을 지운다. 지금 `revision`이 아닌 시나리오는 가장 최근 것 몇 개(기본 20)만 남긴다.

## 13. 대기 처리

### 작업 큐

| 우선순위 | 작업 |
|---|---|
| 0 | 플레이어가 있는 방의 추론, 그 방의 보충 실행, 보내기 전 입력 예측 (`input.compose`) |
| 1 | 지금 방이 부르는 방들의 추론 (prefetch) |
| 2 | 코드 수정이나 시나리오 변경으로 갱신 중인 방의 추론 |
| 3 | 나머지 방의 추론, 방 설명, 도착한 입력의 비교용 예측, 히스토리 예측 |

- 스냅샷 실행은 방 단위가 아니라 프로그램 단위 작업 하나다. 추론과 따로 돈다. 한 번에 하나만 돈다. 상주 실행도 이 한 자리를 차지한다.
- 우선순위는 전체 스냅샷 실행 > 보충 실행이다. 전체 실행이 시작되면 대기 중인 보충 실행은 버린다. 전체 실행 결과에 그 지점이 있을 수 있기 때문이다.
- 플레이어가 방을 떠나면 그 방의 추론 우선순위를 3으로 내린다. 이미 시작한 LLM 호출은 끝까지 돌려 캐시에 남긴다. 버전이 바뀐 작업만 취소한다.
- 동시에 도는 LLM 호출 수는 제공자별로 제한한다. Kiro CLI는 프로세스를 하나씩 띄우므로 기본 2다.

### 시간 상한 (기본값, 확인 필요)

| 작업 | 상한 | 넘기면 |
|---|---|---|
| 빌드 | 30초 | 오류 알림 |
| 스냅샷 실행 | 10초 | 멈추고 그때까지 기록 사용, 해당 방 frozen, "더 기다리기" 제공 |
| 보충 실행 | 10초 | 그때까지의 스냅샷 사용 |
| LLM 호출 | 60초 (Kiro CLI), 30초 (API) | 취소, 한 번 다시 시도, 이후 오류 |

"더 기다리기"를 고르면 상한을 두 배로 늘려 그 작업만 다시 돌린다.

## 14. 병목 처리

| 상황 | 스냅샷 실행 때 | 게임에 보낼 것 |
|---|---|---|
| `sleep`, `usleep`, `nanosleep` | `native/hooks.h`의 `bb_sleep`, `bb_nanosleep`이 환경 변수 `BOOBUG_FAST_SLEEP=1`일 때 바로 돌아오고, 요청된 시간을 추적 기록에 남긴다. `sleep()`은 아직 감싸지 않았으므로 `bb_sleep`처럼 더한다 | `fastForward` 알림과 `clock.sleptMs`, "시간·스레드 순서가 실제와 다를 수 있음" |
| 네트워크, 입력 대기 | stdin은 입력 파일. 소켓에서 기다리면 상주 실행으로 넘긴다 (11장). 밖으로 나가는 연결은 막지 못한다. 데모 프로그램은 밖으로 연결하지 않는다 | `waiting` 방, `session.state` |
| 락, `pthread_join` | 시간 상한. 상한에서 프로그램을 멈추고 스레드마다 스택을 읽는다. macOS의 mutex는 소유자를 읽기 어려워서, 모든 스레드가 잠금·join 대기 함수에 있으면 교착 상태로 본다. 추적 훅(`bb_join`, `bb_cond_wait`)의 기록을 함께 쓴다 | 서로를 기다리면 `deadlock` 알림과 관련 방 |
| 무거운 계산 | 브레이크포인트는 계획 지점에만. 반복은 처음 3회만 기록하고 `ignore`로 건너뜀. 무거운 구간 뒤 상태를 체크포인트로 저장 | `heavy` badge와 진행 카운터 |
| 최후의 수단 | LLDB `thread return`으로 함수를 건너뜀 | 그 뒤 지점은 "도달 못 함" |

- 반복문 안에는 조건부 브레이크포인트를 걸지 않는다. 지점마다 hit 수를 세서 `maxHits`를 넘으면 그 브레이크포인트를 끈다.

## 15. 느린 코드 분석

1. 스냅샷 실행이 상한에 걸리면 워커가 100ms 간격으로 2초 동안 프로그램을 잠깐 멈추고(DAP `pause`) 모든 스레드의 스택을 읽는다.
2. 가장 많이 나온 함수와 반복문을 찾는다.
3. 그 반복문의 반복 변수를 몇 번 읽는다.
   - 계속 바뀌면 `slow`(맴돎)로 본다.
   - 지역 변수 전체가 같은 값으로 되풀이되면 `loop?`(무한 루프 의심)로 본다.
4. 데모에 입력 생성기가 있으면 n=10, 20, 40으로 실행 시간을 재서 증가율을 `timing.growth`로 보낸다.
5. LLM이 그 함수의 코드와 측정값으로 원인과 개선 방향을 설명한다(`description`).
6. 코드를 고치면 9장 흐름으로 다시 돌고, 맴돌던 방이 awake가 되면 그 사실을 보낸다.

## 16. 디버거 인터페이스

```ts
interface DebuggerBackend {
  id: 'lldb' | 'gdb';
  capabilities(): Promise<{ hardwareWatchpoints: number; version: string }>;
  // 한 번 실행하면서 계획 지점마다 멈추고 스냅샷을 보낸다. 시간 상한이면 sample을 돌리고 끝낸다.
  run(req: RunRequest, plan: SnapshotPlan[], signal: AbortSignal): AsyncIterable<CaptureEvent>;
}

interface RunRequest {
  exe: string;                 // src/build.cjs가 만든 실행 파일
  args: string[];
  cwd: string;                 // 프로젝트 복사본
  stdinFile: string;
  env: Record<string, string>; // BOOBUG_FAST_SLEEP 등
  limits: Limits;
  sampleOnLimit?: { intervalMs: number; durationMs: number };
}
interface Limits { wallMs: number; memoryMb: number }
interface StackSample { at: number; thread: number; frames: { fn: string; location: CodeLocation }[] }
type CaptureEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'output'; stream: 'stdout' | 'stderr'; text: string }
  | { type: 'path'; thread: number; fn: string }
  | { type: 'limit'; reason: 'time' | 'memory'; samples?: StackSample[] }
  | { type: 'done'; exitCode?: number; deterministic: boolean };
```

| 백엔드 | 어디서 | 제어 | 이 작업에서 |
|---|---|---|---|
| `lldb` | macOS | `xcrun lldb-dap` + DAP (`src/dap.cjs`) | 만든다 (기본) |
| `gdb` | Linux | GDB/MI (`gdb --interpreter=mi3`) | 만들지 않음. 인터페이스만 맞춘다 |

`lldb` 백엔드가 DAP로 하는 일은 다음과 같다.
- `launch`할 때 `cwd`, `env`를 넘긴다. stdin 입력 파일은 `initCommands: ['settings set target.input-path "<파일>"']`로 넘긴다. launch의 `stdio` 옵션은 이 버전(lldb-2103)에서 입력이 들어가지 않았다(E0).
- 프로그램 출력은 DAP `output` 이벤트로 온다. 줄 끝이 `\r\n`이다(가상 터미널).
- 계획 지점마다 `setBreakpoints`로 줄 브레이크포인트를 건다. 줄은 위치 모델로 그때의 소스에서 계산한다.
- 멈추면(`stopped`) `stackTrace`, `scopes`, `variables`로 스냅샷을 만들고 `continue`한다. 기존 `captureStop`과 같은 순서다.
- hit 수가 `maxHits`를 넘은 지점은 `setBreakpoints`에서 뺀다.
- 시간 상한이면 `pause`로 샘플을 읽고 `terminate`한다. 메모리는 대상 프로세스의 RSS를 주기적으로 보고 넘으면 끝낸다.

모든 백엔드는 같은 `Snapshot` 모양을 돌려준다. 변수 값은 디버거가 보여 주는 글자 그대로 512자까지 담는다.

E0 확인 결과 (lldb-2103, Apple Silicon):
- 작은 프로그램에서 빌드(`src/build.cjs`, ASan 포함) 0.3초, 실행과 스냅샷 2곳 0.5초였다.
- `lldb-dap` 두 개를 동시에 띄워도 둘 다 정상으로 끝났다. 사용자의 F5 세션과 같은 상황이다.
- 실행 전후로 맨 앞 앱이 바뀌지 않았다. 창이나 포커스를 가져가지 않는다.
- 이 Mac은 방화벽이 꺼져 있어 방화벽 창은 확인하지 못했다.

## 17. LLM 제공자 인터페이스

```ts
interface LlmProvider {
  id: 'openai-api' | 'anthropic-api' | 'codex-cli' | 'claude-code-cli' | 'kiro-cli';
  kind: 'api' | 'cli';
  capabilities(): Promise<{ promptCache: 'explicit' | 'automatic' | 'none'; jsonSchema: boolean; available: boolean; reason?: string }>;
  complete(req: {
    task: 'infer' | 'predictInput' | 'describe' | 'complexity';
    blocks: PromptBlock[];       // 안정된 것부터
    schema: object;              // 기대하는 JSON 모양
    model?: string;
    maxOutputTokens: number;
    timeoutMs: number;
    signal: AbortSignal;
  }): Promise<{ text: string; usage?: { inputTokens?: number; outputTokens?: number; cachedTokens?: number }; ms: number }>;
}
```

| 제공자 | 호출 | 인증 | 프롬프트 캐시 | 확인할 것 |
|---|---|---|---|---|
| OpenAI API | HTTPS (`fetch`) | `OPENAI_API_KEY` 또는 SecretStorage | 앞부분 자동 | 구조화 출력(JSON schema) 사용 방식 |
| Claude API | HTTPS (`fetch`) | `ANTHROPIC_API_KEY` 또는 SecretStorage | 블록에 직접 표시 | 블록마다 캐시 표시를 거는 위치 |
| Codex | `codex exec` (자식 프로세스) | 사용자의 Codex 로그인 | 없음 | 읽기 전용·도구 금지 옵션, JSON 출력 옵션 |
| Claude Code | `claude -p` (자식 프로세스) | 사용자의 Claude Code 로그인 | 없음 | 도구 금지 옵션, JSON 출력 옵션 |
| Kiro CLI (데모 기본) | `kiro-cli chat --v3 --no-interactive --agent boobug-infer`, 프롬프트는 stdin | `kiro-cli login` 또는 `KIRO_API_KEY` | 없음 | 확인함 (아래) |

Kiro CLI E0 확인 결과 (kiro-cli 3.5.0):
- 짧은 프롬프트 한 번에 4.7초 걸렸다. 답은 stdout, 로그는 stderr로 나온다.
- 도구를 허용하지 않아도 셸 실행과 파일 쓰기만 막히고, **파일 읽기 도구는 승인 없이 돈다**. 사용자 코드의 주석에 든 지시로 다른 파일 내용이 LLM에 나갈 수 있다.
- 그래서 매번 새 임시 폴더에 에이전트 설정을 두고 `--agent`로 부른다. 두 설정 모두 실제로 시험했다.

| 언제 (D11) | 에이전트 | 임시 폴더 | 설정 |
|---|---|---|---|
| 처음 분석 (`index.json`에 그 함수 기록 없음) | `boobug-explore` | 프로젝트 파일 복사본 | `"tools": ["read"]`. `fs_read`를 `./**`만 허용하고, 비밀 파일과 폴더 밖(`**`에서 `./**` 제외)은 거부 |
| 그 뒤 | `boobug-infer` | 비어 있음 | `"tools": []`. `fs_read` 전부 거부 |

- 시험 결과: 읽기 전용 설정은 폴더 안 파일을 읽고 `/etc/hosts`는 `denied`였다. 도구 없음 설정은 파일을 읽지 못했다.
- V3는 예전 키(`allowedTools`)만 있고 `permissions`가 없는 설정을 무시할 수 있어서, `permissions`로 쓴다.
- 처음 분석에는 프롬프트에 `WORKSPACE:` 블록을 더해 읽을 수 있는 파일 이름을 알려 준다. 함수 2개 예제에서 처음 분석은 14초, 고친 뒤 다시 추론은 6초였다.
- 답 앞에 설명 글이 붙고 JSON이 코드 블록 안에 올 수 있다. 응답에서 JSON을 찾아 꺼내야 한다.

공통 규칙은 다음과 같다.
- **CLI 실행:** 셸 없이 `execFile`로 실행한다. 작업 폴더는 매번 새로 만든 빈 임시 폴더이고, 프롬프트는 stdin으로 넘긴다. 플레이어의 프로젝트 경로는 넘기지 않는다. 시간 상한이 지나면 프로세스를 끝낸다.
- **CLI 블록 처리:** CLI는 블록을 하나의 글로 이어 붙인다. 이때 블록 사이에 표시 줄(`### TYPES` 등)을 넣는다.
- **응답 검사:** 응답에서 JSON을 꺼내 `schema`로 검사한다. 코드 블록 안에 있어도 받는다. 틀리면 "JSON만 다시" 요청을 한 번 보내고, 그래도 틀리면 오류로 처리한다.
- **키 보관:** 키는 환경 변수나 SecretStorage에서만 읽는다. 로그, 캐시, 오류 메시지에 키를 남기지 않는다.
- **호출 기록:** 호출마다 제공자, 모델, 걸린 시간, 토큰 수를 남긴다. 비용 상한(질문 12)을 넘기면 새 호출을 막고 캐시와 기본 지점(6장의 `entry`, `declaration`, `call`, `return`)만 쓴다.

## 18. 실행 격리 (macOS)

macOS에는 컨테이너가 없으므로 아래로 피해를 줄인다. 대상 프로그램은 플레이어 권한으로 돈다(질문 1).
- 실행마다 프로젝트를 임시 폴더에 복사하고 그 폴더를 작업 폴더로 쓴다. 끝나면 지운다.
- 빌드 결과는 F5 디버그와 다른 임시 폴더에 쓴다.
- `lldb-dap`은 `nice -n 10`으로 띄운다. 대상 프로그램도 이 우선순위를 물려받는다.
- 시간 상한이 지나면 `terminate`를 보내고, 끝나지 않으면 `lldb-dap` 프로세스 그룹 전체를 끝낸다.
- 메모리는 RSS를 주기적으로 보고 상한을 넘으면 끝낸다. macOS는 메모리 크기 제한(`RLIMIT_AS`)을 지키지 않기 때문이다.
- 네트워크는 막지 못한다. 상주 실행 동안 프로그램은 실제 연결을 받는다. 데모 프로그램은 `127.0.0.1`에만 bind한다.

## 19. 오류 처리

| 상황 | 처리 |
|---|---|
| 빌드 실패 | 마지막 성공 스냅샷 묶음을 유지. 오류를 `run.notice(error)`로 보내고, 실패한 버전의 방은 `pending`을 풀고 이전 상태를 보여 줌 |
| `lldb-dap` 없음 (Xcode Command Line Tools 없음) | 정적 분석과 추론만으로 동작하고 알림 |
| Kiro CLI 없음 / 로그인 안 됨 | 기본 지점만으로 스냅샷 실행. 값은 `recorded`만. 잠든 방은 "정보 없음". 설치·로그인 방법을 알림 |
| 건너뛰기 변형이 빌드되지 않음 | 그 건너뛰기를 목록에서 빼고 이유를 알림. 앞 시나리오 유지 |
| 응답 모양 오류 | 한 번 다시 묻고, 이후 오류. 캐시하지 않음 |
| 문법 오류가 있는 코드 | 다시 실행하지 않음. 마지막 성공 상태 유지 |
| 지난 버전의 결과 | 버림 |

## 20. 위험과 한계

- **재생 없음:** 다시 실행하거나 보충 실행할 때 스레드 장면이 처음과 다를 수 있다. 시연 영상은 같은 결과가 나온 실행으로 찍어야 한다.
- **부작용:** 실행마다 실제로 일어난다. 프로젝트 복사본으로 파일 쪽은 막지만, 네트워크와 프로젝트 밖 경로에 쓰는 것은 막지 못한다.
- **방화벽 창:** 프로그램이 `127.0.0.1`이 아닌 주소에 bind하면 macOS 방화벽이 허용 창을 띄울 수 있다. 포커스를 가져가는 문제(R2.7)라서 E0에서 확인한다.
- **상주 실행의 재현성:** 같은 입력이라도 도착 시간과 스레드 순서에 따라 결과가 다를 수 있다. 상주 실행의 스냅샷에는 `deterministic: false`를 붙인다.
- **브레이크포인트에서 멈춘 시간:** 스레드 프로그램은 멈춰 있는 동안 다른 스레드의 진행이 달라질 수 있다. 계획 지점 수를 적게 유지한다.
- **LLM 추론과 설명:** 틀릴 수 있다. 화면은 출처를 늘 구분해야 하고, 실제 값이 있으면 그 값을 우선한다.
- **sleep 건너뛰기:** 시간에 의존하는 코드의 결과가 바뀔 수 있다.
- **CLI 제공자의 출력 형식:** 버전에 따라 바뀔 수 있다. 응답 검사로 막지만, 깨지면 그 제공자는 쓸 수 없음으로 표시한다.
