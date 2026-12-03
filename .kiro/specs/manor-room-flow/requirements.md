# Requirements Document

## Introduction

디버깅(START DEBUG, live LLDB, Play trace)에 들어가면 지금 저택은 1인칭 시점으로 바뀐다(`first-person-debug`, `src/game/manor-first-person.ts`, `app.tsx`의 `firstPerson={isDebug}`). 복도(`layout.wings`, `layout.spines`)는 모든 모드에서 보이고, 탐험자와 실행 안내자가 함수 방 사이를 오갈 때 복도를 걷기도 한다(`stationRoute`, `roomRoute`).

이 spec은 두 가지를 바꾼다.

1. 디버깅의 1인칭 전환을 없앤다. 디버깅과 flow 모드는 수정 모드와 같은 3인칭 궤도 카메라로 실행 안내자를 따라간다.
2. 디버깅이나 flow 모드가 열려 있는 동안 복도를 숨긴다. 실행 안내자는 코드 흐름대로 방 안에서 방 안으로 바로 옮겨 간다. 호출은 호출 방의 호출 문에서 호출된 방 입구로, return은 호출된 방에서 호출 방의 호출 문으로 간다. `manor-edit-flow` 요구사항 7(Door_Transit)의 경로 규칙을 디버깅에도 같이 쓰고, 복도를 화면에서도 없앤다.

수정 모드는 지금 그대로다(조감 시점, 복도 보임, 복도 걷기). 해석기, 브리지, 공통 상태 계약(`src/state/`, `src/interp/types.ts`)은 바꾸지 않는다. 바뀌는 곳은 `src/game/`과 `src/app.tsx`의 저택 속성 전달이다(A2, A3).

### 결정된 항목 (검토 필요)

| # | 결정할 것 | 결정 | 영향 요구사항 |
|---|---|---|---|
| R1 | 디버깅·flow 카메라 | 수정 모드의 궤도 카메라(드래그 회전, 휠 확대, `Q`/`R`/`F`)를 쓰고, Follow execution이 켜져 있으면 실행 안내자를 따라간다 | 1, 2 |
| R2 | 숨기는 것 | 복도 바닥, 복도 벽, 동 사이 통로(crossing), 동 표지(`ENTRY WING`, `WING n`, `GARDEN ↓`), 복도 등. 함수 방, 정원, 계단, 묘지는 남긴다 | 3 |
| R3 | 방 위치 | (2026-12-04 바꿈) 디버깅·flow에서는 호출 스택에 있는 방만 그린다. `main()` 방은 수정 모드 자리에 두고, 호출된 방은 호출 문에 가장 가까운 벽 너머에 입구가 호출 문 쪽을 보게 붙인다. 위치는 호출 스택만으로 정한다 | 3, 8 |
| R4 | 방 사이 이동 연출 | 호출 문(또는 return 자리)에서 문 효과 → 다음 방 입구(또는 호출 문)에서 나타남. 두 방 사이를 걷는 장면은 없다 | 4, 5 |
| R5 | 수동 스텝 | 수동 스텝(Step in/over/out), 기록 선택, 여러 단계 건너뛰기는 지금처럼 걷지 않고 바로 옮긴다. 방이 바뀌면 문 효과 하나만 보여 준다 | 5 |
| R6 | 디버깅 중 탐험자 | 탐험자는 지금 있는 방 안에서만 걷는다. Floor plan·미니맵·`Find a room`으로 호출 스택에 있는 다른 방을 고르면 그 방 입구로 바로 옮긴다(문 효과) | 6 |
| R7 | 호출 사슬 | 보이는 방은 지금 호출 스택의 방 전부(`main → fill → square`). return 하면 호출된 방이 접히며 사라진다. 재귀는 호출마다 새 방을 붙인다. 붙일 벽이 다른 방과 겹치면 다음 벽(오른쪽, 왼쪽, 뒤 순서)을 쓴다 | 8 |

## Glossary

