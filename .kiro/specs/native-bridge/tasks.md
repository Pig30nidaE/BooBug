# Implementation Plan: native-bridge

## Overview

작업 1과 2는 이미 들어간 코드다. 이 spec을 쓰기 전에 구현했고, 코드와 테스트를 기준으로 완료로 표시했다. 작업 3부터가 남은 일이다. 순서는 신뢰 경계 보강(3), 세션 변환 테스트(4), live 제어를 `src/state/`로 옮기기(5), 주석 정리(6), 중복 정리(7, 선택), 체크포인트(8)다.

## 시작 전 메모

- 열린 항목 N1–N4(`requirements.md`)는 작업이 아니다. 사람이 정한 뒤 작업을 더한다.
- 모든 작업의 마지막 확인은 `pnpm test`, `pnpm typecheck`, `pnpm build`다. 브리지 테스트는 clang과 lldb-dap이 있는 컴퓨터에서 돌려 건너뛰지 않았는지 확인한다(`ℹ skipped 0`).
- 최상위 작업 하나는 브랜치 하나, PR 하나다(G2, G4). 브랜치 이름은 `feat/native-bridge-<설명>` 또는 `fix/native-bridge-<설명>`이다.
- `src/state/`나 `src/interp/types.ts`를 바꾸는 PR은 제목 앞에 `[계약]`을 붙이고 설명에 영향받는 곳을 적는다(C1, C3).
- 각 최상위 작업의 마지막 하위 작업은 커밋이다. 그 안에서 이 파일의 체크박스를 `[x]`로 바꾼다(K2).
- `*` 표시가 붙은 하위 작업은 선택이다. 속성 번호는 `design.md`의 Correctness Properties를 따른다.
- 새 라이브러리는 쓰지 않는다.

## Tasks

