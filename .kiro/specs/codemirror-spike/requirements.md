# Requirements Document

## Introduction

이 문서는 BooBug의 CodeMirror 6 + Phaser 4 웹앱 방향을 2일 안에 시제품으로 만들고, 기존 CodeEditor 방향(VSCodium/Electron + clang/LLDB)과 비교하기 위한 **시간 제한 비교 실험(spike)** 의 요구사항이다. 완성품이 아니라 비교용 최소 세로 조각(vertical slice)이다.

- 기간: 2026-11-24 시작, 2일 안에 끝낸다 (2026-11-25까지). 비교 결과는 2026-12-04 완성 가능 여부 판단에 쓴다.
- 이 실험은 `decisions.md`의 기존 결정을 바꾸지 않는다. `decisions.md`는 CodeMirror 6, Phaser 4 2D 탑뷰, TS C 해석기 + 결정적 재시뮬레이션, Vite + React 웹 앱, pnpm을 "버린 대안"으로 기록한다. 실험 결과가 결정 변경의 근거가 될 수는 있지만, 결정 변경은 사람이 따로 내린다.
- 기존 코드(`workbench/`, `desktop/`, `src/`, `native/`, `contracts/`, 루트 `package.json`, `package-lock.json`)는 수정하지 않는다. 실험 코드는 격리된 폴더(`spike/codemirror/`)에만 둔다.
- 범위: Vite + React + TypeScript 뼈대, CodeMirror 6 에디터, 작은 C 해석기(함수 호출, int 변수, if/while, malloc/free 흉내), Phaser 4 2D 탑뷰 맵(함수는 방, 실행 위치는 주민 하나), 스냅샷 기반 되감기, 코드 변경 후 이어서 실행, 누수 하나의 물건 표시.
- 범위 밖: fork, 스레드, 교착 상태, 게임→에디터 패치, 디자인 다듬기, 배포.

### 결정된 항목 (사람이 2026-11-20에 정함)

| 항목 | 결정 | 이 문서의 처리 |
|---|---|---|
| 패키지 관리자 | pnpm을 쓴다. `spike/codemirror/pnpm-lock.yaml`을 커밋한다. 규칙 G8(lockfile은 `package-lock.json`)의 예외이며 `spike/codemirror/` 폴더 안으로 한정한다 | 루트 `package-lock.json`은 건드리지 않는다 (요구사항 1) |
| 새 라이브러리 | Vite, React, CodeMirror 6, Phaser 4의 설치를 승인했다 | 이 네 가지 외의 새 라이브러리(예: Vite 도구에 포함되지 않은 테스트 러너)는 더하기 전에 사람에게 확인을 받는다 (요구사항 1) |
| 폴더 | `spike/codemirror/` | 요구사항 1 |
| 병합과 PR 크기 | 브랜치 `feat/codemirror-spike`는 main에 병합하지 않는다. 규칙 G4(PR 크기)는 적용하지 않는다 | G3, G7은 계속 적용한다 (요구사항 10) |

### 참고 사항

| 항목 | 내용 | 이 문서의 처리 |
|---|---|---|
| 규칙과 실험의 충돌 | 규칙 A1–A4는 `workbench/`, `desktop/`, `src/` 구조를 전제한다. 실험 폴더에는 해당 구조가 없다 | 실험 폴더 안에서 A1의 정신(UI 코드가 파일 시스템·Node API를 직접 쓰지 않음)만 적용한다 |
| 버전 확인 | Phaser 4의 안정 버전과 React, Vite, CodeMirror의 버전은 아직 정하지 않았다 | 작업 시작 시 확인하고 결과 문서에 적는다 |

## Glossary