- **Manor_View**: 3D 저택 화면 전체(`src/game/manor-world.ts`, `manor-play.tsx`, `manor-architecture.ts`).
- **Orbit_Camera**: 수정 모드에서 쓰는 3인칭 궤도 카메라. 드래그로 회전·기울이기, 휠로 확대·축소한다.
- **First_Person_View**: 지금 디버깅에서 쓰는 눈높이 시점(`ManorFirstPerson`, `ManorFirstPersonCamera`)과 그 전용 실내(`firstPersonInterior`), 바닥 화살표(trail), 화면 표지(marker).
- **Room_Flow_Mode**: Workspace 모드가 `'debug'` 또는 `'flow'`인 상태. 옷장(Wardrobe)이 열려 있는 동안은 Room_Flow_Mode의 표시 규칙을 옷장 규칙이 대신한다.
- **Call_Chain**: 지금 호출 스택의 프레임마다 하나씩 놓인 방(Room_Instance)의 사슬. 바닥 프레임은 `main()`이다.
- **Room_Instance**: Call_Chain의 한 프레임에 놓인 방. 같은 함수가 재귀로 여러 번 쌓이면 Room_Instance도 여러 개다.
- **Corridor**: 방 밖의 이동 공간. `layout.wings`(동 복도), `layout.spines`(동 사이 세로 통로)와 그 위의 바닥, 벽, 통로 난간, 동 표지, 복도 등.
- **Execution_Guide**: 실행 위치를 나타내는 주민(청록색 의상, `resident`).
- **Explorer**: 사용자가 움직이는 탐험자(따뜻한 등불, `player`).
- **Call_Station**: 호출 방 안에서 호출 문장이 서는 자리(`callStationAt`가 찾는 Station).
- **Room_Entrance**: 방 입구 자리(`ROOM_DOOR`를 월드 좌표로 바꾼 점).
- **Room_Transit**: 스택 깊이가 바뀌는 단계에서 Execution_Guide가 옮겨 가는 길. 앞 방 안의 구간(approach), Door_Effect, 다음 방 안의 구간(arrive)으로 이뤄진다. `callTransit`, `returnTransit`의 결과(`DoorTransit`)다.
- **Door_Effect**: 방을 떠나고 들어갈 때 보이는 짧은 문 효과와 소리(`door-open.wav`, `door-close.wav`).
- **Trace_Playback**: 디버깅의 Play trace 재생과 flow 모드의 자동 재생.
- **Manual_Jump**: 수동 스텝, 기록(시간 막대·로그·이벤트 표시) 선택, 여러 단계를 건너뛴 선택. 관측하지 않은 중간 실행을 연출하지 않는다.

## Requirements

### Requirement 1: 1인칭 전환 없애기

**User Story:** 학습자로서, 디버깅을 시작해도 시점이 바뀌지 않기를 원한다. 그래야 저택 전체에서 실행이 어디로 가는지 계속 볼 수 있다.

#### Acceptance Criteria

1. WHEN 사용자가 디버깅을 시작하면, THE Manor_View SHALL 수정 모드와 같은 Orbit_Camera를 계속 쓴다.
2. WHILE Room_Flow_Mode가 켜져 있는 동안, THE Manor_View SHALL First_Person_View의 카메라, 전용 실내, 바닥 화살표, 화면 표지를 장면에 보이지 않게 둔다.
3. WHILE Room_Flow_Mode가 켜져 있는 동안, THE Manor_View SHALL 조작 안내 문구로 `Drag to orbit · Scroll to zoom`을 보여 준다.
4. WHEN 디버깅이 끝나면, THE Manor_View SHALL 카메라 위치와 방향을 디버깅 중 마지막 Orbit_Camera 값에서 이어 간다.
5. THE Manor_View SHALL 저택과 캐릭터를 디버깅과 flow에서도 수정 모드와 같은 원본 3D 재질, 조명, 그림자로 그린다.

### Requirement 2: 실행 따라가기 카메라

**User Story:** 학습자로서, 디버깅과 flow에서 카메라가 실행 안내자를 따라가기를 원한다. 그래야 방이 바뀌어도 실행 위치를 놓치지 않는다.

#### Acceptance Criteria

