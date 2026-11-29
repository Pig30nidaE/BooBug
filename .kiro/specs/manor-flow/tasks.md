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
  - [ ] 8.1 PR #14의 방 모델(동, 복도 양쪽 방 `side`, 슬롯 유지)에 방마다 반폭·깊이를 받게 한다. 방 안 좌표를 `side`에 맞춰 뒤집는다.
  - [ ] 8.2 `ManorPlay`가 방 소스(`RoomSource`)를 받아 `buildRoomPlan`으로 흐름 배치를 만든다. 값 상자(`ManorRoomStage`)는 길을 따라 그 줄의 자리에 둔다.
  - [ ] 8.3 바닥 길, 턱, 길 밖 어두운 바닥, 갈림길 빛 선을 PR #14의 방 껍데기 위에 그린다. 주민은 흐름 길 위로 걷는다.
  - [ ] 8.4 브라우저 확인: 예제와 `c_tools`의 `main()`(막다른 갈래가 많은 분배 함수).