- **Spike**: 2일 안에 끝내는 비교용 시제품. 폴더는 `spike/codemirror/`
- **Spike_App**: Spike의 Vite + React + TypeScript 웹 앱
- **Editor**: Spike_App 안의 CodeMirror 6 C 코드 에디터
- **Example_Program**: Spike가 실행하는 C 예제 하나. 지원 기능으로 실행 가능하고, free를 빠뜨린 malloc이 하나 있다
- **Interpreter**: TypeScript로 만든 작은 C 해석기. Example_Program에 필요한 기능만 지원한다
- **Supported_Features**: Interpreter가 지원하는 C 기능의 목록 (함수 정의·호출, `int` 변수, 대입, 산술·비교 연산, `if`, `while`, `return`, `malloc`, `free` 흉내)
- **Step**: Interpreter가 문장 하나를 실행하는 단위
- **Snapshot**: Step 하나 직전의 Interpreter 상태 전체. 호출 스택, 변수, 힙 블록, 다음에 실행할 문장의 소스 줄을 포함한다
- **Snapshot_Log**: Step 번호 순서로 쌓인 Snapshot 목록
- **Timeline_Bar**: Snapshot_Log의 Step 번호를 고르는 시간 막대
- **Map**: Phaser 4로 그린 2D 탑뷰 맵
- **Room**: Map에서 함수 하나를 나타내는 방
- **Resident**: Map에서 현재 실행 위치를 나타내는 주민. 하나만 있다
- **Leak_Item**: free되지 않은 malloc 블록을 나타내는 Map 위의 물건
- **First_Changed_Line**: 편집 전후 소스를 줄 단위로 비교했을 때 처음 달라지는 줄 번호 (1부터 시작)
- **Resume**: 코드 변경 후 Snapshot_Log를 정리하고 이어서 실행하는 동작
- **Rewind**: Snapshot_Log의 과거 Snapshot을 다시 실행하지 않고 현재 상태로 삼는 동작
- **Results_Document**: 비교 결과를 적는 `.kiro/specs/codemirror-spike/results.md`
- **Existing_Direction**: 기존 CodeEditor 방향 (VSCodium/Electron + clang/LLDB)
- **Hour_Log**: 작업별 실제 소요 시간 기록. Results_Document 안에 둔다

## Requirements

### Requirement 1: 격리된 프로젝트 뼈대

**User Story:** As a 개발자, I want Spike를 기존 코드와 분리된 폴더의 Vite + React + TypeScript 프로젝트로 만들고 싶다, so that 기존 CodeEditor 방향에 영향 없이 비교할 수 있다.

#### Acceptance Criteria

1. THE Spike SHALL 모든 새 파일을 `spike/codemirror/` 폴더 아래에 둔다
2. THE Spike SHALL `workbench/`, `desktop/`, `src/`, `native/`, `contracts/`, 루트 `package.json`, 루트 `package-lock.json`을 수정하지 않는다
3. THE Spike SHALL `spike/codemirror/package.json`을 가지고 Vite, React, TypeScript를 의존성으로 선언한다
4. THE Spike SHALL pnpm을 패키지 관리자로 쓰고 `spike/codemirror/pnpm-lock.yaml`을 커밋한다 (G8의 예외, `spike/codemirror/` 폴더 안으로 한정)
5. THE Spike SHALL Vite, React, CodeMirror 6, Phaser 4를 사람의 추가 확인 없이 `spike/codemirror/package.json`에 더한다 (사람이 승인함)
6. IF `pnpm-lock.yaml`이 `spike/codemirror/` 밖에 생기면, THEN THE Spike SHALL 그 파일을 커밋 대상에서 제외한다
7. WHEN Vite, React, CodeMirror 6, Phaser 4 외의 새 라이브러리를 `spike/codemirror/package.json`에 더하기 전에, THE Spike SHALL 라이브러리 이름과 버전을 사람에게 알려 확인을 받는다
8. THE Spike SHALL TypeScript `strict` 설정으로 `pnpm exec tsc --noEmit`이 오류 없이 끝나는 상태를 유지한다

### Requirement 2: 브라우저에서 바로 열기

**User Story:** As a 비교 검토자, I want Spike를 브라우저에서 바로 열고 싶다, so that 네이티브 도구 없이 웹 방향의 진입 비용을 판단할 수 있다.

#### Acceptance Criteria

1. WHEN 검토자가 `spike/codemirror/`에서 의존성을 설치하고 dev 명령(`pnpm dev`)을 실행하면, THE Spike_App SHALL 로컬 주소에서 Editor와 Map을 함께 보여 준다
2. THE Spike_App SHALL clang, LLDB, Xcode Command Line Tools, Electron을 쓰지 않고 실행된다
3. THE Spike_App SHALL 브라우저 안에서만 Interpreter를 실행한다
4. WHEN 페이지가 처음 열리면, THE Spike_App SHALL Example_Program을 Editor에 불러온다
5. THE Results_Document SHALL 의존성 설치부터 첫 화면이 나오기까지 걸린 시간과 필요한 명령 목록을 적는다

