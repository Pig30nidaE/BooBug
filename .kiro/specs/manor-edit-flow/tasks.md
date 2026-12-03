# Implementation Plan: manor-edit-flow
## Overview
저택 블록 범위 편집(1–4)과 flow 모드(5–9), 마무리(10).
## 시작 전 메모
- 새 라이브러리는 쓰지 않는다. 디버그 쪽(Play trace `advanceTrace`, live LLDB 명령, 디버그 버튼과 처리 함수)은 바꾸지 않는다.
- 5는 계약 변경이다(`[계약]`, C1–C3).
- 모든 작업의 마지막 확인은 `pnpm test`, `pnpm typecheck`, `pnpm build`다.
## Tasks
- [x] 1. spec 작성
- [x] 2. 문장 단위 범위 모델 (`block-range.ts`, `statementUnits`)
  - _Requirements: 1_
- [x] 3. 여러 구간 감싸기, 빈 블록, 맨 블록 슬롯 (`wrapSegmentsAfter`, 7번 `{ }`)
  - _Requirements: 2_
- [x] 4. 범위 선택 화면 (`manor-range-picker.tsx`)
  - _Requirements: 3_
  - [ ] 4.1 저택 안에서 감싸는 스테이션 강조 (하지 않음. 지금은 화면의 코드 줄만 강조)
- [x] 5. [계약] flow 모드 상태 (`flow.ts`, `startFlow`/`stopFlow`/`setFlowSpeed`)
  - _Requirements: 4_
- [x] 6. flow 재생과 상단 바
  - _Requirements: 5_
- [x] 7. 멈춘 지점에서 디버깅 진입 (`onStartDebugHere`)
  - _Requirements: 6_
  - 2026-12-02 확인: 일반 줄(fill L12)에서는 같은 줄에서 live LLDB가 시작했다. `while` 헤더 줄에서 멈추면 live 프로세스가 그 줄에 서지 않고 끝까지 돌았다. 기존 `onReenter`의 hitCount(녹화 도달 횟수)와 LLDB 중단점 도달 횟수가 반복문 헤더에서 다른 것으로 보인다. 디버그 코드라 고치지 않았다.
- [x] 8. 문 통과 경로 (`callTransit`, `returnTransit`)
  - _Requirements: 7_
- [x] 9. 저택에 flow 문 통과 연결
  - _Requirements: 7, 8_
- [ ] 10. 마무리
  - [x] 10.1 브라우저 확인(2026-12-02, `lantern-sample.c`): START → main→fill→square 호출이 걸어서 이어짐, STOP → 탐험자가 square()에 섬, 7 → 범위 선택(S 두 번에 2문장), Enter로 넣기 → 예제 사본, START → "Updating flow…" 뒤 같은 단계에서 이어 감, STOP → START DEBUG
  - [x] 10.2 README 사용법, steering product.md
  - [ ] 10.3 캡처를 붙인 PR (G5)
