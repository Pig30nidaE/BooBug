# Implementation Plan: inspector-value-edit

## Overview

design의 PR 나누기(G4, 각 ~400줄 이하)를 그대로 따른다.

1. **[계약] 값 고치기 핵심**: `LiveCommand.setValue`·`WritableRange`, `src/state/value-edit.ts`, Property 1·2·3·7, `plugin.ts`의 `setValue` 모양 검사.
2. **[계약] 메모리·Bridge**: `LiveCommand.writeMemory`, `src/state/mem-edit.ts`, Property 4·5, `server/bridge/observe.ts`, `live-session.ts`의 `setValue`·`writeMemory`·Writable_Range·capture 확장, Bridge 통합 테스트.
3. **Notebook UI·앱 배선**: Variables·Heap 탭 편집, `sendLive`·`onSetValue`·`onWriteMemory`·`editContext`, Property 6.
4. **`I` 키**: `inspector-shortcut.ts`, `key-target.ts`, `manor-keys.ts`, Rail tip, Property 8.

## 시작 전 메모

- 새 라이브러리는 쓰지 않는다. 속성 테스트는 fast-check 4.11.0 + `node:test`다. 속성마다 테스트 하나, `numRuns` 100 이상, 위에 `// Feature: inspector-value-edit, Property N: <제목>` 주석.
- PR 1, 2는 계약 변경이다. 제목에 `[계약]`을 붙이고 무엇이 바뀌고 누가 영향을 받는지 적는다(C1–C3).
- `src/state/value-edit.ts`, `src/state/mem-edit.ts`는 React·Three·CodeMirror·DOM을 import하지 않는다(A1). Notebook은 `src/game/`을 import하지 않는다(A2). `boundaries.test.ts`가 잡는다.
- 화면 문구는 영어다(S9). 문구는 requirements.md와 글자까지 같아야 한다.
- Bridge 통합 테스트는 clang이나 lldb-dap이 없으면 `t.skip`한다.
- 각 PR의 마지막 확인은 `pnpm test`, `pnpm typecheck`, `pnpm build`다. 작업을 끝낸 PR에서 이 파일의 상태를 같이 바꾼다(K2).

## Tasks

