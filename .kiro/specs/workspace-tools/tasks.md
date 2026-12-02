# Implementation Plan: workspace-tools

> 파일·폴더는 에디터와 함께 진행한다 (2026-11-24 결정)

## Overview

게임 화면을 뺀 작업 도구를 만든다. 순서는 폴더 분리(1), 에디터 기본 편집과 에디터 단축키(2), 파일·폴더(3), 에디터 문제 표시(4), 에디터 실행 표시(5), 실행 중 편집과 연결(6), 레이아웃 수정(7), 툴바(8), 콘솔(9), 수첩(10), 타임라인(11), 도움말(12), 게임 연결 지점(13), 체크포인트(14), 있으면 좋은 기능(15)이다. 언어는 TypeScript strict다. 해석기(`src/interp/`)는 바꾸지 않는다.

## 시작 전 메모

- **구현은 사람이 설계와 작업 목록을 확인한 뒤에 작업 1부터 시작한다.** 그 전에는 코드를 바꾸지 않는다.
- **에디터 단축키는 정해졌다(요구사항 4 기준 28–33).** 목록 A는 CodeMirror `basicSetup`이 이미 제공하는 키이고 작업 2에서 확인한다. 목록 B(`Mod+S`는 작업 2, `Mod+Alt+N/W/O`는 작업 3, `Mod+Alt+B`는 작업 5)는 `src/panels/editor/editor-keymap.ts`의 `Prec.high` keymap으로 만든다. 전역 리스너가 아니고 에디터에 포커스가 있을 때만 동작한다.
- **작업 8(툴바 명령과 디버거 키)은 O6 확인을 기다린다.** 디버거 키와 모드 전환 키는 아직 안 정했다(요구사항의 "O6 선택지"). 정하기 전에는 작업 8의 단축키 하위 작업(8.4, 8.5)을 시작하지 않는다. 고른 키는 목록 A·B와 겹치면 안 되고 `Mod+Enter`, `Mod+Shift+\`는 쓰지 않는다. 8.1–8.3(명령과 버튼)은 키 없이 진행할 수 있다.
- (2026-11-29) 커밋 48b4440이 O6를 F 키(F5, F10, F11, Shift+F11, F2)와 콘솔 명령 둘 다로 구현했다. 요구사항의 O6 행에 반영했다.
- 새 라이브러리는 아래 네 가지를 승인받기 전까지 쓰지 않는다. **폴백이 기본 계획이다.**

  | 승인이 필요한 항목 | 기본 폴백 (승인 전 계획) |
  |---|---|
  | `@codemirror/lint`를 `package.json` 직접 의존성으로 추가 | 손으로 만든 진단 `StateField` (`diagnostics-field.ts`) |
  | IndexedDB 래퍼 (`idb` 등) | 원시 `indexedDB`를 감싼 `state/files/persistence.ts` |
  | 상태 관리 라이브러리 (zustand 등) | 직접 만든 pub/sub 스토어 + React 19 `useSyncExternalStore` |
  | `playwright-core` 등 브라우저 자동화 | 수동 확인 체크리스트. 각 PR 설명(G5)에 확인 절차를 적는다 |

- `@codemirror/commands`, `@codemirror/search`, `@codemirror/autocomplete`는 `package.json`의 직접 의존성이 아니다. 작업 2는 `codemirror`의 `basicSetup`이 이미 켜 주는 기능을 확인하고 설정만 한다. 이 세 패키지는 import하지 않는다. 자동완성은 범위 밖(요구사항 13.3)이므로 새로 켜지 않는다.
- 모든 작업에서 기존 55개 테스트가 그대로 통과해야 한다(요구사항 11.4). 모든 작업의 마지막 확인은 `pnpm test`, `pnpm typecheck`(`pnpm exec tsc --noEmit`), `pnpm build`다. 아래 각 작업의 "확인:" 줄은 이 셋에 더해 그 작업에서만 필요한 확인을 적는다.
- 최상위 작업 하나는 브랜치 하나, PR 하나다(G2, G4). 브랜치 이름은 `feat/workspace-tools-<설명>` 형식이다. `src/state/`나 `src/interp/types.ts`를 바꾸는 PR은 제목 앞에 `[계약]`을 붙이고 설명에 영향받는 곳을 적는다(C1, C3). 작업 1은 이동이 대부분이라 G4 줄 수 제한을 넘을 수 있으므로 이동만 담은 커밋으로 나눠 설명한다.
- 각 최상위 작업의 마지막 하위 작업은 커밋이다. 그 안에서 이 파일의 해당 체크박스를 `[x]`로 바꾸고(K2) Conventional Commits 형식(G3)으로 커밋한다.
- `*` 표시가 붙은 하위 작업은 선택이다. 속성 테스트는 설계의 Correctness Properties 번호를 따른다.

## Tasks

- [x] 1. `src/`를 `interp`, `state`, `panels`, `game`으로 나누고 공통 상태 뼈대를 만든다
  - [x] 1.1 `src/interp/` 테스트 이동
    - `src/interpreter.test.ts`와 `src/parser.test.ts`를 `src/interp/`로 옮기고 import 경로만 고친다. 단언은 바꾸지 않는다.
    - `smart_relocate`로 옮겨 import가 같이 바뀌게 한다.
    - 확인: `pnpm test`에서 55개 모두 통과. `pnpm typecheck`.
    - _Requirements: 11.1, 11.4_

  - [x] 1.2 `src/state/`로 세션, 벤치, 타임라인 이벤트 이동
    - `session.ts`, `bench.ts`, `timeline-events.ts`와 그 테스트(`session.test.ts`, `timeline-events.test.ts`)를 `src/state/`로 옮긴다. 내용은 바꾸지 않는다.
    - 확인: `pnpm test` 55개 통과, `pnpm typecheck`, `pnpm build`.
    - _Requirements: 11.1, 11.4, 11.5_

  - [x] 1.3 `src/game/`으로 맵 파일 이동
    - `map-model.ts`, `map-scene.ts`, `map-view.tsx`, `map-model.test.ts`를 `src/game/`으로 옮긴다. `phaser`는 `src/game/`에서만 import한다.
    - 확인: `pnpm test` 55개 통과, `pnpm build`. `pnpm dev`에서 맵이 이전처럼 그려진다.
    - _Requirements: 11.1, 11.2, 11.4_

  - [x] 1.4 `src/panels/`로 에디터, 수첩, 타임라인 이동
    - `editor.tsx`를 `src/panels/editor/editor.tsx`로, `inspector.tsx`를 `src/panels/notebook/notebook.tsx`로, `timeline.tsx`를 `src/panels/timeline/timeline.tsx`로 옮기고 컴포넌트 이름을 `Notebook`으로 맞춘다. 줄 강조 같은 에디터 장식은 이번 작업에서 분리하지 않는다.
    - `@codemirror/*`는 `src/panels/editor/`에서만 import한다.
    - 확인: `pnpm test`, `pnpm typecheck`, `pnpm build`. `pnpm dev`에서 Step, Run to end, Reset, Resume with edits, 되감기가 이전처럼 동작.
    - _Requirements: 11.1, 11.2, 11.4, 11.5, 11.6_

  - [x] 1.5 공통 스토어와 세션 액션 만들기
    - `src/state/types.ts`에 `WorkspaceFile`, `WorkspaceState`, `SelectionTarget`, `LineChange`를 둔다. 열린 파일은 지금 예제 하나로 시작하고 `readOnly: false`, `savedText`는 초기 텍스트로 둔다.
    - `src/state/store.ts`에 `createStore`, 모듈 스코프 `store`, 액션 함수(`stepOver`는 지금 `advance`로 연결, `runToEnd`, `reset`, `resumeWithEdits`, `select`, `editOpenFile`)를 만든다. `editOpenFile`은 같은 텍스트면 조기 반환한다.
    - `src/state/session-actions.ts`가 `createController()`를 한 번 만들고 `app.tsx`의 `CTRL`, `rewindTo`, `onReset`, `onResume` 로직을 옮겨 받는다. 패널은 `useSyncExternalStore(store.subscribe, store.getState)`로 읽는다. `app.tsx`는 조립만 한다.
    - 확인: `pnpm test` 55개 통과, `pnpm typecheck`, `pnpm build`. `pnpm dev`에서 이전과 같은 동작(README `## 사용법`의 실행, 되감기, Resume 알림 문구 "Kept N snapshots, dropped M ...").
    - _Requirements: 10.1, 10.2, 10.7, 11.3, 11.6_

  - [x] 1.6 경계 규칙 정적 검사 테스트
    - `src/state/boundaries.test.ts`에 `src/interp/`와 `src/state/`가 `react`, `phaser`, `@codemirror/*`, DOM을 import하지 않는지, `src/game/`과 `src/panels/`가 서로 import하지 않는지, `phaser`와 `@codemirror/*` import 위치(A1–A3)를 파일을 읽어 확인하는 테스트를 쓴다. 기존 "interpreter modules import no UI or Node code" 테스트 방식을 따른다.
    - 확인: `pnpm test`에서 새 테스트 통과. 일부러 `src/game/`에서 `../panels/...`를 import해 보면 실패한다.
    - _Requirements: 10.7, 10.8, 11.2, 11.3_

  - [x] 1.7 커밋
    - 이 작업의 체크박스를 `[x]`로 바꾸고 `refactor(workspace-tools): split src into interp, state, panels, game` 형식으로 커밋한다. PR 제목은 `[계약]`으로 시작한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`. `git status`에 `dist/`나 다른 lockfile이 없다(G8).
    - _Requirements: 11.4, 11.5, 11.7_

- [x] 2. 에디터 기본 편집과 단축키 (목록 A 확인, `Mod+S`)
  - [x] 2.1 들여쓰기, 괄호, 주석, 찾기, 현재 줄, 되돌리기 설정과 목록 A 확인
    - `src/panels/editor/editor.tsx`에서 `basicSetup`이 이미 켠 기능(`indentOnInput`, `closeBrackets`, `bracketMatching`, `highlightActiveLine`, `history`, 검색 keymap, `Mod-/` 주석 토글, 접기, 다중 커서, 줄 이동·복사·삭제 등)을 확인하고, 빠진 것만 `codemirror`, `@codemirror/state`, `@codemirror/view`, `@codemirror/language`의 export로 채운다. `indentUnit.of('  ')`로 들여쓰기를 2칸으로 맞춘다. 목록 A의 키는 다시 바인딩하지 않는다.
    - 파일 헤더(파일 이름 표시)는 작업 3에서 한다. 이번에는 만들지 않는다.
    - 확인: 브라우저 수동 확인. `{` 뒤 Enter에서 다음 줄이 2칸 들여쓰기됨, 괄호 옆 캐럿에서 짝 괄호 강조, `(` `{` `[` `"` 입력 시 닫는 문자 자동 삽입, 캐럿 줄 강조. 요구사항 4 기준 28 표의 목록 A 키를 하나씩 눌러 동작을 확인한다(`Mod+Z`/`Mod+Y`, `Mod+/`, `Alt+Shift+A`, `Mod+F`, `Mod+G`/`Mod+Shift+G`/`F3`, `Mod+D`, `Mod+Shift+L`, `Mod+Alt+G`, `Alt+Up/Down`, `Shift+Alt+Up/Down`, `Mod+Shift+K`, `Tab`/`Mod+]`/`Mod+[`, `Mod+Shift+\`, `Mod+Alt+Up/Down`, 접기·펼치기, `Esc` 뒤 `Tab`). macOS와 Windows·Linux에서 확인하고 안 되는 키가 있으면 PR 설명에 적는다. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 4.1, 4.2, 4.14, 4.15, 4.16, 4.17, 4.18, 4.28_

  - [x] 2.2 단축키 목록과 `Mod+S` 저장
    - `src/state/shortcut-list.ts`에 `EDITOR_SHORTCUTS`(`{ group: 'A' | 'B', action, keys }[]`)를 만든다. 목록 A와 B 전부를 담고 CodeMirror를 import하지 않는다. 도움말(작업 12)이 같은 목록을 읽는다.
    - 스토어에 `saveOpenFile` 액션을 더한다. 이번 작업에서는 열린 파일의 `savedText`를 현재 텍스트로 바꾸는 것까지 한다. 디스크 쓰기와 IndexedDB 쓰기는 작업 3에서 이 액션에 이어 붙인다.
    - `src/panels/editor/editor-keymap.ts`에 `Prec.high(keymap.of([...]))`로 `Mod-s` 바인딩을 만든다. 핸들러는 `actions.saveOpenFile()`을 부르고 `true`를 돌려 `preventDefault`가 되게 한다. 이 확장은 에디터 안에만 붙으므로 에디터에 포커스가 없을 때는 불리지 않는다. 목록 B의 나머지 키는 작업 3(`Mod-Alt-n`, `Mod-Alt-w`, `Mod-Alt-o`)과 작업 5(`Mod-Alt-b`)에서 이 파일에 더한다.
    - 확인: `pnpm test`에 단위 테스트 추가(`EDITOR_SHORTCUTS`에 같은 키가 두 번 없음, 목록 B 다섯 키가 모두 있음, `saveOpenFile`이 `savedText`를 바꿈). 브라우저에서 에디터에 포커스를 두고 `Mod+S`를 눌러도 브라우저 "페이지 저장"이 열리지 않고, 에디터 밖(예: 맵)을 클릭한 뒤 `Mod+S`는 브라우저 기본 동작이 일어난다. 마우스를 에디터 위에 올리기만 하면 `Mod+S`가 앱에 먹히지 않는다. `pnpm typecheck`.
    - _Requirements: 4.29, 4.30, 4.32_

  - [x] 2.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(editor): add basic editing behaviors and save shortcut`으로 커밋한다. `src/state/` 변경이 있으므로 PR 제목은 `[계약]`으로 시작한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5, 11.7_

- [x] 3. 파일과 폴더 (에디터와 함께 진행한다)
  - [x] 3.1 파일 모델, 예제, 새 파일, 파일 닫기
    - `src/state/files/examples.ts`(`?raw` import로 `examples/interp/*.c`), `new-file-template.ts`를 만든다. 스토어에 `files`, `openFile`, `createFile`, `closeOpenFile`, `deleteFile`, `renameFile`을 더한다. 예제를 고치면 별도 사용자 복사본으로 저장하고 원본은 바꾸지 않는다. 열린 파일의 텍스트만 실행 소스로 쓴다. 닫은 파일의 편집은 남아 있고 탐색기에서 다시 열 수 있다.
    - Editor는 `Map<fileId, EditorState>`를 `useRef`로 들고 파일 전환 때 `setState`로 바꾼다(되돌리기 기록이 파일별로 남는다).
    - 확인: `pnpm test`에 단위 테스트 추가(새 파일 템플릿, 예제 복사본, 파일 닫기 뒤 `openFileId`). `pnpm typecheck`, `pnpm build`.
    - _Requirements: 2.1, 2.3, 2.4, 2.8, 3.3, 3.12, 3.14, 3.17_

  - [ ]* 3.2 파일 상태 속성 테스트
    - **Property 2: 파일 전환은 다른 파일의 편집을 보존한다**
    - **Property 4: 예제 원본은 편집으로 바뀌지 않는다**
    - **Property 7: 실행 소스는 열린 파일의 텍스트와 항상 같다**
    - **Validates: Requirements 2.8, 3.14, 3.17**
    - 확인: `pnpm test`.

  - [x] 3.3 IndexedDB 저장과 복원 (자동 저장 500 ms)
    - `src/state/files/persistence.ts`에 `Persistence` 인터페이스(`loadAll`, `saveFile`, `deleteFile`, `saveFolderHandle`)와 원시 `indexedDB` 구현, 스토어 구독으로 마지막 변경 500 ms 뒤 저장하는 디바운스를 만든다. 저장소 구현을 주입할 수 있게 해서 테스트에서 메모리 구현을 쓴다. 저장 성공 시 `savedText`를 갱신하고, 작업 2.2의 `saveOpenFile`(`Mod+S`)도 같은 저장 경로를 쓴다. 쓰기 실패는 `notice`에 "Could not save. Download the file to keep your work."를 넣고 메모리 텍스트는 유지한다. 앱을 다시 열면 파일과 열린 파일을 복원한다(마지막 작업 공간 복원).
    - 확인: `pnpm test`에 단위 테스트 추가(메모리 구현, 쓰기 실패 알림, `saveOpenFile`). `pnpm dev`에서 편집 후 새로고침하면 내용이 남는다. 개발자 도구 Application 탭에서 `boobug-workspace` DB 확인.
    - _Requirements: 2.5, 2.6, 2.7, 3.18, 3.22, 4.30_

  - [ ]* 3.4 저장소 왕복 속성 테스트
    - **Property 3: 저장소 라운드트립**
    - **Validates: Requirements 2.6, 3.18, 11.10**
    - 확인: `pnpm test`.

  - [x] 3.5 탐색기 패널
    - `src/panels/explorer/explorer.tsx`에 예제, 사용자 파일, 폴더별 그룹 나무와 저장 안 됨 점, "New file", 예제 목록, 이름 바꾸기, 삭제(파일 이름을 적은 확인)를 만든다. 예제 그룹과 읽기 전용 폴더는 만들기·이름 바꾸기·삭제를 비활성으로 한다. `.h` 파일은 목록에 보이고 열면 읽기 전용이며 "Header files are shown but not run." 알림을 보인다. 레이아웃에 탐색기 토글을 더한다(작업 7에서 폭 규칙을 맞춘다).
    - 확인: `pnpm dev`에서 예제 열기, 새 파일, 이름 바꾸기, 삭제 확인창, 저장 안 됨 점(500 ms 뒤 사라짐) 동작. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 1.1, 2.2, 3.1, 3.2, 3.3, 3.8, 3.12, 3.13, 3.16, 3.17_

  - [x] 3.6 경로 검사와 폴더 항목 제한
    - `src/state/path-containment.ts`에 `isPathContained(root, candidate)`, `src/state/files/limit-entries.ts`에 `.c`/`.h`만 남기고 500개, 5 MB에서 자르는 `limitEntries`를 만든다. 잘렸으면 "Showing the first N files; the rest were skipped." 알림 문구를 함께 돌려준다. `createFile`, `renameFile`이 경로 검사를 부른다.
    - 확인: `pnpm test`에 단위 테스트 추가(`../x`, 절대 경로, 정상 경로, 501개, 5 MB 초과). `pnpm typecheck`.
    - _Requirements: 3.7, 3.9, 3.21_

  - [ ]* 3.7 경로와 제한 속성 테스트
    - **Property 5: 탐색기는 `.c`/`.h`만 나열한다**
    - **Property 6: 폴더 크기 제한은 항상 지켜진다**
    - **Property 8: 경로 포함 검사**
    - **Validates: Requirements 3.7, 3.9, 3.21, 11.8**
    - 확인: `pnpm test`.

  - [x] 3.8 File System Access 폴더 열기와 디스크 저장
    - `src/state/files/fs-access.ts`에 쓰는 만큼의 로컬 타입 선언과 `openFolder`(`window.showDirectoryPicker` 기능 감지, 읽기·쓰기 권한 요청)를 만든다. 쓸 수 있는 폴더 파일은 `saveOpenFile`(`Mod+S`)과 저장 때 핸들로 디스크에 쓴다. 핸들은 IndexedDB `folderHandles`에 저장한다.
    - 확인: Chrome에서 "Open folder…"로 폴더를 열면 `.c`, `.h`만 나열되고, 편집 후 `Mod+S`를 누르면 디스크 파일이 바뀐다. 거절하면 폴더가 만들어지지 않고 알림이 뜬다. `pnpm typecheck`, `pnpm build`.
    - _Requirements: 3.4, 3.7, 3.10, 3.20, 4.30_

  - [x] 3.9 읽기 전용 폴백과 내려받기
    - `src/state/files/webkitdirectory.ts`에 `<input webkitdirectory>` 폴백을 만든다. 읽기 전용 폴더에 "Read-only: edits are saved in this browser only" 라벨을 보인다. 읽기 전용이거나 권한이 거절된 파일의 편집은 브라우저에만 저장하고, `downloadText(filename, text)`로 "Download" 동작을 제공한다.
    - 확인: Chrome의 개발자 도구에서 `showDirectoryPicker`를 `undefined`로 덮어쓰고 폴더를 열면 읽기 전용 라벨이 보이고, Download로 파일이 내려받아진다. 가능하면 Firefox나 Safari에서도 확인. `pnpm typecheck`.
    - _Requirements: 3.5, 3.6, 3.11_

  - [x] 3.10 재방문 시 폴더 복원
    - 앱을 다시 열면 저장된 폴더 핸들의 `queryPermission`을 묻는다. `'granted'`가 아니면 폴더를 "Grant access" 동작과 함께 보이고 사용자가 누르기 전에는 파일을 읽지 않는다. 핸들이 없는 폴백 폴더는 이름과 "Open the folder again to restore it."를 보이고 저장된 편집은 유지한다.
    - 확인: Chrome에서 폴더를 연 뒤 새로고침하면 "Grant access"가 보이고 누르면 파일이 나온다. 폴백 폴더는 안내 문구가 보인다. `pnpm test`, `pnpm build`.
    - _Requirements: 3.18, 3.19, 3.20_

  - [x] 3.11 파일 이름과 저장 안 됨 표시
    - (2026-11-25) 헤더 대신 열린 파일 탭으로 만들었다: 여러 파일 열기, 닫기(×, 가운데 클릭, `Mod+Alt+W`), 드래그로 순서 바꾸기, 탭별 실행 상태 유지, 디스크에 안 쓴 편집이 있으면 닫을 때 Save / Discard / Cancel. 디스크 파일 하나 열기("Open file…", `showOpenFilePicker` 또는 `<input>`)와 파일·폴더 드래그 앤 드롭도 더했다. 폴더 파일의 만들기·이름 바꾸기·삭제(디스크 쓰기)는 아직 막혀 있다. 경로 검사와 제한은 `path-containment.ts` 대신 `state/files/limit-entries.ts` 한 파일에 두었다. 브라우저 API를 쓰는 코드는 경계 규칙(A1) 때문에 `src/platform/local-files.ts`에 있다.
    - 에디터 위에 열린 파일 이름과, `file.text !== file.savedText`일 때 표시를 보여 주는 헤더를 만든다.
    - 확인: `pnpm dev`에서 파일 이름이 보이고 편집하면 표시가 뜨고, `Mod+S` 또는 자동 저장 뒤에 사라진다.
    - _Requirements: 4.25_

  - [x] 3.12 읽기 전용 파일 편집 차단
    - `src/panels/editor/read-only.ts`에 `readOnly`, `editable` compartment와, 읽기 전용일 때 `docChanged` 트랜잭션을 거부하는 `transactionFilter`를 만든다. 읽기 전용이면 "Read-only" 라벨을 보인다. 파일 전환 때 `reconfigure`한다.
    - 확인: `pnpm typecheck`. 탐색기에서 `.h` 파일(또는 읽기 전용 폴백 폴더의 파일)을 열어 입력이 막히고 라벨이 보이는지 확인한다.
    - _Requirements: 4.26, 3.8_

  - [ ]* 3.13 읽기 전용 속성 테스트
    - **Property 14: 읽기 전용 파일은 편집을 받아들이지 않는다**
    - `@codemirror/state`로 헤드리스 `EditorState`를 만들어 임의 변경 트랜잭션이 거부되는지 확인한다.
    - **Validates: Requirements 4.26**
    - 확인: `pnpm test`.

  - [x] 3.14 에디터 단축키 `Mod+Alt+N`, `Mod+Alt+W`, `Mod+Alt+O` 연결
    - `src/panels/editor/editor-keymap.ts`(작업 2.2)에 `Mod-Alt-n` → `actions.createFile()`, `Mod-Alt-w` → `actions.closeOpenFile()`, `Mod-Alt-o` → `actions.openFolder()` 바인딩을 더한다. 모두 `Prec.high`이고 `true`를 돌려 기본 동작을 막는다. 에디터에 포커스가 있을 때만 동작한다. 탐색기의 버튼과 같은 액션을 부른다.
    - 확인: 에디터에 포커스를 두고 세 키를 눌러 새 파일이 열리고, 파일이 닫히고, 폴더 선택창이 뜬다. 에디터 밖을 클릭한 뒤에는 앱이 처리하지 않는다. 한국어·영어 키보드 배열에서 확인한다. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 4.29, 4.31, 4.32_

  - [ ]* 3.15 저장 안 됨 표시 속성 테스트
    - **Property 1: 더티 플래그는 텍스트 동등성과 정확히 일치한다**
    - 탐색기 점(`text !== savedText`)과 미적용 알림(`text !== runStartSource`) 셀렉터를 함께 검증한다.
    - **Validates: Requirements 3.16, 4.22, 4.25**
    - 확인: `pnpm test`.

  - [x] 3.16 커밋

    - (2026-11-29) PR #11, #12(squash)에 들어갔다. 속성 테스트 3.2, 3.4, 3.7, 3.13, 3.15는 아직 없다.
    - 체크박스를 `[x]`로 바꾸고 `feat(explorer): add file explorer, folder open and persistence`로 커밋한다. `[계약]` 제목을 붙인다. G4 줄 수가 400을 넘으면 3.1–3.5와 3.6–3.16으로 PR을 나눈다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5, 11.7_

- [x] 4. 에디터 문제 표시
  - [x] 4.1 지원 범위 목록과 진단 계산
    - `src/state/supported-features.ts`에 `UNSUPPORTED_FEATURES`(`{ keyword, label }[]`)를 만든다. 도움말과 진단이 같은 목록을 쓴다.
    - `src/state/diagnostics.ts`에 `computeDiagnostics(text)`를 만든다. `parseProgram` 실패는 `source: 'parse'` 오류로, 미지원 키워드는 줄 단위 사전 스캔으로 `source: 'unsupported'` 경고로 낸다. `//` 주석과 문자열 안은 제외한다. `Diagnostic` 타입은 `state/types.ts`에 둔다.
    - 확인: `pnpm test`에 단위 테스트 추가(`for`, `#include`, 주석 속 `for`, 문법 오류 줄). `pnpm typecheck`.
    - _Requirements: 4.3, 4.4, 9.5_

  - [ ]* 4.2 진단 속성 테스트
    - **Property 9: 사전 스캔 진단은 실제 소스의 미지원 키워드와 정확히 대응한다**
    - **Property 10: 진단은 항상 현재 텍스트로부터 다시 계산된 값과 같다**
    - **Validates: Requirements 4.3, 4.4, 4.5, 4.19**
    - 확인: `pnpm test`.

  - [x] 4.3 진단 밑줄, 메시지, 거터 마크
    - (2026-11-25) 실행 전 처리(`state/directives.ts`): `/* */` 블록 주석과 `#include`/`#pragma` 줄은 공백으로 바꿔 건너뛴다(줄 번호 유지, 해석기는 그대로). 그래서 `#include`는 오류가 아니라 "건너뜀" 경고이고, 블록 주석 안은 진단하지 않는다. 파서 오류가 미지원 경고와 같은 줄이면 그 경고를 빨강으로 바꿔 메시지를 하나만 보인다. `Diagnostic`에 열 범위(`from`/`to`)를 더했다.
    - `src/panels/editor/decorations/diagnostics-field.ts`에 `Decoration.mark` 밑줄(오류는 빨강, 경고는 경고색)과 거터 마크를 만든다. 오류 메시지와 "`for` is not supported yet" 같은 이유는 그 줄에서 보이게 한다. `@codemirror/lint`는 쓰지 않는다.
    - Editor는 텍스트가 바뀔 때 즉시 `computeDiagnostics`를 호출해 `StateEffect`로 반영한다.
    - 확인: `pnpm dev`에서 `for (;;)` 입력 시 경고 밑줄, 이유 표시, 거터 마크가 뜨고 지우면 사라진다(500 ms 안). `;`를 지워 문법 오류를 내면 빨간 밑줄과 메시지. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 4.3, 4.4, 4.5, 4.19_

  - [x] 4.4 커밋

    - (2026-11-29) PR #11에 들어갔다.
    - 체크박스를 `[x]`로 바꾸고 `feat(editor): show syntax errors and unsupported features`로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

