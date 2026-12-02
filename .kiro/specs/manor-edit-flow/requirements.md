# Requirements Document
## 배경
저택에서 코드를 고칠 때 블록 범위는 composer의 Wrap 숫자(0–12)로만 정한다. 무엇이 감싸지는지 보이지 않고, 감쌀 문장이 없으면 공백만 있는 줄이 남는다(`manor-flow` 10.6). 맨 블록 `{ }`는 넣을 수 없다.
실행 흐름은 디버그(Play trace, live LLDB)로만 볼 수 있다. 브레이크포인트 없이 흐름을 천천히 따라가다가 멈춘 자리에서 고치고 다시 이어 가는 길이 없다. 함수를 부르면 주민이 호출된 방으로 순간이동한다.

이 spec은 두 가지를 더한다.
1. 범위 편집: 블록을 넣을 때 코드 줄을 보며 W/S로 감쌀 범위를 정한다.
2. flow 모드: 수정 모드의 START로 녹화한 기록을 천천히 따라가고, STOP으로 멈춘 자리에서 수정 모드로 돌아온다.

디버그 쪽(Play trace `advanceTrace`, live LLDB 명령, 디버그 버튼과 처리 함수)은 바꾸지 않는다.

## 결정된 항목
| # | 결정할 것 | 결정 |
|---|---|---|
| E1 | W/S가 움직이는 것 | 범위 끝 경계. 시작은 조준한 줄에 고정 |
| E2 | 이동 단위 | 문장 단위. 안쪽 블록은 한 칸, 바깥 `}`는 넘지 않음 |
| E3 | else if / else 범위 | 구간마다 차례로. Enter로 다음 구간, 마지막 Enter가 확정 |
| E4 | 맨 블록 | 핫바 7번 `{ }` |
| E5 | 범위 화면 위치 | 저택 가운데 아래 핫바 자리를 대신함 |
| F1 | flow 진입 | 수정 모드 상단 바의 START. START DEBUG와 나란히 |
| F2 | flow 기록 | 브리지 녹화 실행(`/bridge/run`, 최대 3,000단계) |
| F3 | 속도 | 한 단계 시간 고정: 느림 1.6 s, 보통 0.9 s, 빠름 0.4 s. 걷는 거리에 비례하지 않음. 브레이크포인트 무시 |
| F4 | 호출 연출 | 배치는 그대로. 호출 방 안의 호출 문 → 호출된 방 입구. 복도를 지나지 않음 |
| F5 | 끝 | Finished를 보여 주고 대기 |
| F6 | 다시 START | 멈춘 자리에서 이어 감. 고쳤으면 다시 녹화해 같은 함수·줄·도달 횟수의 단계를 찾음 |
| F7 | STOP 뒤 START DEBUG | 고치지 않았으면 멈춘 단계에서 live LLDB 재진입(`onReenter`), 고쳤으면 처음부터 |

## Glossary
- **Statement_Unit**: 넣을 위치 뒤에서 감쌀 수 있는 문장 하나. 블록 문장(if/while/for/do/switch, else 사슬 포함)은 통째로 한 단위다.
- **Segment**: 새 블록의 본문 하나(if 본문, else if 본문, else 본문). 각 Segment는 감쌀 Statement_Unit 개수를 가진다.
- **Range_Picker**: 핫바 자리에 뜨는 범위 선택 화면.
- **Flow_Mode**: `WorkspaceMode`의 `'flow'`. 녹화한 기록을 천천히 재생한다.
- **Resume_Point**: STOP한 단계의 파일, 함수, 줄, 도달 횟수, 그때의 소스.
- **Door_Transit**: 호출·return 때 주민이 걷는 두 구간 경로(호출 문까지, 호출된 방 입구부터).

## Requirements
### Requirement 1: 문장 단위 범위
**User Story:** 블록을 넣을 때 어떤 문장이 들어가는지 보면서 범위를 정하고 싶다.
#### Acceptance Criteria
1. WHEN 범위를 계산하면 THEN 넣을 위치(`insertSnippetAfter`와 같은 규칙) 뒤의 Statement_Unit 목록을 만든다.
2. 안쪽 블록 문장은 한 단위로 센다. 빈 줄과 주석만 있는 줄은 단위가 아니다.
3. 감싸는 블록이나 함수의 닫는 `}`에서 목록이 끝난다.
4. 모든 Segment의 개수 합은 Statement_Unit 수를 넘지 않는다. 각 개수는 0 이상이다.