- [x] 1. PR 1: [계약] 값 고치기 핵심
  - [x] 1.1 `LiveCommand.setValue`와 `WritableRange` 추가 (`src/state/native/protocol.ts`)
    - `{ kind: 'setValue'; frame; frames; fn; path; value }` 갈래와 주석(frame은 아래부터 0, frames는 브라우저가 본 스택 크기)
    - `WritableRange { address: string; size: number }`
    - 기존 갈래와 `LiveSessionResult`는 그대로. `live-session.ts`의 `command`가 새 `kind`를 `expr` 갈래로 보내지 않게, 아직 처리하지 않는 `setValue`는 `{ ok: false, stage: 'command' }`로 막아 둔다(PR 2에서 바꾼다)
    - _Requirements: 3.1, 12.3_
  - [x] 1.2 줄 목록과 대상 함수 (`src/state/value-edit.ts` 새 파일)
    - `EditContext`, `EditTarget`, `VariableRow`, `ChildRow` 형
    - `variableRows(frame)`: `values` 이름 순서 뒤에 `vars`에만 있는 이름, `text`는 `vars` 숫자 우선
    - `childRows(value)`: 자식마다 `label`(필드 이름 또는 `[n]`)·`text`, `more = value.truncated`
    - `editTargetOf(snapshot, frame, path)`: 경로를 따라 `ObservedValue`를 찾고 `kind`·`leaf`·`labelOk`·`frames`·`fn`을 채움. 없으면 `null`, `values` 없는 프레임은 `'scalar'`
    - `keepInspectedFrame(before, after, index)`: 스택 크기와 `0..index` 프레임 `id`가 모두 같을 때만 `index`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 4.4_
  - [x] 1.3 판정·식 검사·명령 만들기 (`src/state/value-edit.ts`)
    - `ReadOnlyReason`, `EditCheck`, `READ_ONLY_TITLE`(일곱 문구), `VALUE_TEXT_LIMIT`, `VALUE_TEXT_ERROR`, `FRAME_GONE_ERROR`
    - `editCheck(context, target)`: design 판정 순서 표 1–7 그대로(먼저 걸린 이유 하나)
    - `scanExpression(text)`: 리터럴(`"…"`, `'…'`) 밖의 `=`(비교 연산자 제외), 복합 대입, `++`, `--`, `;`, `,`, `{`, `}`, `sizeof` 아닌 `식별자(` 거절
    - `nullSafe(expression)`: 리터럴 밖 `\bNULL\b`를 `((void*)0)`으로
    - `buildSetValue(target, text)`: trim, 빈 글자·줄바꿈·200자 초과·`scanExpression` 실패면 `VALUE_TEXT_ERROR`. `frame`·`frames`·`fn`·`path`는 `target`에서만
    - `parseSetValue(value: unknown)`: design의 Bridge 쪽 모양 검사(`0 ≤ frame < frames ≤ 64`, `fn` 1–200자, `path` `labelOk`, `value` 1–200자·`scanExpression` 통과)
    - `consoleLinesForValue(command, after)`: `expr <path> = <value>`와 `<fn>().<path> = <readBack>`(없으면 `vars` 숫자, 둘 다 없으면 `?`)
    - _Requirements: 2.1, 3.4, 3.5, 3.6, 4.3, 4.4, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.8, 8.4, 12.1, 12.3, 12.4_
  - [ ]* 1.4 Property 1 속성 테스트 (`src/state/value-edit.test.ts`)
    - **Property 1: 고칠 수 있는 때와 이유**
    - "편집 가능" 생성기를 `fc.oneof`로 섞어 참인 경우가 충분히 나오게 한다. 구조가 같은 복사본에 같은 결과
    - **Validates: Requirements 2.1, 4.3, 4.4, 5.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.8**
  - [ ]* 1.5 Property 2 속성 테스트 (`src/state/value-edit.test.ts`)
    - **Property 2: 값 명령은 대상만 쓰고 금지된 식을 막는다**
    - 생성기: 앞뒤 공백, `\n`·`\r`, 199–202자 경계, 리터럴 안 `=`·`,`, `NULL`, `&y`, `n + 1`, `s.a = 1`, `free(p)`, 대상 이름과 같은 글자
    - **Validates: Requirements 3.6, 4.2, 12.1, 12.3**
  - [ ]* 1.6 Property 3 속성 테스트 (`src/state/value-edit.test.ts`)
    - **Property 3: 브라우저가 만든 값 명령은 Bridge 검사를 통과한다**
    - JSON 왕복 뒤 `parseSetValue`가 깊이 같은 명령을 돌려줌. 필드 빠짐·형 다름·범위 밖 `frame`·`labelOk` 아닌 `path`·금지 식은 `null`
    - **Validates: Requirements 12.3, 12.4**
  - [ ]* 1.7 Property 7 속성 테스트 (`src/state/value-edit.test.ts`)
    - **Property 7: 줄 목록·자식 줄·프레임 유지**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**
  - [ ]* 1.8 `value-edit` 단위 테스트 (`src/state/value-edit.test.ts`)
    - `READ_ONLY_TITLE` 일곱 문구가 요구사항 문구와 글자까지 같음
    - `editTargetOf`가 없는 프레임·경로에 `null`, 해석기 프레임(`values` 없음)에 `'scalar'`
    - `nullSafe`: `"NULL"` 리터럴은 그대로, `p == NULL`의 `NULL`은 `((void*)0)`
    - _Requirements: 3.4, 4.4, 7.2, 7.3, 7.4, 7.5, 7.6_
  - [x] 1.9 `/live/command`의 `setValue` 모양 검사 (`server/bridge/plugin.ts`)
    - `command.kind === 'setValue'`이면 `parseSetValue(command)`가 `null`일 때 `400 { error: 'Bad request' }`
    - `isTrustedRequest`는 그대로 앞에서 돈다
    - _Requirements: 12.4, 12.7_

