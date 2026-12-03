# Design Document

## Overview

바뀌는 곳은 `src/game/`과 `src/app.tsx`의 저택 속성 하나다. 공통 상태 계약(`src/state/`, `src/interp/types.ts`)은 바꾸지 않는다(C1 해당 없음).

1. 1인칭 코드를 지운다. 디버깅도 수정 모드의 궤도 카메라(`OrthographicCamera`)로 그린다.
2. `ManorPlay`의 `firstPerson` 속성을 `roomFlow`로 바꾼다. `roomFlow`가 켜지면 복도 객체의 표시를 끄고, 탐험자를 지금 있는 방 안에 묶는다.
3. 실행 안내자가 어디로 어떻게 옮길지 고르는 부분을 `showSnapshot`에서 순수 함수 `planResidentMove`로 꺼낸다. 이 함수가 Room_Transit(호출·return·재귀), 문 효과와 함께 바로 옮기기, 방 안 걷기 가운데 하나를 고른다. Node 테스트로 Q3(같은 기록 → 같은 경로)를 확인한다.

```mermaid
flowchart LR
  APP[app.tsx<br/>roomFlow = mode ≠ 'edit'] --> MP[ManorPlay roomFlow]
  MP -- setPresentation --> MW[ManorWorld]
  MW -- 단계마다 --> PM[planResidentMove<br/>manor-room-flow.ts 순수]
  PM --> L[manor-layout.ts<br/>callTransit · returnTransit<br/>walkableInRoom]
  MW -- 프레임마다 --> VIS[복도 bay 숨김<br/>복도 등 제외<br/>문 닫힘]
  MW -- canStand --> AREA[walkableInArea<br/>탐험자 영역]
  MP --> MM[ManorMinimap corridors=false]
  MP --> FP[Floor plan manor-hall 숨김]
```

## 열린 항목 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| R6 탐험자 | 요구사항대로 지금 방 안에 묶는다. 숨기지 않는다 | 디버깅 중 값 조사(클릭, `E`)는 탐험자 위치를 쓴다. 숨기면 조사 길이 사라진다 |
| `manor-first-person.ts`, `manor-interior.ts`와 테스트 | 지운다 | 쓰는 곳이 없어진다(YAGNI). 필요하면 Git 이력에 있다 |
| Step 버튼의 카메라 초기화 | Step in/over/out, Next change, Continue, Play trace 앞의 `resetCamera()`를 없앤다. 따라가기만 켠다 | 요구사항 2.2(회전·기울기·확대 유지). 1인칭에서는 시선을 되돌리는 데 필요했지만 궤도 카메라에서는 사용자가 돌린 각도를 매번 지운다. `F`와 ⌖ 버튼은 그대로 초기화한다 |
| 요구사항 2.5 Focus execution | 디버깅에서만 보인다. flow에서는 따라가기가 늘 켜져 있어(`followExecution={isFlow …}`) 버튼이 할 일이 없다 | 요구사항 2.5 문구를 "디버깅 중"으로 고친다(작업 목록에 포함) |

## 1인칭 제거

| 파일 | 바꿀 것 |
|---|---|
| `src/game/manor-first-person.ts`, `.test.ts` | 지운다 |
| `src/game/manor-interior.ts`, `.test.ts` | 지운다 |
| `manor-architecture.ts` | `buildFirstPersonInterior` 호출과 반환값 `firstPersonInterior`, `disposeFirstPersonInterior`를 지운다 |
| `manor-world.ts` | `debugView`, `firstPerson` 필드와 쓰는 곳 모두. `turnCamera`·`resetCamera`·`dragOrbit`·`finishOrbit`·`fit`·`findTarget`(시선 방향, `lookingAround`)·`frame`(입력 방향, 1인칭 블록, 표지 `depthTest`, cutaway 흐림 조건 `!debug`, 렌더 분기, `dataset.view`)·`showSnapshot`·`rebuild`·`clearBuilding`·`dispose`의 1인칭 분기 |
| `manor-room-stage.ts` | `update(dt, reducedMotion, camera, firstPerson, viewportWidth)`에서 `firstPerson`을 빼고 궤도 카메라 규칙만 남긴다 |
| `manor-play.tsx` | `data-first-person` → `data-room-flow`. 안내 문구는 늘 `Drag to orbit · Scroll to zoom`. HUD의 `lookingAround`와 `Looking around` 문구를 지운다 |
| `manor-play.css` | `.manor-world-marker` 규칙을 지운다 |
| `scripts/verify-manor-integration.mjs` | `data-first-person` 확인을 `data-room-flow`와 `data-view="orbit"` 확인으로 바꾼다. 캡처 이름에서 `first-person`을 뺀다 |