### Requirement 2: 여러 구간 감싸기와 빈 블록
#### Acceptance Criteria
1. if / else if / else의 각 본문은 앞 본문 바로 뒤의 Statement_Unit부터 자기 개수만큼 감싼다.
2. 개수가 0인 본문은 헤더 다음 줄이 바로 닫는 줄이다. 공백만 있는 줄은 남기지 않는다.
3. 결과 코드의 중괄호 균형은 원래 코드와 같다.
4. 핫바 7번은 맨 블록 `{ }`이고, 같은 범위 선택을 쓴다.
5. 기존 `wrapStatementsAfter` 동작(구간 하나)은 그대로다.

### Requirement 3: Range_Picker
#### Acceptance Criteria
1. if / while / for / `{ }`를 Place하면 핫바 자리에 Range_Picker가 뜬다. var / set / call / return은 바로 넣는다.
2. 그 함수의 코드 줄을 보여 주고, Segment마다 다른 색으로 감싸는 줄을 강조하고, 결과 코드를 미리 보여 준다.
3. W/S와 ↑/↓는 현재 Segment의 끝을 한 단위 옮긴다. Enter는 다음 Segment 또는 확정, Esc는 취소다.
4. Range_Picker가 열린 동안 탐험자는 움직이지 않는다. 확정하면 핫바로 돌아오고 포커스는 저택으로 간다.
5. 전환은 짧은 페이드이고, 모션 감소 설정에서는 생략한다.

### Requirement 4: Flow_Mode 상태
#### Acceptance Criteria
1. `WorkspaceMode`는 `'edit' | 'debug' | 'flow'`다.
2. START는 Resume_Point가 없으면 녹화 후 처음부터, 코드가 같으면 같은 기록의 그 단계에서, 고쳤으면 다시 녹화 후 찾은 단계에서 flow를 시작한다.
3. 다시 녹화한 기록에서 같은 함수, 편집으로 보정한 같은 줄, 같은 도달 횟수의 단계를 찾는다. 없으면 고친 첫 줄보다 앞인 마지막 단계에서 시작하고 콘솔에 알린다.
4. 컴파일 오류면 수정 모드에 머물고 오류를 보여 준다.
5. STOP은 `session.selected`를 유지하고 수정 모드로 돌아가며 Resume_Point를 저장한다.
6. 브리지가 없으면 START는 비활성이고 이유를 툴팁으로 보여 준다.

### Requirement 5: Flow 재생
#### Acceptance Criteria
1. 한 단계는 걷는 거리와 상관없이 속도 설정의 시간 안에 끝나고 다음 단계로 간다. 브레이크포인트에서 멈추지 않는다.
2. 카메라는 주민을 따라가고, flow 중에는 핫바를 숨긴다.
3. 프로그램이 끝나면 Finished를 보여 주고 기다린다.
4. STOP 때 탐험자는 주민의 위치와 방향을 이어받고 카메라는 같은 자리에 머문다.

### Requirement 6: 멈춘 지점에서 디버깅
#### Acceptance Criteria
1. 수정 모드에서 START DEBUG를 누를 때 Resume_Point의 소스가 지금 코드와 같으면 그 단계에서 live LLDB로 재진입한다.
2. 다르거나 Resume_Point가 없으면 기존처럼 처음부터 시작한다.

### Requirement 7: Door_Transit
#### Acceptance Criteria
1. flow에서 호출이 일어나면 주민은 호출 방 안에서 호출 스테이션까지 걷고, 문 효과 뒤 호출된 방 입구에서 나타나 첫 줄로 걷는다.
2. return은 호출된 방 안에서 끝 문(`exitDoor`)까지 걷고, 호출 방의 호출 스테이션에서 나타난다.
3. 경로는 복도(`wings`, `spines`)를 지나지 않는다.
4. 호출 스테이션을 찾지 못하면 순간이동한다. 디버그 PLAY의 순간이동은 그대로다.
5. 같은 기록이면 같은 경로가 나온다.

### Requirement 8: 자연스러운 전환
1. 모드가 바뀔 때 카메라가 건너뛰지 않는다.
2. 핫바와 Range_Picker 전환 때 레이아웃이 밀리지 않는다.
3. 다시 START하면 주민은 이전 자리에서 걸어서 이어 간다.
4. 범위를 확정하면 탐험자 위치가 유지된다.
5. 전환마다 소리와 상태 문구가 하나씩 따른다.

## 열린 항목
- 녹화는 3,000단계에서 끝난다. 긴 프로그램은 그 뒤를 flow로 볼 수 없다.
- 이어 갈 단계를 못 찾을 때(고친 코드가 그 줄에 다시 오지 않음) 앞 단계로 물러서는 규칙이 사용자 기대와 맞는지 브라우저에서 확인한다.
