# Design: manor-function-create

| 부분 | 파일 | 하는 일 |
|---|---|---|
| 순수 모듈 | `src/state/function-create.ts` | `FunctionSpec`, `FunctionFile` 타입(A4), `functionSpecError`, `functionLines`, `insertFunction`, `prototypeHelps`. DOM 없음(A1) |
| 창 | `src/game/manor-function-composer.tsx` | 입력, 미리보기, 오류. `onCreate`가 오류 문구나 null을 돌려준다 |
| 저택 | `src/game/manor-play.tsx`, `manor-world.ts`, `manor-keys.ts` | 핫바 8 버튼과 `Digit8`(`composeFunction` 액션). 만든 이름을 `pendingRoom`에 두고 `rooms`에 나타나면 `goTo` |
| 앱 | `src/app.tsx` | `functionFiles`(쓸 수 있는 프로젝트 C 파일과 함수), `onManorCreateFunction`: 검사, 파일 열기, `editOpenFile`, 저택 편집 기록(되돌리기), 에디터 줄 이동, 콘솔 알림 |
| 호출 검색 | `src/game/call-search.ts`, `manor-call-search.tsx` | `RoomSource`에서 반환 타입·매개변수를 읽는 `callTarget`, 순위 `searchCallTargets`. 콤보박스(listbox)는 폼 안 한 줄로 그린다(아래 도구 줄이 스크롤이라 떠 있는 목록은 잘림) |
| include | `src/state/include-add.ts`, `src/game/manor-include-composer.tsx`, `server/bridge/headers.ts`, `src/platform/bridge.ts` | `addInclude`, `removeInclude`, `includeError`, `suggestedHeaders`, `relativeInclude`, `rankHeaders`, `IncludeTarget`(A4). 브리지 `GET /bridge/headers?q=`가 `clang -E -v`의 include 경로를 한 번 읽어(깊이 3, 최대 30,000개) 순위대로 40개를 돌려준다. 앱의 `editIncludes`가 쓰기·되돌리기 기록을 한다. 핫바 9, `Digit9`(`composeInclude` 액션) |

## 위치 규칙

- 함수 앞: 그 함수 바로 위 주석 묶음 위에 넣고 빈 줄 하나를 둔다.
- 함수 뒤: 닫는 중괄호 다음에 빈 줄 하나를 두고 넣는다(문자열·`//` 안 중괄호는 세지 않는다).
- 파일 끝: 끝의 빈 줄을 건너 마지막 내용 뒤에 빈 줄 하나를 두고 넣는다.
- 선언: 첫 함수 위 주석 묶음 위에 `header;`와 빈 줄. 새 함수가 첫 함수가 되면 넣지 않는다.

## 계약

`src/state/function-create.ts`는 새 파일이다. 기존 계약 필드는 바꾸지 않는다. 새 공유 타입을 더하므로 PR 제목에 `[계약]`을 붙인다(C1).