- `setPresentation(follow, zoom, mode, roomFlow, flow, flowStepSeconds)`. 1인칭 전환 때 하던 `fit()`과 시점 초기화를 없앤다. 그래서 디버깅을 끝내도 궤도 카메라 값이 그대로 남는다(요구사항 1.4).
- cutaway 흐림과 표지 흐림이 디버깅에서도 수정 모드처럼 동작한다(요구사항 1.5).

## 복도 숨기기 (`manor-architecture.ts`, `manor-world.ts`)

`buildManor`는 복도를 처음 한 번만 만든다. 숨길 때 객체를 다시 만들지 않는다(요구사항 3.7).

- `ManorBay`에 `corridor: boolean`을 더한다. 동 복도 bay, 동 끝 그룹(동 표지, `standingLight`), 동 사이 통로(crossing) bay는 `true`, 방과 `outdoor`(정원·계단·묘지)는 `false`다. 동 표지는 동 끝 그룹의 자식이라 그룹을 숨기면 함께 숨는다.
- `buildManor`가 `corridorLamps: ReadonlySet<Vector3>`를 돌려준다. 복도 `lamp()`와 `standingLight` 자리다.
- `frame()`:
  - bay 거리 컬링: `bay.group.visible = !(this.roomFlow && bay.corridor) && 가까움`. 지금 매 프레임 `visible`을 다시 정하므로 이 줄에서만 정한다.
  - 점광원 4개 고르기: `roomFlow`이면 `corridorLamps.has(point)`인 점을 건너뛴다. 새 객체를 만들지 않는다(S7).
  - 문: `roomFlow`이면 열림 조건이 실행 안내자가 1.35 안에 있을 때뿐이다(`unlocked`, 탐험자 길 안내, 문턱에 선 탐험자는 보지 않는다). 그래서 평소에는 닫힌 문으로 보이고(요구사항 3.5), 안내자가 입구에 나타날 때만 잠깐 열린다.
- 방 위치는 `manorLayout` 그대로다(요구사항 3.4). 복도 자리는 배경과 안개로 어둡게 보인다.

## 실행 안내자 이동 (`src/game/manor-room-flow.ts`, 새 파일)

순수 TypeScript다. `three`, DOM, React를 import하지 않는다. `manor-layout.ts`, `room-plan.ts`의 타입과 함수만 쓴다.

```ts
export interface MoveFrame { readonly fn: string; readonly line?: number }

export interface ResidentMoveInput {
  readonly layout: Layout;
  readonly roomFlow: boolean;
  // false: 기록 선택, 수동 스텝, 여러 단계 건너뛰기, 첫 배치, 모션 감소 (Manual_Jump)
  readonly animate: boolean;
  readonly from: Point;
  readonly fromRoom: Room | undefined;
  readonly fromLine: number | null;
  readonly lastFrames: readonly MoveFrame[] | undefined;
  readonly lastLine: number | null;
  readonly frames: readonly MoveFrame[];
  readonly room: Room;
  readonly line: number | null;
}

export type MoveEffect = 'none' | 'flash' | 'door';

export type ResidentMove =
  | { readonly kind: 'stay' }
  | { readonly kind: 'place'; readonly to: Point; readonly effect: MoveEffect }
  | { readonly kind: 'transit'; readonly transit: DoorTransit }
  | { readonly kind: 'jump'; readonly to: Point; readonly effect: MoveEffect }
  | { readonly kind: 'walk'; readonly route: readonly Point[] };

export function residentTarget(layout: Layout, room: Room, line: number | null): Point;
export function planResidentMove(input: ResidentMoveInput): ResidentMove;
```

`residentTarget`: 방에 plan이 있으면 줄 Station의 `stand`(없으면 첫 Station, 그것도 없으면 `ROOM_DOOR`)를 월드 좌표로, plan이 없으면 `workbenchStand(room)`.

