# Tasks: 2.2 게임 내 수정 → 코드 에디터 + 실행 프로그램 반영

> **전제가 바뀌어 다시 쓸 예정이다. 이 문서를 근거로 코드를 짜지 않는다.**
> 프로젝트 방향이 VSCodium + `workbench/` 확장, clang + LLDB, Monaco로 바뀌었다. 기준은 README다.

기준 설계: `design.md` (Live Sync). 괄호 안 숫자는 설계 문서의 장 번호다.

## 0. 범위

**2.2가 만드는 것**

- 게임 행동을 받아 코드(패치)나 실행 상태(런타임 행동)에 반영하는 길 전체
- 그 길이 서려면 필요한 바닥: 스토어, 파서, 모델, 안정 ID, 엔진 연결부
- 에디터 쪽 표시: 미리보기, 임시 처치, 실행 줄, 오류

**2.2가 만들지 않는 것 (설계 10장)**

- 시뮬레이션 엔진 내부, 2D 탑뷰 렌더링(Phaser), LLM 안내자, 실제 프로그램 실행
- 2.1(게임 움직임, 디버깅)과는 `SimEngine` / `SimSnapshot` 계약(4장)으로만 만난다

**두 종류의 게임 행동 (1장 원칙 2)**

| 행동 | 종류 | 소스 텍스트 | 실행 상태 |
|---|---|---|---|
| 주문서 붙이기 | 패치 | 미리보기 → 확정 시 바뀜 | 미리보기부터 바로 반영 |
| free / kill / reap / close | 런타임 행동 | 안 바뀜 | 지금 틱에만 반영, 기록됨 |

## 1. 시작 전에 정할 것

- [ ] **D1. 에디터 공유**: Task 1의 텍스트 편집기와 같은 CodeMirror `EditorView`를 쓰는가. 따로면 편집 트랜잭션과 undo 기록이 둘로 갈린다.
- [x] **D2. "컴파일"의 뜻**: 실제 컴파일은 하지 않는다. tree-sitter 파싱 + C 해석기 시뮬레이션만 쓴다.
- [ ] **D3. 엔진 계약 합의**: 2.1 담당과 4장의 `SimEngine`, `SimSnapshot`을 그대로 쓸지 확정.
- [ ] **D4. 게임 쪽 API 이름**: 아래 3장의 표를 2.1 / 렌더러 담당과 확정. `commitPatch`, `rejectPatch`, `reattachPatch`, `restartStage`는 설계에 이름이 없어서 이 문서가 제안한 것이다.
- [ ] **D5. 시드와 틱**: 시드를 누가 정하고, 틱을 누가 진행시키는지(`step` 호출 주체).

## 2. 작업 목록

### 바닥 (2.2가 서기 위한 것)

- [ ] **T1. 프로젝트 뼈대와 타입**
  - React + TypeScript + Vite 웹 앱, Phaser 4, CodeMirror 6, Vitest + fast-check, Biome 설정 (7장)
  - 폴더 구조와 import 규칙은 README `## 협업 규칙`(A1–A4)을 따른다
  - 3장의 타입을 `src/shared/types.ts`에 그대로 옮김: `ProgramModel`, `StmtNode`, `Patch`, `RuntimeAction`, `Selection`, `SimSnapshot`, `SimEngine`
  - 끝: 타입 검사와 빈 테스트가 통과한다

- [ ] **T2. SyncStore (Zustand)**
  - 상태: `source`, `model`, `patches`, `runtimeActions`, `snapshot`, `selection`, `diagnostics`, `engineError`
  - 액션은 3장 API 표와 1:1
  - 끝: 스토어만으로 상태 전이를 단위 테스트할 수 있다

- [ ] **T3. EditorPane (CodeMirror 6)**
  - `@codemirror/view` + `@codemirror/lang-cpp`, `EditorView.updateListener`로 받은 변경을 150ms 디바운스 → `setSource`
  - 끝: 입력을 멈추면 150ms 뒤 스토어의 `source`가 바뀐다

- [ ] **T4. Worker: Parser + ModelExtractor** (2장, 6.1)
  - `web-tree-sitter` + `tree-sitter-c` WASM, Comlink로 연결
  - 함수, 호출, 관심 문장(`fork`, `wait`, `malloc`, `free`, `lock` 등 `StmtKind`) 추출
  - `assignsTo`, `callee`, `args`, `children` 채움. 모르는 문장은 `kind: "other"`
  - 문법 오류 → `diagnostics`, `valid: false`, 이전 모델 유지 (9장)
  - 요청 번호로 오래된 결과 버림
  - 끝: 예제 C 파일 고정 테스트 통과, 분석 50ms 이내 (8장)

- [ ] **T5. StableIdResolver** (5장)
  - 순수 함수 `resolveIds(prevModel, nextModel)`
  - 규칙 순서: 같은 텍스트 + 가까운 순서 → 같은 kind + 앞뒤 문장 같음 → 새 ID
  - 끝: 속성 기반 테스트 통과 (무관한 줄을 넣고 빼도 기존 문장 ID가 유지됨)

- [ ] **T6. StubSimEngine + SimAdapter** (4장)
  - 계약만 만족하는 가짜 엔진: 문장을 틱마다 한 칸씩 진행, `malloc` / `fork` 정도만 흉내
  - SimAdapter: 모델 버전이 바뀌면 `load` → `replayTo(현재틱, 기록)`
  - 엔진 오류 시 마지막 스냅샷 유지 + `engineError` 기록
  - 끝: 에디터 수정 → 스냅샷 갱신이 6.1 흐름대로 돈다. 진짜 엔진으로 바꿀 때 SimAdapter만 고친다