### Requirement 3: CodeMirror 6 에디터

**User Story:** As a 학습자, I want C 예제를 코드 에디터에서 보고 고치고 싶다, so that 코드와 맵을 함께 볼 수 있다.

#### Acceptance Criteria

1. THE Editor SHALL CodeMirror 6로 Example_Program을 줄 번호와 함께 보여 준다
2. WHEN 사용자가 Editor의 텍스트를 바꾸면, THE Editor SHALL 바뀐 전체 소스 텍스트를 Spike_App에 알린다
3. WHEN Interpreter가 Step을 실행하거나 Rewind가 끝나면, THE Editor SHALL 다음에 실행할 문장의 줄을 강조한다
4. THE Example_Program SHALL Supported_Features만으로 실행되고, `main`에서 시작해 함수 호출 한 번 이상, `if` 한 번 이상, `while` 한 번 이상, `malloc` 한 번 이상, `free` 한 번 이상, free되지 않는 `malloc` 정확히 하나를 포함한다

### Requirement 4: 작은 C 해석기

**User Story:** As a 개발자, I want Example_Program에 필요한 만큼만 C를 해석하고 싶다, so that 해석기 방향의 작업량을 가늠할 수 있다.

#### Acceptance Criteria

1. THE Interpreter SHALL `int` 변수 선언과 대입, 정수 리터럴, 산술 연산(`+`, `-`, `*`, `/`, `%`), 비교 연산, `if`/`else`, `while`, 함수 정의·호출·`return`을 지원한다
2. THE Interpreter SHALL `malloc`과 `free`를 호출 모양만 흉내 내어 지원한다. 힙 블록은 번호, 크기, 해제 여부, 할당한 소스 줄을 가진다
3. WHEN Interpreter가 한 문장을 실행하면, THE Interpreter SHALL Step 번호를 1 늘리고 그 Step 직전 상태의 Snapshot을 Snapshot_Log에 더한다
4. THE Interpreter SHALL 같은 소스 텍스트에서 같은 Step 번호에 같은 Snapshot을 만든다 (결정적 실행)
5. IF 소스에 Supported_Features 밖의 문법이 있으면, THEN THE Interpreter SHALL 오류 줄 번호와 영어 메시지를 담은 오류를 돌려주고 실행을 시작하지 않는다
6. IF 실행 중 0으로 나누기, 이미 해제한 블록의 `free`, 존재하지 않는 변수 읽기가 일어나면, THEN THE Interpreter SHALL 그 줄 번호와 영어 메시지를 담은 오류 상태로 멈춘다
7. IF `while` 반복이 한 번의 실행에서 10,000 Step을 넘으면, THEN THE Interpreter SHALL 실행을 멈추고 한도 초과 오류를 돌려준다
8. WHEN Interpreter가 `main`의 끝에 닿으면, THE Interpreter SHALL 종료 상태로 멈추고 free되지 않은 힙 블록 목록을 돌려준다
9. FOR ALL 소스 텍스트와 Step 번호 n에 대해, THE Interpreter가 처음부터 n Step을 실행해 만든 Snapshot SHALL Snapshot_Log의 n번째 Snapshot과 같다 (결정성 속성)
10. THE Interpreter SHALL 파서와 함께 AST를 소스 텍스트로 되돌리는 출력기를 제공하지 않는다 (범위 밖. Example_Program은 소스 텍스트에서만 파싱한다)

### Requirement 5: Phaser 4 2D 탑뷰 맵

**User Story:** As a 학습자, I want 함수가 방이고 실행 위치가 주민인 맵을 보고 싶다, so that 코드가 움직이는 모습을 눈으로 볼 수 있다.

#### Acceptance Criteria

