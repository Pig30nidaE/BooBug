# Design: 방 상태 추론

> 이 spec은 `.kiro/specs/execution-state/`로 대체되었다(그 spec의 D4). 이 문서를 근거로 새 코드를 짜지 않는다. `src/room-state.cjs`는 추론 엔진으로 그대로 쓴다.

## 결정

- 방 상태는 LLDB를 쓰지 않고 LLM API로 추론한다. 다시 빌드·디버그 없이 코드를 바꿀 수 있게 하기 위해서다.
- 기존 clang 빌드와 LLDB 디버그(F5) 코드는 이 작업에서 지우지 않는다.
- 값은 실제 실행 결과가 아니라 추론이다. 화면에 출처를 표시한다.
- `decisions.md`에 이 결정을 더해야 한다 (동료 확인 후).

## 흐름

```
캐릭터가 방에 들어감 (지금은 방 클릭으로 대신)
  → webview: { type: 'roomEnter', room, revision }
  → 확장 호스트: engine.stateFor(project, room)
       1. 프로젝트 파일을 tree-sitter로 나눔 (로컬, 빠름)
       2. 대상 함수와 그 함수가 부르는 함수들만, 불리는 쪽부터 확인
       3. 캐시 키가 맞으면 그대로, 아니면 LLM 호출
  → webview: { type: 'roomState', state }
```

부르는 쪽 함수는 추론하지 않는다. 들어간 방에 필요한 것만 추론한다.

## 코어 (`src/room-state.cjs`, vscode·electron 없음)

- `createRoomStateEngine({ model, modelId })`
  - `model.complete({ blocks })`는 응답 문자열을 돌려주는 제공자 어댑터다. 테스트는 가짜 모델을 쓴다.
  - `stateFor(project, roomId)`: `project`는 `[{ file, text }]`, `roomId`는 `파일::함수`.
- 함수 정보
  - `bodyHash`: 주석을 뺀 토큰을 이어 붙여 해시한다. 공백과 줄 번호에 영향받지 않는다.
  - `headHash`: 본문을 뺀 머리(반환형, 이름, 매개변수)의 해시.
  - 문장: 본문의 문장 노드. ID는 위치 경로(`2.1`), 해시는 그 문장의 토큰 해시.
  - 의존성: 부르는 함수 이름, 쓰는 타입 이름(정의를 따라 끝까지), 쓰는 전역·매크로 이름.
- 이름 찾기: 부르는 함수는 같은 파일을 먼저, 없으면 `static`이 아닌 함수에서 찾는다 (`workbench/model.cjs`와 같다).
- 순서: 호출 그래프의 강하게 연결된 묶음(Tarjan)을 불리는 쪽부터 처리한다. 같은 묶음 안의 함수는 서로의 본문 해시에 의존한다.
- 캐시 키: `hash(PROMPT_VERSION, modelId, headHash, bodyHash, deps)`.
  - `deps`는 불리는 함수 요약(다른 묶음)과 본문 해시(같은 묶음), 타입 정의, 전역·매크로 선언을 담는다.
- 앞부분 재사용: 같은 함수의 이전 결과가 있고 `headHash`와 `deps`가 같으면, 최상위 문장 해시를 앞에서부터 비교한다. 처음 다른 곳 앞의 문장(그 안의 중첩 문장 포함)은 상태를 재사용한다.

## 응답 모양

```json
{
  "summary": { "returns": "...", "params": ["..."], "effects": ["..."], "mayReturnNull": false },
  "states": {
    "0": { "vars": { "i": "0" }, "heap": [{ "name": "buf", "status": "allocated", "bytes": "n" }], "note": "..." }
  }
}
```

- 상태는 그 문장을 실행한 직후의 상태다.
- `heap[].status`: `allocated`, `freed`, `leaked`, `unknown`.
- 코드 블록(```)으로 감싸 와도 받는다.

## 한계

- `goto`로 앞쪽 문장으로 되돌아가는 코드는 앞부분 재사용이 틀릴 수 있다.
- LLM은 같은 입력에도 요약 문구를 바꿀 수 있다. 이전 요약을 함께 줘서 줄이지만, 문구가 바뀌면 부르는 쪽도 다시 추론된다.
- 캐시는 지금 메모리에만 있다. 앱을 다시 켜면 비어 있다.
- 헤더의 함수 선언, 다른 파일의 `static` 함수 구분은 이름으로만 한다.
