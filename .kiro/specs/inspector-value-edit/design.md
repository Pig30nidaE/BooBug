# Design Document

## Overview

세 기능이다. 모두 멈춰 있는 live LLDB 프로세스의 지금 상태만 바꾸는 **런타임 행동**이다(README 핵심 원칙 2). 소스, `Session.source`, 에디터 텍스트, 브레이크포인트는 바뀌지 않는다. C는 clang + lldb-dap으로만 돌므로(2026-11-29 결정) 전부 live 세션(START DEBUG)에서만 된다.

1. **값 고치기**: Inspector Variables 탭의 값 칸(스칼라, 포인터, 구조체 필드, 배열 원소)을 C 식으로 고친다. Bridge가 멈춘 프레임에서 그 식을 계산해 대상에 넣고(DAP `evaluate`), 상태를 다시 읽어 새 단계로 돌려준다.
2. **메모리 쓰기**: Heap 탭에서 관측한 블록 바이트를 16진수로 덮거나, 주소 편집기로 주소에 바이트를 쓴다. Bridge가 쓰는 범위 전체가 자기의 마지막 상태 읽기로 정한 Writable_Range 하나 안에 있을 때만 쓴다(DAP `writeMemory`).
3. **`I` 키**: Inspector를 켜고 끈다. 왼쪽 아이콘 바 버튼과 같은 `toggle('inspector')`를 부른다.

바꾼 뒤 Bridge는 멈춘 프로세스를 관측 한도(깊이 2, 노드마다 자식 12개, 프레임마다 64개, 최근 살아 있는 블록 6개에서 각각 최대 32바이트) 안에서 다시 읽어 한 단계를 돌려준다. 앱은 그 단계를 테이프 끝에 붙이고 고른다. 되감기는 테이프를 읽기만 한다. 콘솔에는 같은 일을 하는 LLDB 명령을 찍는다.

계약이 바뀐다. `src/state/native/protocol.ts`의 `LiveCommand`에 `setValue`와 `writeMemory`를 더하고, `src/state/value-edit.ts`·`src/state/mem-edit.ts`를 새로 만들며, `src/state/keys.ts`에 `KeyI`를 더한다. PR 제목에 `[계약]`을 붙인다(C1).

### V1 결정: 어떻게 바꾸나

**값 고치기 — DAP `evaluate`(선택한 프레임의 `frameId`, 비 repl 문맥)로 `(<Value_Path>) = (<Value_Expression>)`을 계산한다.**

요구사항이 값 식(`n + 1`, `&other`), 포인터 재지정, 구조체 필드(`s.a`), 배열 원소(`arr[2]`)를 요구하므로, 이름 하나와 값 글자만 받는 DAP `setVariable`로는 부족하다. 세 길을 견줬다.