`planResidentMove` 규칙(위에서부터 처음 맞는 것):

| 조건 | 결과 | 요구사항 |
|---|---|---|
| `!animate` 또는 `fromRoom === undefined` | 같은 방·같은 줄이면 `stay`. 아니면 `place`. `effect`는 `roomFlow`에서 방이 바뀌면 `'door'`, 같은 방이면 `'none'`. 수정 모드는 지금처럼 `'flash'` | 5.1, 5.2 |
| 스택 깊이가 바뀜, 두 방 모두 plan | `doorTransitFor(…)`가 있으면 `transit`, 없으면 `jump`(`roomFlow`이면 `'door'`, 아니면 `'flash'`) | 4.1, 4.2, 4.4, 4.5 |
| 함수 방이 바뀜, 깊이 같음 | `roomFlow`이면 `jump`(`'door'`). 수정 모드는 지금처럼 `stationRoute`·`workbenchRoute`로 `walk` | 4.6, 7.1 |
| 같은 방, 줄이 바뀜 | `routeInRoom`으로 `walk` (방 밖으로 나가지 않는다) | 4.3 |
| 그 밖 | `stay` | |

`doorTransitFor`는 지금 `ManorWorld.doorTransit`의 규칙을 옮긴 것이다.

- 깊어짐: 호출 방은 `frames.at(-2)`. 그 `fn`이 `fromRoom.name`이어야 한다. 호출 줄은 `frames.at(-2).line ?? lastLine ?? lastFrames.at(-1).line`. `callTransit`을 부른다.
- 얕아짐: 돌아갈 방은 `lastFrames.at(-2)`. 그 `fn`이 `room.name`이고 `line`이 있어야 한다. `returnTransit`을 부른다.
- 재귀(요구사항 4.4): 지금 `showSnapshot`은 방 이름이 같으면 깊이가 바뀌어도 방 안 걷기로 처리하고, `callTransit`·`returnTransit`은 `caller === callee`이면 null을 돌려준다. 두 함수에서 이 조건을 지운다. 호출은 호출 문까지 걸은 뒤 같은 방 입구(`ROOM_DOOR`)에서 나타나고, return은 return 줄에서 같은 방의 호출 문으로 나타난다.

### `ManorWorld.showSnapshot`

- 지금 분기(733–781줄)를 `planResidentMove` 호출 하나와 결과 처리로 바꾼다.
  - `stay`: 위치를 바닥 높이에 맞춘다.
  - `place`, `jump`: `moveResident(to, effect, room)`. 경로와 문 상태를 지운다.
  - `transit`: 지금처럼 `residentRoute = approach`, `doorArrival = arrive`, `doorRoom = room.name`.
  - `walk`: `residentRoute = route`.
- 새 단계가 오면 진행 중인 Room_Transit을 지운다(지금 규칙 그대로). Manual_Jump는 `animate = false`라 `place`가 되므로 남은 Room_Transit을 버린다(요구사항 5.4).
- `animate`는 `transition && this.residentRoom !== undefined && !this.motion.matches`다.

### Door_Effect (`moveResident`, 문 도착 단계)

- `effect === 'door'`:
  - 모션 감소가 꺼져 있으면 `effects.flash`를 출발점과 도착점에 한 번씩 둔다. 켜져 있으면 생략한다(요구사항 5.3).
  - `actions.sound('door-open')`을 한 번 낸다. 상태 문구는 지금 HUD의 `Viewing fn()`이 바뀌는 것으로 충분하다.
- `effect === 'flash'`: 지금 `teleportActor`와 같다(수정 모드).
- Room_Transit의 문 도착 단계(`frame()`의 `doorArrival` 처리)는 그대로다. 문에서 `door-open`, `DOOR_PAUSE` 뒤 `door-close`, 그동안 안내자의 빛이 꺼진다. 여기서 쓰는 `teleportActor`도 모션 감소에서 flash를 건너뛰게 고친다.
- flow 시간 예산(요구사항 4.7)은 지금 값을 그대로 쓴다. 걷기 45%(문을 지나면 양쪽 각 절반), 문 대기 `min(0.35, 단계 × 0.16)`, 준비 8%, 결과 유지 30%로 합이 단계 시간보다 작다.

## 탐험자 (`manor-layout.ts`, `manor-world.ts`)