1. WHILE Room_Flow_Mode가 켜져 있고 Follow execution이 켜져 있는 동안, THE Orbit_Camera SHALL Execution_Guide를 화면 가운데에 두고 따라간다.
2. WHEN Execution_Guide가 다른 방으로 옮겨 가면, THE Orbit_Camera SHALL 지금 회전·기울기·확대 값을 유지한 채 다음 방의 Execution_Guide 위치로 초점을 옮긴다.
3. WHERE 모션 감소 설정이 켜져 있으면, THE Orbit_Camera SHALL 방 사이 초점 이동을 한 프레임에 끝낸다.
4. WHEN 사용자가 **Focus execution**을 누르면, THE Orbit_Camera SHALL 실행을 진행하거나 재생하지 않고 Execution_Guide에 초점을 맞춘다.
5. WHILE 디버깅 중에, THE Manor_View SHALL **Focus execution** 버튼을 실행 기록이 있을 때 보여 준다. flow에서는 따라가기가 늘 켜져 있어 보이지 않는다.

### Requirement 3: 복도 숨기기

**User Story:** 학습자로서, 디버깅과 flow에서는 복도가 사라지고 방만 보이기를 원한다. 그래야 코드 흐름이 방에서 방으로 이어지는 것만 눈에 들어온다.

#### Acceptance Criteria

1. WHEN Workspace 모드가 `'debug'` 또는 `'flow'`로 바뀌면, THE Manor_View SHALL 모든 Corridor 요소를 화면에서 숨긴다.
2. WHEN Workspace 모드가 `'edit'`로 돌아오면, THE Manor_View SHALL 숨긴 Corridor 요소를 모두 다시 보여 준다.
3. WHILE Corridor가 숨겨져 있는 동안, THE Manor_View SHALL Call_Chain의 방, 정원, 정원 계단, 묘지를 보여 주고, Call_Chain에 없는 함수 방은 숨긴다.
4. WHEN Workspace 모드가 `'edit'`로 돌아오면, THE Manor_View SHALL 모든 방을 수정 모드에서 계산한 위치, 크기, 방향으로 되돌린다.
5. WHILE Corridor가 숨겨져 있는 동안, THE Manor_View SHALL 방 입구를 복도 쪽으로 열린 구멍 대신 닫힌 문으로 그린다.
6. WHILE Corridor가 숨겨져 있는 동안, THE Manor_View SHALL 미니맵과 Floor plan에 Call_Chain의 방만 그리고 복도는 그리지 않는다.
7. WHEN Corridor를 숨기거나 다시 보여 주면, THE Manor_View SHALL 장면 객체를 새로 만들지 않고 이미 만든 Corridor 객체의 표시 여부만 바꾼다.

### Requirement 4: 방 안에서 방 안으로 이어지는 흐름

**User Story:** 학습자로서, 함수를 부르면 실행 안내자가 호출 문에서 호출된 방으로 바로 들어가기를 원한다. 그래야 호출과 return이 코드 흐름 그대로 느껴진다.

#### Acceptance Criteria

1. WHILE Trace_Playback 중에, WHEN 다음 단계의 스택이 한 프레임 깊어지면, THE Execution_Guide SHALL 호출 방 안에서 Call_Station까지 걷고, Door_Effect 뒤 호출된 방의 Room_Entrance에서 나타나 그 단계의 줄 Station까지 걷는다.
2. WHILE Trace_Playback 중에, WHEN 다음 단계의 스택이 한 프레임 얕아지면, THE Execution_Guide SHALL 호출된 방 안에서 return 줄 Station까지 걷고, Door_Effect 뒤 호출 방의 Call_Station에서 나타나 그 단계의 줄 Station까지 걷는다.
3. WHILE Room_Flow_Mode가 켜져 있는 동안, THE Execution_Guide SHALL Room_Transit의 모든 점을 앞 방 또는 다음 방의 경계 안에 둔다.
4. WHEN 재귀 호출로 호출 방과 호출된 방이 같은 함수이면, THE Execution_Guide SHALL Call_Station에서 Door_Effect 뒤 같은 방의 Room_Entrance에서 나타난다.
5. IF Call_Station을 찾지 못하면, THEN THE Execution_Guide SHALL Door_Effect와 함께 다음 방의 줄 Station으로 바로 옮긴다.
6. WHILE Room_Flow_Mode가 켜져 있는 동안, WHEN 스택 깊이는 같고 함수 방만 바뀌는 단계이면, THE Execution_Guide SHALL Door_Effect와 함께 다음 방의 줄 Station으로 바로 옮긴다.
7. WHILE flow 모드인 동안, THE Execution_Guide SHALL Room_Transit을 포함한 한 단계를 속도 설정의 시간(Slow 1.6 s, Normal 0.9 s, Fast 0.4 s) 안에 끝낸다.
8. FOR ALL 같은 실행 기록과 같은 배치에 대해, THE Manor_View SHALL 같은 Room_Transit 경로를 만든다 (Q3).

