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

- [ ] 6. 체크포인트
  - `pnpm dev`에서 예제 프로그램(`main`의 if/else, `fill`의 while, `square`)과 큰 폴더 프로젝트를 Step, Step in, 되감기로 걸어 본다. 주민이 벽을 뚫지 않고 길을 따라가는지, 갈림길 문이 따로 열리는지, 긴 함수가 꺾여 들어가는지 본다. 캡처를 PR 설명에 붙인다(G5).
  - 커밋: `feat(manor): lay out rooms as control flow`. G4 400줄을 넘으면 1–3(순수 모듈과 테스트)과 4–5(저택)로 PR을 나눈다.
