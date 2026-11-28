# Design Document

## Overview

방 하나를 세 단계로 만든다.

1. `code-flow.ts`: 함수 소스 → Flow_Tree (토큰 기반 재귀 하강).
2. `flow-layout.ts`: Flow_Tree → Flow_Box를 재귀로 배치 → Column으로 접기 → 방 좌표의 Station, Flow_Path, 고리, 갈림길, 크기.
3. `room-plan.ts`: 위 둘을 묶어 `RoomPlan`을 돌려준다. 문장 종류 판정(`classifyStatement`, `compactLabel`, `extractVarName`)은 그대로 쓴다.

`manor-layout.ts`는 방마다 반폭과 깊이를 받아 복도를 따라 이어 붙인다. `manor-world.ts`는 방 순서를 호출 순서로 정하고, 주민의 길을 Flow_Path 위 최단 경로로 찾는다. `manor-architecture.ts`는 방 껍데기를 방 크기로 그리고, 바닥 길, 고리, 갈림길을 Room_Plan에서 그린다.

모두 `src/game/` 안이다. `src/state/`, `src/interp/types.ts`는 바꾸지 않는다. 계약 변경은 없다. 순수 모듈(`code-flow.ts`, `flow-layout.ts`, `room-plan.ts`, `manor-layout.ts`)은 Three.js와 DOM을 import하지 않아 Node에서 테스트한다.

## Flow_Tree (`code-flow.ts`)

```ts
type FlowNode =
  | { kind: 'stmt'; line: number; code: string }
  | { kind: 'if'; line: number; code: string; label: string; then: FlowNode[]; else: FlowNode[] }
  | { kind: 'loop'; line: number; code: string; label: string; body: FlowNode[] };
```