- [x] 1. 기록 실행과 세션 변환 (PR #11, `eca1a3d`)
  - [x] 1.1 Vite 플러그인과 신뢰 검사
    - `server/bridge/plugin.ts`: `/bridge/health`, `/bridge/run`, `isTrustedRequest`, 8 MB 본문 제한, 요청 모양 검사, 한 번에 하나.
    - _Requirements: 1.1, 1.2, 2.1–2.6_
  - [x] 1.2 프로젝트 컴파일과 링크
    - `trace.ts`의 `compileProject`, `safePath`, `parseDiagnostics`, `parseProjectDiagnostics`, `objectSymbols`, `pickObjects`. heap shim.
    - _Requirements: 2.4, 3.1–3.5_
  - [x] 1.3 기록 실행
    - `trace.ts`의 `runNative`와 `trace`. `dap.ts`. 3,000단계와 60초 한도, 임시 폴더 지우기.
    - _Requirements: 4.1–4.8_
  - [x] 1.4 세션 변환과 결과 적용
    - `src/state/native/to-session.ts`의 `nativeSession`, `functionsOf`. `native-run.ts`의 `nativeRequest`, `entryFileFor`, `applyNativeResult`, `compilerDiagnostics`, `wantsNative`.
    - _Requirements: 3.2, 3.6, 3.7, 5.1–5.7, 6.2–6.4_
  - [x] 1.5 브라우저 클라이언트
    - `src/platform/bridge.ts`의 `checkBridge`, `connectBridge`, `bridgeRunner`.
    - _Requirements: 1.1, 1.3_
  - [x] 1.6 테스트
    - `server/bridge/bridge.test.ts`(도구가 필요한 테스트는 `t.skip`), `src/state/native/to-session.test.ts`.
    - _Requirements: 9.1, 9.2_

- [x] 2. live LLDB 세션 (`1722693`, `5209847`)
  - [x] 2.1 `LiveLldbManager`
    - `server/bridge/live-session.ts`: 세션 하나, `step`/`jump`/`until`/`return`/`expr`/`breakpoints`, 10분 유휴 종료, 서버 종료 시 정리. `/bridge/live/start`, `/command`, `/stop`.
    - _Requirements: 7.1–7.3, 7.8, 7.9_
  - [x] 2.2 다시 들어가기
    - `hitCondition` 임시 브레이크포인트와 `targetStep` 빨리 감기.
    - _Requirements: 8.1–8.3_
  - [x] 2.3 화면 연결
    - `src/app.tsx`: Start Debug가 live로 시작, 툴바·F 키·콘솔 명령, 브레이크포인트 동기화, Run to end, Reset, 테이프에서 다시 들어가기. `to-session.ts`의 `liveNativeSession`, `appendLiveSteps`.
    - _Requirements: 6.1, 7.4–7.7, 8.4_
  - [x] 2.4 테스트
    - `LiveLldbManager supports targetStep re-entry, expr mutation, and thread jump`, `… hitCondition re-entry and breakpoints on Continue`.
    - _Requirements: 9.1_

- [ ] 3. 신뢰 경계 보강
  - [ ] 3.1 원격 주소 검사
    - `isTrustedRequest`가 `req.socket.remoteAddress`도 본다. `127.0.0.1`, `::1`, `::ffff:127.0.0.1`이 아니면 `false`다. `pnpm dev --host`로 띄워도 다른 컴퓨터의 요청은 `403`이다.
    - 확인: `bridge.test.ts`의 신뢰 검사 테스트에 원격 주소 경우를 더한다(loopback 세 가지 통과, `192.168.0.2` 거절, 주소 없음 거절).
    - _Requirements: 2.7_
  - [ ] 3.2 live 명령 모양 검사
    - `plugin.ts`에 `isLiveCommand(value)`를 만든다. `kind`가 여섯 가지 중 하나이고 필드 타입이 `LiveCommand`와 맞아야 한다(`step.mode`는 네 값 중 하나, `jump`/`until`의 `line`은 양의 정수, `return.value`는 없거나 문자열, `expr.expression`은 문자열, `breakpoints`는 문자열 키와 양의 정수 배열). 아니면 `400 Bad request`.
    - 확인: 단위 테스트(맞는 명령 여섯 가지 통과, 잘못된 `mode`, 음수 줄, 숫자 `expression`, 배열이 아닌 브레이크포인트 거절).
    - _Requirements: 2.8_
  - [ ]* 3.3 경로와 신뢰 검사 속성 테스트
    - **Property 4: `safePath`를 통과한 경로는 항상 `work/src` 안이다** (`safePath`를 export한다)
    - **Property 5: 헤더, `Origin`, 원격 주소 중 하나라도 어긋나면 `isTrustedRequest`는 `false`다**
    - 확인: `pnpm test`.
  - [ ] 3.4 커밋
    - 체크박스를 `[x]`로 바꾸고 `fix(bridge): reject remote and malformed requests`로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.

- [ ] 4. 세션 변환 테스트
  - [ ] 4.1 `liveNativeSession`, `appendLiveSteps` 단위 테스트
    - (2026-11-29) live 단계의 `free`가 앞서 할당된 블록을 해제로 표시하는 테스트는 더했다(`to-session.test.ts`). 나머지 경우는 아직이다.
    - `to-session.test.ts`에 더한다. 빈 단계로 시작하면 `main` 프레임 하나인 Snapshot이 생긴다. `end`가 있으면 마지막 Snapshot이 종료 상태다. 되감은 단계(`selected < log.length - 1`)에서 붙이면 그 뒤 기록이 버려지고 번호가 이어진다. 붙이기 전 힙 블록 번호가 이어진다.
    - 확인: `pnpm test`.
    - _Requirements: 9.3_
  - [ ]* 4.2 세션 변환 속성 테스트
    - **Property 1: 힙 번호 일관성**
    - **Property 2: 되감기는 `log`를 바꾸지 않는다**
    - **Property 3: 붙이기는 선택 뒤를 버린다**
    - 확인: `pnpm test`.
  - [ ] 4.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `test(native): cover live session conversion`으로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.

- [ ] 5. live 제어를 `src/state/`로 옮기기
  - [ ] 5.1 `LiveRunner`와 live 액션
    - `src/state/native/live-actions.ts`를 만든다. `NativeRunner`처럼 `LiveRunner { start, command, stop }` 인터페이스를 받는다. `startLive(opts)`, `liveCommand(command, label)`, `reenter(step)`, `stopLive()`를 순수 TS로 만든다. 다시 들어가기의 도착 횟수 계산은 `hitCountAt(log, step)` 순수 함수로 뺀다.
    - live 세션 ID와 바쁨 표시는 `WorkspaceState.native`에 `liveId: string | null`, `liveBusy: boolean`으로 둔다. 계약 변경이다(추가만).
    - DOM, React를 import하지 않는다(A1).
    - _Requirements: 9.4, 7.4, 7.5, 8.1, 8.3, 8.4_
  - [ ] 5.2 `app.tsx` 정리
    - `app.tsx`의 `liveId` 상태, `startLiveAt`, `ensureLiveLldb`, `runLiveCommand`, `onReenter`, 브레이크포인트 동기화를 5.1의 액션 호출로 바꾼다. `src/platform/bridge.ts`가 `LiveRunner`를 구현한다. 콘솔 명령 해석은 `src/state/native/console-commands.ts`의 순수 함수 `parseConsoleCommand(raw)`로 뺀다.
    - 확인: `pnpm dev`에서 Start Debug, Step in/over/out, Continue, Run to end, Reset, 브레이크포인트 추가·삭제, 콘솔 `n`, `jump`, `expr`, 테이프에서 다시 들어가기가 전과 같다. PR 설명에 절차와 결과를 적는다(G5).
    - _Requirements: 6.1, 7.4–7.7, 8.1–8.4_
  - [ ] 5.3 테스트
    - 가짜 `LiveRunner`로 시작, 명령, 끝난 세션, 다시 들어가기(`hitCountAt`), 브레이크포인트 동기화를 Node에서 확인한다. `parseConsoleCommand` 단위 테스트(별칭 전부, 알 수 없는 명령).
    - 확인: `pnpm test`. 경계 테스트(`boundaries.test.ts`) 통과.
    - _Requirements: 9.4_
  - [ ] 5.4 커밋
    - 체크박스를 `[x]`로 바꾸고 `refactor(native): move live lldb control into state`로 커밋한다. 제목 앞에 `[계약]`을 붙인다. G4 400줄을 넘으면 5.1+5.3과 5.2로 PR을 나눈다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.

- [ ] 6. 주석의 문서 참조 고치기
  - [ ] 6.1 `boobug-game-concept.md §6-x` 참조 바꾸기
    - `src/state/native/protocol.ts`, `server/bridge/live-session.ts`의 주석이 저장소에 없는 파일을 가리킨다. 이 spec의 요구사항 번호(7, 8)로 바꾼다.
    - 확인: `grep -rn "boobug-game-concept" src server`가 비어 있다.
  - [ ] 6.2 커밋
    - 체크박스를 `[x]`로 바꾸고 `docs(bridge): point comments at the native-bridge spec`으로 커밋한다. 작업 5와 같은 PR에 넣어도 된다.

- [ ]* 7. 중복 정리 (선택, 작업 5 뒤)
  - [ ]* 7.1 브리지 쪽 공통 함수
    - `trace.ts`와 `live-session.ts`가 같이 쓰는 힙 읽기, 스냅숏(`capture`), 멈춤 처리를 `server/bridge/dap-steps.ts`로 모은다. 동작은 바꾸지 않는다.
    - 확인: 도구가 필요한 브리지 테스트가 모두 통과한다(건너뛰기 0).
  - [ ]* 7.2 Snapshot 만들기 공통 함수
    - `to-session.ts`의 세 함수가 같이 쓰는 단계 Snapshot과 종료 Snapshot 만들기를 한 함수로 모은다.
    - 확인: `pnpm test`.
  - [ ]* 7.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `refactor(bridge): share step capture code`로 커밋한다.

- [ ] 8. 체크포인트
  - `pnpm test`(브리지 테스트 건너뛰기 0), `pnpm typecheck`, `pnpm build`가 통과하는지 확인한다. README `## 사용법`의 브리지 항목을 브라우저에서 한 번 훑는다. 열린 항목 N1–N4를 사람에게 다시 묻는다.

- [x] 9. 실제 C 편집 진단과 실행 경로
  - (2026-11-29) 해석기가 읽지 못하는 C 파일(예: `argv[1]`)에 해석기 오류 `Unsupported character "["`가 뜨던 문제를 고쳤다.
  - [x] 9.1 브리지 `POST /bridge/check`: `clang -fsyntax-only`로 열린 파일을 검사한다(실행과 따로 줄 선다). `NativeCheckResult`를 `protocol.ts`에 더했다(계약, 추가만).
  - [x] 9.2 에디터: 해석기가 읽을 수 있으면 해석기 진단, 아니면 브리지가 있을 때 입력이 멈추고 500 ms 뒤 clang 진단을 보인다(`interpreterAccepts`, `checkRequest`, `applySyntaxCheck`).
  - [x] 9.3 Start Debug: 해석기가 읽으면 해석기, 아니면 브리지(live LLDB). argv와 stdin은 콘솔의 Args / Stdin이 그대로 `main(argc, argv)`로 간다.
  - [x] 9.4 도움말: 미지원 목록 제목을 "Only without clang + lldb-dap"으로 바꾸고, 브리지가 연결되면 접는다.