- [x] 2. 체크포인트: PR 1
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. 질문이 생기면 사람에게 묻는다.
  - 같은 PR에서 이 파일의 1.1–1.9 상태를 바꾼다(K2).

- [x] 3. PR 2: [계약] 메모리 쓰기와 Bridge 처리
  - [x] 3.1 `LiveCommand.writeMemory` 추가 (`src/state/native/protocol.ts`)
    - `{ kind: 'writeMemory'; address: string; bytes: readonly number[] }`와 주석
    - 1.1에서 막아 둔 갈래에 `writeMemory`도 넣는다(3.8에서 실제 처리로 바꾼다)
    - _Requirements: 6.2, 12.3_
  - [x] 3.2 메모리 편집 순수 함수 (`src/state/mem-edit.ts` 새 파일)
    - `BYTE_TEXT_ERROR`, `OUTSIDE_ERROR`, `ADDRESS_ERROR`, `MAX_WRITE_BYTES`
    - `parseByteText`, `formatBytes`(`0x` + 소문자 두 자리), `byteRows`(8바이트·오프셋)
    - `buildHeapWrite(block, offset, text)`: 주소는 `block.address + offset`(BigInt), 관측 바이트 넘으면 `OUTSIDE_ERROR`
    - `buildAddressWrite(address, text)`: `0x` 16진수 아니면 `ADDRESS_ERROR`, 주소를 소문자로 정규화
    - `parseWriteMemory(value: unknown)`, `insideOneRange(ranges, start, len)`, `consoleLineForWrite(command)`
    - `heapEditCheck(context, block)`: `editCheck`의 1–4 순서 뒤 freed 블록은 `Freed block. Bytes are read-only.`
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 6.2, 6.3, 6.5, 8.5, 12.2, 12.3_
  - [ ]* 3.3 Property 4 속성 테스트 (`src/state/mem-edit.test.ts`)
    - **Property 4: 메모리 명령은 바이트 글자를 왕복하고 주소를 검사한다**
    - 생성기: `0x` 유무, 한두 자리, 0·32·33개 경계, 잘못된 자리, 관측 바이트 경계의 `offset`
    - **Validates: Requirements 5.3, 5.4, 6.2, 6.5, 8.5, 12.2**
  - [ ]* 3.4 Property 5 속성 테스트 (`src/state/mem-edit.test.ts`)
    - **Property 5: 범위 안 검사는 모델과 같다**
    - 바이트별 모델 함수와 비교. 꼭 맞는 쓰기, 한 바이트 넘침, 두 범위 걸침. `parseWriteMemory` JSON 왕복
    - **Validates: Requirements 6.3, 6.4, 12.4**
  - [x] 3.5 공유 관측 모듈 뽑기 (`server/bridge/observe.ts` 새 파일, `server/bridge/trace.ts`)
    - `trace.ts`의 자식 읽기(깊이 2, 자식 12, 프레임 예산 64, 포인터 비역참조)를 `observeVariable`로, 블록 바이트 읽기(최근 6개, 각 32바이트)를 `readLiveMemory`로 옮긴다
    - `fnName(frame)`(`name.replace(/\(.*$/, '')`)도 여기로 옮겨 `trace.ts`와 `live-session.ts`가 같이 쓴다
    - `trace.ts`는 동작이 바뀌지 않는다. 기존 녹화 테스트가 그대로 통과해야 한다
    - _Requirements: 9.1, 9.2, 9.3_
  - [x] 3.6 lldb-dap 변수 주소·크기 확인 (`server/bridge/bridge.test.ts`)
    - design은 Writable_Range의 변수 크기를 "DAP `variables`가 주면 그대로, 없으면 식 문맥 `evaluate "sizeof(<path>)"`"로 정했다. 표준 DAP `Variable`에는 크기 필드가 없고, `memoryReference`도 lldb-dap 버전에 따라 없을 수 있다. 구현 전에 실제 응답을 확인한다
    - 확인 테스트(도구 없으면 `t.skip`): `int`, `char`, 포인터, 구조체, 배열 지역 변수가 있는 C를 live로 멈추고, `variables` 응답에 `memoryReference`가 있는지, 크기를 알 수 있는 필드가 있는지 단언한다. 같은 프레임 `frameId`로 `evaluate "sizeof(x)"`(`context: 'watch'`)와 `evaluate "&x"`가 기대한 크기·주소를 주는지 단언한다
    - 결과에 따라 3.7의 경로를 정한다: `memoryReference`가 없으면 주소는 `evaluate "&<path>"`로 읽는다. 크기 필드가 없으면 `sizeof`를 쓴다. `sizeof`도 실패하는 값은 `varSlots`에 넣지 않는다(쓰기 거절 쪽으로 안전하게)
    - 확인 결과와 고른 경로를 design.md V1 절 "Writable_Range" 항목과 이 작업 아래에 적는다
    - 확인 결과(lldb-2103, LLVM 21): `memoryReference`는 다섯 형 모두 있다(`supportsMemoryReferences` 없이도). 크기 필드는 없다. watch `sizeof(x)`는 4·1·8·8·16, `&x`는 `memoryReference`와 같은 주소(`&c`는 뒤에 글자가 붙어 앞 16진수만 읽음). 없는 이름의 `sizeof`는 실패한다
    - 3.7 경로: 주소는 `memoryReference`, 없으면 `&<path>`의 앞 16진수. 크기는 늘 `sizeof(<path>)`. 둘 중 하나라도 못 읽으면 `varSlots`에 넣지 않는다
    - _Requirements: 6.3, 9.4_
  - [x] 3.7 live capture 확장 (`server/bridge/live-session.ts`)
    - `toValue`만 부르던 자리를 `observeVariable`로 바꾸고, 블록 바이트는 `readLiveMemory`로 읽는다
    - 세션에 `liveMemory: Map<string, number>`(살아 있는 블록 주소→크기)를 두고 `readHeap`의 alloc/free로 갱신한다
    - 프레임마다 관측 변수의 주소·바이트 크기를 3.6에서 정한 방법으로 모아 `varSlots: WritableRange[]`에 넣는다. 브라우저로 보내지 않는다
    - _Requirements: 9.1, 9.2, 9.3, 9.4_
  - [x] 3.8 `setValue`·`writeMemory` 명령 처리 (`server/bridge/live-session.ts`)
    - `command`에서 두 갈래를 `expr` 앞에 둔다(1.1·3.1의 임시 거절을 바꾼다)
    - `setValue`: `lastFrames` 크기와 그 자리 `fnName`이 다르면 `FRAME_GONE_ERROR`. 맞으면 `stackTrace`로 받은 `frameId`로 `evaluate "(<path>) = (<value>)"`, `context: 'watch'`, 뒤에 `capture`
    - `writeMemory`: `writableRanges(s)`(`varSlots` + `liveMemory`의 주소·`min(size, 32)`)로 `insideOneRange`가 거짓이면 `OUTSIDE_ERROR`. 참이면 DAP `writeMemory`(base64 `data`), 뒤에 `capture`
    - 성공은 `{ ok: true, steps: [snap], end: null }`. lldb-dap 실패는 기존 `catch`로 `stage: 'command'`. 값과 바이트는 DAP 필드로만 보낸다
    - _Requirements: 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.2, 6.3, 6.4, 8.1, 8.3, 12.5, 12.6, 12.8_
  - [x] 3.9 `/live/command`의 `writeMemory` 모양 검사 (`server/bridge/plugin.ts`)
    - `command.kind === 'writeMemory'`이면 `parseWriteMemory(command)`가 `null`일 때 `400 { error: 'Bad request' }`
    - _Requirements: 12.4, 12.7_
  - [ ]* 3.10 Bridge 통합 테스트: 값 고치기 (`server/bridge/bridge.test.ts`)
    - design Testing Strategy 1–7: 재귀 `f`의 아래 프레임 `n`만 바뀜, 포인터를 `&y`와 `NULL`로, `arr[2]`만 바뀜, `s.a`만 바뀜, `char`에 `300`을 넣으면 잘린 값을 돌려줌, `abc`는 `stage: 'command'`이고 값 그대로, `frames`가 하나 크면 `That frame is no longer on the stack.`
    - _Requirements: 2.6, 3.3, 3.4, 4.2, 8.3, 12.5, 12.6, 13.7_
  - [ ]* 3.11 Bridge 통합 테스트: 메모리·관측·신뢰 (`server/bridge/bridge.test.ts`)
    - design Testing Strategy 8–11: 힙 바이트 쓰기가 새 단계에 반영됨, Writable_Range 밖 쓰기는 `Outside observed memory. …`이고 바이트 그대로, `X-BooBug` 없으면 `403`·모양 틀린 본문은 `400`, live 단계가 같은 줄의 녹화 실행과 같은 자식·힙 바이트를 담음
    - _Requirements: 5.3, 6.4, 8.1, 9.1, 9.2, 9.3, 12.4, 12.7, 13.7_

