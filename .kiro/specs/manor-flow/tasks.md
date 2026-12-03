# Implementation Plan: manor-flow

## Overview

3D 저택의 방을 제어 흐름 모양으로 만든다. 순서는 구조 파서(1), 흐름 배치와 길 찾기(2), Room_Plan 연결과 방 순서(3), 저택 배치(4), 그리기와 주민의 길(5), 체크포인트(6)다.

## 시작 전 메모

- 새 라이브러리는 쓰지 않는다. `src/state/`, `src/interp/types.ts`는 바꾸지 않는다(계약 변경 없음).
- 작업 시작 시점의 커밋 안 된 `src/game/` 변경(배지·디딤돌 모양 등)은 `.git/boobug-backup/game-wip-*.patch`에 백업했다. `room-plan.ts`의 분기 좌표 조정과 `manor-world.ts`의 `intraRoomRoute` 상수 조정은 이 작업이 대신한다.
- 모든 작업의 마지막 확인은 `pnpm test`, `pnpm typecheck`, `pnpm build`다.

## Tasks

- [x] 1. 구조 파서 (`src/game/code-flow.ts`)
  - [x] 1.1 토크나이저와 재귀 하강 파서, `FlowNode`
    - _Requirements: 1.1–1.5_
  - [x] 1.2 단위 테스트와 속성 테스트(속성 1, 5)
    - 확인: `pnpm test`.

- [x] 2. 흐름 배치와 길 찾기 (`src/game/flow-layout.ts`)
  - [x] 2.1 문장, 나열, if, loop 상자
    - _Requirements: 2.1–2.4, 2.7_
  - [x] 2.2 Column 접기, 앞문 연결, 방 크기
    - _Requirements: 2.5, 2.6, 3.1–3.3_
  - [x] 2.3 다익스트라 길 찾기(역방향 ×3)
    - _Requirements: 5.1_
  - [x] 2.4 단위 테스트와 속성 테스트(속성 2, 3, 4)
    - 확인: `pnpm test`.

- [x] 3. Room_Plan 연결과 방 순서 (`src/game/room-plan.ts`)
  - [x] 3.1 `buildRoomPlan`이 파서와 배치를 쓰게 하고 `RoomPlan` 필드를 바꾼다
  - [x] 3.2 `route`, `callOrder`
    - _Requirements: 4.1, 4.2_
  - [x] 3.3 테스트 갱신
    - 확인: `pnpm test`.

- [x] 4. 저택 배치 (`src/game/manor-layout.ts`)
  - [x] 4.1 방마다 다른 반폭, `furnished`, `roomExit`/`roomRoute`
    - _Requirements: 3.4, 4.3_
  - [x] 4.2 테스트 갱신
    - 확인: `pnpm test`.

- [x] 5. 그리기와 주민의 길
  - [x] 5.1 `manor-architecture.ts`: 방 껍데기 크기, 바닥 길, 고리, 갈림길
    - _Requirements: 6.1–6.4_
  - [x] 5.2 `manor-world.ts`: 호출 순서, 길 찾기, 갈림길마다 문 열기
    - _Requirements: 4.1, 5.1–5.3_
    - 확인: `pnpm typecheck`, `pnpm build`.

- [x] 6. 체크포인트
  - (2026-11-29) Chrome(ego-browser)에서 확인했다. `scripts/e2e.sh` 통과.
    - 예제 `fill()`: 줄 14에서 Step in 하면 주민이 오른쪽 돌아오는 길로 줄 11 머리에 돌아간다(본문을 거슬러 오르지 않음).
    - `else if` 사슬, 한 줄 `if`, 반복문 안의 `if`, 긴 직선 꼬리가 있는 프로그램을 live LLDB로 39단계 걸었다. 갈림길마다 문과 칸막이가 따로 서고, 주민이 해당 갈래에 선다.
    - 실제 폴더 프로젝트(`browser.c`, 방 40개)의 `main()`: 분기가 많아 철문과 칸막이가 촘촘한 미로처럼 보였다. 작업 7에서 고쳤다.
    - 테스트용으로 바꾼 `lantern-sample (copy).c`는 원래 내용으로 되돌렸다(글자 단위로 같음을 확인).

