# Requirements Document

## 배경

컨셉 문서(`Claude outputs/boobug-game-concept.md`, 저장소 밖)는 플레이어가 "코드 길을 따라 움직인다", "함수 호출은 방 사이의 문", "다른 방 중간으로 바로 뛰어들 수 없다"고 정한다. 지금 3D 저택은 이 길을 공간으로 보여 주지 못한다.

- `manor-layout.ts`: 모든 방의 폭이 같다(`BAY = 8`, 반폭 3.8). 깊이만 늘어난다. 방 순서는 `main` 다음 소스 순서라 호출 관계가 안 보인다.
- `room-plan.ts`: 반복문 하나, 분기 하나, 일직선의 세 가지 틀만 직접 정한 좌표로 그린다. 그 밖의 함수는 -Z로 길게 늘린다. 중첩된 `if`/`while`과 분기 여러 개는 구조로 나타나지 않는다.
- 줄 단위 정규식으로 문장을 나눠서 한 줄 `if`, `else if`, 중괄호가 다음 줄에 있는 코드, `for`, `do … while`, `switch`를 제대로 나누지 못한다.

이 spec은 방 안의 배치를 제어 흐름 그대로 만들고(갈림길, 고리 복도, 굽은 복도), 방 크기를 그 흐름에서 정하고, 방 순서를 호출 순서로 정한다. 실행 상태, 해석기, 브리지, 공통 상태 계약은 바꾸지 않는다.

## 결정된 항목

| # | 결정할 것 | 결정 | 영향 요구사항 |
|---|---|---|---|
| F1 | C 구조를 읽는 방법 | 게임 폴더 안의 작은 토큰 기반 구조 파서(`src/game/code-flow.ts`). 새 의존성은 쓰지 않는다. `@lezer/cpp`는 승인이 필요해서 이번에는 쓰지 않는다 | 1 |
| F2 | 먼저 적용할 화면 | 3D 저택. 2.5D `house-layout.ts`(커밋 안 됨, 쓰는 곳 없음)는 건드리지 않는다 | 전체 |
| F3 | 방 사이 배치 | 지금처럼 복도 하나에 한 줄로 둔다. 순서만 호출 순서로 바꾼다. 호출 나무 모양 배치는 이번 범위 밖이다 | 4 |

## Glossary

- **Flow_Tree**: 함수 본문을 문장, 분기, 반복문으로 나눈 나무(`FlowNode[]`).
- **Flow_Box**: Flow_Tree 마디 하나를 배치한 상자. 입구는 위, 출구는 아래이고 왼쪽·오른쪽 폭과 길이를 가진다.
- **Flow_Path**: 방 안의 바닥 길. 방향이 있는 선분(흐름 방향)의 모음.
- **Station**: 문장 하나가 서는 자리. 주민이 서는 `stand`와 소품이 놓이는 `prop`이 있다.
- **Column**: 방 안에서 위에서 아래(또는 아래에서 위)로 가는 한 줄. 긴 함수는 여러 Column으로 꺾는다.
- **Room_Plan**: 한 방의 Station, Flow_Path, 고리, 갈림길, 크기(`RoomPlan`).

## Requirements

### Requirement 1: 구조 읽기

**User Story:** As a learner, I want every C statement to land in the right place in its room, so that the room matches the code I wrote.

#### Acceptance Criteria

1. THE parser SHALL split a function body into statements at `;` outside parentheses and braces, ignoring `//` and `/* */` comments, string and character literals, and preprocessor lines.
2. THE parser SHALL recognise `if (…) stmt`, `if (…) stmt else stmt`, `else if` chains, `while (…) stmt`, `for (…) stmt`, `do stmt while (…);` and `switch (…) stmt`, where `stmt` is a single statement or a `{ … }` block, with braces on the same line or the next.
3. THE parser SHALL give each statement the line of its first token.
4. THE parser SHALL skip `case …:` and `default:` labels and empty statements.
5. IF the body is malformed (unbalanced braces or parentheses), THEN THE parser SHALL return the statements it could read and SHALL NOT throw.

