# Design Document
## Overview
두 기능이다. 범위 편집은 `src/game/` 안에서 끝난다. flow 모드는 공통 상태 계약(`src/state/types.ts`)을 바꾼다.

```mermaid
flowchart LR
  TB[shell TopBar<br/>START · START DEBUG / FLOW · 속도 · STOP] -- startFlow / stopFlow --> ST[(state<br/>mode 'flow', flowSpeed, flowResume)]
  ST -- record 'flow' --> BR[bridge /run]
  APP[app.tsx flow 타이머] -- 단계마다 FLOW_STEP_MS --> ST
  ST --> MP[ManorPlay flow, follow]
  MP --> MW[ManorWorld callTransit / returnTransit]
  ST -- START DEBUG --> RE[reenterStepFor → onReenter<br/>아니면 처음부터]
  HB[핫바 1–7] --> RP[ManorRangePicker<br/>block-range.ts]
  RP -- insert + block --> PATCH[onManorMutateCode → wrapSegmentsAfter]
```

## 범위 편집
- `code-patch.ts`
  - `insertionPoint(lines, afterLine)`: 넣을 줄 위치와 들여쓰기. `insertSnippetAfter`와 같은 규칙(함수 본문 첫 줄이면 안, 블록 헤더면 블록 뒤).
  - `statementUnits(lines, afterLine)`: Statement_Unit 목록. `findBlockEndLine`으로 블록을 한 단위로 센다. 빈 줄·주석 줄은 건너뛰고 `}`에서 멈춘다.
  - `BlockSpec { segments: WrapSegment[]; closing }`, `WrapSegment { header; count }`.
  - `blockRows(lines, afterLine, block)`: 결과 줄을 `context | header | body | closing`과 Segment 번호로 표시한다. 미리보기와 실제 패치가 같은 함수를 쓴다.
  - `wrapSegmentsAfter(source, afterLine, block)`: `blockRows`의 텍스트.
  - `CodeMutation` insert에 `block?: BlockSpec`. 핫바 7번 `block`(`{ }`).
- `block-range.ts` (순수): `RangeState { segments, active, total }`, `createRange`, `moveEnd`, `nextSegment`, `rangeReducer`, `rangeKeyFor`, `segmentSpans`.
- `manor-range-picker.tsx`: 핫바 자리(`left: 50%; bottom: 54px`)에 뜬다. 자기에 포커스를 두고 `rangeKeyFor`로 키를 받는다. 저택은 `e.target === host`일 때만 키를 받아서 탐험자가 움직이지 않는다.
- `ManorWorld.editTarget()`이 Place 시점의 방·줄을 고정하고, `summonBlock(block, at)`이 그 위치에 넣는다.
- `manor-play.tsx`: composer의 Wrap 숫자 입력을 지웠다. if/while/for는 "Choose range"로 Range_Picker를 연다. 7번은 composer 없이 바로 연다.

## flow 모드 상태 [계약]
- `WorkspaceMode = 'edit' | 'debug' | 'flow'`, `FlowSpeed`, `FlowResume`. `WorkspaceState.flowSpeed`, `flowResume`.
- `src/state/flow.ts`: `FLOW_STEP_MS`, `FLOW_MIN_PAUSE_MS`, `FLOW_SPEEDS`, `resumePoint`, `mapLine`(앞뒤 공통 줄 + LCS), `findResumeStep`, `sessionMatchesCode`, `reenterStepFor`.
- `session-actions.ts`: `startFlow`, `stopFlow`, `setFlowSpeed`, `stopFlowState`. `applyNativeResult(…, startMode)`.
  - `startFlow`: 같은 코드면 모드만 바꾸고 기록은 그대로. 아니면 `record('flow')` 뒤 `findResumeStep`.
  - 편집, 다른 탭 열기, 새 파일은 flow를 먼저 멈춘다(`stopFlowState`).
  - `replaceSession`과 새 녹화는 `flowResume`을 지운다.

## flow 재생 (`app.tsx`)
- `isFlow`, `tracing = isDebug || isFlow`. 화면 표시(맵 밤, 다음 줄 강조, 저택 진행 표시)는 `tracing`, 디버그 조작(TopBar run, F 키, Play trace)은 `isDebug`를 쓴다.
- 타이머: 단계가 바뀐 때부터 `FLOW_STEP_MS[flowSpeed]`(Slow 1.6 s, Normal 0.9 s, Fast 0.4 s)가 지나고, 저택이 `isPresenting()` false가 된 뒤 최소 60 ms가 지나면 `actions.stepIn()`.
- 저택은 flow에서 걷기를 단계 시간의 45%(문을 지날 때는 양쪽 각 절반) 안에 끝나는 속도로 경로를 따라 움직이고(`advanceFlowRoute`, 최저 1.6 m/s), 준비는 8%, 결과 유지는 30% 안으로 줄인다. 걷는 속도에 비례하지 않는다. 브레이크포인트 표시는 넘기지 않는다(`captureBeat(…, false)`).
- `onStartDebugHere`: `reenterStepFor`가 단계를 주면 기존 `onReenter(step)`, 아니면 기존 `onStartDebug`.

## 문 통과 (`manor-layout.ts`, `manor-world.ts`)
- `callStationAt(plan, line)`, `callTransit`, `returnTransit` → `DoorTransit { approach, arrive }` 또는 null.
- `ManorWorld`: `setPresentation(…, flow)`. flow에서 스택 깊이가 바뀌면 `approach`를 걷고, 문에서 `DOOR_PAUSE`(0.35 s) 동안 문 소리와 함께 주민의 빛이 꺼진 뒤 `arrive[0]`에 나타나 나머지를 걷는다. 모션 감소 설정에서는 기다리지 않는다. 디버그는 그대로 순간이동한다.
- `handoffExplorer()`: STOP 때 탐험자를 주민의 위치·방향에 둔다.

## Testing Strategy
- `block-range.test.ts`: 단위, 범위 이동, 키, 속성(합 ≤ 전체).
- `code-patch.test.ts`: 여러 구간, 빈 블록, 행 표시, 속성(괄호 균형, 원래 줄 보존).
- `flow.test.ts`: 가짜 NativeRunner로 START/STOP, 같은 코드 이어 가기, 줄 밀림 뒤 같은 도달 찾기, 고친 줄 앞으로 물러서기, `reenterStepFor`, 편집 시 멈춤.
- `door-transit.test.ts`: 복도를 지나지 않음, 시작·끝 위치, 호출 스테이션 없으면 null, 같은 입력 같은 경로.