```ts
export type ExplorerArea =
  | { readonly kind: 'room'; readonly room: string }
  | { readonly kind: 'outdoor' };

// walkable()의 방 안 판정(grid 또는 가구 규칙)을 꺼낸 것. 문턱 띠는 포함하지 않는다.
export function walkableInRoom(layout: Layout, room: Room, x: number, z: number): boolean;
export function explorerAreaAt(layout: Layout, point: Point): ExplorerArea | null;
export function walkableInArea(layout: Layout, area: ExplorerArea, x: number, z: number): boolean;
export function roomEntrance(layout: Layout, room: Room): Point;   // ROOM_DOOR 월드 좌표
export function cryptLanding(layout: Layout): Point;               // { x: east, z: 11.2 }
```

- `walkable()`은 방 안 판정에 `walkableInRoom`을 불러 같은 규칙을 쓴다. 동작은 바뀌지 않는다.
- `outdoor`는 정원, 계단, 묘지와 동쪽 계단 띠(`|x − east| < 1.25`, `1.7 < z < 10.3`) 중 `z > 2`인 부분이다. 복도(`z ≤ 2`)로 넘어가지 못한다.
- `ManorWorld`에 `explorerArea: ExplorerArea | null`을 둔다. `canStand`는 `roomFlow && actor === player && explorerArea`이면 `walkableInArea`, 아니면 지금 `walkable`을 쓴다(요구사항 6.1).
- `explorerArea`를 정하는 때. 이벤트마다 한 번이고 프레임마다 만들지 않는다(S7).
  - `roomFlow`가 켜질 때: `explorerAreaAt(탐험자 위치)`. 결과가 null(복도)이면 실행 안내자의 방, 그것도 없으면 첫 방의 `roomEntrance`로 옮기고 그 방으로 정한다.
  - `beginExploration`(따라가기 → 탐험): `takeoverPoint`가 고른 자리의 영역. 영역이 안내자의 방과 다르면 안내자 위치에 둔다.
  - `goTo`, `goToGraveyard`, 호출 포털(`E`)과 출구, `handoffExplorer` 뒤.
- `goTo(name)`: `roomFlow`이면 `roomEntrance`로 `moveExplorer(…, 'door')`(요구사항 6.2). 수정 모드는 지금처럼 첫 Station으로 옮긴다.
- `goToGraveyard()`: `roomFlow`이면 `cryptLanding`으로 `moveExplorer(…, 'door')`, 영역은 `outdoor`(요구사항 6.3). 수정 모드는 지금처럼 `graveyardRoute`로 걷는다.
- `roomFlow`가 꺼질 때: `explorerArea = null`. 지금 위치가 `walkable`이 아니면 그 자리 방의 `roomEntrance`(없으면 첫 방)로 옮긴다(요구사항 6.4, 6.5).

## 지도 (`manor-minimap.tsx`, `manor-play.tsx`)

- `ManorMinimap`에 `corridors: boolean`을 더한다. `false`이면 `minimap-passage`에서 `layout.wings`와 `layout.spines`를 빼고 정원·계단·묘지만 그린다. 위치 문구의 `'Corridor'` 대신 빈 문구를 쓴다.
- Floor plan: `roomFlow`이면 `<div className="manor-hall" />`를 그리지 않는다. 방 버튼 이름(`Walk to fn()`)은 브라우저 확인 스크립트가 쓰므로 그대로 둔다.
- 요구사항 3.6.

## `app.tsx`

- `firstPerson={isDebug}`를 `roomFlow={state.mode === 'debug' || state.mode === 'flow'}`로 바꾼다. 세션이 아직 없는 디버깅(컴파일 중)도 복도를 숨긴다(요구사항 3.1의 모드 기준).

## 옷장

- 옷장은 지금처럼 `renderWardrobe`에서 탐험자와 무대만 남긴다. 닫으면 `frame()`이 `roomFlow`에 맞는 bay 표시를 다시 정한다(요구사항 7.2, 7.3). 따로 바꿀 것이 없다.

## 경계 규칙 확인