### 몸통 (2.2 본체)

- [ ] **T7. PatchManager: 만들기와 미리보기** (6.2의 1~4)
  - `createPatch({ fnId, stmtId, position, text, origin })` → 지문 계산 → `status: "preview"`
  - 지문 = 문장 텍스트 해시 + 앞뒤 문장
  - Worker가 소스는 건드리지 않고 모델 단계에서 패치 문장을 끼움 (`fromPatchId`)
  - 끝: 패치를 만들면 소스와 줄 번호는 그대로인데 스냅샷은 바뀐다

- [ ] **T8. PatchManager: 확정과 거절** (6.2의 5~6)
  - 확정: anchor → 현재 줄·열 → `view.dispatch({ changes, userEvent: "input.live-sync" })` → `committed`
  - 들여쓰기는 anchor 문장에 맞춤
  - 거절: `rejected` + 미리보기 제거 + 재분석
  - 끝: 확정한 패치가 Ctrl+Z 한 번으로 되돌려진다. 확정 전후 스냅샷이 같다

- [ ] **T9. 패치 위치 재계산** (6.3)
  - 모델이 바뀔 때마다 모든 `preview` 패치 점검: `stmtId` → 지문 → `orphaned`
  - `orphaned`는 모델에서 빼고 토스트 + "다시 붙이기" 버튼 (9장)
  - 끝: 속성 기반 테스트 통과 (anchor와 무관한 편집에서는 패치가 같은 문장에 붙어 있음)

- [ ] **T10. RuntimeActionLog** (6.4)
  - `applyRuntimeAction(action)` → 틱과 함께 기록 → `SimAdapter.apply`
  - 재시뮬레이션 때 기록을 `replayTo`에 넘김
  - 스테이지 재시작 시 기록 비움
  - 끝: `free` 후 코드를 고쳐도 그 `free`가 같은 틱에 다시 적용된다

- [ ] **T11. DecorationController** (6.2, 6.4, 6.5)
  - 패치 미리보기: 블록 위젯 데코레이션(`Decoration.widget({ block: true })`)으로 흐린 코드
  - 임시 처치 표시: 런타임 행동이 닿은 줄 (예: 그 메모리를 만든 `malloc`)
  - 실행 줄: 플레이어 `stmtId` 파란 강조, 정지 중이면 모든 주민을 여백 아이콘으로
  - 오류: 빨간 밑줄
  - 끝: 게임 행동 → 에디터 표시 100ms 이내 (8장)

- [ ] **T12. 선택 동기화** (6.5)
  - 에디터 커서 → 함수 찾기 → `select({source:"editor"})`
  - 게임 선택 → `EditorView.scrollIntoView(pos, { y: "center" })` + 강조
  - 자기가 보낸 `source`는 무시해 무한 반복 차단
  - 끝: 방을 누르면 줄이 보이고, 줄을 누르면 방이 강조된다

### 마무리

- [ ] **T13. 오류 길 점검** (9장 표 전체)
  - 문법 오류, 패치 위치 잃음, 엔진 오류, Worker 지연 각각 테스트 1개 이상

- [ ] **T14. 통합 시나리오**
  - 좀비 프로세스 예제: `fork` 뒤에 `waitpid` 패치 미리보기 → 좀비 사라짐 → 확정 → 소스에 들어감
  - 메모리 누수 예제: 런타임 `free` → 지금만 해결, 재시작하면 다시 샘 → `free(p);` 패치로 진짜 해결
  - 끝: 두 시나리오가 StubSimEngine으로 끝까지 돈다

- [ ] **T15. 진짜 엔진 연결**
  - 2.1의 엔진을 SimAdapter 뒤에 꽂음, 성능 목표(8장) 측정
  - 느리면 체크포인트 방식 협의

## 3. 게임이 부르는 API (제안)

| 함수 | 하는 일 | 관련 작업 |
|---|---|---|
| `createPatch(input)` | 미리보기 패치 생성, 패치 ID 반환 | T7 |
| `commitPatch(id)` | 소스에 실제로 넣음 | T8 |
| `rejectPatch(id)` | 미리보기 버림 | T8 |
| `reattachPatch(id, anchor)` | `orphaned` 패치를 새 위치에 붙임 | T9 |
| `applyRuntimeAction(action)` | 지금 틱에 상태만 바꿈 | T10 |
| `restartStage()` | 틱 0, 런타임 기록 비움 | T10 |
| `select(selection)` | 방 / 주민 선택 전달 | T12 |
| `useSnapshot()` | 스냅샷 구독 | T6 |

## 4. 순서와 의존

```mermaid
flowchart LR
  T1 --> T2 --> T3
  T2 --> T4 --> T5 --> T6
  T6 --> T7 --> T8 --> T9
  T6 --> T10
  T7 --> T11
  T10 --> T11
  T6 --> T12
  T9 --> T13
  T11 --> T14
  T13 --> T14 --> T15
```

- T7~T9(패치)와 T10(런타임 행동)은 T6 이후 나란히 할 수 있다.
- T15만 2.1의 엔진을 기다린다. 나머지는 StubSimEngine으로 혼자 끝낸다.

## 5. 끝났다고 보는 기준

- 게임에서 주문서를 붙이면 에디터에 흐린 코드가 뜨고 게임 결과가 바로 바뀐다
- 확정하면 소스에 들어가고 undo로 되돌려진다
- 런타임 행동은 소스를 바꾸지 않고, 코드를 고쳐도 같은 틱에 다시 적용된다
- 무관한 편집으로 방, 주민, 패치가 깜빡이거나 떨어지지 않는다
- 8장의 성능 목표 네 가지를 교육용 예제에서 만족한다