| 기준 | `setVariable` (프레임 Locals 참조 + 이름 + 값) | `evaluate` repl 문맥 (`context: 'repl'`) | `evaluate` 식 문맥 (`context: 'watch'`, `frameId`) |
|---|---|---|---|
| 필드·원소 | 자식 `variablesReference`를 또 받아야 하고, 그 참조는 프로세스가 움직이면 무효다 | `s.a = 1`을 식으로 받는다 | `(s.a) = (1)`을 식으로 받는다 |
| 값 식 | lldb-dap은 C 값 글자만 받고 식(`n + 1`, `true`)은 거절한다([llvm-project#112597](https://github.com/llvm/llvm-project/issues/112597)) | 아무 식이나 받는다 | C 식 전체를 받는다 |
| 명령 이름 해석(3.5) | 해당 없음 | repl 문맥은 `n`, `c`, `s`, `p`를 LLDB 명령으로 읽는다 | 식 문맥은 글자를 C 식으로만 읽어 변수 이름으로 본다 |
| 프레임(2.6) | Locals 참조가 프레임을 고른다 | `frameId`로 고른다 | `frameId`로 고른다 |
| 다른 상태 변경 막기(D6) | 값 글자가 다른 변수를 못 바꾼다 | `0, y=3`, `free(p)`가 다른 상태를 바꾼다 | 오른쪽 식에서 대입·`,`·`;`·호출을 Command_Builder가 막으면 대상 하나만 바뀐다 |

**식 문맥 `evaluate`를 쓴다.** 왼쪽 대상은 고른 줄에서 만든 `Value_Path`(브라우저 글자가 아님)이고, 오른쪽은 사용자 Value_Expression이다. Command_Builder가 Value_Expression에서 대입 연산자, `++`/`--`, `sizeof` 아닌 호출, `;`, `,`, `{`, `}`를 막으므로(D6), 한 번 고치면 `(<path>) = (<expr>)`은 대상 하나만 바꾼다. 새 단계와 이전 단계의 차이가 그 대상 하나로 읽힌다. 다른 상태를 바꾸는 식은 콘솔 `expr`(repl)로 한다.

`context`는 lldb-dap에서 repl이 아닌 값이면 식으로 계산한다. `'watch'`를 쓴다. `frameId`는 명령을 받을 때마다 `stackTrace`로 다시 받는다. 이전 단계의 `frameId`는 프로세스가 다시 움직이면 무효라 쓰지 않는다.

**`NULL`(3.4): Command_Builder가 Value_Expression의 홀로 선 `NULL` 토큰을 `((void*)0)`으로 바꾼다.** `-g`로 컴파일해도 매크로 정보(`-fdebug-macro`)가 없으면 `NULL`이 식 계산에서 안 풀릴 수 있다. 글자·주석 밖의 `\bNULL\b`만 바꾸는 순수 함수 `nullSafe`로 처리하므로 lldb-dap의 매크로 정보에 기대지 않는다. 포인터에 정수 0을 대입하면 널 포인터가 되는 C 규칙을 따른다.

**메모리 쓰기 — DAP `writeMemory`(base64 `data`, `memoryReference`는 주소).** `memory write` 셸·명령 줄을 만들지 않는다. 바이트는 DAP JSON 필드로만 간다(12.8). Writable_Range는 Bridge가 자기의 마지막 상태 읽기로 정한다(D8). 브라우저가 보낸 주소·크기는 범위 검사에만 쓰고, 믿지 않는다.

**D6 식 제한 검사는 두 겹이다.** `src/state/value-edit.ts`의 순수 스캐너가 Value_Expression을 검사하고(글자·문자 리터럴 안의 토큰은 무시), 같은 스캐너를 Bridge의 `parseSetValue`가 JSON을 받은 뒤 다시 돌린다(12.4). 브라우저 검사를 믿지 않는다.

**Writable_Range는 Bridge가 마지막 `capture()`에서 모은 두 묶음으로 정한다**(design의 Bridge 절):
- 해제되지 않은 관측 힙 블록: 시작은 블록 주소, 길이는 읽은 바이트 수(최대 32).
- 멈춘 각 프레임의 관측 변수가 차지하는 저장 공간: 시작은 LLDB가 준 변수 주소(`memoryReference`), 길이는 LLDB가 준 그 형의 바이트 크기.
- 확인 결과(작업 3.6, lldb-2103 / Xcode lldb-dap, LLVM 21, `bridge.test.ts`의 `lldb-dap variables carry an address, and sizeof gives the byte size`): `variables` 응답의 `int`, `char`, 포인터, 구조체, 배열 변수 모두 `memoryReference`(`0x16FDFEA58` 같은 16진수 주소)를 준다. `initialize`에 `supportsMemoryReferences`를 주지 않아도 준다. 크기 필드는 없다. 같은 `frameId`, `context: 'watch'`의 `evaluate "sizeof(x)"`는 4, 1, 8, 8, 16을, `evaluate "&x"`는 `memoryReference`와 같은 주소를 준다(`char`의 `&c`는 `0x… "q…"`처럼 글자가 붙으므로 앞의 16진수만 읽는다). 없는 이름의 `sizeof`는 요청이 실패한다.
- 고른 경로(3.7): 주소는 `memoryReference`를 쓴다. 없으면 `evaluate "&<path>"` 결과의 앞 16진수를 쓴다. 크기는 변수마다 `evaluate "sizeof(<path>)"`(watch)로 읽는다. 주소나 크기를 못 읽은 변수는 `varSlots`에 넣지 않는다(그 변수 메모리 쓰기는 거절된다).

### 그 밖의 결정 (이전 설계에서 그대로)

| # | 결정 | 이유 |
|---|---|---|
| E1 | Shift+I는 무시한다(10.3) | 대문자 입력과 헷갈리지 않는다. 다른 수정 키와 같은 규칙 |
| E2 | 에디터에 적용 안 한 수정이 있어도 값·메모리 고치기는 막지 않는다 | `runLiveCommand`가 수정을 막는 것은 줄 위치가 소스와 어긋나기 때문이다. 값·메모리 고치기는 실행 위치를 옮기지 않고 돌고 있는 바이너리에만 닿는다. 요구사항 7.1 조건에도 없다 |
| E3 | 값·메모리 고치기는 live 세션을 새로 시작하지 않는다 | `runLiveCommand`는 `ensureLiveLldb()`로 세션을 열지만, 값·메모리 고치기는 열린 세션에서만 된다(D2) |
| E6 | 실패하면 콘솔에 쓰지 않고 입력 칸 아래에만 보여 준다(E6) | 같은 오류가 두 곳에 뜨지 않는다 |
| E7 | 프레임 확인은 `lastFrames`(Bridge가 마지막에 본 스택)로 한다 | 프로세스는 명령 사이에 움직이지 않으므로 지금 스택과 같다. 브라우저가 본 스택과 다르면 낡은 단계를 본 것이다(12.6) |
| E8 | live capture의 자식·바이트 읽기는 녹화 실행과 같은 모듈을 쓴다 | 요구사항 9. 지금 `trace.ts`의 자식 읽기 로직을 공유 모듈로 뽑아 두 곳이 같이 쓴다 |
| E9 | Inspector는 새 단계에서도 같은 프레임을 계속 본다(프레임 `id`가 같을 때만) | 아래 프레임을 고친 결과(4.2, 2.6)를 보려면 그 프레임이 남아야 한다. 해석기 프레임은 `id`가 없어 맨 위로 돌아간다 |

## Architecture

```mermaid
flowchart LR
  NB[panels/notebook<br/>Variables · Heap 탭] -- editCheck · buildSetValue --> VE[state/value-edit.ts]
  NB -- buildHeapWrite · buildAddressWrite --> ME[state/mem-edit.ts]
  NB -- onSetValue / onWriteMemory --> WB[app.tsx Workbench<br/>sendLive]
  WB -- POST /bridge/live/command<br/>setValue · writeMemory --> PL[server/bridge/plugin.ts<br/>isTrustedRequest · parseLiveCommand]
  PL --> LS[live-session.ts<br/>evaluate / writeMemory → capture]
  LS -- NativeStep --> WB
  WB -- appendLiveSteps --> ST[(state Session.log)]
  ST --> NB
  KB[window keydown] -- matchInspectorShortcut --> APP[app.tsx App<br/>toggle 'inspector']
  LS -. observeVariable (공유) .- TR[trace.ts<br/>녹화 실행]
```

값 고치기 순서:

```mermaid
sequenceDiagram
  participant U as 사용자
  participant N as Notebook
  participant V as state/value-edit
  participant W as Workbench
  participant B as Bridge
  participant L as lldb-dap
  U->>N: Edit s.a / 더블클릭
  N->>V: editCheck(context, target)
  V-->>N: editable
  U->>N: n + 1 Enter
  N->>V: buildSetValue(target, "n + 1")
  V-->>N: { ok, command { path:'s.a', value:'n + 1' } }
  N->>W: onSetValue(command) (busy)
  W->>B: setValue { frame, frames, fn, path, value }
  B->>B: lastFrames로 프레임 확인 (12.6)
  B->>L: stackTrace → evaluate "(s.a) = (n + 1)" frameId, watch
  B->>L: stackTrace · scopes · variables · readMemory (capture)
  B-->>W: { ok, steps: [step] }
  W->>W: appendLiveSteps → replaceSession (새 단계 선택)
  W-->>N: null (성공), 콘솔 2줄
  N->>N: Value_Editor 닫기, 같은 프레임 보기
```

### 폴더와 경계

| 파일 | 하는 일 | 규칙 |
|---|---|---|
| `src/state/value-edit.ts` (새, 계약) | `editCheck`, `buildSetValue`, `parseSetValue`, `editTargetOf`, `keepInspectedFrame`, `variableRows`, `childRows`, `scanExpression`, `nullSafe`, `consoleLinesForValue` | A1: React·Three·CodeMirror·DOM 없음 |
| `src/state/mem-edit.ts` (새, 계약) | `parseByteText`, `formatBytes`, `buildHeapWrite`, `buildAddressWrite`, `parseWriteMemory`, `insideOneRange`, `byteRows`, `consoleLineForWrite` | A1 |
| `src/state/native/protocol.ts` (계약) | `LiveCommand`에 `setValue`, `writeMemory`; `WritableRange` | C1–C3 |
| `src/state/keys.ts` (계약) | `KEY_CODE.KeyI` | |
| `src/panels/notebook/notebook.tsx` | 값 칸·편집 버튼·Value_Editor, Heap_Byte_Grid·Memory_Editor, 읽기 전용 title | A2: `src/game/` import 없음. 규칙 함수는 `state/`에서 가져온다(13.1, 13.8) |
| `src/shell/inspector-shortcut.ts` (새) | `matchInspectorShortcut` 순수 함수 | DOM 없음. Node 테스트 |
| `src/shell/key-target.ts` (새) | `isTextEntryTarget(target)`: DOM 요소를 본다 | 브라우저에서만 |
| `src/shell/shell-parts.tsx` | `RAIL` 항목에 `shortcut`, 버튼에 `data-panel`, `aria-keyshortcuts` | |
| `src/game/manor-keys.ts` (새) | 저택이 쓰는 키 목록 `MANOR_KEY_CODES`, 이동 키 `MANOR_MOVE_KEYS` | `three` 없음 |
| `src/app.tsx` | `sendLive` 공통 경로, `onSetValue`, `onWriteMemory`, `editContext`, `I` 키 | |
| `server/bridge/observe.ts` (새) | `observeVariable`(자식 읽기), `readLiveMemory`(블록 바이트) 공유 | Node |
| `server/bridge/live-session.ts` | `setValue`·`writeMemory` 처리, Writable_Range, capture의 자식·주소·크기 | |
| `server/bridge/plugin.ts` | `setValue`·`writeMemory` 모양 검사(`parseLiveCommand`) | 12.4 |

`src/shell/inspector-shortcut.test.ts`는 `src/panels/toolbar/shortcuts.ts`의 `DEBUGGER_SHORTCUTS`, `src/game/manor-keys.ts`, `src/game/block-range.ts`의 `rangeKeyFor`를 import한다. `shell/`은 A1·A2 경계 검사 대상이 아니다.

## Components and Interfaces

### `src/state/value-edit.ts`

```ts
import type { Frame, ObservedValue, Snapshot, Status } from '../interp/types.ts';
import type { LiveCommand } from './native/protocol.ts';

export type SetValueCommand = Extract<LiveCommand, { kind: 'setValue' }>;

// Where the Inspector is: session kind, which step, whether LLDB is busy.
export interface EditContext {
  // 'open': live LLDB paused on this session. 'ended': this session came from live LLDB and the
  // process is gone. 'none': recorded run, flow, interpreter or no bridge.
  readonly live: 'open' | 'ended' | 'none';
  readonly selected: number;
  readonly tail: number;
  readonly tailStatus: Status;
  readonly busy: boolean;
}

export interface EditTarget {
  // Stack position from the bottom (main = 0), the stack size, the function, the value path and kind.
  readonly frame: number;
  readonly frames: number;
  readonly fn: string;
  readonly path: string;         // "s.a", "arr[2]", "p"
  readonly kind: ObservedValue['kind'];
  readonly leaf: boolean;        // not a struct/array container row
  readonly labelOk: boolean;     // every path segment is an identifier or [index]
}

export type ReadOnlyReason =
  | 'no-live' | 'finished' | 'past-step' | 'busy'
  | 'container' | 'bad-label' | 'unavailable';
export type EditCheck =
  | { readonly editable: true }
  | { readonly editable: false; readonly reason: ReadOnlyReason };

export const READ_ONLY_TITLE: Readonly<Record<ReadOnlyReason, string>>;
export const VALUE_TEXT_LIMIT = 200;
export const VALUE_TEXT_ERROR = 'Enter one C expression without assignments or calls (up to 200 characters).';
export const FRAME_GONE_ERROR = 'That frame is no longer on the stack.';

// Variables tab rows: union of values then vars-only names, each with its display text.
export interface VariableRow { readonly name: string; readonly text: string; readonly value?: ObservedValue; }
export function variableRows(frame: Frame): readonly VariableRow[];

// Child rows of an expanded struct/array value, plus a trailing "more" marker when truncated.
export interface ChildRow { readonly label: string; readonly text: string; readonly value: ObservedValue; }
export function childRows(value: ObservedValue): { readonly rows: readonly ChildRow[]; readonly more: boolean };

export function editCheck(context: EditContext, target: EditTarget): EditCheck;
export function editTargetOf(snapshot: Snapshot, frame: number, path: string): EditTarget | null;

// Rejects empty / newline / over-limit text and any Value_Expression with an assignment, ++/--,
// a call other than sizeof, or ; , { }. Ignores tokens inside string/char literals.
export function scanExpression(text: string): { readonly ok: true } | { readonly ok: false; readonly message: string };
// Rewrites a lone NULL token (outside literals) to ((void*)0) so it works without macro info.
export function nullSafe(expression: string): string;

export function buildSetValue(target: EditTarget, text: string):
  | { readonly ok: true; readonly command: SetValueCommand }
  | { readonly ok: false; readonly message: string };
// Bridge side: checks an untrusted command body. null when the shape, path or value text is bad.
export function parseSetValue(value: unknown): SetValueCommand | null;

// The two console lines for an accepted edit, read back from the new step.
export function consoleLinesForValue(command: SetValueCommand, after: Snapshot): readonly [string, string];
// The frame the Inspector keeps after the snapshot changes, or null for the top frame.
export function keepInspectedFrame(before: readonly Frame[], after: readonly Frame[], index: number | null): number | null;
```

**`editCheck` 판정 순서** (먼저 걸리는 이유 하나만):

| 순서 | 조건 | 이유 | title (S9 영어) | 요구사항 |
|---|---|---|---|---|
| 1 | `live === 'none'` | `no-live` | `Start Debug to edit values.` | 7.2 |
| 2 | `live === 'ended'` 또는 `tailStatus !== 'running'` | `finished` | `Program finished. Values are read-only.` | 7.3 |
| 3 | `selected !== tail` | `past-step` | `Past step is read-only. Go to the latest step to edit.` | 7.4 |
| 4 | `busy` | `busy` | `Waiting for LLDB…` | 7.5 |
| 5 | `kind === 'unavailable'` | `unavailable` | `Use expr in the console for this value.` | 7.6 |
| 6 | `leaf === false` (구조체·배열 줄 자체) | `container` | `Edit a field or element below.` | 4.3 |
| 7 | `labelOk === false` (익명 union·합성 자식) | `bad-label` | `Use expr in the console for this value.` | 4.4 |
| — | 그 밖 | `editable: true` | | 2.1 |

2번이 3번보다 앞이다. 프로그램이 끝난 뒤에는 과거 단계를 봐도 "최신 단계로 가라"가 맞지 않는다. 프로세스가 끝나면 `runLiveCommand`가 `liveId`를 지워 `live`는 `'ended'`가 된다. `editCheck`는 같은 입력(구조가 같은 복사본 포함)에 같은 결과를 돌려준다(7.8).

**`variableRows(frame)`**: `frame.values`의 이름 순서 뒤에 `vars`에만 있는 이름을 붙인다. `text`는 `vars`에 숫자가 있으면 그 숫자 글자, 없으면 `values[name].text`(1.1, 1.2). 각 줄에 `value`(`values[name]`)를 단다.

**`childRows(value)`**: `value.children`의 각 자식을 `label`(필드 이름 또는 `[n]`)·`text`로 돌려주고, `value.truncated`이면 `more: true`(1.3, 1.4).

**`editTargetOf(snapshot, frame, path)`**: `snapshot.frames[frame]`과 `path`를 따라간 `ObservedValue`를 찾는다. 없으면 `null`. `kind`는 그 값의 `kind`(없고 `vars`에 숫자면 `'scalar'`). `leaf`는 `kind`가 `scalar`·`pointer`. `labelOk`는 `path`의 모든 마디가 C 식별자 또는 `[정수]`. `frames`는 `snapshot.frames.length`.

**`buildSetValue(target, text)`**:
- `value = text.trim()`.
- `value`가 비었거나, `text`에 `\n`·`\r`가 있거나, `value.length > 200`이면 `{ ok: false, message: VALUE_TEXT_ERROR }`(12.1).
- `scanExpression(value)`가 실패하면 그 메시지로 거절(3.6). (메시지는 `VALUE_TEXT_ERROR`와 같다.)
- 아니면 `{ kind: 'setValue', frame, frames, fn, path, value: nullSafe(value) }`. `frame`·`frames`·`fn`·`path`는 `target`에서만 온다(12.3). `editCheck`는 부르지 않는다. Notebook이 `editCheck` 통과 뒤에만 부른다.

**`scanExpression(text)`**: 글자를 훑어 문자열(`"…"`)·문자(`'…'`) 리터럴을 건너뛰고, 리터럴 밖에서 다음을 보면 거절한다: `=`(단, `==`·`!=`·`<=`·`>=`는 통과), `+=`·`-=`·`*=`·`/=`·`%=`·`&=`·`|=`·`^=`·`<<=`·`>>=`, `++`, `--`, `;`, `,`, `{`, `}`, 그리고 `(` 바로 앞이 식별자인데 그 식별자가 `sizeof`가 아닌 경우(함수 호출). 순수 함수다.

**`parseSetValue(value)`**: `kind === 'setValue'`, `frame`은 0 이상 정수, `frames`는 `frame`보다 크고 64 이하 정수, `fn`은 1–200자 줄바꿈 없는 문자열, `path`는 `editTargetOf`의 `labelOk` 규칙을 통과하는 1–200자 문자열, `value`는 `scanExpression`을 통과하고 비지 않은 1–200자. 하나라도 어기면 `null`. Bridge 쪽 입력 검사다.

**`consoleLinesForValue(command, after)`**: `[`expr ${path} = ${value}`, `${fn}().${path} = ${readBack}`]`. `readBack`은 `after.frames[frame]`의 `path`를 따라간 값의 `text`(없으면 `vars`의 숫자, 둘 다 없으면 `?`)(8.4).

**`keepInspectedFrame(before, after, index)`**: `index`가 `null`이면 `null`. `after.length !== before.length`이거나 `0..index`의 어느 프레임이라도 `id`가 없거나 `before[i].id !== after[i].id`이면 `null`. 아니면 `index`(E9).

### `src/state/mem-edit.ts`

```ts
import type { HeapBlock } from '../interp/types.ts';
import type { LiveCommand, WritableRange } from './native/protocol.ts';

export type WriteMemoryCommand = Extract<LiveCommand, { kind: 'writeMemory' }>;

export const BYTE_TEXT_ERROR = 'Enter 1–32 hex bytes, like 0x07 ff.';
export const OUTSIDE_ERROR = 'Outside observed memory. Pick a heap block or a variable.';
export const ADDRESS_ERROR = 'Enter an address like 0x16fdff0a8.';
export const MAX_WRITE_BYTES = 32;

// Byte_Text parse/format round trip (each token one or two hex digits, optional 0x).
export function parseByteText(text: string): { readonly ok: true; readonly bytes: readonly number[] } | { readonly ok: false; readonly message: string };
export function formatBytes(bytes: readonly number[]): string;   // "0x07 0xff ..." lowercase two digits

// Heap grid rows of eight bytes with their offset.
export function byteRows(bytes: readonly number[]): readonly { readonly offset: number; readonly bytes: readonly number[] }[];

// Writes into an observed heap block from the first selected byte.
export function buildHeapWrite(block: HeapBlock, offset: number, text: string):
  | { readonly ok: true; readonly command: WriteMemoryCommand }
  | { readonly ok: false; readonly message: string };
// Writes at a typed hex address.
export function buildAddressWrite(address: string, text: string):
  | { readonly ok: true; readonly command: WriteMemoryCommand }
  | { readonly ok: false; readonly message: string };

export function parseWriteMemory(value: unknown): WriteMemoryCommand | null;
// True iff [start, start+len) lies fully inside one range (BigInt addresses).
export function insideOneRange(ranges: readonly WritableRange[], start: bigint, len: number): boolean;
export function consoleLineForWrite(command: WriteMemoryCommand): string;  // "memory write 0x… 0x07 0xff"
```

**`parseByteText(text)`**: 공백으로 나눈 토큰. 토큰이 0개거나 32개 초과면 `{ ok: false, message: BYTE_TEXT_ERROR }`. 각 토큰은 `0x` 선택 접두 뒤 16진수 한두 자리여야 한다. 하나라도 아니면 거절(12.2).

**`buildHeapWrite(block, offset, text)`**: `parseByteText` 실패면 그 메시지. `block.bytes`가 없으면 `BYTE_TEXT_ERROR`가 아니라 호출 전에 Notebook이 `Bytes not observed.`를 보인다(5.6). `offset + bytes.length > (block.bytes?.length ?? 0)`이면 `{ ok: false, message: OUTSIDE_ERROR }`(5.4). 아니면 주소 = `block.address + offset`(BigInt), `{ kind: 'writeMemory', address, bytes }`(5.3).

**`buildAddressWrite(address, text)`**: `address`가 `0x` 접두 16진수가 아니면 `{ ok: false, message: ADDRESS_ERROR }`(6.5). `parseByteText` 실패면 그 메시지. 아니면 `{ kind: 'writeMemory', address: 정규화한 0x 소문자, bytes }`(6.2). 범위 검사는 Bridge가 한다(D8).

**`parseWriteMemory(value)`**: `kind === 'writeMemory'`, `address`는 `0x` 16진수 문자열, `bytes`는 1–32개의 0–255 정수 배열. 어기면 `null`.

**`insideOneRange(ranges, start, len)`**: 어떤 한 범위 `r`에서 `BigInt(r.address) <= start` 이고 `start + BigInt(len) <= BigInt(r.address) + BigInt(r.size)`이면 참(6.3). 여러 범위에 걸치면 거짓.

### `LiveCommand`·`WritableRange` 확장 (`src/state/native/protocol.ts`)

```ts
export type LiveCommand =
  | ...기존 6개...
  // Change one local of one frame (Inspector value edit). frame counts from the bottom (main = 0);
  // frames is the stack size the browser saw. path is "name", "name.field" or "name[index]".
  | { readonly kind: 'setValue'; readonly frame: number; readonly frames: number;
      readonly fn: string; readonly path: string; readonly value: string }
  // Overwrite bytes at an address the Inspector showed (heap grid or address editor).
  | { readonly kind: 'writeMemory'; readonly address: string; readonly bytes: readonly number[] };

// A memory range the bridge computed from its latest capture and will allow writes inside (D7, D8).
export interface WritableRange { readonly address: string; readonly size: number }
```

영향: `server/bridge/live-session.ts`(처리), `server/bridge/plugin.ts`(모양 검사), `src/app.tsx`(보내기), `src/state/mem-edit.ts`(`WritableRange`). 기존 명령 필드와 `LiveSessionResult`는 그대로다(C3, PR 설명에 적는다).

### Bridge (`server/bridge/observe.ts`, `live-session.ts`, `plugin.ts`)

**공유 관측(E8, 요구사항 9).** `trace.ts`의 `snapshot` 안에 있는 자식 읽기(`readValue`, 깊이 2·자식 12·예산 64·포인터 비역참조)와 살아 있는 블록 바이트 읽기(`readMemory`, 최근 6개·각 32바이트)를 `server/bridge/observe.ts`로 뽑는다.

```ts
export async function observeVariable(dap: DapClient, v: DapVariable, depth: number, budget: { n: number }): Promise<NativeValue>;
export async function readLiveMemory(dap: DapClient, live: ReadonlyMap<string, number>): Promise<Record<string, { bytes: number[]; truncated: boolean }>>;
```

`trace.ts`와 `live-session.ts`가 둘 다 쓴다. live `capture`는 지금 `toValue`만 부르던 자리를 `observeVariable`로 바꾸고, 블록 바이트는 `readLiveMemory`로 읽는다. live 세션도 `liveMemory`(주소→크기) 맵을 들어 `readHeap`의 alloc/free로 갱신한다. 이로써 live 단계가 녹화 실행과 같은 자식·바이트를 담는다(9.1–9.3). 포인터는 역참조하지 않는다(9.3).

**변수 주소·크기(9.4, Writable_Range).** `capture`가 각 프레임의 변수마다 `memoryReference`(DAP `variables` 응답의 주소)와 바이트 크기를 함께 모아 세션의 `varSlots: WritableRange[]`에 넣는다. 크기는 DAP `variables`가 주면 그대로, 없으면 식 문맥 `evaluate "sizeof(<path>)"`로 한 번 읽는다(스칼라·포인터만 대상이라 비용은 작다). 작업 3.6에서 확인한 lldb-dap은 크기 필드를 주지 않으므로 늘 `sizeof`를 쓴다(V1 "Writable_Range" 확인 결과). 이 표는 브라우저로 보내지 않는다(서버 내부). `LiveCommand.writeMemory`가 올 때 `varSlots`와 살아 있는 힙 블록(`liveMemory`의 주소·`min(size,32)`)을 합쳐 Writable_Range 목록을 만든다.

**`plugin.ts`의 모양 검사(12.4).** `/live/command`는 지금 `command`가 객체인지만 본다. `command.kind`가 `'setValue'`면 `parseSetValue(command)`, `'writeMemory'`면 `parseWriteMemory(command)`를 통과해야 하고, 아니면 `400 { error: 'Bad request' }`다. `isTrustedRequest`(같은 출처, `X-BooBug: 1`)는 모든 `/bridge` 앞에서 이미 돈다(12.7). 명령은 기존 `running` 줄에 서서 다른 live 명령과 겹치지 않는다.

**`live-session.ts`의 `command`.** 지금 모르는 `kind`를 마지막 `expr` 갈래로 보낸다. `setValue`·`writeMemory` 갈래를 `expr` 앞에 둔다.

```ts
if (cmd.kind === 'setValue') {
  const user = s.lastFrames;                         // top-first, user files only (capture)
  const f = user.length === cmd.frames ? user[user.length - 1 - cmd.frame] : undefined;
  if (f === undefined || fnName(f) !== cmd.fn) {
    return { ok: false, stage: 'command', message: FRAME_GONE_ERROR };     // 12.6, nothing changed
  }
  // path/value already passed parseSetValue (scanExpression + nullSafe applied by the browser,
  // re-checked on the bridge). value goes only in a DAP field, never a shell line (12.8).
  await s.dap.request('evaluate', {
    expression: `(${cmd.path}) = (${cmd.value})`, frameId: f.id, context: 'watch',
  });
  const snap = await this.capture(s);
  return { ok: true, sessionId: s.id, steps: [snap], end: null };
}

if (cmd.kind === 'writeMemory') {
  const ranges = this.writableRanges(s);             // varSlots + live heap blocks (D8)
  const start = BigInt(cmd.address);
  if (!insideOneRange(ranges, start, cmd.bytes.length)) {
    return { ok: false, stage: 'command', message: OUTSIDE_ERROR };        // 6.4, nothing written
  }
  await s.dap.request('writeMemory', {
    memoryReference: cmd.address, offset: 0,
    data: Buffer.from(Uint8Array.from(cmd.bytes)).toString('base64'),      // bytes only in a DAP field (12.8)
  });
  const snap = await this.capture(s);
  return { ok: true, sessionId: s.id, steps: [snap], end: null };
}
```

- `fnName(f)`는 `capture`와 같은 `f.name.replace(/\(.*$/, '')`다. 한 함수를 쓰게 뽑는다.
- `lastFrames`는 마지막 `capture`가 본 스택이다. 프로세스는 명령 사이에 안 움직이므로 지금 스택과 같다. 브라우저가 본 스택 크기(`frames`)와 다르거나 같은 자리 함수가 다르면 브라우저가 낡은 단계를 본 것이라 아무것도 바꾸지 않는다(E7, 12.6).
- `evaluate`·`writeMemory`가 실패하면 `DapClient`가 lldb-dap `message`로 reject하고, 기존 `catch`가 `{ ok: false, stage: 'command', message }`로 돌려준다(12.5).
- `capture`는 모든 프레임을 다시 읽는다. 돌려준 단계의 값은 LLDB가 실제로 쓴 값이다(형 크기로 잘린 값 포함, 8.3).
- `reply`는 넣지 않는다. 콘솔 줄은 브라우저가 다시 읽은 값으로 만든다(8.3, 8.4).

### `src/app.tsx`

**`sendLive` 공통 경로**: 지금 `runLiveCommand` 몸통(보내기, `liveIdRef` 확인, `appendLiveSteps`, `replaceSession`, `captureBeat`, 종료 처리)을 뽑아 결과를 돌려주는 함수로 만든다. `liveLog`(아래)도 여기서 새 `log`로 바꾼다.

```ts
type LiveOutcome = { ok: true; session: Session | null } | { ok: false; message: string };
async function sendLive(sid: string, cmd: LiveCommand, animate: boolean): Promise<LiveOutcome>;
```

`runLiveCommand`는 지금처럼 `busy`·편집 확인, `ensureLiveLldb()`, 실패 시 콘솔 줄을 한 뒤 `sendLive`를 부른다. 동작은 바뀌지 않는다.

**`onSetValue(command): Promise<string | null>`** (성공이면 `null`, 실패면 메시지):
1. `liveCommandBusy.current || liveRequestBusy.current`이면 `'Waiting for LLDB…'`.
2. `liveIdRef.current`가 `null`이면 `'Start Debug to edit values.'`. 세션을 열지 않는다(E3).
3. 바쁨 표시를 켜고 `sendLive(sid, command, false)`.
4. 실패면 메시지를 돌려준다. 콘솔에 쓰지 않는다(E6).
5. 성공이면 `consoleLinesForValue(command, newSnap)`의 두 줄을 콘솔에 찍는다(8.4). `newSnap`은 새 세션의 마지막 `Snapshot`.

**`onWriteMemory(command): Promise<string | null>`**: 같은 1–4단계. 성공이면 `consoleLineForWrite(command)` 한 줄(8.5).

에디터 텍스트, `Session.source`, 브레이크포인트는 건드리지 않는다(8.7). `appendLiveSteps`는 `session.source`를 그대로 두고 `selected`를 새 단계로 옮긴다(8.2).

**`editContext`**: Workbench에서 렌더마다 만든다.

```ts
const liveLog = useRef<readonly Snapshot[] | null>(null);   // set whenever a live replaceSession runs
const editContext: EditContext = {
  live: liveId !== null && isDebug ? 'open'
    : session !== null && session.log === liveLog.current ? 'ended' : 'none',
  selected: session?.selected ?? 0,
  tail: (session?.log.length ?? 1) - 1,
  tailStatus: session?.log.at(-1)?.status ?? 'terminated',
  busy: liveBusy,
};
```

녹화 실행·flow·해석기 세션은 다른 `log` 배열이라 `'none'`이 된다.

**`I` 키**: `App`에 `keydown` 리스너 하나(bubble, `window`).

```ts
function onKey(e: KeyboardEvent): void {
  if (e.defaultPrevented) return;
  if (!matchInspectorShortcut(e, isTextEntryTarget(e.target), availableRef.current.has('inspector'))) return;
  e.preventDefault();
  const card = document.querySelector('[data-testid="inspector"]');
  if (layoutRef.current.inspector && card?.contains(document.activeElement)) {
    document.querySelector<HTMLElement>('.railbar [data-panel="inspector"]')?.focus();   // 10.6
  }
  toggle('inspector');                                                                   // 10.1
}
```

- `availableRef`는 화면이 쓰는 패널 집합(파일 없으면 `FILES_ONLY`, 있으면 `ALL_PANELS`). Rail 버튼 `disabled`와 같은 값(10.5).
- 포커스를 Rail 버튼으로 먼저 옮긴 뒤 닫아, 카드가 사라질 때 포커스가 `body`로 떨어지지 않는다.
- 저택 호스트(`tabIndex` 있는 `div`)는 글자 입력 칸이 아니고 저택 `keyDown`은 `KeyI`를 안 쓰고 `preventDefault`도 안 한다. 그래서 저택에 포커스가 있어도 `I`가 켜고 끈다(11.1). 블록 범위 선택 화면은 `rangeKeyFor`로 W/S·↑/↓·Enter·Esc만 받고 `KeyI`는 `null`이다(11.2).
- F 키(capture)·F1 리스너는 그대로. `KeyI`와 안 겹친다(11.3).

### `src/shell/inspector-shortcut.ts`

```ts
export interface ShortcutKey {
  readonly code: string;
  readonly metaKey: boolean; readonly ctrlKey: boolean; readonly altKey: boolean; readonly shiftKey: boolean;
  readonly repeat: boolean; readonly isComposing: boolean;
  readonly keyCode?: number;   // some browsers send 229 while an IME composes
}
export function matchInspectorShortcut(e: ShortcutKey, inTextEntry: boolean, available: boolean): boolean;
```

참은 `code === KEY_CODE.KeyI`, 수정 키 넷 모두 거짓, `repeat`·`isComposing` 거짓, `keyCode !== 229`, `inTextEntry` 거짓, `available` 참일 때뿐(10.2–10.5). `e.key`는 보지 않는다(한글 자판은 `ㅑ`).

### `src/shell/key-target.ts`

```ts
export function isTextEntryTarget(target: EventTarget | null): boolean;
```

`target`이 `Element`이고 `closest('input, textarea, select, [contenteditable]')`가 있으면서 그 요소의 `contenteditable`이 `"false"`가 아니면, 또는 `(target as HTMLElement).isContentEditable`이면 참. CodeMirror, xterm(숨은 `textarea`), 콘솔 입력, Value_Editor, Memory_Editor, 저택 코드 입력, 옷장 검색이 모두 걸린다(10.4).

### `src/shell/shell-parts.tsx`

- `RAIL` 항목에 `shortcut?: string`. Inspector만 `'I'`.
- 버튼에 `data-panel={name}`, `aria-keyshortcuts`(있을 때 `'I'`).
- tip: `${label}${shortcut ? ` (${shortcut})` : ''}` 뒤에 지금처럼 ` · hide` / ` · show` / ` · needs a running file`. 결과 `Inspector (I) · hide` / `Inspector (I) · show`(10.7).

### `src/panels/notebook/notebook.tsx`

새 prop:

```ts
export interface NotebookProps {
  ...기존...
  editContext?: EditContext;   // absent → read-only (tests, screens without live LLDB)
  onSetValue?: (command: SetValueCommand) => Promise<string | null>;
  onWriteMemory?: (command: WriteMemoryCommand) => Promise<string | null>;
}
```

- **프레임 유지**: `useEffect(() => setSelectedFrame(null), [snapshot])`를 `setSelectedFrame(i => keepInspectedFrame(prevFrames.current, snapshot.frames, i))`로 바꾼다. `prevFrames`는 `useRef`로 직전 스냅숏 프레임을 든다(E9, 1.5, 1.6).
- **Variables 탭 줄**: `variableRows(inspected)`로 줄을 만든다. 구조체·배열 줄은 펼치면 `childRows(value)`로 자식 줄과 `More not observed`(1.3, 1.4).
- **값 칸**: 각 줄에 `editTargetOf(snapshot, activeFrameIndex, path)` → `editCheck(editContext, target)`.
  - 편집 가능: 값 칸 옆에 `<button aria-label={`Edit ${path}`} title={`Edit ${path}`}>`(연필). 더블클릭도 같은 일(2.1, 2.2).
  - 불가: 값 칸에 `title={READ_ONLY_TITLE[reason]}`. 버튼 없음(7.2–7.6, 4.3, 4.4).
  - 포인터 줄에는 `Write memory here` 버튼. 누르면 Heap 탭의 Memory_Editor 주소에 포인터 주소 글자를 채운다(6.6).
  - 이름 버튼(watch 토글)은 그대로(1.7).
- **Value_Editor**: 상태 `editing: { frame, path, text, busy, error } | null`.
  - 열 때 `text`는 값 `text`(포인터는 블록 번호가 아니라 주소 글자). `focus()`, `select()`(2.2).
  - Enter: `busy`면 무시(2.5). 아니면 `buildSetValue(target, text)`. 실패면 `error = message`, 안 보냄(12.1, 3.6). 성공이면 `busy`, `aria-busy`, `readOnly`, `onSetValue(command)`. 메시지면 `busy=false`, `error=message`, 글자 유지(12.5). `null`이면 닫는다.
  - Escape 또는 Enter 없이 포커스 나감(`onBlur`, `busy` 아닐 때) → 닫고 값 유지(2.4).
  - `error`는 입력 아래 `<p role="alert">`.
  - 닫는 때: 스냅숏이 바뀌거나(7.7), `editCheck`가 `busy` 아닌 이유로 `editable:false`가 되면(세션 끝남 등, 7.7). 자기 요청이 도는 동안 `busy`로는 닫지 않는다.
- **Heap 탭**: 블록을 열면 `block.bytes`가 없으면 `Bytes not observed.`(5.6). 있으면 `byteRows(block.bytes)`로 8바이트·오프셋 표(5.1), 관측이 적으면 `Showing <n> of <size> bytes.`(5.2). 편집 가능(`editCheck` 힙 변형: freed면 `Freed block. Bytes are read-only.`)하면 바이트 칸을 골라 Byte_Text를 넣어 `buildHeapWrite`(5.3–5.5). Memory_Editor(주소+Byte_Text)는 `buildAddressWrite`(6.1, 6.2, 6.5). 성공·실패 처리는 Value_Editor와 같다.
- import: `../../state/value-edit.ts`, `../../state/mem-edit.ts`, `../../interp/types.ts`만 더한다. `src/game/` import 없음(13.1, 13.8).

`app.tsx`는 `<Notebook editContext={editContext} onSetValue={onSetValue} onWriteMemory={onWriteMemory} …>`로 넘긴다.

힙 탭 읽기 전용 이유는 `value-edit`의 `editCheck`와 같은 1–4 순서를 쓰고, freed 블록은 5.5의 `Freed block. Bytes are read-only.`를 더한다. 이 힙 전용 판정은 `mem-edit.ts`의 `heapEditCheck(context, block)`로 둔다.

### `src/game/manor-keys.ts`

```ts
export const MANOR_MOVE_KEYS: readonly string[];   // W A S D, arrows, Shift L/R (지금 KEYS)
export const MANOR_KEY_CODES: readonly string[];   // MOVE + KeyE KeyX KeyQ KeyR KeyF Digit1..7 Escape KeyZ KeyY
```

`manor-world.ts`의 `KEYS`는 `new Set(MANOR_MOVE_KEYS)`가 된다. 동작은 같다. 테스트(11.4)가 저택 키 목록을 따로 적지 않고 이 목록을 본다.

## Data Models

| 형 | 위치 | 필드 |
|---|---|---|
| `SetValueCommand` | `protocol.ts` (`LiveCommand` 갈래) | `kind:'setValue'`, `frame`(아래부터 0), `frames`, `fn`, `path`("name"/"s.a"/"arr[2]"), `value`(trim·`nullSafe`·1–200자) |
| `WriteMemoryCommand` | `protocol.ts` (`LiveCommand` 갈래) | `kind:'writeMemory'`, `address`(`0x…`), `bytes`(1–32개 0–255) |
| `WritableRange` | `protocol.ts` | `address`, `size` |
| `EditContext` | `value-edit.ts` | `live:'open'\|'ended'\|'none'`, `selected`, `tail`, `tailStatus:Status`, `busy` |
| `EditTarget` | `value-edit.ts` | `frame`, `frames`, `fn`, `path`, `kind`, `leaf`, `labelOk` |
| `EditCheck`·`ReadOnlyReason` | `value-edit.ts` | `{editable:true}` 또는 `{editable:false, reason}` |
| `VariableRow`·`ChildRow` | `value-edit.ts` | `name`/`label`, `text`, `value?` |
| `ShortcutKey` | `inspector-shortcut.ts` | `code`, 수정 키 넷, `repeat`, `isComposing`, `keyCode?` |
| Value_Editor·Heap_Byte_Grid 상태 | `notebook.tsx` 안 | 편집 중 경로/오프셋, 글자, `busy`, `error` |

**테이프**: 고치기 한 번은 `Session.log`에 `Snapshot` 하나를 더한다. `step = 이전 길이`, `status: 'running'`, 같은 `file`·`line`, 같은 프레임 `id`(스택이 같아 `stepSnapshot`이 같은 `id`를 준다), 새 `values`·`vars`·`heap`(바이트 포함). 이전 `Snapshot` 객체는 그대로(`appendLiveSteps`가 `log.slice(0, selected + 1)`을 쓴다, 8.6). 힙 사건과 출력은 비어 있다.

**서버 내부(브라우저로 안 감)**: `ActiveSession`에 `varSlots: WritableRange[]`(마지막 capture의 변수 주소·크기)와 `liveMemory: Map<string, number>`(살아 있는 블록 주소→크기). Writable_Range는 이 둘로 만든다(9.4, 6.3).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

속성은 순수 함수(`src/state/value-edit.ts`, `src/state/mem-edit.ts`, `src/state/native/to-session.ts`, `src/shell/inspector-shortcut.ts`)에만 둔다. LLDB가 실제로 값을 쓰고 프레임을 가르는지는 입력 논리가 아니라 도구가 필요한 통합 테스트로 확인한다(Testing Strategy). 아래는 중복을 없앤 결과다(예: "줄 목록"과 "값 칸 글자"를 Property 7 하나로, "Byte_Text 거절"·"범위 초과"·"round trip"을 Property 5 하나로 합쳤다).

### Property 1: 고칠 수 있는 때와 이유

*For any* `EditContext`와 `EditTarget`에 대해, `editCheck(context, target).editable`은 `live === 'open'`, `tailStatus === 'running'`, `selected === tail`, `busy === false`, `kind !== 'unavailable'`, `leaf === true`, `labelOk === true`가 모두 참일 때만 참이다. 거짓이면 `reason`은 판정 순서 표에서 처음 어긴 조건의 이유이고, `READ_ONLY_TITLE[reason]`은 그 조건의 요구사항 문구와 글자까지 같다. 같은 값의 입력(구조가 같은 복사본 포함)에는 같은 결과를 돌려준다.

**Validates: Requirements 2.1, 4.3, 4.4, 5.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.8**

### Property 2: 값 명령은 대상만 쓰고 금지된 식을 막는다

*For any* `EditTarget`과 문자열 `text`에 대해, `buildSetValue(target, text)`가 `ok`이면 `command.frame`·`frames`·`fn`·`path`가 `target`의 값과 같고 `command.value === nullSafe(text.trim())`이다. `text.trim()`이 비었거나, `text`에 `\n`·`\r`가 있거나, `text.trim().length > 200`이거나, `scanExpression(text.trim())`이 실패(대입·`++`·`--`·`sizeof` 아닌 호출·`;`·`,`·`{`·`}`)하면 `ok: false`다. 생성기는 대상 이름과 같은 글자, 리터럴 안에 `=`·`,`를 넣은 글자, `NULL`을 넣은 글자도 만든다.

**Validates: Requirements 3.6, 4.2, 12.1, 12.3**

### Property 3: 브라우저가 만든 값 명령은 Bridge 검사를 통과한다

*For any* 올바른 `EditTarget`(`0 ≤ frame < frames ≤ 64`, 1–200자 줄바꿈 없는 `fn`, `labelOk`인 `path`)과 받아들여지는 `text`에 대해, `parseSetValue(JSON.parse(JSON.stringify(command)))`는 `command`와 깊이 같다. *For any* 값 글자가 Property 2의 거절 조건에 걸리거나, `frame`이 범위 밖이거나 정수가 아니거나, `path`가 `labelOk`가 아니거나, 필드가 빠지거나 형이 다른 객체에 대해 `parseSetValue`는 `null`이다.

**Validates: Requirements 12.3, 12.4**

### Property 4: 메모리 명령은 바이트 글자를 왕복하고 주소를 검사한다

*For any* 문자열 `text`에 대해, `parseByteText(text)`가 `ok`인 것은 토큰이 1–32개이고 각 토큰이 선택적 `0x` 뒤 16진수 한두 자리일 때뿐이고, 그때 `parseByteText(formatBytes(bytes)).bytes`는 `bytes`와 같다(round trip). *For any* `HeapBlock`·`offset`·`text`에 대해, `buildHeapWrite`는 `parseByteText`가 거절하거나 `offset + bytes.length > (block.bytes?.length ?? 0)`일 때만 `ok: false`이고, `ok`이면 `address`가 `block.address + offset`이다. *For any* `address`·`text`에 대해, `buildAddressWrite`는 `address`가 `0x` 16진수가 아니거나 `parseByteText`가 거절할 때만 `ok: false`다.

**Validates: Requirements 5.3, 5.4, 6.2, 6.5, 8.5, 12.2**

### Property 5: 범위 안 검사는 모델과 같다

*For any* `WritableRange` 목록과 시작 주소·길이에 대해, `insideOneRange(ranges, start, len)`은 `len` 바이트가 모두 같은 한 범위 안에 드는지를 바이트별로 확인한 모델 함수와 같은 값을 돌려준다. 생성기는 한 범위에 꼭 맞는 경우, 한 바이트 넘치는 경우, 두 범위에 걸치는 경우를 만든다. `parseWriteMemory`는 `address`가 `0x` 16진수이고 `bytes`가 1–32개 0–255일 때만 명령을 돌려주고, JSON 왕복 뒤에도 같다.

**Validates: Requirements 6.3, 6.4, 12.4**

### Property 6: 고치기 단계는 테이프 끝에만 붙는다

*For any* `selected`가 마지막 단계인 native `Session`과 그 마지막 단계와 같은 스택(같은 `fn`·`file`)을 가진 `NativeStep`에 대해, `appendLiveSteps(session, path, [step], null)`은 길이가 `session.log.length + 1`이고, `selected`가 새 마지막 단계이고, `0..log.length - 1`의 각 `Snapshot`은 원래 객체와 `===`이고, `source`는 원래와 같고, 새 마지막 단계의 프레임 `id`는 바로 앞 단계의 프레임 `id`와 같다.

**Validates: Requirements 8.2, 8.6, 8.7**

### Property 7: 줄 목록·자식 줄·프레임 유지

*For any* `Frame`에 대해, `variableRows(frame)`은 `values`의 이름(그 순서)과 `vars`에만 있는 이름(뒤)을 한 번씩 담고, 각 줄 `text`는 `vars`에 숫자가 있으면 그 숫자 글자, 없으면 `values[name].text`다. *For any* `ObservedValue`에 대해, `childRows(value).rows`는 `children`마다 한 줄이고 `more`는 `value.truncated`와 같다. *For any* `before`·`after`·`index`에 대해, `keepInspectedFrame`은 `index !== null`, `before.length === after.length`, `0..index`의 모든 `i`에서 `before[i].id`가 있고 `before[i].id === after[i].id`일 때만 `index`, 아니면 `null`이다.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**

### Property 8: `I` 키 판정

*For any* `ShortcutKey`·`inTextEntry`·`available`에 대해, `matchInspectorShortcut`은 `code === 'KeyI'`, 수정 키 넷이 모두 거짓, `repeat`·`isComposing`이 거짓, `keyCode !== 229`, `inTextEntry === false`, `available === true`일 때만 참이다. 생성기는 `KeyI` 확률을 높이고, `key` 값(`i`·`I`·`ㅑ`)은 결과에 영향이 없다.

**Validates: Requirements 10.2, 10.3, 10.4, 10.5, 11.4**

## Error Handling

| 상황 | 어디서 | 결과 |
|---|---|---|
| 값 글자 비었거나 줄바꿈·200자 초과·금지 식 | Notebook (`buildSetValue`→`scanExpression`) | Value_Editor 열린 채 `Enter one C expression without assignments or calls (up to 200 characters).`, 안 보냄 (12.1, 3.6) |
| Byte_Text 토큰 오류·개수 벗어남 | Notebook (`parseByteText`) | 입력 열린 채 `Enter 1–32 hex bytes, like 0x07 ff.`, 안 보냄 (12.2) |
| 관측 바이트 밖 오프셋 | Notebook (`buildHeapWrite`) | 입력 열린 채 `Outside observed memory. Pick a heap block or a variable.`, 안 보냄 (5.4) |
| 주소 형식 틀림 | Notebook (`buildAddressWrite`) | `Enter an address like 0x16fdff0a8.`, 안 보냄 (6.5) |
| 다른 live 명령 도는 중 | Notebook (`editCheck` busy), `onSetValue`/`onWriteMemory` | 버튼 없음, title `Waiting for LLDB…`. 이미 연 입력에서 보냈으면 같은 문구를 아래에 |
| live 세션 없음(유휴 10분 뒤 닫힘 포함) | Bridge `command()` | `No active live LLDB session. …`를 입력 아래에, 테이프 그대로 |
| 브라우저 스택과 Bridge 스택 다름 | Bridge `setValue` | `stage:'command'`, `That frame is no longer on the stack.`, 안 바뀜 (12.6) |
| 쓰는 범위가 Writable_Range 밖 | Bridge `writeMemory` | `stage:'command'`, `Outside observed memory. Pick a heap block or a variable.`, 한 바이트도 안 씀 (6.4) |
| LLDB가 식·쓰기 거절 (`abc`를 `int`에 등) | lldb-dap `evaluate`/`writeMemory` 실패 → `catch` | `stage:'command'`, lldb-dap 메시지를 입력 아래에, 글자 유지, 테이프 그대로 (12.5) |
| 모양 틀린 `setValue`/`writeMemory` 본문 | `plugin.ts` `parseSetValue`/`parseWriteMemory` | `400 Bad request`. 브라우저는 `Bridge answered 400` (12.4) |
| 신뢰할 수 없는 요청 | `isTrustedRequest` | `403` (12.7) |
| `fetch` 실패(개발 서버 꺼짐) | `sendLive` `catch` | 오류를 입력 아래에 |
| 응답 전에 세션 바뀜(`liveIdRef` 다름) | `sendLive` | 결과 버리고 `null`과 같은 처리. 새 세션 테이프 안 건드림 |

Bridge는 Value_Expression과 바이트를 셸·LLDB 명령 줄에 넣지 않는다. DAP JSON 필드로만 보낸다(12.8).

## Testing Strategy

### 속성 테스트 (fast-check 4.11.0, `node:test`)

- 속성마다 테스트 하나, `fc.assert(..., { numRuns: 100 })` 이상.
- 테스트 위 주석 `// Feature: inspector-value-edit, Property N: <제목>`.

| 파일 | 속성 |
|---|---|
| `src/state/value-edit.test.ts` | Property 1, 2, 3, 7 |
| `src/state/mem-edit.test.ts` | Property 4, 5 |
| `src/state/native/to-session.test.ts` (더함) | Property 6 |
| `src/shell/inspector-shortcut.test.ts` | Property 8 |

생성기:
- `EditContext`: `live` 세 값, `tail` 0–20, `selected` 0–`tail`, `tailStatus` 세 값, `busy` 불리언. 모든 조건이 참인 경우가 충분히 나오게 `fc.oneof`로 "편집 가능" 생성기를 섞는다.
- `EditTarget`: `kind` 네 값, `leaf`·`labelOk` 불리언, `frame < frames ≤ 64`, `path`는 식별자·`.field`·`[n]` 조합.
- 값 글자: `fc.string()`, 앞뒤 공백, `\n`·`\r`, 199–202자 경계, `"…"`·`'…'` 리터럴 안 `=`·`,`, `NULL`, `&y`, `n + 1`, `s.a = 1`(거절), `free(p)`(거절).
- Byte_Text: `0x` 유무, 한두 자리, 32개 경계, 빈 글자, 잘못된 자리.
- `WritableRange`·주소: 겹치지 않는 범위 여러 개, 경계에 꼭 맞는 쓰기, 한 바이트 넘침, 두 범위 걸침.
- `NativeStep`: 1–4 프레임, 정수·포인터·구조체 값.

### 단위 테스트
- `value-edit.test.ts`: `READ_ONLY_TITLE`의 일곱 문구가 요구사항 문구와 글자까지 같음. `editTargetOf`가 없는 프레임·경로에 `null`, `values` 없는 해석기 프레임에 `'scalar'`. `nullSafe`가 `"NULL"`은 `"NULL"` 그대로(글자 리터럴), `p = NULL`의 `NULL`은 `((void*)0)`.
- `inspector-shortcut.test.ts` (11.4): `DEBUGGER_SHORTCUTS`의 모든 항목, `MANOR_KEY_CODES`의 모든 코드(Shift 유무 둘 다)가 `matchInspectorShortcut`에서 거짓. `rangeKeyFor('KeyI') === null`.
- Rail tip 문구 `Inspector (I) · hide` / `· show`를 만드는 함수를 뽑아 확인(10.7).
- `boundaries.test.ts`는 그대로 돌아 `value-edit.ts`·`mem-edit.ts`의 A1과 Notebook의 A2를 잡는다(13.1, 13.8).

### Bridge 통합 테스트 (`server/bridge/bridge.test.ts`, clang이나 lldb-dap 없으면 `t.skip`)

1. 재귀 `int f(int n){ if(n==0) return 0; return f(n-1)+n; }`, `main`에서 `f(3)`을 live로 맨 안쪽까지 들어가 아래에서 두 번째 `f` 프레임(`frame:1`)의 `n`을 `40`으로. 그 프레임만 `n==40`, 다른 `f` 프레임은 그대로 (2.6, 13.7).
2. 포인터 `p`를 `&y`로, 다음에 `NULL`로. 다시 읽은 주소가 `y`의 주소, 그 다음 `0x0` (3.3, 3.4, 13.7).
3. 배열 `arr[2]`를 `7`로. 다른 원소는 그대로 (4.2, 13.7).
4. 구조체 `s.a`를 `1`로. 다른 필드는 그대로 (4.2, 13.7).
5. `char c`에 `300`을 넣으면 다시 읽은 값이 그 플랫폼의 잘린 값(예 `44`). 입력과 다른 값을 돌려줌 (8.3).
6. `int`에 `abc`면 `ok:false, stage:'command'`, 다음 `capture` 값 그대로 (12.5).
7. `frames`를 실제보다 하나 크게 보내면 `That frame is no longer on the stack.`, 값 그대로 (12.6).
8. 힙 블록 바이트 쓰기: 관측 바이트 하나를 바꾸면 새 단계의 그 블록 바이트에 반영됨 (5.3, 8.1, 13.7).
9. Writable_Range 밖 주소 쓰기(반환 주소 근처 등)는 `Outside observed memory. …`, 한 바이트도 안 바뀜 (6.4, 13.7).
10. `X-BooBug` 없는 `/live/command`는 `403`, 모양 틀린 `setValue`·`writeMemory`는 `400` (12.4, 12.7).
11. live 세션이 같은 줄에서 녹화 실행과 같은 구조체·배열 자식과 힙 바이트를 담음 (9.1–9.3).

### 브라우저 확인 (PR 설명에 절차·캡처, G5)
- START DEBUG 뒤 Variables 탭 Edit 버튼·더블클릭·Enter·Esc·포커스 이동·바쁨 (2.1–2.5).
- Stack 탭에서 아래 프레임을 고치고도 그 프레임을 계속 봄. 콘솔 `expr s.a = 1` / `f().s.a = 1` (1.5, 2.6, 8.4).
- Heap 탭 바이트 격자 편집, Memory_Editor, 포인터 `Write memory here` (5.1–5.6, 6.1–6.6). 콘솔 `memory write 0x… 0x07`.
- 타임라인 한 단계 뒤로 가면 이전 값·바이트, title `Past step is read-only. …` (7.4, 8.6).
- 녹화·flow에서 `Start Debug to edit values.`, 종료 뒤 `Program finished. …` (7.2, 7.3).
- `I` 키: 저택 포커스, 에디터·콘솔·터미널·옷장·Value_Editor 안, 한글 자판, Shift+I, 길게 누르기, 파일 없는 화면 (10.1–10.6, 11.1–11.3).

### PR 나누기 (G4, 각 ~400줄 이하)

1. **[계약] 값 고치기 핵심.** `LiveCommand.setValue`·`WritableRange` 추가, `value-edit.ts`(`editCheck`, `editTargetOf`, `scanExpression`, `nullSafe`, `buildSetValue`, `parseSetValue`, `keepInspectedFrame`, `consoleLinesForValue`), Property 1·2·3·7, `plugin.ts`의 `setValue` 모양 검사.
2. **[계약] 메모리·Bridge.** `LiveCommand.writeMemory` 추가, `mem-edit.ts`, Property 4·5, `observe.ts`(공유 관측), `live-session.ts`의 `setValue`·`writeMemory`·Writable_Range·capture 자식/주소/크기(요구사항 9), Bridge 통합 테스트 1–11.
3. **Notebook UI·앱 배선.** `variableRows`·`childRows` 적용, Value_Editor, Heap_Byte_Grid, Memory_Editor, `sendLive`/`onSetValue`/`onWriteMemory`/`editContext`, `appendLiveSteps` Property 6(더함).
4. **`I` 키.** `inspector-shortcut.ts`, `key-target.ts`, `manor-keys.ts`, `shell-parts.tsx` tip, `app.tsx` `I` 처리, Property 8, Rail tip 테스트.