| 규칙 | 확인 |
|---|---|
| A1 | `src/state/`, `src/interp/`를 바꾸지 않는다 |
| A2 | `game/`과 `panels/` 사이 import를 더하지 않는다. `app.tsx`만 속성을 넘긴다 |
| A3 | `three`는 `game/`에서만. `manor-room-flow.ts`는 `three`도 import하지 않는다 |
| A4 | 새 타입(`ResidentMove`, `ExplorerArea`)은 `game/` 안에서만 쓴다 |
| S7 | 프레임 루프에 새 객체·배열을 만들지 않는다. `corridorLamps`, `explorerArea`는 만들 때·이벤트 때만 만든다 |

## 오류 처리

- 호출 문을 못 찾거나 plan이 없는 방: `jump`와 Door_Effect(요구사항 4.5).
- 실행 안내자가 함정(NULL 접근 구덩이)에 있으면: 지금처럼 `trap.occupied` 동안 경로를 진행하지 않는다.
- `roomFlow`가 켜질 때 탐험자가 방 밖이면 입구로 옮긴다. 영역을 못 정하면(방이 하나도 없음) 묶지 않는다(`explorerArea = null`).

## Correctness Properties

`fast-check`로 확인한다. 배치는 고정 예제 프로그램(main, 일반 호출, 재귀, 같은 줄 두 호출)에서 만든다.

1. **결정성 (Q3, 요구사항 4.8)**: 같은 `ResidentMoveInput`이면 `planResidentMove` 결과가 같다(`deepStrictEqual`).
2. **방 안에 머묾 (요구사항 4.3)**: `roomFlow`이고 결과가 `transit`이면 `approach`의 모든 점은 앞 방의 `bounds` 안, `arrive`의 모든 점은 다음 방의 `bounds` 안이다. 결과가 `walk`이면 모든 점이 한 방 안이다.
3. **방 사이를 걷지 않음 (요구사항 4.6)**: `roomFlow`이고 `fromRoom !== room`이면 결과는 `transit`, `jump`, `place` 가운데 하나다.
4. **Manual_Jump (요구사항 5.1, 5.2)**: `animate === false`이면 결과는 `stay` 또는 `place`이고 `place.to`는 `residentTarget`과 같다. `roomFlow`에서 `effect === 'door'`는 방이 바뀐 때뿐이다.
5. **탐험자 영역 (요구사항 6.1)**: `walkableInArea(layout, { kind: 'room', room }, x, z)`가 참이면 점은 그 방 `bounds` 안이고, 문을 모두 연 `walkable`도 참이다. 어떤 동 복도 `bounds` 안, 방 밖의 점도 참이 아니다.
6. **도착점 (요구사항 6.2, 6.3)**: 모든 방의 `roomEntrance`는 그 방 영역에서 걸을 수 있고, `cryptLanding`은 `outdoor` 영역에서 걸을 수 있다.

## Testing Strategy

- `src/game/manor-room-flow.test.ts` (새 파일): 속성 1–4, 재귀 호출·return 경로, 호출 문 없는 깊이 변화(`jump`), 깊이 같은 방 바뀜, 수정 모드 분기가 지금과 같은지.
- `src/game/door-transit.test.ts`: 재귀에서 `callTransit`·`returnTransit`이 경로를 돌려주는지 더한다. 기존 테스트는 그대로 통과해야 한다.
- `src/game/manor-layout.test.ts`: 속성 5, 6. `walkable`이 `walkableInRoom`을 써도 기존 테스트가 그대로 통과하는지.
- `manor-first-person.test.ts`, `manor-interior.test.ts`는 코드와 함께 지운다.
- `pnpm typecheck`, `pnpm test`, `pnpm build`(Q2), `pnpm test:e2e`.
- 브라우저 확인(G5 캡처): 디버깅 시작 때 시점이 그대로인지, 복도가 사라지고 방만 남는지, Play trace에서 호출·return·재귀, 수동 스텝의 문 효과, 탐험자가 방 밖으로 못 나가는지, Floor plan·미니맵 이동, 묘지, flow 세 속도, 모션 감소, 옷장, 편집 모드 복귀.

## PR

- PR 하나로 올린다(2026-12-04 결정). PR 크기 규칙 G4는 같은 날 협업 규칙에서 지웠다.

## Requirements Traceability