- [x] 5. 에디터 실행 표시
  - [x] 5.1 실행된 줄 셀렉터
    - `src/state/executed-lines.ts`에 `executedLines(session, selected)`를 만든다. 로그의 0단계부터 `selected`까지 각 단계가 실행한 줄 집합이다.
    - 확인: `pnpm test`에 단위 테스트 추가(예제 프로그램에서 step 0, 중간, 끝). `pnpm typecheck`.
    - _Requirements: 4.6, 4.7_

  - [x]* 5.2 실행된 줄 속성 테스트
    - **Property 11: 실행된 줄 집합은 Selected_Step에 대해 단조적이고 정확하다**
    - **Validates: Requirements 4.6, 4.7**
    - 확인: `pnpm test`.

  - [x] 5.3 실행된 줄과 안 된 줄 구분, 다음 줄 스크롤
    - `decorations/executed-lines.ts`에 `cm-not-executed` 줄 장식을 만들고 선택 단계가 바뀔 때 갱신한다. 문서 변경은 `tr.changes`로 위치를 따라간다.
    - 다음 실행 줄이 화면 밖이면 스크롤한다. 기존 초록 띠는 `decorations/next-line.ts`로 분리해 유지한다.
    - 확인: `pnpm dev`에서 Step을 누르면 실행된 줄이 밝고 안 된 줄이 흐리다. 시간 막대를 되감으면 따라 바뀐다. 긴 파일에서 다음 줄이 화면 밖이면 스크롤된다.
    - _Requirements: 4.6, 4.7, 4.12, 4.20_

  - [x] 5.4 브레이크포인트 상태와 편집 이동
    - `src/state/breakpoints.ts`에 `toggleBreakpoint`와 `mapBreakpoints(breakpoints, changes)`를 만든다. `LineChange[]`로 줄을 밀고, 삭제된 구간의 브레이크포인트는 지운다. 스토어에 `breakpoints`와 `toggleBreakpoint`, `applyLineChanges` 액션을 더한다. 다시 실행해도 브레이크포인트는 유지한다.
    - 확인: `pnpm test`에 단위 테스트 추가(줄 삽입, 줄 삭제, 삭제 구간 내 브레이크포인트). `pnpm typecheck`.
    - _Requirements: 4.10, 4.11, 10.1_

  - [ ]* 5.5 브레이크포인트 이동 속성 테스트
    - **Property 13: 브레이크포인트는 편집을 따라 이동하거나 사라진다**
    - **Validates: Requirements 4.11, 11.8**
    - 확인: `pnpm test`.

  - [x] 5.6 브레이크포인트 거터
    - `decorations/breakpoint-gutter.ts`에 거터와 `GutterMarker`를 만든다. 클릭은 `toggleBreakpoint(line)`만 호출한다. 마커는 스토어의 `breakpoints`를 받아 다시 계산한다.
    - `editor-keymap.ts`에 `Prec.high`로 `Mod-Alt-b`를 더한다. 캐럿 줄을 구해 거터 클릭과 같은 `toggleBreakpoint(line)`을 부른다. 에디터에 포커스가 있을 때만 동작한다.
    - `editor.tsx`의 `updateListener`가 `tr.changes.iterChanges`로 `LineChange[]`를 만들어 `applyLineChanges`에 넘긴다(`state/`가 `@codemirror/state`를 import하지 않게 한다).
    - 확인: `pnpm dev`에서 줄 번호 옆 클릭 시 빨간 점이 켜지고 다시 클릭하면 꺼진다. 에디터에 포커스를 두고 `Mod+Alt+B`를 누르면 캐럿 줄에서 같은 점이 켜지고 꺼진다. 에디터 밖에서는 동작하지 않는다. 위쪽에 줄을 추가하면 점이 같은 문장에 붙어 내려간다. 그 문장을 지우면 점이 사라진다.
    - _Requirements: 4.10, 4.11, 4.29, 4.31, 4.32_

  - [x] 5.7 런타임 오류 줄 표시와 한 줄 설명
    - 오류 줄의 주황 띠(`decorations/error-mark.ts`)에 더해 거터 오류 마크와, `Snapshot.error.message`를 보여 주는 한 줄 설명을 그 줄에 붙인다.
    - 확인: `pnpm dev`에서 0으로 나누는 예제를 Run to end하면 오류 줄에 주황 띠, 거터 마크, 설명이 보인다. 되감으면 사라진다.
    - _Requirements: 4.13_

  - [x] 5.8 줄 끝 변수 값 표시
    - (2026-11-25) 흐리게 하는 줄은 "문장이 있는데 아직 실행 안 된 줄"만이다(괄호·빈 줄·주석은 그대로). 줄 끝 값은 지금 실행 중인 함수의 줄 범위에서만 보인다. 브레이크포인트가 있으면 상단 RUN 버튼이 CONTINUE(다음 브레이크포인트 앞에서 멈춤)가 된다(작업 8의 Continue를 앞당김). 런타임 오류 설명은 문제 표시(4.3)의 위젯을 재사용한다. 초록 띠는 `decorations/next-line.ts`로 분리하지 않고 editor.tsx에 그대로 있다.
    - `src/state/line-values.ts`에 `lineValues(lineText, vars)`를 만든다. 줄 안 식별자 중 현재 프레임의 `int` 변수를 `n = 3` 형태 목록으로 돌려준다.
    - `decorations/value-widgets.ts`의 `ViewPlugin`이 보이는 범위의 줄 끝에 회색 `// n = 3` 위젯을 붙인다. 위젯은 `kind: 'int' | 'null' | 'uninit' | 'freed'`를 받되 지금은 `'int'`만 쓴다. NULL, 해제됨 표시는 `interpreter-pointers` 이후다(요구사항 4.9).
    - 확인: `pnpm test`에 단위 테스트 추가. `pnpm dev`에서 Step마다 줄 끝 값이 바뀌고 되감으면 그 단계 값으로 돌아간다.
    - _Requirements: 4.8, 4.9_

  - [ ]* 5.9 줄 끝 값 속성 테스트
    - **Property 12: 줄 끝 변수 값 위젯은 현재 프레임 값과 항상 일치한다**
    - **Validates: Requirements 4.8**
    - 확인: `pnpm test`.

  - [x] 5.10 커밋

    - (2026-11-29) PR #11, #12에 들어갔다.
    - 체크박스를 `[x]`로 바꾸고 `feat(editor): show executed lines, breakpoints and values`로 커밋한다. `src/state/` 변경이 있으므로 PR 제목은 `[계약]`으로 시작한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5, 11.7_

