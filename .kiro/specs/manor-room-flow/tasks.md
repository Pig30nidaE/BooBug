# Implementation Plan: manor-room-flow

## Overview

1인칭 제거(1), 복도 숨기기(2), 방에서 방으로 이동(3–4), 탐험자 영역(5), 마무리(6). PR은 design.md의 "PR 나누기"대로 1 / 2 / 3–6으로 나눈다.

## 시작 전 메모

- 새 라이브러리는 쓰지 않는다. `src/state/`, `src/interp/`는 바꾸지 않는다(계약 변경 없음).
- 모든 작업의 마지막 확인은 `pnpm typecheck`, `pnpm test`, `pnpm build`다.

## Tasks

- [x] 1. 1인칭 제거
  - [x] 1.1 `manor-world.ts`, `manor-room-stage.ts`, `manor-architecture.ts`에서 1인칭 분기를 지운다
  - [x] 1.2 `ManorPlay`의 `firstPerson` → `roomFlow`, `data-room-flow`, 안내 문구, `lookingAround` 제거, Step 버튼의 `resetCamera` 제거, `app.tsx` 속성
  - [x] 1.3 `manor-first-person.ts`, `manor-interior.ts`와 테스트, `.manor-world-marker` CSS를 지운다. `scripts/verify-manor-integration.mjs` 확인을 고친다
  - _Requirements: 1, 2_
- [x] 2. 복도 숨기기
  - [x] 2.1 `ManorBay.corridor`, `corridorLamps`를 `buildManor`에서 만든다
  - [x] 2.2 `frame()`의 bay 표시, 점광원 고르기, 문 열림 조건에 `roomFlow`를 반영한다
  - [x] 2.3 미니맵 `corridors`, Floor plan `manor-hall`
  - _Requirements: 3_
- [x] 3. 이동 계획 순수 모듈
  - [x] 3.1 `callTransit`, `returnTransit`이 재귀(같은 방)에서도 경로를 돌려준다. `door-transit.test.ts`에 재귀 테스트
  - [x] 3.2 `manor-room-flow.ts`: `residentTarget`, `planResidentMove`, `doorTransitFor`
  - [x] 3.3 `manor-room-flow.test.ts`: 속성 1–4와 예제 테스트
  - _Requirements: 4, 5_
- [x] 4. 저택에 이동 계획 연결
  - [x] 4.1 `showSnapshot`이 `planResidentMove`를 쓴다. `ManorWorld.doorTransit`을 지운다
  - [x] 4.2 Door_Effect(`moveResident`), 모션 감소에서 flash 생략
  - _Requirements: 4, 5_
- [x] 5. 탐험자 영역
  - [x] 5.1 `walkableInRoom`, `explorerAreaAt`, `walkableInArea`, `roomEntrance`, `cryptLanding`과 속성 5, 6 테스트
  - [x] 5.2 `canStand`, `roomFlow` 켜고 끌 때, `beginExploration`, `goTo`, `goToGraveyard`, 포털, `handoffExplorer`
  - _Requirements: 6_
- [ ] 6. 마무리
  - [x] 6.1 requirements.md 2.5 문구를 "디버깅 중"으로 고친다
  - [x] 6.2 README.ko.md, README.md `3D 저택`, steering product.md, 대체한 spec(`first-person-debug`)에 표시
  - [ ] 6.3 브라우저 확인과 캡처(design.md Testing Strategy 목록)
    - 2026-12-04 확인(`lantern-sample.c`, clang + LLDB): START DEBUG 뒤 `data-view="orbit"`, 복도 사라짐, Step in으로 fill() 입구에 나타남, Play trace로 fill() → square() 입구, EXPLORE에서 S·A를 눌러도 fill() 안에 머묾, START(flow)에서 복도 숨김, STOP 뒤 편집에서 복도 다시 보임
    - 아직: 재귀 예제, return 연출, 모션 감소, 옷장, Floor plan·미니맵·묘지 이동, flow 세 속도, G5 캡처 정리
  - _Requirements: 전체_
- [x] 7. 방 변환 일반화
  - [x] 7.1 `Room.yaw`, `Room.originZ`, yaw 기반 `roomToWorld`·`worldToRoom`, `roomPlacement`과 속성 10 테스트
  - [x] 7.2 `side`로 직접 계산하던 곳(`walkableInRoom`, `roomEntrance`, `workbenchStand`, 방 그룹, `ManorRoomStage`, 실행 효과 기준점)을 바꾼다
  - _Requirements: 8_
- [x] 8. 사슬 배치 순수 모듈 `manor-room-chain.ts`와 속성 7–9 테스트
  - _Requirements: 8_
- [x] 9. 이동 계획이 앞 배치·새 배치를 함께 받는다 (Room 사본이 자리를 담으므로 `toLayout` 인자 없이 앞 배치의 방을 넘긴다)
  - _Requirements: 4, 8_
- [x] 10. 방 그리기
  - [x] 10.1 방 안 등불 기준점, cutaway bounds 다시 계산
  - [x] 10.2 `RoomChainView`: 배정, 복제, 자라기·접기, 수정 모드 복귀
  - [x] 10.3 `ManorWorld`에 `baseLayout`/`layout`과 사슬 갱신 연결
  - _Requirements: 3, 8_
- [x] 11. 지도: 미니맵 viewBox, Floor plan 사슬 방만
  - _Requirements: 3.6, 6.2_
- [ ] 12. 확인: 테스트, 브라우저(main만 보임, 호출로 방이 자라남, return으로 접힘, 재귀, 되감기), 문서
  - 2026-12-04 확인(`lantern-sample.c`): START DEBUG 뒤 main()만 보임, Step in으로 fill()이 main() 왼쪽 벽 너머에 옆으로 붙음, Play trace로 square()가 fill() 벽 너머에 자라나고 안내자가 그 입구로 들어감, return 뒤 square()가 사라짐, STOP 뒤 편집 배치와 복도로 돌아옴
  - 아직: 재귀 예제, 되감기, 모션 감소, flow 세 속도, 접기 애니메이션 캡처