1. THE Map SHALL Phaser 4로 2D 탑뷰 화면을 그린다
2. THE Map SHALL Example_Program의 함수마다 Room 하나를 그리고, Room에 함수 이름을 붙인다
3. THE Map SHALL Resident를 정확히 하나 그린다
4. WHILE Snapshot이 선택되어 있는 동안, THE Map SHALL Resident를 그 Snapshot의 현재 함수 Room 안에 둔다
5. WHEN 선택된 Snapshot의 현재 함수가 이전 Snapshot과 다르면, THE Map SHALL Resident를 새 Room으로 옮긴다
6. WHILE 선택된 Snapshot의 호출 스택이 비어 있지 않은 동안, THE Map SHALL 현재 함수 Room을 다른 Room과 구별되는 색으로 칠한다
7. THE Map SHALL React 컴포넌트가 넘긴 Snapshot 하나만 입력으로 삼고, Interpreter의 내부 상태를 직접 바꾸지 않는다
8. THE Map SHALL 점선 상자나 도형 같은 단순한 그림으로 충분하다. 스프라이트와 디자인 다듬기는 요구하지 않는다

### Requirement 6: 누수 물건 표시

**User Story:** As a 학습자, I want free되지 않은 malloc을 맵에서 물건으로 보고 싶다, so that 메모리 누수를 눈으로 알 수 있다.

#### Acceptance Criteria

1. WHEN Snapshot의 힙 블록이 할당되고 아직 해제되지 않았으면, THE Map SHALL 그 블록을 할당한 함수의 Room에 물건 하나로 그린다
2. WHEN 선택된 Snapshot에서 힙 블록이 해제되었으면, THE Map SHALL 그 블록의 물건을 그리지 않는다
3. WHEN 선택된 Snapshot이 종료 상태이고 해제되지 않은 힙 블록이 있으면, THE Map SHALL 그 블록의 물건을 Leak_Item으로 다른 색과 라벨로 구별해 그린다
4. WHEN 사용자가 Leak_Item을 가리키면, THE Map SHALL 블록 번호, 크기, 할당한 소스 줄을 보여 준다
5. THE Example_Program 종료 상태 Snapshot SHALL 정확히 하나의 Leak_Item을 만든다

### Requirement 7: 실행 조작

**User Story:** As a 학습자, I want 한 걸음씩 또는 끝까지 실행하고 싶다, so that 코드가 움직이는 과정을 따라갈 수 있다.

#### Acceptance Criteria

1. WHEN 사용자가 한 걸음 버튼을 누르면, THE Spike_App SHALL Interpreter를 1 Step 실행하고 Editor와 Map을 새 Snapshot으로 갱신한다
2. WHEN 사용자가 끝까지 버튼을 누르면, THE Spike_App SHALL 종료 상태나 오류 상태까지 Step을 실행한다
3. WHILE Interpreter가 종료 상태이거나 오류 상태인 동안, THE Spike_App SHALL 한 걸음 버튼과 끝까지 버튼을 비활성으로 보여 준다
4. WHEN 사용자가 처음으로 버튼을 누르면, THE Spike_App SHALL Snapshot_Log를 Step 0의 Snapshot 하나로 줄이고 현재 소스로 실행을 다시 시작한다
5. THE Spike_App SHALL 화면 문구를 영어로 쓴다

### Requirement 8: 스냅샷 되감기

**User Story:** As a 학습자, I want 시간 막대로 과거 지점에 바로 돌아가고 싶다, so that 다시 실행하지 않고 지난 상태를 볼 수 있다.

#### Acceptance Criteria