- [x] 6. 실행 중 편집과 연결
  - [x] 6.1 변경된 줄 계산과 실행 시작 소스
    - `session.source`를 실행 시작 소스로 쓰고, `src/state/changed-lines.ts`에 `changedLines(runStartSource, currentText)`를 만들었다(공통 앞/뒤 줄을 빼고 LCS로 달라진 줄만 표시).
    - 확인: `pnpm test`에 단위 테스트 추가(한 줄 수정, 줄 추가, 변경 없음). `pnpm typecheck`.
    - _Requirements: 4.21, 4.22_

  - [x] 6.2 변경된 줄 표시와 미적용 편집 알림
    - `decorations/changed-lines.ts`에 `cm-changed-since-run` 줄 표시를 만든다.
    - "Editor has unapplied edits" 알림은 `file.text !== session.source`일 때 보이고, 링크를 누르면 `resumeWithEdits`를 호출한다. 기존 `app.tsx`의 알림 자리를 쓴다.
    - 확인: `pnpm dev`에서 Step 후 코드를 고치면 바뀐 줄이 표시되고 알림이 뜬다. 링크를 누르면 "Kept N snapshots, dropped M ..."가 나오고 알림이 사라진다.
    - _Requirements: 4.21, 4.22_

  - [x] 6.3 캐럿과 선택을 상태에 보고
    - `updateListener`가 캐럿 줄과 변수 위 선택을 `setCursor(line, selection)`로 보낸다. 스토어의 `cursor`는 게임 연결 지점이다.
    - 확인: `pnpm test`에 `setCursor` 단위 테스트 추가. `pnpm dev`에서 캐럿을 옮기면 `store.getState().cursor`가 따라간다(개발자 도구 콘솔).
    - _Requirements: 4.23, 10.3_

  - [x] 6.4 호출 스택 클릭으로 에디터 이동
    - 수첩의 호출 스택 항목 클릭이 `setCursor`로 그 항목의 줄을 요청한다. Editor가 `cursor` 변화를 구독해 캐럿을 옮기고 그 줄을 강조·스크롤한다. 수첩은 에디터를 import하지 않는다.
    - 확인: `pnpm dev`에서 함수 안으로 들어간 뒤 Stack 탭의 호출자 항목을 누르면 에디터가 그 줄로 이동한다.
    - _Requirements: 4.24, 7.5_

  - [x] 6.5 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(editor): link edits and cursor to shared state`로 커밋한다. 계약 변경이 있으므로 PR 제목은 `[계약]`으로 시작한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5, 11.7_

- [x] 7. 레이아웃 수정 (600–1280 px)
  - [x] 7.1 레이아웃 계산 함수
    - (2026-11-29) 실제 위치는 `src/shell/layout.ts`(`clampDockWidth`, `dockWidthForDebugView`, `clampTimelineHeight`, `parseLayout`)와 `layout.test.ts`다. 이름은 설계(`computePanelWidths`, `sanitizeLayout`)와 다르다. 진행 모드는 코드 패널 36%, 탐색 모드는 62%다.
    - `src/panels/layout/layout-model.ts`에 `computePanelWidths({ windowWidth, mapRatio, mode })`와 `sanitizeLayout(previous, windowWidth)`를 만든다. 두 영역은 각각 120 px 이상이고 겹치지 않으며 합이 뷰포트를 넘지 않는다. 진행 모드는 맵이 60% 이상, 탐색 모드는 에디터가 60% 이상이다. 최소 폭 보장이 비율보다 우선한다.
    - 확인: `pnpm test`에 단위 테스트 추가(713, 600, 1280, 2560 px). `pnpm typecheck`.
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.9_

  - [ ]* 7.2 레이아웃 속성 테스트
    - **Property 24: 레이아웃 계산은 항상 최소 폭과 비겹침을 지킨다**
    - **Validates: Requirements 1.3, 1.5, 1.6, 1.9**
    - 확인: `pnpm test`.

  - [x] 7.3 CSS Grid 레이아웃과 분할선

    - (2026-11-29) CSS Grid 대신 코드 패널 폭과 타임라인 높이를 끌어서 바꾸고 `localStorage`에 저장한다(`src/shell/`). 600–1280 px 브라우저 확인은 다시 하지 않았다.
    - `src/panels/layout/workspace-layout.tsx`와 `styles.css`에서 `.dock { width: 480px }`를 없애고 CSS Grid(`minmax`)로 바꾼다. `ResizeObserver`로 창 크기 변화에 다시 계산한다. 분할선 드래그로 크기를 바꾸되 120 px 아래로 못 줄인다. 패널 켜고 끄는 토글을 패널마다 두고(코드, 수첩, 타임라인, 작업 3에서 만든 탐색기; 콘솔은 작업 9에서 더한다) 맵 영역은 항상 보인다. 진행/탐색 모드 전환 함수를 노출한다(단축키는 작업 8).
    - 레이아웃 상태는 스토어가 아니라 이 컴포넌트의 React 상태다. Phaser 설정(`Scale.FIT`)은 바꾸지 않는다.
    - 확인: Chrome 713×915에서 첫 로드 직후 `.cm-editor` 폭 > 0이고 왼쪽 가장자리 + 폭 ≤ 713, Phaser 캔버스 왼쪽 가장자리 ≥ 0. 창 폭을 600, 900, 1280으로 바꿔 에디터와 맵이 나란히 보이고 겹치지 않는다. 분할선 드래그와 패널 토글 동작. 탐색기를 연 상태에서도(600, 713, 900, 1280 px) 에디터와 맵이 각각 120 px 이상이고 겹치지 않는다. 탐색기가 좁은 창에서는 기본으로 접혀 있거나 최소 폭을 지킨다. `pnpm test`, `pnpm build`.
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 1.8, 1.9_

  - [x] 7.4 커밋
    - 체크박스를 `[x]`로 바꾸고 `fix(layout): keep editor and map visible in narrow windows`로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

- [x] 8. 툴바 명령과 단축키 (O6는 코드에서 F 키와 콘솔 명령 둘 다로 구현함, 8.4 참고)
  - [x] 8.1 Step in, Step over, Step out, Continue 액션
    - (2026-11-29) `src/state/session-actions.ts`의 `stepOverSession`, `stepOutSession`, `continueTo`와 스토어 액션 `stepIn`, `continueRun`. live LLDB 세션이면 같은 명령을 브리지로 보낸다(`src/app.tsx`).
    - 설계 "명령 정의"대로 `src/state/session-actions.ts`에 `stepIn`(`advance` 한 번), `stepOver`(깊이가 늘면 시작 깊이로 돌아올 때까지), `stepOut`, `continue_`를 만든다. Step over, Step out, Continue는 다음 줄이 브레이크포인트이거나 상태가 `running`이 아니면 멈추고, 피호출 함수 안의 브레이크포인트에서도 멈춘다. 시작 위치가 브레이크포인트여도 첫 `advance`는 실행한다. `Run to end`는 브레이크포인트를 무시한다. 되감은 상태에서 호출하면 뒤 기록을 버린다. 스토어 액션 `stepIn`, `stepOver`, `stepOut`, `continue_`를 연결한다. 해석기는 바꾸지 않는다.
    - 확인: `pnpm test`에 단위 테스트 추가(예제에서 `advance` 한 번 뒤 `frames.at(-1).fn === 'fill'`, 호출문에서 Step over 후 깊이 복귀, Step out, 피호출 함수 안 브레이크포인트, 끝난 세션에서 변화 없음). 기존 55개 통과.
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.11, 5.12_

  - [ ]* 8.2 실행 명령 속성 테스트
    - **Property 15: Step in은 advance 한 번이고, Step over는 시작 깊이로 돌아온다**
    - **Property 16: Step out은 더 얕은 깊이, 종료, 또는 브레이크포인트에서 멈춘다**
    - **Property 17: Continue는 Run to end와 같은 종착점에 도달한다(브레이크포인트 유무와 무관)**
    - **Property 18: 되감은 뒤 진행하면 이후 기록이 버려진다**
    - **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.11, 11.9**
    - 확인: `pnpm test`.

  - [x] 8.3 툴바 버튼

    - (2026-11-29) 실제 위치는 `src/shell/shell-parts.tsx`다. `canAct` 가드 대신 `run.running`으로 비활성을 정한다.
    - `src/panels/toolbar/toolbar.tsx`에 Run to end, Step, Step in, Step out, Continue, Reset, Resume with edits를 만든다. `canAct(action, snapshot)` 가드 하나를 만들어 버튼의 `disabled`와 단축키가 함께 쓴다. 상태가 `terminated`나 `error`이면 실행 버튼 다섯 개를 비활성으로 한다. Reset은 열린 파일의 지금 텍스트로 새 로그를 시작한다.
    - 확인: `pnpm dev`에서 각 버튼 동작과 끝난 뒤 비활성. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 5.1, 5.10, 5.13, 5.16_

  - [x] 8.4 단축키

    - (2026-11-29) 커밋 48b4440이 O6를 안 1과 안 2 둘 다로 구현했다. F5 Continue, F10 Step over, F11 Step in, Shift+F11 Step out, F2 Play/Explore 전환(`src/panels/toolbar/shortcuts.ts`, 전역 리스너는 `src/app.tsx`, Debug 모드에서만). 콘솔 명령 `c`/`continue`, `n`/`next`, `s`/`step`, `finish`/`out`, `jump`도 있다. `shortcuts.test.ts`는 단위 테스트이고 속성 테스트(8.5)는 아니다.
    - `src/panels/toolbar/shortcuts.ts`에 `SHORTCUTS` 표(확인된 O6 값)와 순수 함수 `matchShortcut`을 만든다. O6 안 1(F 키)이면 `window`에 `capture: true`로 붙이는 `keydown` 리스너와 `preventDefault`를, 안 2이면 콘솔 입력 칸의 `c`/`n`/`s`/`finish` 명령을 만든다. 글자·기호 키는 `KeyboardEvent.code`로 맞춘다. 에디터 목록 A·B(`EDITOR_SHORTCUTS`)와 겹치지 않아야 하고 `Mod+Enter`, `Mod+Shift+\`는 쓰지 않는다. 같은 `canAct` 가드를 쓴다. 버튼 툴팁에 단축키를 보이고, 모드 전환 키는 작업 7의 레이아웃 함수를 부른다(키는 O6).
    - 확인: Chrome에서 에디터에 포커스가 있어도 각 디버거 키가 동작하고 CodeMirror 기본 keymap이 대신 실행되지 않는다. `F11` 전체 화면이 막히는지(안 1) 확인하고 안 되면 PR 설명에 적는다. 한글 입력 모드에서도 동작. macOS(Cmd)와 Windows·Linux(Ctrl)에서 확인. 끝난 세션에서는 무시된다.
    - _Requirements: 4.27, 5.9, 5.14, 5.15, 5.16_

  - [ ]* 8.5 단축키 매칭 속성 테스트
    - 임의의 `{ code, metaKey, ctrlKey, shiftKey }` 조합에서 `matchShortcut`이 표에 있는 조합에만 action을 돌려주고 나머지는 `null`임을 확인한다. `SHORTCUTS`의 어떤 조합도 `EDITOR_SHORTCUTS`(목록 A·B)와 같지 않음을 확인한다.
    - **Validates: Requirements 5.9, 5.15**
    - 확인: `pnpm test`.

  - [x] 8.6 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(toolbar): add step in, step out, continue and debugger keys`로 커밋한다. `[계약]` 제목을 붙인다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5, 11.7_