- [x] 7. if를 갈림길로 보이게 하기
  - [x] 7.1 Y자 갈림길: 비스듬히 갈라지고 비스듬히 합류, 이정표는 V자 안 (`flow-layout.ts`)
    - _Requirements: 2.2_
  - [x] 7.2 끊긴 디딤돌 대신 이어진 돌길, 칸막이 벽과 철문을 없애고 길 가운데 빛나는 선과 TRUE / FALSE 표지 (`manor-architecture.ts`)
    - _Requirements: 6.1, 6.4_
  - [x] 7.3 브라우저 확인: `else if` 사슬과 두 갈래 `if`를 live LLDB로 걸었다. 고른 길이 밝아지고 다른 길은 흐려진다. 테스트용 파일은 되돌렸다.
  - `pnpm dev`에서 예제 프로그램(`main`의 if/else, `fill`의 while, `square`)과 큰 폴더 프로젝트를 Step, Step in, 되감기로 걸어 본다. 주민이 벽을 뚫지 않고 길을 따라가는지, 갈림길 문이 따로 열리는지, 긴 함수가 꺾여 들어가는지 본다. 캡처를 PR 설명에 붙인다(G5).
  - 커밋: `6f6311f`(작업 1–2, 순수 모듈과 테스트), `fb626b6`(작업 3–5, 저택). PR은 이 두 커밋으로 나눈다(G4).