1. THE Timeline_Bar SHALL 최솟값 0, 최댓값 Snapshot_Log의 마지막 Step 번호로 Step 번호를 고르게 한다
2. WHEN 사용자가 Timeline_Bar로 Step 번호 n을 고르면, THE Spike_App SHALL Snapshot_Log의 n번째 Snapshot을 Interpreter를 실행하지 않고 읽어 Editor와 Map에 보여 준다
3. WHEN Rewind가 일어나면, THE Spike_App SHALL Interpreter의 Step 실행 함수를 호출하지 않는다 (테스트에서 호출 횟수 0으로 확인한다)
4. WHEN Rewind로 과거 Snapshot을 선택한 뒤 사용자가 한 걸음 버튼을 누르면, THE Spike_App SHALL 선택한 Snapshot에서 이어서 1 Step을 실행하고, 그 Snapshot 뒤의 Snapshot_Log를 버린다
5. THE Spike_App SHALL 선택한 Step 번호가 Snapshot_Log 범위 안일 때 Snapshot 읽기부터 Map 갱신 요청까지 걸린 시간을 측정해 Results_Document에 적는다
6. WHEN Snapshot_Log에 Example_Program의 전체 Step 수만큼 Snapshot이 있고 Rewind를 100번 연속 실행하면, THE Spike_App SHALL 각 Rewind의 Snapshot 읽기 시간 중앙값을 Results_Document에 적는다
7. THE Spike_App SHALL Snapshot을 이후 Step이 바꾸지 못하도록 불변 값(깊은 복사 또는 구조 공유)으로 저장한다
8. FOR ALL Step 번호 n과 m에 대해, n으로 Rewind하고 다시 m으로 Rewind했을 때의 Snapshot SHALL m번째 Snapshot과 같다 (왕복 속성)

### Requirement 9: 코드 변경 후 이어서 실행

**User Story:** As a 학습자, I want 실행 중에 코드를 고치고 고친 곳 이전 상태를 유지한 채 이어서 실행하고 싶다, so that 매번 처음부터 다시 돌리지 않아도 된다.

#### Acceptance Criteria

1. WHEN 사용자가 Editor의 소스를 바꾸고 이어서 실행을 요청하면, THE Spike_App SHALL 이전 소스와 새 소스를 줄 단위로 비교해 First_Changed_Line을 구한다
2. WHEN 새 소스가 파싱되면, THE Spike_App SHALL 수정 후 소스에서, 소스 줄이 First_Changed_Line 이상인 문장을 처음 실행하는 Step 번호 s를 이전 Snapshot_Log의 Step 기록에서 구한다
3. WHEN s가 존재하면, THE Spike_App SHALL Snapshot_Log에서 0번부터 s번까지 Snapshot을 유지하고 s번 뒤의 Snapshot을 버린 뒤, s번 Snapshot에서 새 소스로 이어서 실행한다
4. WHEN s가 존재하지 않으면 (First_Changed_Line 이상 줄의 문장이 한 번도 실행되지 않았으면), THE Spike_App SHALL Snapshot_Log 전체를 유지하고 마지막 Snapshot에서 새 소스로 이어서 실행한다
5. WHEN First_Changed_Line 이상 줄의 문장이 Step 0에서 이미 실행 대상이면, THE Spike_App SHALL Snapshot_Log를 Step 0의 Snapshot 하나로 줄이고 처음부터 다시 실행한다
6. IF 새 소스가 파싱에 실패하면, THEN THE Spike_App SHALL Snapshot_Log와 현재 선택을 바꾸지 않고 오류 줄 번호와 영어 메시지를 보여 준다
7. IF 이어서 실행하는 s번 Snapshot의 호출 스택이 새 소스에 없는 함수를 가리키면, THEN THE Spike_App SHALL Snapshot_Log를 Step 0의 Snapshot 하나로 줄이고 처음부터 다시 실행한다
8. THE Spike_App SHALL 이어서 실행 후 유지한 Snapshot(0번부터 s번까지)이 이전 Snapshot_Log의 같은 번호 Snapshot과 같음을 보장한다
9. WHEN 이어서 실행이 끝나면, THE Spike_App SHALL 유지한 Snapshot 수, 버린 Snapshot 수, 다시 시작한 경우 그 이유를 화면에 영어 한 줄로 보여 준다
10. THE Spike_App SHALL 수정 줄 이전의 줄 번호가 바뀌지 않으므로 유지한 Snapshot의 줄 번호가 새 소스와 같은 줄을 가리킨다고 가정한다 (줄 번호 이동은 보정하지 않는다)
11. FOR ALL 소스 텍스트 T와 First_Changed_Line이 L인 변경 T'에 대해, T'로 처음부터 s Step을 실행한 상태 SHALL T의 s번 Snapshot에서 이어서 s Step을 실행한 상태와 같다 (Resume 일치 속성. 단 s는 요구사항 9.2의 Step이다)

### Requirement 10: 코드 품질과 협업 규칙