토큰: 식별자·숫자, 문자열·문자 리터럴(하나의 토큰), 구두점 한 글자. `//`, `/* */`, `#` 줄(줄 끝 `\`로 이어지는 줄 포함)은 건너뛴다. 토큰마다 줄 번호와 소스 위치를 기록한다.

문법(함수 본문의 첫 `{` 다음부터):

| 입력 | 결과 |
|---|---|
| `{ … }` | 안의 문장들을 펼쳐 넣는다 |
| `if (c) S [else S]` | `if` 마디. `else if`는 `else` 안의 `if` 마디 |
| `while (c) S`, `for (…) S` | `loop` 마디 |
| `do S while (c);` | `loop` 마디. 머리 줄은 `do` 줄, 이름표는 `do … while (c)` |
| `switch (c) S` | `if` 마디(`then` = 본문, `else` = 없음), 이름표 `switch (c)` |
| `case …:`, `default:` | 건너뜀 |
| `;` | 건너뜀 |
| 그 밖 | 괄호·중괄호 밖의 `;`까지 한 문장 |

문장의 `code`는 첫 토큰부터 `;`까지 소스 글자를 공백 하나로 줄인 것이다. 종류는 `room-plan.ts`의 `classifyStatement(code)`가 정한다. 분기·반복 머리의 이름표는 조건 글자를 24자로 줄인다.

## Flow_Box (`flow-layout.ts`)

상자의 좌표: 입구 (0, 0), 흐름은 −z, 출구 (0, −h). `l`, `r`은 중심선에서 왼쪽·오른쪽으로 필요한 폭이다.

| 상수 | 값 | 뜻 |
|---|---|---|
| `ROW` | 1.5 | 문장 한 칸 길이 |
| `PROP` | 0.85 | `stand`에서 소품까지 |
| `GAP` | 1.6 | 갈림길 두 길 사이(V자 안에 이정표가 선다) |
| `FORK`, `MERGE` | 1.6, 1.3 | 머리 뒤 비스듬히 갈라지는 길이, 비스듬히 합류하는 길이 |
| `LOOP_PAD` | 0.9 | 반복 본문과 돌아오는 길 사이 |
| `COLUMN` | 10.5 | Column 최대 길이 |
| `COL_GAP` | 0.9 | Column 사이 |

- **문장**: `stand` (0, −ROW/2), `prop`은 왼쪽(오른쪽 길이면 오른쪽) PROP. `l`/`r` = 1.4/0.6 (오른쪽이면 0.6/1.4).
- **나열**: 자식을 위에서 아래로 쌓는다. `l`, `r`은 최대, `h`는 합. 빈 나열은 길이 0.6의 빈 복도.
- **if**: 머리 문장 → (0, −ROW)에서 Y자로 비스듬히 갈라짐 → `then`은 x = −(then.r + GAP/2), `else`는 x = +(else.l + GAP/2), 둘 다 z = −ROW − FORK에서 시작 → 짧은 길은 긴 길 끝 높이까지 곧게 내려간 뒤 둘 다 비스듬히 (0, mergeZ)로 합류. 머리 문장의 소품(이정표)은 V자 안 (0, −ROW − 0.55·FORK)에 선다. 각 길의 선(`thenPath`, `elsePath`)을 갈림길에 담는다.
- **loop**: 머리 문장(입구에서 (0, −0.2)를 지나 들어옴) → (0, −ROW) → 본문 → 본문 끝에서 오른쪽 돌아오는 길(x = body.r + LOOP_PAD)로 (0, −0.2)까지 올라가 머리로 다시 들어옴. 나가는 길은 (0, −ROW)에서 왼쪽(x = −(body.l + LOOP_PAD))으로 내려가 본문 아래 (0, −h)로.

### Column 접기

맨 위 마디마다 상자를 만들고, 길이 합이 `COLUMN`을 넘지 않게 앞에서부터 Column으로 묶는다(Column마다 최소 한 마디). 짝수 Column은 위에서 아래(`top + z`), 홀수 Column은 아래에서 위(`bottom − z`)로 놓는다. Column 중심은 왼쪽부터 `prev.r + COL_GAP + next.l` 간격이고, 전체를 x 가운데로 맞춘다. 앞문 (0, −2.25)에서 첫 Column 입구까지, Column 끝에서 다음 Column 입구까지 앞쪽(`top + 0.5`) 또는 뒤쪽(`bottom − 0.5`) 복도로 잇는다. `top` = −3.0.

### Flow_Path와 길 찾기

모든 상자가 방향 있는 선분(`edges`)을 내놓는다. 선분 끝점을 0.01 m 단위로 묶어 마디로 만든다. 길 찾기는 다익스트라로, 정방향 비용은 길이, 역방향은 길이 × 3이다. 시작과 끝은 가장 가까운 마디다. 그래서 반복 본문 끝에서 머리로 가는 주민은 본문을 거슬러 오르지 않고 돌아오는 길을 탄다.

## Room_Plan 변경 (`room-plan.ts`)

| 필드 | 바뀜 |
|---|---|
| `halfWidth` | 새로 더함 |
| `edges: { a: Point; b: Point }[]` | 새로 더함 (`spine` 대신 바닥 길) |
| `loops` | `{ headerLine, lane: Point[], exitLane: Point[], corner: Point }` (원형 `center`/`radius` 대신) |
| `branches` | `{ headerLine, origin, thenPoint, elsePoint, mergePoint, divider: { x, top, bottom }, thenWidth, elseWidth }` |
| `RoomStation.branchHeader` | 새로 더함. 갈림길마다 문을 따로 연다 |
| `spine` | 지움 (`edges`로 대신) |

`route(plan, from, to)`를 내보낸다(방 좌표).

`callOrder(names, plans)`: `main`부터 깊이 우선으로 호출 순서를 따라 이름을 늘어놓고, 남은 이름을 원래 순서로 붙인다. 호출 대상은 방 이름과 같거나 `:<함수>`로 끝나는 방이다.

## 저택 배치 (`manor-layout.ts`)

- `manorLayout(names, sizes?: Map<string, { depth: number; half: number }>)`. 방 x는 왼쪽부터 `prev.right + 0.4 + half`.
- `Room`에 `half`, `furnished`(크기를 안 받은 방)를 더한다. `walkable`의 작업대·선반·관·의자 충돌은 `furnished`인 방만 본다.
- `roomExit(layout, from)`: `from`이 든 방을 찾아 그 방 중심으로 나간다. 가구가 있는 방만 작업대를 돌아간다.
- `roomRoute(layout, from, to)`: 같은 방 판정에 `to.half`를 쓴다.
- `east` = 마지막 방 오른쪽 벽 + 2.2. 복도 왼쪽 = 첫 방 왼쪽 벽 − 0.2.

## 그리기 (`manor-architecture.ts`)

- 방 껍데기의 3.8, 7.6, 8, 2.72, 2.59 같은 값을 `half`로 계산한다. 앞벽은 문(폭 2.87) 양옆을 벽까지 채우고, 뒷벽은 창(폭 3.3) 양옆을 채운다.
- 바닥 길: `edges`마다 돌판을 이어 붙인 길(폭 0.78 m), 모서리마다 돌판 하나로 이음매를 막는다.
- 고리: `lane`, `exitLane`을 따라 디딤돌, `corner`에 등불.
- 갈림길: 칸막이 벽과 철문은 없다. 각 길 가운데에 빛나는 선(then 파랑, else 주황, 바탕색은 어둡게), 길 입구에 TRUE / FALSE 표지와 빛 고리. 고른 길은 밝아지고 다른 길은 흐려진다.
- 문 열기는 `branchVisuals`의 `headerLine`과 `RoomStation.branchHeader`로 갈림길마다 따로 한다.

## Correctness Properties

1. **모든 문장이 한 번씩**: 임의로 만든 C 본문(문장, `if`/`else`, `while`, `for`, 중첩)에서 Flow_Tree의 문장 줄 번호 모음은 생성기가 만든 문장 줄 모음과 같다.
2. **겹치지 않음**: 임의 본문에서 두 `stand` 사이 거리는 0.6 m 이상이다.
3. **벽 안**: 모든 `stand`, `prop`은 `|x| ≤ halfWidth − 0.3`, `−2 − depth + 0.3 ≤ z ≤ −2.3`이다.
4. **도달 가능**: 앞문에서 모든 `stand`까지 정방향 선분만으로 가는 길이 있다.
5. **파서는 던지지 않는다**: 임의 문자열 입력에 `parseFlow`는 예외를 던지지 않는다.

## Testing Strategy

- `code-flow.test.ts`: 예제 함수, 한 줄 `if`, `else if` 사슬, 다음 줄 중괄호, `for`, `do … while`, `switch`/`case`, 문자열 안 `;`, 블록 주석, 깨진 괄호. 속성 1, 5.
- `flow-layout.test.ts`: 갈림길 좌우, 고리 돌아오는 길, 중첩, Column 접기, 길 찾기가 고리에서 돌아오는 길을 타는지. 속성 2, 3, 4.
- `room-plan.test.ts`: 지금 테스트를 새 좌표 규칙(벽 안)에 맞춘다. `callOrder`.
- `manor-layout.test.ts`: 방마다 다른 폭, 가구 없는 방의 통행, `roomExit`.
- 브라우저: `pnpm dev`에서 예제(`main`, `fill`, `square`)와 큰 폴더 프로젝트를 Step으로 걸어 본다. PR 설명에 캡처를 붙인다(G5).