- [x] 9. 콘솔
  - [x] 9.1 콘솔 문구 함수
    - `src/panels/console/format.ts`에 순수 함수 `formatExit(snapshot)`("Program exited with value N"), `formatError(error)`(오류 종류, 줄, 한 문장 설명), `formatLeakWarning(blocks)`("N block(s) were never freed"와 할당 줄)를 만든다. 오류 종류별 포인터 문구(NULL, 범위 밖, 해제 후 사용, 이중 free)는 `interpreter-pointers` 오류가 생긴 뒤에 추가한다(요구사항 6.5, 6.6).
    - 확인: `pnpm test`에 단위 테스트 추가(정상 종료, 0으로 나누기, 누수 두 블록, `running`이면 종료 결과 없음). `pnpm typecheck`.
    - _Requirements: 6.3, 6.4, 6.8, 6.9_

  - [x] 9.2 콘솔 패널

    - (2026-11-29) `printf` 출력은 native 브리지 실행에서만 나온다(`Snapshot.stdout`). argv와 stdin 설정을 더했다(커밋 48b4440).
    - `src/panels/console/console.tsx`가 스토어의 `output`(지금은 빈 배열)과 선택 단계의 종료 결과를 보인다. 선택 단계가 `running`이면 종료 결과를 숨긴다. 오류 메시지의 줄 번호를 누르면 `setCursor`로 에디터를 그 줄로 옮긴다. Reset은 출력을 비운다. 레이아웃에 콘솔 토글을 더한다. `printf`와 `scanf` 출력과 입력 칸(O6 안 2의 명령 입력에도 쓸 수 있다)은 해석기가 제공한 뒤 켠다(요구사항 6.1, 6.2, 6.10).
    - 확인: `pnpm dev`에서 `leak.c`를 Run to end하면 종료 값과 누수 경고, 오류 예제에서 오류 문장이 보이고, 줄 번호를 누르면 에디터가 이동한다. 되감으면 종료 결과가 사라진다.
    - _Requirements: 1.1, 5.13, 6.3, 6.4, 6.7, 6.8, 6.9_

  - [x] 9.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(console): show exit result, errors and leaks`로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

- [x] 10. 수첩
  - [x] 10.1 힙 장부와 누수 판정
    - `src/state/heap-ledger.ts`에 `isLeak(block, snapshot)`와 `heapRows(snapshot)`을 만든다. 지금은 프로그램이 끝났고 아직 해제되지 않은 블록만 "leak"이다. 포인터 정보가 생기면(`interpreter-pointers`) 어떤 변수도 가리키지 않는 살아 있는 블록도 같은 함수에서 판정하도록 자리를 둔다.
    - 확인: `pnpm test`에 단위 테스트 추가(`leak.c`, `clean.c`, 실행 중). `pnpm typecheck`.
    - _Requirements: 7.6, 7.8, 7.9_

  - [x] 10.2 수첩 패널 정리
    - `src/panels/notebook/notebook.tsx`가 선택 단계 기준으로 변수 표(이름, 값), 호출 스택(안쪽이 위, 함수 이름과 현재 줄), 힙 장부(번호, 크기, 할당 줄, live·freed, leak 라벨)를 보인다. 스택 항목 클릭은 그 프레임의 변수를 보이고 `setCursor`를 호출한다. 힙 행 선택이나 호버는 `SelectionTarget { kind: 'heapBlock' }`를 스토어에 기록한다. 타입 열과 가리키는 변수 이름은 해석기가 제공한 뒤 더한다(요구사항 7.2, 7.7).
    - 확인: `pnpm dev`에서 Step과 되감기에 맞춰 세 영역이 바뀌고, 끝난 뒤 `leak.c`에서 leak 라벨이 보인다. 힙 행을 누르면 `store.getState().cursor.selection`에 블록이 들어간다.
    - _Requirements: 7.1, 7.3, 7.4, 7.5, 7.6, 7.9, 7.10_

  - [x]* 10.3 수첩 단위 테스트

    - (2026-11-29) `src/state/heap-ledger.test.ts`.
    - 호출 스택 순서(안쪽이 위)와 힙 행 변환을 확인하는 테스트를 `src/state/`의 순수 함수에 붙인다.
    - _Requirements: 7.4, 7.6_
    - 확인: `pnpm test`.

  - [x] 10.4 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(notebook): show variables, stack and heap ledger`로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