**User Story:** As a 팀원, I want Spike 코드도 팀 규칙을 따르게 하고 싶다, so that 결과를 비교할 때 코드 품질 차이가 판단을 흐리지 않는다.

#### Acceptance Criteria

1. THE Spike SHALL 모든 새 코드를 TypeScript로 쓰고 `any`를 쓰지 않는다 (S1, S2)
2. THE Spike SHALL 변수·함수는 camelCase, 타입·인터페이스·클래스·React 컴포넌트는 PascalCase, 모듈 상수는 UPPER_SNAKE_CASE로 이름을 짓는다 (S3)
3. THE Spike SHALL 파일 이름을 kebab-case로 짓는다 (S4)
4. THE Spike SHALL `==`와 `!=` 대신 `===`와 `!==`를 쓴다 (S6)
5. THE Spike SHALL `console.log` 호출을 커밋하지 않는다 (S8)
6. THE Spike SHALL 코드 이름, 주석, 화면 문구를 영어로 쓴다 (S9)
7. THE Spike SHALL 들여쓰기 2칸, 작은따옴표, 세미콜론, 끝 쉼표, 한 줄 100자, LF를 쓴다 (S10)
8. THE Spike SHALL 작업을 main에서 분기한 `feat/codemirror-spike` 브랜치에서 하고 main에 직접 커밋하지 않는다 (G1, G2)
9. THE Spike SHALL 커밋 메시지를 `종류(범위): 요약` 형식으로, 요약은 명령형 50자 이하로 쓴다 (G3)
10. THE Spike SHALL force push를 하지 않는다 (G7)
11. THE Spike SHALL `feat/codemirror-spike` 브랜치를 main에 병합하지 않는다. 규칙 G4(PR 크기)는 적용하지 않는다
12. THE Spike SHALL 각 커밋 메시지 본문에 그 커밋이 끝낸 이 spec의 작업 번호와 확인 방법을 적는다
13. WHEN 작업을 끝내면, THE Spike SHALL 같은 커밋에서 `.kiro/specs/codemirror-spike/tasks.md`의 해당 작업 상태를 바꾼다 (K2)
14. THE Spike SHALL 사람이 코드를 읽고 이해한 뒤 결과를 비교에 쓰고, Kiro가 혼자 main에 병합하지 않는다 (K3)

### Requirement 11: Interpreter 테스트

**User Story:** As a 개발자, I want Interpreter의 동작을 테스트로 확인하고 싶다, so that 되감기와 이어서 실행의 바탕이 되는 상태가 믿을 만하다.

#### Acceptance Criteria

1. THE Spike SHALL Interpreter의 파서, 실행, Snapshot 생성, Resume 계산 로직에 대한 단위 테스트를 가진다 (Q1)
2. THE Spike SHALL 각 테스트에 구체적인 값을 확인하는 단언을 둔다. 단언이 없거나 반환값이 정의되어 있는지만 보는 테스트는 쓰지 않는다 (Q4)
3. THE Spike SHALL 요구사항 4.9, 8.8, 9.11의 속성을 속성 기반 테스트나, 소스 여러 개를 도는 반복 테스트로 확인한다
4. THE Spike SHALL 테스트 하나로 Example_Program의 종료 상태에서 힙 블록 하나가 해제되지 않았음을 확인한다
5. THE Spike SHALL 테스트 하나로 Rewind가 Interpreter의 Step 실행 함수를 호출하지 않음을 확인한다
6. THE Spike SHALL 테스트 하나로 요구사항 9.3, 9.4, 9.5, 9.6, 9.7의 각 경우를 확인한다
7. WHEN 사람이 테스트 명령(`pnpm test`)을 한 번 실행하면, THE Spike SHALL 모든 테스트를 감시 모드 없이 한 번 실행하고 끝난다

### Requirement 12: 비교 기준 1 — 되감기가 다시 실행 없이 바로 되는가

**User Story:** As a 비교 검토자, I want 되감기가 재실행 없이 즉시 되는지를 숫자로 알고 싶다, so that Existing_Direction의 리플레이와 비교할 수 있다.

#### Acceptance Criteria

