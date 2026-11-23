# Design: 맵 편집 → 코드 반영

## 흐름

```
webview (임시 버튼, 나중엔 맵 행동)
  → postMessage { type: 'mapEdit', revision, edit }
확장 호스트 (workbench/extension.cjs)
  → revision 확인, 방 → (파일, 함수 이름)
  → planMapEdit(문서 텍스트, 파일, 편집)   ← src/map-edit.cjs (순수)
  → 확인 모달 (지우기)
  → 문서 version 재확인 → WorkspaceEdit
  → onDidChangeTextDocument → Monaco 스냅샷, 맵 refresh (이미 있음)
```

## 계약 (`contracts/map-edit.d.ts`)

- `edit.room`, `edit.after`는 방 ID(`파일::함수`, `symbolKey`)다. 맵이 이미 쓰는 ID다.
- `addRoom.name`이 없으면 호스트가 `showInputBox`로 묻는다. webview에서는 `prompt()`를 쓸 수 없다.

## 코어 (`src/map-edit.cjs`)

`planMapEdit(text, file, edit)`는 소스를 다시 분석(`analyze`)해 위치를 찾는다. 맵이 가진 오래된 위치를 믿지 않는다.

- 돌려주는 값: `{ ok: true, start, end, text, callers }`. `start`, `end`는 문서 문자열의 offset(UTF-16)이다.
  - A는 `doc.positionAt`으로, B는 문자열 자르기로 그대로 쓴다.
- 실패하면 `{ ok: false, reason }`.
- tree-sitter 열은 바이트 단위이므로, 줄 안의 위치는 바이트 → 문자 index로 바꿔서 쓴다.
- 지우기는 줄 단위다. 정의 앞·뒤에 공백이 아닌 글자가 같은 줄에 있으면 거절한다.
- 정의 위의 주석은 그대로 둔다.

## 결정과 미룬 것

- 미리보기 → 확정 대신, 지우기 전 확인 모달로 대신한다. 미리보기 표시는 다음 단계에서 한다.
- undo: VS Code 기본 에디터에서는 ⌘Z로 되돌릴 수 있다. webview Monaco에서도 되는지는 아직 확인하지 않았다.
- 다른 파일의 호출과 헤더의 선언은 찾지 않는다.