- [ ] 11. 타임라인 이벤트 점
  - [ ] 11.1 이벤트 점 그리기
    - (2026-11-29) `timeline.tsx`에 call, alloc, free, error, leak 표시와 클릭 이동은 있다. 겹친 점을 쌓는 `dot-layout.ts`는 없어서 열어 둔다. 테이프 재생과 live LLDB 다시 들어가기 버튼이 더해졌다.
    - `src/panels/timeline/dot-layout.ts`에 같은 픽셀 열의 점을 세로로 쌓는 순수 함수를 만든다. `timeline.tsx`가 `buildEvents`로 `call`, `malloc`, `free`, `error` 점을 종류별 색과 툴팁 글자("call", "malloc", "free", "error")로 그린다. 점을 누르면 그 단계를 선택하고, 겹친 점도 각각 고를 수 있다. 막대 끌기는 해석기를 다시 돌리지 않는다. 로그가 바뀌면 다시 계산한다.
    - 확인: `pnpm dev`에서 점 색과 툴팁, 점 클릭 이동, 막대 끌기, `Run 100 rewinds` 동작. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

  - [ ]* 11.2 점 배치 단위 테스트
    - `dot-layout.ts`가 겹치는 점을 서로 다른 위치로 쌓고 모든 점을 고를 수 있게 하는지 확인한다.
    - _Requirements: 8.6_
    - 확인: `pnpm test`.

  - [ ] 11.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(timeline): add event dots`로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

- [x] 12. 도움말
  - [x] 12.1 도움말 화면
    - (2026-11-29) `F1`과 `Escape`는 `src/app.tsx`, 목록은 `UNSUPPORTED_FEATURES`, `EDITOR_SHORTCUTS`, `DEBUGGER_SHORTCUTS`를 쓴다. 포커스 복귀는 다시 확인하지 않았다.
    - `src/panels/help/help.tsx`가 `supported-features.ts`에서 읽어 지원 범위, 제한, 미지원 목록과 에디터 단축키 목록 A·B(`EDITOR_SHORTCUTS`)와 O6에서 정한 디버거 키(`SHORTCUTS`)를 보인다. `Ctrl+Alt`를 AltGr로 쓰는 배열에서는 목록 B의 `Mod+Alt` 키가 안 될 수 있다는 안내를 적는다. "Help" 버튼과 `F1`로 열고 `Escape`나 닫기로 닫으며 열기 전 포커스로 돌아간다. 화면 문구는 영어다. 지원 범위·제한 문장은 README `## 언어`와 같은 내용이어야 한다.
    - 확인: `pnpm dev`에서 `F1`로 열림, `Escape`로 닫히고 포커스 복귀. 미지원 목록과 에디터 경고가 같은 항목을 쓴다.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 4.33_

  - [ ]* 12.2 도움말 목록 속성 테스트
    - **Property 23: 도움말의 미지원 목록과 에디터 경고는 같은 데이터에서 나온다**
    - **Validates: Requirements 9.5**
    - 확인: `pnpm test`.

  - [x] 12.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(help): add supported-features help screen`으로 커밋한다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

- [x] 13. 게임 연결 지점 완성
  - [x] 13.1 읽기 전용 API와 구독
    - (2026-11-29) `createGameApi(store)`와 `game-api.test.ts`(커밋 48b4440). 속성 테스트(13.2)는 없다.
    - `src/state/game-api.ts`에 `getExecutionLocation`, `getSelection`, `getBreakpoints`, `getOutput`, `subscribe(selector, listener)`(값이 바뀔 때만 호출), `onBreakpointsChanged`(추가·삭제 이벤트), `onRunEvent`(`call`, `return`, `malloc`, `free`, `error`, `exit`)를 만든다. `onRunEvent`는 `timeline-events.ts`와 같은 파생 함수를 쓰고, 새로 늘어난 단계만 증분으로 전달한다. 구독 해제 뒤에는 호출하지 않는다. `react`, `phaser`, `@codemirror/*`, DOM을 import하지 않는다. 작업 5에서 이미 만든 브레이크포인트 상태를 재사용한다.
    - 확인: `pnpm test`에 단위 테스트 추가(구독 해제, 같은 소스·같은 요청의 같은 이벤트 순서). 경계 테스트(작업 1.6) 통과. `pnpm typecheck`.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9_

  - [ ]* 13.2 게임 API 속성 테스트
    - **Property 19: 구독자는 변경마다 호출되고 해제 후에는 호출되지 않는다**
    - **Property 20: 게임 API가 보고하는 실행 위치와 선택 상태는 항상 최신 스토어 값과 같다**
    - **Property 21: 브레이크포인트 변경 알림은 실제 변경 내용과 정확히 대응한다**
    - **Property 22: Run_Event는 Timeline과 게임 API에서 하나의 로직으로부터 똑같이 파생된다**
    - **Validates: Requirements 8.2, 8.5, 10.1, 10.3, 10.4, 10.5, 10.6, 10.9**
    - 확인: `pnpm test`.

  - [x] 13.3 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(state): add read-only game api`로 커밋한다. `[계약]` 제목을 붙인다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5, 11.7_

- [ ] 14. 체크포인트 - 필수 기능 확인
  - 필수 기능(작업 1–13)이 끝났다. `pnpm test`, `pnpm typecheck`, `pnpm build`가 모두 통과하는지 확인하고, README `## 사용법`의 동작과 위 작업들의 브라우저 수동 확인 항목을 한 번 훑는다. 문제가 있으면 사용자에게 묻는다.

- [ ] 15. 있으면 좋음 (요구사항 12, 필수 기능 뒤에 사람이 시작을 확인한 뒤 만든다)
  - [ ] 15.1 변수 호버 툴팁
    - 일시 정지 중 변수 이름에 마우스를 올리면 선택 단계의 값을 툴팁으로 보인다.
    - 확인: `pnpm dev`에서 호버 동작. `pnpm test`, `pnpm typecheck`.
    - _Requirements: 12.1_

  - [ ] 15.2 패치 미리보기
    - 줄을 바꾸는 편집은 바뀔 줄을 먼저 표시하고, 확정한 뒤에만 적용한다.
    - 확인: `pnpm dev`에서 미리보기 표시와 확정 전 소스 불변. `pnpm test`.
    - _Requirements: 12.2_

  - [ ] 15.3 글꼴 크기
    - 글꼴 크기 조절을 만들고 다음 로드에도 유지한다.
    - 확인: 조절 후 새로고침해도 유지. `pnpm typecheck`.
    - _Requirements: 12.3_

  - [ ] 15.4 관찰 목록
    - 수첩에 식 또는 변수 이름을 더해 선택 단계 값을 보이는 목록을 만든다.
    - 확인: `pnpm dev`에서 값이 Step과 되감기에 따라 바뀐다. `pnpm test`.
    - _Requirements: 12.4_

  - [ ] 15.5 브레이크포인트 목록
    - 수첩에 모든 브레이크포인트를 보이고, 누르면 그 줄로 가고 지울 수 있게 한다.
    - 확인: `pnpm dev`에서 목록과 거터가 같은 상태를 보인다.
    - _Requirements: 12.5_

  - [ ] 15.6 Run to cursor
    - 캐럿 줄이 다음에 실행될 때까지, 오류나 종료가 먼저 오면 거기까지 실행한다.
    - 확인: `pnpm test`에 단위 테스트 추가. `pnpm dev`에서 동작.
    - _Requirements: 12.6_

  - [ ] 15.7 Jump to line
    - 줄 번호를 입력하면 캐럿을 그 줄로 옮긴다.
    - 확인: `pnpm dev`에서 동작.
    - _Requirements: 12.7_

  - [ ] 15.8 이전·다음 이벤트
    - 선택 단계 앞뒤의 가장 가까운 `Run_Event` 단계로 이동하는 버튼을 만든다.
    - 확인: `pnpm test`에 단위 테스트 추가. `pnpm dev`에서 동작.
    - _Requirements: 12.8_

  - [ ] 15.9 문제 목록
    - 열린 파일의 모든 오류와 경고를 줄 번호와 함께 목록으로 보이고, 항목을 누르면 그 줄로 이동한다.
    - 확인: `pnpm dev`에서 `computeDiagnostics` 결과와 일치.
    - _Requirements: 12.9_

  - [x] 15.10 파일 하나 열기

    - (2026-11-29) PR #11의 Open file과 `<input>` 폴백으로 했다.
    - 로컬 `.c` 파일 하나를 여는 "Open file…"을 만든다. 내려받기는 작업 3.9에서 이미 만들었다.
    - 확인: Chrome과 폴백 브라우저에서 파일 열기 후 편집·실행.
    - _Requirements: 12.10_

  - [x] 15.11 레이아웃 저장

    - (2026-11-29) `src/shell/layout.ts`의 `parseLayout`과 `localStorage`로 했다.
    - 패널 크기와 열림 상태를 저장하고 다음 로드에 복원한다. 복원한 값이 요구사항 1.9를 어기면 기본값으로 바꾼다(`sanitizeLayout`).
    - 확인: 크기 변경 후 새로고침해 복원. 창을 좁게 한 뒤 열어도 두 영역이 보인다.
    - _Requirements: 12.11, 1.9_

  - [ ] 15.12 커밋
    - 체크박스를 `[x]`로 바꾸고 `feat(workspace): add optional convenience tools`로 커밋한다. G4 때문에 하위 작업별로 PR을 나눌 수 있다.
    - 확인: `pnpm test && pnpm typecheck && pnpm build`.
    - _Requirements: 11.4, 11.5_

## Notes

- `*`가 붙은 하위 작업은 선택이며 건너뛰어도 된다. 그래도 단위 테스트는 해당 코드 하위 작업의 "확인:"에서 필요한 만큼 함께 쓴다.
- 속성 테스트는 fast-check 4.11.0, 100회 이상, 태그 주석 `// Feature: workspace-tools, Property N: ...`을 쓴다.
- 브라우저 자동화가 승인되지 않았으므로 DOM, CodeMirror 보기, 단축키, 레이아웃 확인은 PR 설명(G5)에 수동 확인 절차와 결과를 적는다.
- `interpreter-pointers` 의존 표시(NULL·해제됨 값, 포인터 오류 문구, `printf` 출력, 타입 열)는 해석기가 기능을 내놓은 뒤 별도로 켠다. 이 spec의 작업은 그 자리만 만든다.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7"] },
    { "id": 7, "tasks": ["2.1"] },
    { "id": 8, "tasks": ["2.2"] },
    { "id": 9, "tasks": ["2.3"] },
    { "id": 10, "tasks": ["3.1"] },
    { "id": 11, "tasks": ["3.2"] },
    { "id": 12, "tasks": ["3.3"] },
    { "id": 13, "tasks": ["3.4"] },
    { "id": 14, "tasks": ["3.5"] },
    { "id": 15, "tasks": ["3.6"] },
    { "id": 16, "tasks": ["3.7"] },
    { "id": 17, "tasks": ["3.8"] },
    { "id": 18, "tasks": ["3.9"] },
    { "id": 19, "tasks": ["3.10"] },
    { "id": 20, "tasks": ["3.11"] },
    { "id": 21, "tasks": ["3.12"] },
    { "id": 22, "tasks": ["3.13"] },
    { "id": 23, "tasks": ["3.14"] },
    { "id": 24, "tasks": ["3.15"] },
    { "id": 25, "tasks": ["3.16"] },
    { "id": 26, "tasks": ["4.1"] },
    { "id": 27, "tasks": ["4.2"] },
    { "id": 28, "tasks": ["4.3"] },
    { "id": 29, "tasks": ["4.4"] },
    { "id": 30, "tasks": ["5.1"] },
    { "id": 31, "tasks": ["5.2"] },
    { "id": 32, "tasks": ["5.3"] },
    { "id": 33, "tasks": ["5.4"] },
    { "id": 34, "tasks": ["5.5"] },
    { "id": 35, "tasks": ["5.6"] },
    { "id": 36, "tasks": ["5.7"] },
    { "id": 37, "tasks": ["5.8"] },
    { "id": 38, "tasks": ["5.9"] },
    { "id": 39, "tasks": ["5.10"] },
    { "id": 40, "tasks": ["6.1"] },
    { "id": 41, "tasks": ["6.2"] },
    { "id": 42, "tasks": ["6.3"] },
    { "id": 43, "tasks": ["6.4"] },
    { "id": 44, "tasks": ["6.5"] },
    { "id": 45, "tasks": ["7.1"] },
    { "id": 46, "tasks": ["7.2"] },
    { "id": 47, "tasks": ["7.3"] },
    { "id": 48, "tasks": ["7.4"] },
    { "id": 49, "tasks": ["8.1"] },
    { "id": 50, "tasks": ["8.2"] },
    { "id": 51, "tasks": ["8.3"] },
    { "id": 52, "tasks": ["8.4"] },
    { "id": 53, "tasks": ["8.5"] },
    { "id": 54, "tasks": ["8.6"] },
    { "id": 55, "tasks": ["9.1"] },
    { "id": 56, "tasks": ["9.2"] },
    { "id": 57, "tasks": ["9.3"] },
    { "id": 58, "tasks": ["10.1"] },
    { "id": 59, "tasks": ["10.2"] },
    { "id": 60, "tasks": ["10.3"] },
    { "id": 61, "tasks": ["10.4"] },
    { "id": 62, "tasks": ["11.1"] },
    { "id": 63, "tasks": ["11.2"] },
    { "id": 64, "tasks": ["11.3"] },
    { "id": 65, "tasks": ["12.1"] },
    { "id": 66, "tasks": ["12.2"] },
    { "id": 67, "tasks": ["12.3"] },
    { "id": 68, "tasks": ["13.1"] },
    { "id": 69, "tasks": ["13.2"] },
    { "id": 70, "tasks": ["13.3"] },
    { "id": 71, "tasks": ["14"] },
    { "id": 72, "tasks": ["15.1"] },
    { "id": 73, "tasks": ["15.2"] },
    { "id": 74, "tasks": ["15.3"] },
    { "id": 75, "tasks": ["15.4"] },
    { "id": 76, "tasks": ["15.5"] },
    { "id": 77, "tasks": ["15.6"] },
    { "id": 78, "tasks": ["15.7"] },
    { "id": 79, "tasks": ["15.8"] },
    { "id": 80, "tasks": ["15.9"] },
    { "id": 81, "tasks": ["15.10"] },
    { "id": 82, "tasks": ["15.11"] },
    { "id": 83, "tasks": ["15.12"] }
  ]
}
```