1. THE Results_Document SHALL Rewind가 Interpreter를 실행하지 않았다는 근거(요구사항 8.3, 11.5의 테스트 이름과 결과)를 적는다
2. THE Results_Document SHALL Example_Program의 전체 Step 수와 Snapshot 하나의 메모리 크기 추정치를 적는다
3. THE Results_Document SHALL 요구사항 8.5, 8.6에서 측정한 시간(밀리초)을 적는다
4. THE Results_Document SHALL Existing_Direction에서 같은 지점으로 이동하는 방법(리플레이 기록 읽기, 최대 20,000개 이벤트)을 한 문단으로 비교한다
5. THE Results_Document SHALL 기준 1의 결론을 "충족" 또는 "미충족" 한 단어로 먼저 적고 이유를 뒤에 적는다

### Requirement 13: 비교 기준 2 — 코드 변경 후 이어서 실행되는가

**User Story:** As a 비교 검토자, I want 코드를 고친 뒤 이어서 실행되는지를 사례로 알고 싶다, so that Existing_Direction의 "소스가 바뀌면 기록 무효, 다시 빌드"와 비교할 수 있다.

#### Acceptance Criteria

1. THE Results_Document SHALL 다음 사례 각각에 대해 Spike_App이 보인 결과(유지한 Snapshot 수, 버린 Snapshot 수, 다시 시작 여부)를 적는다: 현재 지점 뒤의 줄 수정, 이미 실행한 줄 수정, 한 번도 실행되지 않은 함수 수정, 파싱 실패하는 수정, 호출 스택의 함수 삭제
2. THE Results_Document SHALL 요구사항 9.10(줄 번호 이동을 보정하지 않음)에서 생기는 한계를 한 문단으로 적는다
3. THE Results_Document SHALL Existing_Direction에서는 소스가 바뀌면 기록이 무효가 되고 다시 빌드한다는 점(README.ko.md `핵심 원칙` 3)과 비교한다
4. THE Results_Document SHALL 기준 2의 결론을 "충족" 또는 "미충족" 한 단어로 먼저 적고 이유를 뒤에 적는다

### Requirement 14: 비교 기준 3 — 브라우저에서 바로 열리는가

**User Story:** As a 비교 검토자, I want 브라우저에서 바로 열리는지를 확인하고 싶다, so that 배포와 시작 비용을 비교할 수 있다.

#### Acceptance Criteria

1. THE Results_Document SHALL 요구사항 2.5에서 잰 시간과 명령 목록을 적는다
2. THE Results_Document SHALL Spike_App이 실행에 필요로 한 로컬 도구 목록(예: Node, 패키지 관리자)을 적는다. 목록에 clang, LLDB, Electron은 없어야 한다
3. THE Results_Document SHALL Existing_Direction의 시작 조건(README.ko.md `실행 조건`: macOS arm64, Xcode Command Line Tools)과 비교한다
4. THE Results_Document SHALL 기준 3의 결론을 "충족" 또는 "미충족" 한 단어로 먼저 적고 이유를 뒤에 적는다

### Requirement 15: 비교 기준 4 — 해석기 C 기능 목록과 작업량

**User Story:** As a 비교 검토자, I want 해석기에 들어간 C 기능과 들어간 시간을 알고 싶다, so that 해석기 방향의 작업량과 한계를 가늠할 수 있다.

#### Acceptance Criteria

1. THE Results_Document SHALL Supported_Features를 항목별 표로 적는다. 표의 각 줄은 기능 이름, 지원 여부, 해당 단위 테스트 이름을 가진다
2. THE Results_Document SHALL Example_Program에 필요하지만 만들지 못한 C 기능이 있으면 그 목록과 이유를 적는다
3. THE Results_Document SHALL Hour_Log를 작업별 표(파서, 실행기, Snapshot, Resume, Map, Editor 연결, 테스트, 뼈대·설치)로 적고 합계를 적는다
4. THE Results_Document SHALL Interpreter 소스의 줄 수와 테스트의 줄 수를 적는다
5. THE Results_Document SHALL Existing_Direction이 이미 지원하는 것(clang 컴파일, 포인터, 구조체, 라이브러리 함수 호출, `fork`, pthread)과 Supported_Features를 나란히 비교한다
6. THE Results_Document SHALL 기준 4의 결론으로 Supported_Features의 범위가 BooBug 목표(README.ko.md `무엇을 배우나`의 좀비 프로세스, 메모리 누수, 교착 상태)에 비해 어느 정도 되는지 한 문단으로 적는다