- [x] 4. 체크포인트: PR 2
  - 같은 PR에서 이 파일의 3.1–3.11 상태를 바꾼다(K2).
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. clang과 lldb-dap이 있는 macOS에서 Bridge 테스트가 건너뛰지 않고 도는지 본다. 질문이 생기면 사람에게 묻는다.

- [x] 5. PR 3: Notebook UI와 앱 배선
  - [x] 5.1 `sendLive` 공통 경로 뽑기 (`src/app.tsx`)
    - `runLiveCommand` 몸통(보내기, `liveIdRef` 확인, `appendLiveSteps`, `replaceSession`, `captureBeat`, 종료 처리)을 `sendLive(sid, cmd, animate): Promise<LiveOutcome>`로 뽑는다. live `replaceSession` 때 `liveLog` ref를 새 `log`로 바꾼다
    - `runLiveCommand`의 동작은 바뀌지 않는다
    - _Requirements: 8.2_
  - [ ]* 5.2 Property 6 속성 테스트 (`src/state/native/to-session.test.ts`)
    - **Property 6: 고치기 단계는 테이프 끝에만 붙는다**
    - `NativeStep` 생성기: 1–4 프레임, 정수·포인터·구조체 값, 마지막 단계와 같은 `fn`·`file`
    - **Validates: Requirements 8.2, 8.6, 8.7**
  - [x] 5.3 `onSetValue`, `onWriteMemory`, `editContext` (`src/app.tsx`)
    - 바쁨이면 `Waiting for LLDB…`, live 세션이 없으면 `Start Debug to edit values.`(세션을 열지 않음)
    - 실패는 메시지만 돌려주고 콘솔에 쓰지 않는다. 성공은 `consoleLinesForValue` 두 줄 또는 `consoleLineForWrite` 한 줄
    - `editContext`는 design 식대로(`'open'`/`'ended'`/`'none'`, `selected`, `tail`, `tailStatus`, `busy`). `<Notebook>`에 세 prop을 넘긴다
    - 에디터 텍스트, `Session.source`, 브레이크포인트는 건드리지 않는다
    - _Requirements: 7.1, 7.2, 7.3, 7.5, 8.2, 8.4, 8.5, 8.7, 12.5_
  - [x] 5.4 Variables 탭 줄과 프레임 유지 (`src/panels/notebook/notebook.tsx`)
    - `variableRows`로 줄, 구조체·배열은 펼치면 `childRows`와 `More not observed`
    - 스냅숏이 바뀔 때 `keepInspectedFrame(prevFrames.current, snapshot.frames, i)`. 같은 프레임이면 펼친 줄 유지
    - 이름 버튼의 watch 토글은 그대로
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_
  - [x] 5.5 Value_Editor (`src/panels/notebook/notebook.tsx`)
    - 줄마다 `editTargetOf` → `editCheck`. 편집 가능하면 `Edit <path>` 버튼과 더블클릭, 아니면 값 칸 `title`에 `READ_ONLY_TITLE[reason]`
    - 열 때 값 글자를 넣고 `focus()`·`select()`. Enter는 `buildSetValue` → `onSetValue`, 바쁜 동안 Enter 무시·`aria-busy`·`readOnly`. Escape나 Enter 없는 blur는 닫음. 오류는 `<p role="alert">`, 글자 유지
    - 스냅숏이 바뀌거나 `busy` 아닌 이유로 읽기 전용이 되면 닫는다
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.6, 4.1, 4.3, 4.4, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 12.1, 12.5_
  - [x] 5.6 Heap_Byte_Grid와 Memory_Editor (`src/panels/notebook/notebook.tsx`)
    - 블록을 열면 바이트가 없으면 `Bytes not observed.`, 있으면 `byteRows` 표와 필요하면 `Showing <n> of <size> bytes.`
    - `heapEditCheck`가 허락하면 바이트 칸(하나 또는 이어진 범위)을 골라 Byte_Text를 넣고 `buildHeapWrite` → `onWriteMemory`
    - Heap 탭의 Memory_Editor(주소 + Byte_Text) → `buildAddressWrite`. 포인터 줄의 `Write memory here`가 주소를 채운다
    - 성공·실패·바쁨 처리는 Value_Editor와 같다. 세션이 끝나거나 단계가 바뀌면 Memory_Editor 오류를 지운다
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.5, 6.6, 7.7, 12.2, 12.5_