### Requirement 2: 방 안의 흐름

**User Story:** As a learner, I want the room to show how execution flows, so that I can see branches and loops by walking them.

#### Acceptance Criteria

1. THE layout SHALL place a statement sequence as a straight corridor, one Station per statement, in source order along the flow direction.
2. THE layout SHALL place an `if` as a fork in the road after its header Station: the road splits diagonally into a left lane (`then`) and a right lane (`else`), the lanes run side by side, and both bend diagonally back into one corridor after the longer lane. The header's signpost SHALL stand in the split. An `if` without `else` SHALL have an empty right lane.
3. THE layout SHALL place a loop as its header Station, the body below it, a return lane on the right from the end of the body back to the header, and an exit lane on the left from the header to below the body.
4. THE layout SHALL nest these shapes: a branch or loop inside a branch arm or loop body SHALL use the same rules inside that lane.
5. WHEN a function's top-level flow is longer than one Column (10.5 m), THE layout SHALL fold it into more Columns side by side, alternating down and up, joined by short corridors at the front or back of the room.
6. THE Flow_Path SHALL connect the room's front door to the first Station and every Station to the next one in flow order, so that every Station is reachable from the door.
7. Stations SHALL NOT overlap: any two `stand` points SHALL be at least 0.6 m apart.

### Requirement 3: 방 크기

**User Story:** As a learner, I want a small helper to look small and a big function to look big, so that the manor shows the shape of the program.

#### Acceptance Criteria

1. THE room width SHALL follow its Flow_Boxes: half width = the widest point of the flow from the room centre plus 0.7 m, and at least 2.8 m.
2. THE room depth SHALL be the depth of its Columns plus margins, and at least 7.8 m.
3. Every Station's `stand` and `prop` SHALL be inside the room walls with at least 0.3 m margin.
4. Rooms without a plan (no source) SHALL keep today's furnished room (half width 3.8 m, depth 7.8 m).

### Requirement 4: 방 순서

**User Story:** As a learner, I want rooms to follow the calls, so that walking from a call door leads to the room it calls.

#### Acceptance Criteria

1. THE manor SHALL place `main` first, then the rooms in the order they are first called, depth first from `main`.
2. Rooms that are never called from `main` SHALL follow in their original order.
3. THE rooms SHALL sit side by side along the hall with 0.4 m between walls, each at its own width.

### Requirement 5: 주민의 길

**User Story:** As a learner, I want the resident to walk the code path, so that stepping looks like following the program.

#### Acceptance Criteria

1. WHEN the resident moves between two Stations in the same room, THE route SHALL follow the Flow_Path, preferring the flow direction; a route against the flow SHALL cost three times its length.
2. WHEN the resident enters a room from a call, THE route SHALL start at the front door and follow the Flow_Path.
3. WHEN execution takes a branch arm, THE gate of that arm SHALL open and its lantern SHALL light, per branch (not per room).

### Requirement 6: 그리기

**User Story:** As a learner, I want the path to be visible on the floor, so that I can see where the code goes before I walk it.

#### Acceptance Criteria

1. THE room SHALL show the Flow_Path as one continuous stone road (slabs along every segment, closed at the corners).
2. THE room walls, floor, back window, front walls around the door, columns and lamps SHALL follow the room's own width and depth.
3. THE loop SHALL show its return lane and exit lane with stones and a lantern at the return lane's corner.
4. THE branch SHALL show a glowing centre line on each arm (blue for `then`, amber for `else`), a TRUE / FALSE sign and a lantern ring at each arm's entrance. WHEN an arm is taken, its line and ring SHALL light up and the other arm's SHALL fade. There SHALL be no divider walls or gates, so the fork stays readable in functions with many branches.