### Requirement 16: 비교 기준 5 — 2026-12-04 전체 완성 추정

**User Story:** As a 팀장, I want 이 속도로 2026-12-04까지 전체 완성이 가능한지에 대한 추정을 알고 싶다, so that 방향을 정하는 근거로 쓸 수 있다.

#### Acceptance Criteria

1. THE Results_Document SHALL 2026-12-04까지 전체 완성이 가능한지를 "가능", "어려움", "불가능" 중 하나로 먼저 적는다
2. THE Results_Document SHALL 추정에 쓴 가정을 목록으로 적는다 (예: 하루 작업 시간, 인원, Spike의 실제 소요 시간, Hour_Log의 합계)
3. THE Results_Document SHALL "전체 완성"에 포함한 범위를 목록으로 적는다 (Spike 범위 밖의 fork, 스레드, 교착 상태, 게임→에디터 패치, 디자인, 배포 중 무엇을 포함하는지 각각 적는다)
4. THE Results_Document SHALL 범위 항목마다 Hour_Log에서 비례해 구한 예상 시간을 적고 합계를 적는다
5. THE Results_Document SHALL 추정에서 가장 불확실한 항목 세 개 이상과 그 이유를 적는다
6. THE Results_Document SHALL 2026-12-04까지 남은 일수와 예상 합계 시간으로 계산한 필요한 하루 작업 시간을 적는다
7. THE Results_Document SHALL Existing_Direction이 같은 범위를 끝내는 데 드는 시간도 같은 가정으로 추정해 나란히 적는다

### Requirement 17: 결과 문서

**User Story:** As a 팀원, I want 비교 결과가 한 문서에 정리되길 원한다, so that 방향 결정을 사람이 내릴 때 한 곳만 읽으면 된다.

#### Acceptance Criteria

1. THE Spike SHALL 비교 결과를 `.kiro/specs/codemirror-spike/results.md`에 적는다
2. THE Results_Document SHALL 요구사항 12–16의 기준 5개를 순서대로 각각 한 절로 가진다
3. THE Results_Document SHALL 맨 앞에 기준 5개의 한 줄 결론 표를 가진다
4. THE Results_Document SHALL `decisions.md`의 어떤 결정이 영향을 받을 수 있는지를 목록으로 적고, 결정 변경 여부는 "사람이 정함"이라고 적는다
5. THE Results_Document SHALL 결정된 항목(pnpm과 `pnpm-lock.yaml` 예외, 승인된 라이브러리 네 가지와 추가로 확인받은 라이브러리, 폴더 `spike/codemirror/`, main 병합 없음과 G4 미적용)이 어떻게 처리되었는지 적는다
6. THE Spike SHALL `decisions.md`, README.ko.md, 다른 spec(`live-sync` 포함)을 수정하지 않는다
7. IF 2일 안에 요구사항 3–9 중 일부를 끝내지 못했으면, THEN THE Results_Document SHALL 끝내지 못한 요구사항 번호, 이유, 이미 쓴 시간을 적고 해당 비교 기준은 "미충족" 또는 "측정 못 함"으로 적는다

### Requirement 18: 시간 제한

**User Story:** As a 팀장, I want 실험이 2일 안에 끝나기를 원한다, so that 비교 결과를 빨리 얻을 수 있다.

#### Acceptance Criteria

1. THE Spike SHALL 2026-11-24에 시작해 2026-11-25 안에 Results_Document를 완성한다
2. THE tasks.md SHALL 각 작업을 반나절 이하로 끝낼 수 있는 크기로 나눈다 (다음 단계에서 작성한다)
3. WHILE 작업 하나가 계획한 시간의 2배를 넘긴 동안, THE Spike SHALL 그 작업을 줄이거나 범위 밖으로 돌리고 이유를 Results_Document에 적는다
4. THE Spike SHALL 작업이 끝날 때마다 걸린 시간을 Hour_Log에 더한다