### Requirement 5: 수동 스텝과 기록 선택

**User Story:** 학습자로서, 한 단계씩 누를 때는 기다리지 않고 바로 다음 방을 보고 싶다. 그래도 방이 바뀌었다는 것은 알고 싶다.

#### Acceptance Criteria

1. WHEN Manual_Jump가 일어나면, THE Execution_Guide SHALL 걷지 않고 선택한 단계의 줄 Station으로 바로 옮긴다.
2. WHEN Manual_Jump로 Execution_Guide의 함수 방이 바뀌면, THE Manor_View SHALL Door_Effect를 한 번 보여 준다.
3. WHERE 모션 감소 설정이 켜져 있으면, THE Manor_View SHALL Door_Effect의 움직임을 생략하고 소리와 상태 문구만 남긴다.
4. WHEN Room_Transit이 진행 중일 때 Manual_Jump가 일어나면, THE Execution_Guide SHALL 남은 Room_Transit을 버리고 선택한 단계의 줄 Station으로 바로 옮긴다.

### Requirement 6: 복도 없이 탐험하기

**User Story:** 학습자로서, 디버깅 중에도 다른 방을 둘러보고 싶다. 복도가 없어도 방을 고르면 그 방으로 가고 싶다.

#### Acceptance Criteria

1. WHILE Corridor가 숨겨져 있는 동안, THE Explorer SHALL 지금 있는 방의 경계 안에서만 걷는다.
2. WHILE Corridor가 숨겨져 있는 동안, WHEN 사용자가 Floor plan, 미니맵, `Find a room`으로 Call_Chain의 다른 방을 고르면, THE Explorer SHALL Door_Effect와 함께 그 방의 Room_Entrance로 바로 옮긴다.
3. WHILE Corridor가 숨겨져 있는 동안, WHEN 사용자가 묘지를 고르면, THE Explorer SHALL Door_Effect와 함께 정원 계단 아래로 바로 옮긴다.
4. WHEN Workspace 모드가 `'edit'`로 돌아오면, THE Explorer SHALL 지금 위치에서 복도를 포함한 기존 걷기 규칙으로 돌아간다.
5. IF Workspace 모드가 `'edit'`로 돌아올 때 Explorer가 복도 걷기가 가능한 칸 밖에 있으면, THEN THE Explorer SHALL 지금 방의 Room_Entrance로 옮긴다.

### Requirement 7: 수정 모드와 옷장 유지

**User Story:** 학습자로서, 코드를 고칠 때는 지금처럼 복도가 있는 저택을 쓰고 싶다.

#### Acceptance Criteria

1. WHILE Workspace 모드가 `'edit'`인 동안, THE Manor_View SHALL 지금의 조감 시점, 복도 표시, 복도 걷기(`stationRoute`, `roomRoute`)를 그대로 쓴다.
2. WHILE 옷장이 열려 있는 동안, THE Manor_View SHALL 실행 장면을 멈추고 옷장의 3D 미리보기를 지금처럼 보여 준다.
3. WHEN 옷장을 닫으면, THE Manor_View SHALL 지금 Workspace 모드에 맞는 Corridor 표시와 카메라로 돌아간다.

### Requirement 8: 호출을 따라 생기는 방

**User Story:** 학습자로서, 디버깅이나 flow를 시작하면 `main()` 방만 보이고, 함수에 들어갈 때 그 방이 들어간 방향으로 생겨나기를 원한다. 그래야 코드가 방을 따라 자라는 것처럼 느껴진다.

#### Acceptance Criteria