| 요구사항 | 설계 |
|---|---|
| 1.1–1.5 | 1인칭 제거, `setPresentation` |
| 2.1–2.3 | 기존 따라가기(`followPoint`), Step 버튼의 `resetCamera` 제거 |
| 2.4, 2.5 | Focus execution(디버깅), 열린 항목 결정 |
| 3.1–3.5, 3.7 | 복도 숨기기 |
| 3.6 | 지도 |
| 4.1–4.6, 4.8 | `planResidentMove`, `doorTransitFor`, 재귀 |
| 4.7 | flow 시간 예산 유지 |
| 5.1–5.4 | `animate = false` → `place`, Door_Effect |
| 6.1–6.5 | 탐험자 영역, `goTo`, `goToGraveyard` |
| 7.1–7.3 | 수정 모드 분기 유지, 옷장 |

## 호출 사슬 방 (요구사항 8, 2026-12-04 추가)

디버깅·flow에서는 모든 방을 그리지 않고, 호출 스택을 따라 방을 붙여 나간다. 앞 절의 "방 위치는 `manorLayout` 그대로"는 이 절이 대체한다.

```mermaid
flowchart LR
  SNAP[showSnapshot frames] --> KEY[chainKey<br/>fn + 호출 줄]
  KEY -- 바뀜 --> CH[chainLayout<br/>manor-room-chain.ts 순수]
  CH --> LAY[this.layout = 사슬 배치<br/>rooms = 스택의 방만]
  CH --> VIS[RoomChainView<br/>방 그룹 옮기기 · 복제 · 자라기/접기]
  LAY --> PM[planResidentMove<br/>fromLayout → layout]
```

### 방 변환 일반화 (`manor-layout.ts`)

- `Room`에 `yaw: number`(0, π/2, π, 3π/2)와 `originZ: number`(방 원점 z, 수정 배치에서는 동 복도 z)를 더한다. 수정 배치는 `yaw = side === 1 ? π : 0`, `originZ = 동 복도 z`라서 지금 값과 같다.
- `roomToWorld`, `worldToRoom`은 `yaw`, `room.x`, `originZ`로 계산한다. Three.js `rotation.y = yaw`와 같은 회전이다. `walkableInRoom`, `roomEntrance`, `workbenchStand`, 방 그룹·`ManorRoomStage` 위치, 방 안 등불 위치도 이 둘을 쓴다.
- `roomPlacement(base, origin, yaw)`: 같은 방을 다른 원점·방향에 둔 `Room` 사본. `bounds`, `door`, `bench`, `x`·`z`(중심)를 다시 계산한다. 복도 쪽 함수(`accessHall`, `hallRoute`)는 수정 배치에서만 쓰므로 그대로 둔다.

### 사슬 배치 (`src/game/manor-room-chain.ts`, 새 파일, 순수)

```ts
export interface ChainFrame { readonly fn: string; readonly line?: number }
export interface ChainInstance {
  readonly key: string;        // 'main', 'main@23>fill', 'main@23>fill@14>square' …
  readonly depth: number;
  readonly room: Room;         // 놓인 자리의 Room 사본
}
export interface RoomChain {
  readonly key: string;                       // 마지막 instance의 key
  readonly instances: readonly ChainInstance[];
  readonly layout: Layout;                    // rooms = 함수마다 가장 위 instance의 room
}
export function chainKey(frames: readonly ChainFrame[]): string;
export function roomChain(base: Layout, frames: readonly ChainFrame[]): RoomChain;
```

- 0번 instance는 `base`의 바닥 프레임 방 그대로다.
- i번 instance(i ≥ 1): 앞 instance 방의 `callStationAt(plan, frames[i − 1].line)` 자리에서 가장 가까운 벽(왼쪽 x = −half, 오른쪽 x = +half, 뒤 z = −2 − depth, 입구 벽 제외)을 고른다. 호출 문이 없으면 뒤 벽이다. 벽 바깥 방향 `n`으로 `GAP`(1.2) 떨어진 곳에 새 방 입구가 오도록 `yaw = atan2(−n.x, −n.z)`, 원점 = 입구 − 2n으로 둔다. 입구는 벽 위에서 호출 문 쪽으로 옮기되 방 벽 안에 머물게 자른다.
- 겹침: 새 방 `bounds`(여유 0.4)가 앞 instance들과 겹치면 오른쪽, 왼쪽, 뒤 벽 순서로 다시 놓는다. 모두 겹치면 처음 고른 벽.
- 앞부분이 같으면 앞 instance들의 자리도 같다(사슬은 앞에서부터만 계산한다). 같은 입력이면 같은 결과(Q3).
- `layout`: `base`를 복사하되 `rooms`는 함수마다 가장 위 instance의 room만 담는다. 그래서 이름으로 방을 찾는 코드(실행 안내자, 탐험자 영역, 미니맵, Floor plan, `roomStage`)가 스택의 방만 본다.