- [ ] 8. `main`의 저택(PR #14)에 흐름 방 다시 연결하기
  - (2026-11-29) PR #13에 `main`을 병합하면서 저택 파일(`manor-world.ts`, `manor-architecture.ts`, `manor-layout.ts`, `manor-play.tsx`)은 PR #14 쪽을 택했다(병합 커밋 `5d599c7`). 그래서 작업 3–5와 7의 저택 연결(방마다 다른 크기, 호출 순서, 길 따라 걷기, 갈림길 표시, 복도와 턱)은 지금 화면에 없다. 순수 모듈 `code-flow.ts`, `flow-layout.ts`, `flow-grid.ts`, `room-plan.ts`와 테스트는 남아 있다. 연결하기 전 코드는 `backup/live-lldb-before-merge-main`(`c85d728`)에 있다.
  - [x] 8.1 PR #14의 방 모델(동, 복도 양쪽 방 `side`, 슬롯 유지)에 방마다 반폭·깊이를 받게 한다. 방 안 좌표를 `side`에 맞춰 뒤집는다.
    - (2026-11-29 확인) `manorLayout(names, previous, plans)`가 방마다 `half`·`depth`·`plan`을 받는다. 열 폭은 그 열에서 가장 넓은 방, 동 간격은 양쪽 가장 깊은 방으로 정한다. `roomToWorld`/`worldToRoom`이 방 좌표를 `side`에 맞춰 뒤집는다. 보행 판정은 흐름 방의 복도 칸(`isOpenAt`)을 본다.
  - [x] 8.2 `ManorPlay`가 방 소스(`RoomSource`)를 받아 `buildRoomPlan`으로 흐름 배치를 만든다. 값 상자(`ManorRoomStage`)는 길을 따라 그 줄의 자리에 둔다.
    - (2026-11-29 확인) `app.tsx`가 `project.symbols`로 `roomSources`를 만들어 넘긴다. `room-plan.ts`는 `return f(x);`의 호출 대상도 `callTarget`으로 잡는다.
  - [x] 8.3 바닥 길, 턱, 길 밖 어두운 바닥, 갈림길 빛 선을 PR #14의 방 껍데기 위에 그린다. 주민은 흐름 길 위로 걷는다.
  - [ ] 8.4 브라우저 확인: 예제와 `c_tools`의 `main()`(막다른 갈래가 많은 분배 함수).
    - (2026-11-29) 자동 확인만 했다: `tsc`, 테스트 228개(건너뜀 0), 빌드, `scripts/e2e.sh` 통과. 저택이 뜨고 핫바가 보이는 것까지 확인했다. 갈림길·막다른 갈래를 눈으로 걸어 보는 확인은 남았다.

- [x] 9. 에디터와 저택 위치 맞추기
  - (2026-11-29 확인) 커서 = 관리인(컨셉 2-3).
  - [x] 9.1 에디터 커서가 있는 방과 줄로 탐험자가 걸어간다(`walkToRoom(room, line)`, `cursorLine`). 편집 모드와 디버그 탐색 보기에서만.
  - [x] 9.2 저택에서 걸으면 에디터가 그 줄로 스크롤한다. 포커스는 뺏지 않는다(`onLocate` → `followLine`, `editor.tsx`). 코드 패널이 닫혀 있으면 하지 않는다.

- [x] 10. 저택에서 코드 고치기 (게임 → 에디터)
  - (2026-11-29 확인) README "에디터와 게임" 표의 "게임 → 에디터"를 처음 구현했다. 순수 함수는 `src/game/code-patch.ts`, 연결은 `app.tsx`의 `onManorMutateCode`.
  - [x] 10.1 핫바 1–6: 겨냥한 문장 뒤에 조각을 넣는다(`int v = 0;`, `v = v + 1;`, `if/else`, `while`, 다른 함수 호출, `return 0;`). 들여쓰기를 맞춘다(`insertSnippetAfter`).
  - [x] 10.2 Delete / Backspace(맥의 delete 키): 겨냥한 문장을 지운다. (2026-11-30) 걷다가 잘못 누르기 쉬워 Space / X에서 바꿨다. `if`/`while`은 블록 전체를, `else if` 사슬은 앞 닫는 중괄호를 남기고 지운다(`findBlockEndLine`, `deleteStatementAt`). (2026-12-02) 맥의 delete가 Backspace라 X로 다시 바꿨다(`manor-edit-flow`).
  - [x] 10.3 문장 한 줄 바꾸기(`replaceLineAt`, 들여쓰기 유지).
  - [x] 10.4 방 크기가 그대로면 바뀐 방 내부만 다시 짓는다.
  - [x] 10.5 단위 테스트 `code-patch.test.ts`.
  - [x] 10.7 `if` 컴포저에서 `else if` 분기를 원하는 만큼 더하고 지우며, `else`를 넣을지 고른다(`manor-play.tsx`, `manor-play.css`).
  - [x] 10.8 `if`와 `while`/`for` 컴포저의 Wrap(0–12): 0이면 새 블록을 넣고, N이면 겨냥한 문장 다음의 기존 문장 N개를 들여써서 블록 안으로 감싼다(`wrapStatementsAfter`). 블록 문장(`if`/`while`)은 통째로 한 개로 센다. 바깥 블록이나 함수의 닫는 `}`는 넘지 않는다.
    - (2026-11-29 확인) 테스트 229개, `tsc`, 빌드, `scripts/e2e.sh`, `git diff --check` 통과. 가장자리 경우를 직접 돌려 봤다: N이 남은 문장보다 크면 `}` 앞에서 멈춘다. 함수 첫 문장도 감싼다.
  - [x] 10.9 저택에서 한 편집(Delete 지우기, 핫바 넣기, 줄 바꾸기) 되돌리기
    - `src/state/code-history.ts`: 편집마다 앞뒤 전체 텍스트를 기록한다(최대 50개). 지운 `if/else` 블록도 그대로 돌아온다. 그 뒤 에디터에서 따로 고친 파일의 기록은 덮어쓰지 않고 버린다. 내장 예제를 고치면 생기는 사본 파일에 기록한다.
    - 저택에서 Ctrl/Cmd+Z 되돌리기, Ctrl/Cmd+Shift+Z(또는 Ctrl+Y) 다시 하기. 핫바의 Delete 옆 Undo / Redo 버튼. 지우면 콘솔에 되돌리는 방법을 알린다.
    - 에디터에서 직접 친 글은 지금처럼 CodeMirror의 되돌리기를 쓴다.
    - (2026-11-29 확인) `code-history.test.ts` 4개, 전체 테스트 233개, `tsc`, 빌드, `scripts/e2e.sh` 통과. 브라우저에서 Space로 `int *a = malloc(16);`을 지우고 Cmd+Z로 글자 그대로 되돌렸고, Cmd+Shift+Z로 다시 지워지는 것을 확인했다.
  - [ ] 10.6 열린 점:
    - 핵심 원칙 2("패치는 미리보기 → 확정")와 다르다. 지금은 확정 없이 바로 에디터 텍스트를 바꾼다(`editOpenFile`). 미리보기를 넣을지, 바로 고치기를 원칙으로 바꿀지 정해야 한다.
    - 조각의 변수 이름(`v`)과 호출 대상(목록의 첫 다른 함수)이 고정이다.
    - 디버그 중 고치면 다시 컴파일해 처음부터 돈다(clang + LLDB, 이어서 실행 없음).
    - 줄 단위 패치라 한 줄에 문장이 여럿이거나 매크로 안이면 틀릴 수 있다.
    - 브라우저에서 넣기·지우기를 눈으로 확인하지 않았다.
    - Wrap이 선언(`int a = 1;`)을 감싸면 그 변수가 블록 안으로 들어가서, 뒤에서 쓰면 clang이 `use of undeclared identifier`를 낸다. 막지 않고 clang 진단에 맡긴다. 선언을 감싸려 하면 알릴지 정해야 한다.
    - Wrap 0으로 `return` 뒤에 넣으면 도달하지 못하는 코드가 생긴다. 빈 블록은 공백만 있는 줄 하나를 남긴다.
      - (2026-12-02 `manor-edit-flow` 3, 4) Wrap 숫자 입력을 범위 선택 화면으로 바꿨다. 빈 본문은 공백 줄 없이 헤더 다음 줄이 바로 닫는 줄이다. 브라우저에서 넣기를 확인했다.

- [x] 11. 더 자연스러운 동작 (Universal Animation Library 2)
  - (2026-11-30) 원본 팩은 `public/`에 있으면 빌드에 72 MB가 복사되므로 `release/asset-sources/`(Git 제외)로 옮겼다. `scripts/prepare-manor-assets.py`의 `ual2` 동작 목록에 6개를 더해 `ual2.glb`를 다시 만들었다(동작 9개, 1.3 → 2.4 MB). 라이선스 파일은 그대로다.
  - [x] 11.1 동작 연결(`manor-models.ts`의 `CLIPS`, `manor-execution-motion.ts`의 `executionPose`):
    - 무덤 상자 살피기(E) → `Chest_Open`
    - 실행 오류 → `Hit_Knockback` (전에는 `Hit_Chest`)
    - `free` → `OverhandThrow` (전에는 `Spell_Simple_Exit`)
    - `if` 참 → `Yes`, 거짓 → `Idle_No_Loop` (전에는 둘 다 `Idle_Rail_Call`)
    - 브레이크포인트에서 멈춤 → `Idle_FoldArms_Loop`
  - [x] 11.2 `manor-execution-motion.test.ts`. 전체 테스트 235개, `tsc`, 빌드, `scripts/e2e.sh` 통과. 브라우저에서 디버그 실행이 끝까지 돌고 저택이 그려지는 것을 확인했다.
  - [ ] 11.3 브라우저에서 각 동작을 눈으로 확인하기(특히 갈림길의 끄덕임·고개 젓기, 오류 넘어짐). 아직 안 했다.
  - 남은 후보: `ClimbUp_1m`(단 오르기), `LayToIdle`(넘어졌다 일어나기, 오류에서 되감을 때), `Slide_*`(구덩이로 미끄러짐), `Zombie_*`(유령·좀비 프로세스).