- [x] 6. 체크포인트: PR 3
  - 같은 PR에서 이 파일의 5.1–5.6 상태를 바꾼다(K2).
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. `boundaries.test.ts`가 Notebook의 A2와 `state/` 새 파일의 A1을 잡는지 본다. 질문이 생기면 사람에게 묻는다.

- [x] 7. PR 4: `I` 키
  - [x] 7.1 저택 키 목록 뽑기 (`src/game/manor-keys.ts` 새 파일, `src/game/manor-world.ts`)
    - `MANOR_MOVE_KEYS`(지금 `KEYS`의 W A S D, 방향키, Shift L/R), `MANOR_KEY_CODES`(이동 키 + KeyE KeyX KeyQ KeyR KeyF Digit1..7 Escape KeyZ KeyY)
    - `manor-world.ts`의 `KEYS`는 `new Set(MANOR_MOVE_KEYS)`. 동작은 같다. `three`를 import하지 않는다
    - _Requirements: 11.1, 11.4_
  - [x] 7.2 `matchInspectorShortcut` (`src/shell/inspector-shortcut.ts` 새 파일, `src/state/keys.ts`)
    - `KEY_CODE.KeyI` 추가
    - `ShortcutKey` 형과 순수 함수. `code === 'KeyI'`, 수정 키 넷 거짓, `repeat`·`isComposing` 거짓, `keyCode !== 229`, 글자 입력 칸 밖, `available`일 때만 참. `e.key`는 보지 않는다
    - _Requirements: 10.2, 10.3, 10.4, 10.5_
  - [x] 7.3 `isTextEntryTarget` (`src/shell/key-target.ts` 새 파일)
    - `closest('input, textarea, select, [contenteditable]')`(`contenteditable="false"` 제외) 또는 `isContentEditable`
    - _Requirements: 10.4_
  - [x] 7.4 Rail 버튼 단축키 표시 (`src/shell/shell-parts.tsx`)
    - `RAIL` 항목에 `shortcut?: string`(Inspector만 `'I'`), 버튼에 `data-panel`, `aria-keyshortcuts`
    - tip 문구를 순수 함수 `railTip(...)`로 뽑아 `Inspector (I) · hide` / `Inspector (I) · show` / `… · needs a running file`
    - _Requirements: 10.7_
  - [x] 7.5 `I` 키 리스너 (`src/app.tsx`)
    - `App`의 `window` `keydown`(bubble). `defaultPrevented`면 무시, `matchInspectorShortcut(e, isTextEntryTarget(e.target), availableRef.current.has('inspector'))`가 참일 때만 `preventDefault` 뒤 `toggle('inspector')`
    - 닫을 때 포커스가 Inspector 카드 안이면 먼저 `.railbar [data-panel="inspector"]`로 옮긴다
    - F 키·F1 리스너와 저택 `keyDown`은 바꾸지 않는다
    - _Requirements: 10.1, 10.5, 10.6, 11.1, 11.2, 11.3_
  - [ ]* 7.6 Property 8 속성 테스트 (`src/shell/inspector-shortcut.test.ts`)
    - **Property 8: `I` 키 판정**
    - `KeyI` 확률을 높인 생성기. `key` 값(`i`·`I`·`ㅑ`)은 결과에 영향 없음
    - **Validates: Requirements 10.2, 10.3, 10.4, 10.5, 11.4**
  - [ ]* 7.7 단축키 충돌·tip 단위 테스트 (`src/shell/inspector-shortcut.test.ts`, `src/shell/layout.test.ts` 또는 새 `src/shell/shell-parts.test.ts`)
    - `DEBUGGER_SHORTCUTS`의 모든 항목과 `MANOR_KEY_CODES`의 모든 코드(Shift 유무 둘 다)가 거짓, `rangeKeyFor('KeyI') === null`
    - `railTip`이 `Inspector (I) · hide` / `Inspector (I) · show`를 만듦
    - _Requirements: 10.7, 11.2, 11.3, 11.4, 13.6_

