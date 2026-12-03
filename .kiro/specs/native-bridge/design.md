# Design Document

## Overview

이 설계는 이미 있는 브리지 코드를 기준으로 구조, 계약, 한계를 적는다. 새로 만드는 부분은 "남은 작업"에 있는 것뿐이다. 요구사항은 `requirements.md`다.

브리지는 두 가지 실행을 한다.

- **기록 실행(Native_Run)**: 프로그램을 처음부터 끝까지 한 줄씩 돌려 Tape를 만든다. `POST /bridge/run`.
- **live 세션(Live_Session)**: lldb-dap을 멈춘 채로 들고 있고, 명령마다 진행한다. `POST /bridge/live/*`. C 파일의 Start Debug는 브리지가 있으면 이쪽으로 시작한다.

둘 다 결과를 `NativeStep[]`로 돌려주고, `src/state/native/to-session.ts`가 해석기와 같은 `Session`으로 바꾼다. 에디터, 수첩, 타임라인, 맵은 Native_Session인지 모르고 읽는다. 되감기는 Tape를 읽기만 한다.

새 라이브러리는 없다. Node 내장 모듈(`child_process`, `fs/promises`)과 직접 짠 DAP 클라이언트(`dap.ts`)만 쓴다.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    APP[app.tsx<br/>live 제어 · 콘솔 명령]
    SA[state/session-actions.ts<br/>runNative · reset · resume]
    NR[state/native/<br/>native-run.ts · to-session.ts · protocol.ts]
    PB[platform/bridge.ts<br/>fetch + X-BooBug]
  end
  subgraph DevServer["Vite dev server (Node)"]
    PL[server/bridge/plugin.ts<br/>신뢰 검사 · 한 번에 하나]
    TR[trace.ts<br/>컴파일 · 기록 실행]
    LS[live-session.ts<br/>LiveLldbManager]
    DAP[dap.ts<br/>DAP 클라이언트]
  end
  APP --> PB
  SA --> NR
  SA -- NativeRunner --> PB
  PB -- /bridge/* --> PL
  PL --> TR
  PL --> LS
  TR --> DAP
  LS --> DAP
  TR & LS -- spawn --> TOOLS[(clang · nm · lldb-dap)]
  PB -- NativeRunResult / LiveSessionResult --> NR
```

### 폴더와 경계

| 파일 | 실행 위치 | 하는 일 |
|---|---|---|
| `server/bridge/plugin.ts` | Node | Vite 플러그인. `/bridge` 경로, 신뢰 검사, 본문 크기 제한, 요청 모양 검사, 작업 줄 세우기 |
| `server/bridge/trace.ts` | Node | 도구 찾기, 경로 검사, 프로젝트 컴파일·링크, 기록 실행, clang 진단 파싱, lldb 값 파싱 |
| `server/bridge/live-session.ts` | Node | `LiveLldbManager`: live 세션 하나, 명령, 다시 들어가기, 유휴 종료 |
| `server/bridge/dap.ts` | Node | `Content-Length` 틀의 JSON을 stdio로 주고받는 DAP 클라이언트 |
| `server/bridge/heap-shim.ts` | Node (C 소스 문자열) | `malloc`/`calloc`/`realloc`/`free` 감싸개 |
| `src/state/native/protocol.ts` | 둘 다 | 브라우저와 브리지가 주고받는 형식. 순수 데이터 |
| `src/state/native/native-run.ts` | 브라우저, Node 테스트 | 요청 만들기(진입 파일, 형제 파일, argv), 결과 적용, 진단 변환, `wantsNative` |
| `src/state/native/to-session.ts` | 브라우저, Node 테스트 | `nativeSession`, `liveNativeSession`, `appendLiveSteps`, `functionsOf` |
| `src/platform/bridge.ts` | 브라우저 | `fetch` 클라이언트. `NativeRunner` 구현 |
| `src/app.tsx` | 브라우저 | live 세션 ID, 시작·명령·다시 들어가기, 콘솔 명령 해석 (남은 작업 3에서 옮김) |

`server/`는 `src/state/native/protocol.ts`의 타입만 import한다. `src/state/native/`는 Node나 DOM을 import하지 않는다(A1). `protocol.ts`는 `src/state/` 아래에 있으므로 계약이다. 바꾸는 PR은 `[계약]`을 붙인다(C1).

## 엔드포인트

모든 요청에 `X-BooBug: 1`이 있어야 한다. 응답은 JSON이고 `Cache-Control: no-store`다.

| 메서드, 경로 | 본문 | 응답 |
|---|---|---|
| `GET /bridge/health` | 없음 | `NativeHealth { clang, lldbDap }` |
| `POST /bridge/run` | `NativeRunRequest` | `NativeRunResult` |
| `POST /bridge/live/start` | `LiveStartRequest { request, breakpoints?, target?, targetStep? }` | `LiveSessionResult` |
| `POST /bridge/live/command` | `LiveCommandRequest { sessionId, command }` | `LiveSessionResult` |
| `POST /bridge/live/stop` | `{ sessionId? }` | `{ ok: true }` |

오류 응답은 `403 Forbidden`(신뢰 검사), `400 Bad JSON`/`Bad request`, `404 Not found`, `500`(처리 중 예외)이다. 컴파일 실패와 도구 없음은 `200`에 `ok: false`와 `stage`(`compile`, `bridge`, `command`)로 돌려준다.

`run`, `live/start`, `live/command`는 모듈 변수 `running` 프로미스에 줄을 선다. 한 번에 하나만 돈다.

## 컴파일 (`compileProject`)

1. 임시 폴더 `boobug-run-*` 또는 `boobug-live-*`를 만들고 `realpath`로 푼다. macOS의 `/var`는 `/private/var`이고 LLDB는 푼 경로를 보고하기 때문이다.
2. 파일마다 `safePath`를 통과한 것만 `work/src/<path>`에 쓴다.
3. `boobug_hooks.h`, `boobug_hooks.c`를 쓴다.
4. main 파일을 `-c`로 컴파일한다. 실패하면 `parseDiagnostics`로 main 파일의 진단만 돌려준다.
5. `main`을 정의하지 않은 다른 `.c` 파일을 컴파일한다. main과 같은 폴더가 먼저이고, 그다음은 코드 포인트 순이다. 그래서 `list.c`가 `list_bonus.c`보다 앞선다. 실패한 파일은 건너뛰고 첫 오류를 기억한다.
6. `nm -g`로 기호를 읽고 `pickObjects`로 링크할 목적 파일을 고른다. main에 아직 없는 기호를 정의하는 첫 파일을 더하되, 이미 정의된 기호를 다시 정의하는 파일은 뺀다(보너스 복사본).
7. 링크한다. 실패하면 없는 기호(최대 다섯 개)와 건너뛴 파일의 오류를 요약한다.

clang 옵션: `-g -O0 -fno-omit-frame-pointer -fno-color-diagnostics -Wall -iquote <src> -iquote <main 폴더> -include boobug_hooks.h`.

## 기록 실행 (`trace`)

DAP 순서: `initialize` → `launch`(`stopOnEntry: false`, `stdio: [stdin 파일, null, null]`, 환경 변수 `BOOBUG_HEAP`, `step-avoid-regexp ^(bb_|__)`) → `initialized` → `setFunctionBreakpoints(main)` → `configurationDone`.

멈출 때마다 다음 규칙으로 처리한다.

| 멈춘 이유와 위치 | 처리 |
|---|---|
| `exited`, `terminated` | `status: 'terminated'`, 종료 코드 |
| `exception`, `signal`, 그 밖의 이유 | 스냅숏 하나를 남기고 `status: 'error'`, 설명, 맨 위 사용자 프레임 줄 |
| 사용자 프레임이 없음(main이 반환함) | `continue` |
| 맨 위 프레임이 라이브러리 | `stepOut` (실패하면 `continue`) |
| 사용자 코드 | 스냅숏을 남기고 `stepIn`(줄 단위) |

스냅숏은 사용자 프레임마다 `scopes`에서 이름에 `local`이 든 범위의 `variables`를 읽는다. 값은 `toValue`가 정수, `0x` 주소, 문자(`97 'a'`, `'a'`)를 `num`으로 바꾸고 나머지는 `num: null`이다. 힙 사건은 `heap.log`를 지난번 읽은 위치부터 읽는다. 출력은 DAP `output` 이벤트(stdout, stderr)를 모은다. 마지막 멈춤 뒤에 생긴 출력과 힙 사건은 마지막 스냅숏에 붙인다.

한도: 3,000단계(`DEFAULT_MAX_STEPS`, 요청의 `maxSteps`로 바꿀 수 있음), 60초(`RUN_TIMEOUT_MS`), 컴파일 명령마다 30초, 출력 버퍼 4 MB.

## live 세션 (`LiveLldbManager`)

- 세션은 하나다. `start`는 먼저 `stop()`을 부른다. ID는 `live-<번호>`다.
- 시작:
  - `target`이 있으면 그 파일과 줄에 `hitCondition` 임시 브레이크포인트만 건다. 멈추면 지우고 사용자 브레이크포인트를 다시 건다.
  - `target`이 없으면 `main` 함수 브레이크포인트와 사용자 브레이크포인트를 건다. 그다음 `targetStep`까지 `stepIn`한다.
- 명령과 DAP 요청:

| 명령 | DAP |
|---|---|
| `step in` / `over` / `out` / `continue` | `stepIn` / `next` / `stepOut` / `continue` |
| `jump N` | `evaluate` repl `thread jump --line N` (같은 함수 안만) |
| `until N` | `evaluate` repl `thread until N` |
| `return [v]` | `evaluate` repl `thread return [v]` |
| `expr e` | `evaluate` repl `e` |
| `breakpoints` | 파일마다 `setBreakpoints`. 전에 걸었던 파일은 빈 목록으로 지운다 |

- 멈춘 뒤 처리(`settleStop`)는 기록 실행과 같은 규칙이고, 라이브러리 안에서 최대 16번까지 빠져나온다.
- 명령이 오면 10분 유휴 타이머를 다시 맞춘다. 타이머가 끝나거나 개발 서버가 닫히면 `disconnect(terminateDebuggee)` 후 프로세스를 끝내고 임시 폴더를 지운다.

### 브라우저 쪽 (`app.tsx`)

- `liveId`는 React 상태와 ref에 있다. 스토어에는 없다(남은 작업 3).
- `onStartDebug`: 해석기 세션을 만든 뒤, 브리지가 있으면 `startLiveAt({ targetStep: 0 })`.
- 툴바와 F 키: `liveId`가 있으면 live 명령을, 없으면 해석기 액션을 부른다. Run to end는 브레이크포인트를 비우고 `continue`한다. Reset은 `startLiveAt({ targetStep: 0 })`.
- 브레이크포인트가 바뀌면 `effect`가 `breakpoints` 명령을 보낸다.
- 다시 들어가기(`onReenter`): Tape 0..step에서 같은 파일·줄에 도착한 횟수를 세어 `target.hitCount`로 보낸다. 파일이나 줄이 없으면 `targetStep`을 쓴다.
- 결과: 시작은 `liveNativeSession`(마지막 단계 선택), 명령은 `appendLiveSteps`(선택 단계 뒤를 버리고 붙임). `actions.replaceSession`으로 스토어에 넣는다.

## 세션 변환 (`to-session.ts`)

| NativeStep | Snapshot |
|---|---|
| `frames`(아래부터) | `frames`. `vars`는 `num`이 안전한 정수인 값만. `0x` 주소가 살아 있는 블록이면 블록 번호 |
| `heap` 사건 | `heap` 블록 목록. alloc은 새 번호(1부터), free는 주소로 찾아 `freed: true`. 모르는 주소의 free는 무시 |
| 맨 위 프레임 `file`, `line` | `file`, `line` |
| `output` | `stdout` 누적(`\r\n` → `\n`) |
| `end` | 마지막 Snapshot. `terminated`면 `returnValue = exitCode`, `error`면 `error { line, message }`와 마지막 프레임 |

`functionsOf`는 줄 맨 앞의 `이름(...) {`(중괄호는 다음 줄이어도 됨)를 함수 정의로 본다. 키워드, 들여쓴 줄, 전처리 줄, 원형 선언은 뺀다. 본문은 비워 둔다. 맵은 이름만 쓴다. `main`이 없으면 더한다.

## 보안

브리지는 요청한 C 코드를 사용자 권한으로 컴파일하고 실행한다. 샌드박스는 없다. 그래서 요청을 보낼 수 있는 쪽을 좁힌다.

- **다른 웹 페이지**: `X-BooBug` 헤더는 단순 요청이 아니라서 브라우저가 CORS 사전 요청을 보낸다. 브리지는 사전 요청을 허락하지 않는다. `Origin`이 있으면 호스트가 `127.0.0.1`이나 `localhost`이고 `Host` 헤더와 같아야 한다. DNS 리바인딩은 이 비교로 막는다.
- **같은 컴퓨터의 다른 프로세스**: `Origin` 없이 헤더만 붙여 보낼 수 있다. 같은 사용자 권한이라 새 권한을 주지는 않는다.
- **네트워크**: 개발 서버는 `127.0.0.1`에서만 듣는다. `pnpm dev --host`로 띄우면 같은 네트워크의 누구나 `Origin` 없이 요청할 수 있다. 원격 주소 검사가 없다(남은 작업 1).
- **live `expr`과 repl 명령**: `evaluate`의 repl 문맥은 LLDB 명령도 실행한다(예: `platform shell`). 이미 임의의 C를 실행할 수 있는 요청자에게 주는 것이라 권한이 늘지는 않는다. 다만 `/live/command`는 `command`가 객체인지만 보고 모양은 검사하지 않는다(남은 작업 1).
- **파일 경로**: `safePath`가 절대 경로, `\`, 빈 조각, `.`, `..`를 막는다. 임시 폴더는 실행마다 지운다.
- **사용자가 연 폴더**: 남이 만든 폴더를 열고 Start Debug를 누르면 그 코드가 실행된다. 터미널에서 `make run`을 하는 것과 같은 위험이다. 화면에 경고는 없다.

## Error Handling

| 상황 | 브리지 응답 | 화면 |
|---|---|---|
| clang 없음 | `stage: 'bridge'`, `clang was not found on this computer.` | 상태 줄과 콘솔 `LLDB error: …` |
| lldb-dap 없음 | `stage: 'bridge'`, `lldb-dap was not found (install Xcode or LLVM).` | 같음 |
| 컴파일·링크 실패 | `stage: 'compile'`, 진단 | 편집 모드, 해당 파일 밑줄, 첫 오류 |
| 프로그램 충돌 | `ok: true`, `end.status: 'error'` | 마지막 Snapshot의 오류 줄과 설명 |
| 단계·시간 한도 | `ok: true`, `end.status: 'error'`, `Step limit reached` | 같음 |
| 끝난 세션에 명령 | `stage: 'command'` | 콘솔 메시지 |
| HTTP 오류 | `Bridge answered <status>` | 상태 줄 |

## 알려진 한계와 부채

- **Resume with edits**: 브리지 실행은 처음부터 다시 돈다(N1). 해석기의 "고친 문장 앞까지 유지"는 안 된다.
- **변수 종류**: 정수와 힙 블록 포인터만 보인다(N4).
- **OS**: heap shim이 POSIX다(N3).
- **도구 캐시**: `tools()` 결과는 서버가 살아 있는 동안 유지된다. 개발 서버를 띄운 뒤 clang을 설치하면 서버를 다시 띄워야 한다.
- **중복 코드**: `trace.ts`와 `live-session.ts`는 힙 읽기, 스냅숏, 멈춤 처리가 거의 같다. `to-session.ts`의 세 함수도 Snapshot 만드는 부분이 같다.
- **진실은 한 곳**: live 세션 ID와 시작·명령 흐름이 `app.tsx`에 있다. 스토어 밖에 상태가 있고 Node에서 테스트할 수 없다.
- **주석의 문서 참조**: `protocol.ts`, `live-session.ts` 주석이 `boobug-game-concept.md §6-x`를 가리키는데, 그 파일은 저장소에 없다(`Claude outputs/`는 git 밖).

## Correctness Properties

속성 테스트는 fast-check 4.11.0으로 100회 이상 돌리고, 주석 `// Feature: native-bridge, Property N: ...`을 단다.

1. **힙 번호 일관성**: 임의의 alloc/free 사건 순서에서 `nativeSession`의 블록 번호는 1부터 빈틈없이 늘고, 해제된 블록은 다시 살아나지 않으며, 마지막 Snapshot의 살아 있는 블록 수는 짝이 맞지 않는 alloc 수와 같다.
2. **되감기는 읽기만 한다**: 임의의 Native_Session에서 단계를 고르는 것은 `log`를 바꾸지 않는다.
3. **붙이기는 선택 뒤를 버린다**: `appendLiveSteps(session, …, steps)` 결과의 앞부분은 `session.log[0..selected]`와 같고, 길이는 `selected + 1 + steps.length (+1 if end)`다.
4. **경로 검사**: `safePath`가 받은 경로를 `work/src`에 이으면 항상 `work/src` 안이다.
5. **신뢰 검사**: `X-BooBug`가 없거나, `Origin` 호스트가 `Host`와 다르거나 loopback이 아니면 `isTrustedRequest`는 `false`다.

## Testing Strategy

- **단위 테스트**(지금 있음, `server/bridge/bridge.test.ts`, `src/state/native/to-session.test.ts`): 신뢰 검사, clang 진단, lldb 값, `nm` 파싱, 목적 파일 고르기, `functionsOf`, 진단 밑줄, Tape 되감기.
- **도구가 필요한 테스트**(지금 있음): 실제 C 실행과 세션 변환, 컴파일 오류 줄, 충돌, 폴더 프로그램 링크, live `targetStep`·`expr`·`jump`, `hitCondition` 다시 들어가기와 Continue 브레이크포인트. `clang`이나 `lldb-dap`이 없으면 `t.skip`한다. 2026-11-29 macOS(Apple clang 21)에서 14개 모두 통과했다.
- **남은 것**: `liveNativeSession`, `appendLiveSteps` 단위 테스트, 위 속성 1–5, 요청 모양 검사 테스트, live 제어를 옮긴 뒤 그 액션 테스트.
- 브라우저 확인은 PR 설명에 수동 절차로 적는다(G5). `scripts/e2e.sh`가 pre-push에서 돈다.