1. WHEN Room_Flow_Mode가 켜지면, THE Manor_View SHALL 지금 호출 스택의 Room_Instance만 보여 준다. 실행 기록이 아직 없으면 `main()` 방만 보여 준다.
2. THE Manor_View SHALL 바닥 프레임의 Room_Instance를 수정 모드의 `main()` 위치와 방향에 둔다.
3. WHEN 스택이 한 프레임 깊어지면, THE Manor_View SHALL 새 Room_Instance를 호출 방의 Call_Station에 가장 가까운 벽(입구 벽 제외) 너머에 두고, 그 입구가 그 벽을 향하게 한다.
4. IF 그 벽 너머 자리가 Call_Chain의 다른 Room_Instance와 겹치면, THEN THE Manor_View SHALL 오른쪽 벽, 왼쪽 벽, 뒤 벽 순서로 겹치지 않는 첫 벽을 쓰고, 모두 겹치면 첫 벽을 쓴다.
5. WHEN 새 Room_Instance가 생기면, THE Manor_View SHALL 그 방을 입구 쪽부터 안쪽으로 짧게 자라나게 그린다. WHERE 모션 감소 설정이 켜져 있으면 바로 보인다.
6. WHEN 스택이 한 프레임 얕아지면, THE Manor_View SHALL 빠져나온 Room_Instance를 Execution_Guide가 떠난 뒤 안쪽에서 입구 쪽으로 접어 숨긴다.
7. WHEN 재귀 호출로 같은 함수가 다시 쌓이면, THE Manor_View SHALL 그 프레임에 새 Room_Instance를 붙이고, 아래 프레임의 Room_Instance는 그대로 보여 준다.
8. FOR ALL 같은 호출 스택(프레임의 함수와 호출 줄)과 같은 배치에 대해, THE Manor_View SHALL 같은 Room_Instance 위치와 방향을 만든다 (Q3).
9. WHEN Manual_Jump로 스택이 여러 프레임 바뀌면, THE Manor_View SHALL 새 스택의 Call_Chain을 바로 보여 준다.
10. THE Manor_View SHALL Room_Instance를 옮길 때 장면 안의 방 객체를 새로 만들지 않는다. 재귀로 아래에 남는 Room_Instance는 기존 방 객체의 복제(형상·재질 공유)로 그린다.

## 대체하는 기존 요구사항

| 기존 문서 | 항목 | 바뀌는 점 |
|---|---|---|
| `first-person-debug/requirements.md` | 1번 줄 "Debug play and exploration use an eye-level view" | 없앤다. 디버깅도 Orbit_Camera(요구사항 1) |
| `first-person-debug/requirements.md` | 9번 줄 "Enclose the eye-level rooms and passages … cross-wing paths" | 없앤다. 디버깅·flow에서는 복도를 숨긴다(요구사항 3) |
| `first-person-debug/requirements.md` | 3번 줄 "recorded adjacent calls and returns travel through doorways", "Manual steps … restore state immediately" | 유지하고 요구사항 4, 5로 구체화한다. 방이 바뀌는 Manual_Jump에 Door_Effect를 더한다 |
| `first-person-debug/requirements.md` | 7번 줄 "Focus execution restores the execution view" | 유지. 1인칭 대신 Orbit_Camera 초점(요구사항 2.4) |
| `manor-execution/requirements.md` | "실행 위치나 에디터의 함수가 바뀌면 캐릭터가 문과 복도를 지난다" | 수정 모드에서만 유지. 디버깅·flow는 요구사항 4 |
| `manor-edit-flow/requirements.md` | 요구사항 7.4 "디버그 PLAY의 순간이동은 그대로다" | 디버그 Play trace도 Room_Transit을 쓴다(요구사항 4.1, 4.2) |
| `manor-edit-flow/requirements.md` | 요구사항 7.3 "경로는 복도를 지나지 않는다" | 유지하고 화면에서도 복도를 숨긴다(요구사항 3) |
| README.ko.md `### 3D 저택` | "디버깅에 들어가면 실행 위치를 1인칭으로 본다", "Drag to look" | 이 spec을 끝낸 PR에서 README를 고친다 |

## 열린 항목

- R6: 디버깅 중 탐험자를 방 안으로 묶는 것이 맞는지, 아니면 디버깅 중에는 탐험자를 숨기고 카메라만 움직이게 할지 정해야 한다.
- R3(바꿈): 디버깅·flow의 방 위치는 호출 스택이 정한다. 수정 모드의 방 위치 안정(핵심 원칙 4)은 그대로다.
- `manor-first-person.ts`와 그 테스트를 지울지, 쓰지 않는 채로 둘지는 설계에서 정한다.