- [x] 8. 마지막 체크포인트: PR 4
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. 질문이 생기면 사람에게 묻는다.
  - 같은 PR에서 이 파일의 7.1–7.7과 1–8 상위 작업 상태를 바꾼다(K2).

## Notes

- `*`가 붙은 작업은 테스트라 건너뛸 수 있다. 다만 요구사항 13.2–13.7은 이 테스트들을 요구하므로, PR을 올리기 전에는 해당 PR의 테스트 작업을 끝낸다.
- 브라우저 확인(design Testing Strategy "브라우저 확인")과 캡처는 코딩 작업이 아니라 이 목록에 넣지 않았다. PR 3, 4 설명에 절차와 캡처를 붙인다(G5).
- README 사용법(Inspector 값 고치기, `I` 키)과 steering `product.md` 표 갱신은 PR 3, 4에서 같이 한다.
- 3.6 확인 결과가 design의 가정(변수 크기를 `variables`나 `sizeof`로 얻음)과 다르면 3.7 전에 사람에게 알리고 design.md를 고친다.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4", "1.9"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7"] },
    { "id": 7, "tasks": ["1.8"] },
    { "id": 8, "tasks": ["2"] },
    { "id": 9, "tasks": ["3.1", "3.5"] },
    { "id": 10, "tasks": ["3.2", "3.6"] },
    { "id": 11, "tasks": ["3.3", "3.7", "3.9"] },
    { "id": 12, "tasks": ["3.4", "3.8"] },
    { "id": 13, "tasks": ["3.10"] },
    { "id": 14, "tasks": ["3.11"] },
    { "id": 15, "tasks": ["4"] },
    { "id": 16, "tasks": ["5.1", "5.2", "5.4"] },
    { "id": 17, "tasks": ["5.3", "5.5"] },
    { "id": 18, "tasks": ["5.6"] },
    { "id": 19, "tasks": ["6"] },
    { "id": 20, "tasks": ["7.1", "7.2", "7.3", "7.4"] },
    { "id": 21, "tasks": ["7.5", "7.6"] },
    { "id": 22, "tasks": ["7.7"] },
    { "id": 23, "tasks": ["8"] }
  ]
}
```