### 세계 연결 (`manor-world.ts`)

- `baseLayout`(수정 배치)와 `layout`(지금 쓰는 배치)을 나눈다. `roomFlow`가 꺼져 있으면 `layout = baseLayout`.
- `showSnapshot`: `roomFlow`이면 `chainKey(snapshot.frames)`가 바뀔 때 `roomChain`을 다시 만든다. 이동 계획에는 앞 배치(`fromLayout`)와 새 배치를 함께 넘긴다. Room_Transit의 approach는 앞 배치, arrive는 새 배치로 계산한다(Room 사본이 자리를 담으므로 앞 배치에서 찾은 방을 그대로 넘긴다). 재귀에서 호출 방과 호출된 방의 이름이 같아도 자리가 다르므로 이렇게 나눈다.
- 실행 기록이 없을 때(디버깅 시작 직후)는 `[{ fn: 'main' }]` 사슬을 쓴다.

### 방 그리기 (`src/game/manor-room-chain-view.ts`, 새 파일, Three.js)

- `buildManor`는 지금처럼 방마다 그룹 하나를 만든다. 방 안 등불은 월드 좌표 대신 그룹 안 기준점(`Object3D`)으로 만들고, 배치가 바뀔 때 월드 좌표를 다시 읽는다(프레임마다 아님, S7). cutaway `bounds`도 이때 다시 계산한다.
- `RoomChainView.apply(prev, next, reduced)`:
  - 각 instance에 방 그룹을 하나씩 배정한다. 함수마다 가장 위 instance가 원래 그룹을 쓰고, 재귀로 아래에 남는 instance는 그 그룹의 `clone()`(형상·재질 공유)을 쓴다.
  - 새로 생긴 instance: 그룹을 그 자리로 옮기고 자라기 애니메이션(0.45 s, 입구 쪽 기준으로 깊이·높이 0.05 → 1)을 시작한다.
  - 사라진 instance: 그 자리에 복제를 두고, Execution_Guide가 그 방을 떠나면(문 대기 시작 또는 Manual_Jump) 접기 애니메이션 뒤 장면에서 뺀다.
  - 남은 instance는 그대로 둔다. 원래 그룹 ↔ 복제가 바뀌면(재귀 호출·return) 애니메이션 없이 바꾼다.
  - 모션 감소 설정에서는 바로 보이고 바로 사라진다.
- 수정 모드로 돌아가면 복제를 모두 지우고, 모든 방 그룹을 수정 배치로 되돌린다.
- 방 그룹 bay는 `roomFlow`에서 거리 컬링 대신 사슬에 있는지로 보인다.

### 지도

- 미니맵: `roomFlow`이면 동 페이지 대신 사슬 방 전체를 감싸는 viewBox를 쓴다.
- Floor plan: `roomFlow`이면 `layout.rooms`(사슬의 방)만 나열한다. `ManorPlay`는 저택이 HUD로 보내는 사슬 방 이름 목록(`hud.chainRooms`)으로 거른다.

### 추가 Correctness Properties

7. **사슬 결정성 (Q3, 8.8)**: 같은 `frames`면 `roomChain` 결과가 같다. `frames`의 앞 k개가 같으면 앞 k개 instance의 자리도 같다.
8. **겹치지 않음 (8.4)**: 고를 수 있는 벽이 있으면 사슬의 어떤 두 instance `bounds`도 겹치지 않는다.
9. **입구 방향 (8.3)**: i ≥ 1인 instance의 입구(`ROOM_DOOR`)는 앞 instance의 고른 벽 바깥 `GAP` 거리에 있고, 방은 그 벽에서 멀어지는 쪽으로 뻗는다.
10. **변환 왕복**: 모든 yaw에서 `worldToRoom(roomToWorld(p)) = p`. 수정 배치의 `roomToWorld`는 바뀌기 전 공식과 같다.
