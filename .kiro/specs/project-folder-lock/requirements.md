# Requirements Document

## Introduction

지금 작업 공간은 파일을 여러 길로 받는다. 폴더 여러 개(`state.folders` 배열), 폴더 밖에서 따로 연 파일(`origin: 'local'`, "Opened files" 묶음), 브라우저에만 있는 새 파일(`origin: 'user'`, "New file", 예제를 고치면 생기는 사본)이 한 목록에 섞인다. 어떤 폴더가 프로젝트인지, 셸 터미널이 어디서 떠야 하는지가 열린 파일에 따라 바뀐다.

이 spec은 작업 공간을 **프로젝트 폴더 하나**로 고정한다.

1. "Open folder…"로 연 폴더가 작업 디렉터리(프로젝트)가 된다. 한 번에 하나다.
2. 다른 폴더를 열면 프로젝트가 그 폴더로 바뀐다. 다시 불러와도(새로 고침) 프로젝트 폴더는 유지된다.
3. 폴더 밖 파일 기능은 모두 지운다: "Open file…", 파일 끌어 놓기, 폴더 밖 로컬 파일, 브라우저 전용 새 파일과 예제 사본, 그 저장 상태와 핸들.
4. 폴더 기능은 남긴다: Open folder(`Mod+Alt+O`), 폴더 끌어 놓기, 폴더 트리, 폴더 안 파일 편집·저장, 폴더 안 새 파일·지우기, 새로 고침 뒤 다시 연결, 셸 터미널 cwd가 프로젝트 폴더를 따라감.

이 spec은 `workspace-tools` 요구사항 2.3–2.6, 3.1, 3.12, 3.18, 4.31(`Mod+Alt+N`), 12.10을 대신한다. 나머지 `workspace-tools` 요구사항은 그대로다.

### 지금 코드에서 바뀌는 곳

| 곳 | 지금 | 바뀜 |
|---|---|---|
| `src/platform/local-files.ts` | `openFiles()`, `showOpenFilePicker`, 파일 업로드, `openFileHandle`, `openPlainFiles`, `openDropped`의 파일 처리 | 파일 경로를 지우고 폴더 경로만 남김 |
| `src/app.tsx` (약 308–313, 335, 339, 432, 482줄) | "+ New file", "Open file…" 버튼, `onCreate`, `onOpenFiles`, `onNew`, `onNewFile` | 폴더 밖 파일 진입점을 지움 |
| `src/panels/explorer/explorer.tsx` (약 87–122줄) | "New file", "Open file…" 아이콘과 CTA 버튼, `local`·`user` 묶음 처리 | 폴더 열기만 남김 |
| `src/panels/editor/editor-tabs.tsx` (약 139줄), `editor-keymap.ts` (약 115, 142줄) | 탭 바 "+", `Mod+Alt+N` | 프로젝트 폴더 안 새 파일로 바뀜 |
| `src/state/session-actions.ts` | `createFile`, `addLocalFile`, 예제 사본 | 계약 변경 |
| `src/state/files/file-ops.ts`, `local-sources.ts`, `explorer-model.ts`, `persistence.ts`, `src/state/types.ts`, `src/state/shortcut-list.ts` | `'user'`·`'local'` origin, 폴더 여러 개, `liveHandleIds`의 로컬 파일 핸들 | 계약 변경 |
| `server/bridge/terminal.ts`, `server/bridge/plugin.ts` | 셸이 폴더 탐색(`locateFolder`) 결과로 `cd` | 그대로 두고 동작만 확인 |

## 가정 (사용자 확인 필요)

clarify 단계에서 답을 받지 못한 항목이다. 아래 가정으로 쓰고, 리뷰에서 사용자가 확정한다.

| # | 항목 | 가정 |
|---|---|---|
| P1 | 내장 예제(`examples/c/`) | 프로젝트 폴더가 없을 때만 보이는 읽기 전용 화면으로 남긴다. 사용자가 여는 "파일 기능"으로 보지 않는다. 예제는 고칠 수 없고, 고쳐도 사본을 만들지 않는다 |
| P2 | "New file" (`Mod+Alt+N`, 탭 바 "+") | 프로젝트 폴더 안에서만 동작한다(지금의 `createFileInFolder`). 프로젝트 폴더가 없거나 쓰기 권한이 없으면 동작하지 않는다 |
| P3 | 폴더 안 파일 이름 바꾸기 | 지금 코드에는 폴더 파일 이름 바꾸기가 없다(`checkRename`은 `'user'`만 허용). 이 spec에서 새로 만들지 않는다 |
| P4 | 예전 버전에 여러 폴더가 저장된 경우 | 마지막으로 활성 탭이었던 파일의 폴더를 프로젝트로 남기고, 그런 폴더가 없으면 저장 목록의 마지막 폴더를 남긴다 |

## 결정된 항목

| # | 결정할 것 | 결정 |
|---|---|---|
| D1 | 프로젝트 폴더 수 | 한 번에 하나 |
| D2 | 다른 폴더를 열 때 | 프로젝트가 새 폴더로 바뀐다 (사용자 답 2) |
| D3 | 폴더 밖 파일 기능 | 완전히 지운다 (사용자 답 3) |
| D4 | 계약 | `src/state/` 계약을 바꾼다. PR 제목에 `[계약]`, 쓰는 곳을 같은 PR에서 모두 고친다 (C1–C3) |

## Glossary

- **Workspace_UI**: `src/app.tsx`, `src/shell/`, `src/panels/`가 그리는 작업 공간 화면.
- **Explorer**: `src/panels/explorer/explorer.tsx`의 Files 패널.
- **Shared_State**: `src/state/`의 공통 상태와 동작(`session-actions.ts`, `files/*`).
- **Disk_Access**: `src/platform/local-files.ts`. 폴더 선택, 끌어 놓기, 디스크 쓰기를 맡는다.
- **Persistence**: `src/state/files/persistence.ts`와 `idb-persistence.ts`. IndexedDB 저장과 복원.
- **Shell_Bridge**: `server/bridge/terminal.ts`와 `plugin.ts`의 셸 터미널.
- **Project_Folder**: "Open folder…"나 폴더 끌어 놓기로 연 폴더 하나. 파일 origin은 `folder:<id>`다.
- **Writable_Project**: 접근 권한이 `readwrite`인 Project_Folder.
- **Read_Only_Project**: `showDirectoryPicker`가 없어 업로드(`webkitdirectory`)나 핸들 없는 끌어 놓기로 연 Project_Folder. 접근 권한은 `readonly`다.
- **Pending_Project**: 저장된 핸들이 있지만 권한을 다시 받아야 하는 Project_Folder. 접근 권한은 `prompt`다.
- **Project_File**: Project_Folder 안의 파일(`.c`, `.h`, 텍스트 문서).
- **Example_File**: `examples/c/`에서 묶여 온 읽기 전용 파일. origin은 `example`이다.
- **Standalone_File**: 폴더 밖 파일. origin이 `local`(따로 연 디스크 파일)이거나 `user`(브라우저 전용 새 파일, 예제 사본)인 파일.
- **Dirty_File**: text가 savedText와 다른 파일.

## Requirements

### Requirement 1: 프로젝트 폴더 하나

**User Story:** 사용자로서, 연 폴더가 곧 작업 디렉터리이길 원한다. 그래야 어떤 파일이 프로젝트에 속하는지 헷갈리지 않는다.

#### Acceptance Criteria

1. THE Shared_State SHALL Project_Folder를 0개 또는 1개만 가진다.
2. WHEN 프로젝트가 없는 상태에서 사용자가 폴더를 열면, THE Shared_State SHALL 그 폴더를 Project_Folder로 정하고 Explorer에 그 폴더의 파일 트리를 보인다.
3. WHEN 폴더가 열리고 그 폴더에 `.c` 파일이 있으면, THE Shared_State SHALL 지금의 진입 파일 규칙(`entryFile`)으로 고른 `.c` 파일을 활성 탭으로 연다.
4. WHILE Project_Folder가 있는 동안, THE Explorer SHALL Project_Folder 묶음 하나만 보이고 Example_File 묶음은 숨긴다.
5. WHILE Project_Folder가 있는 동안, THE Workspace_UI SHALL Project_Folder의 이름을 작업 디렉터리 이름으로 보인다(Explorer 묶음 머리와 탭의 폴더 이름).
6. WHEN 사용자가 Explorer에서 Project_Folder의 "Close folder"를 누르고 확인하면, THE Shared_State SHALL Project_Folder와 그 파일, 그 탭, 저장된 핸들을 지우고 프로젝트가 없는 상태로 돌아간다.

### Requirement 2: 다른 폴더로 바꾸기

**User Story:** 사용자로서, 폴더를 다시 열면 프로젝트가 그 폴더로 바뀌길 원한다. 그래야 프로젝트를 옮길 때 이전 폴더를 따로 닫지 않아도 된다.

#### Acceptance Criteria

1. WHEN Project_Folder가 있는 상태에서 사용자가 다른 폴더를 열면, THE Shared_State SHALL 이전 Project_Folder와 그 파일, 탭, 멈춰 둔 실행(`parked`)을 지우고 새 폴더를 Project_Folder로 정한다.
2. IF 다른 폴더를 열 때 이전 Project_Folder에 디스크에 쓰지 않은 Dirty_File이 있으면, THEN THE Workspace_UI SHALL 그 파일 개수를 적은 확인 창을 보이고, 사용자가 취소하면 Project_Folder를 바꾸지 않는다.
3. WHEN 사용자가 지금 Project_Folder와 같은 폴더를 다시 열면(`isSameEntry`가 참), THE Disk_Access SHALL 새 Project_Folder를 만들지 않고 지금 Project_Folder를 다시 읽어 디스크 내용과 합친다(`mergeFolderScan`).
4. WHEN Project_Folder가 바뀌면, THE Persistence SHALL 이전 Project_Folder의 파일 기록, 폴더 정보, 핸들을 저장소에서 지운다.
5. WHILE 디버그 모드나 flow 모드인 동안 사용자가 다른 폴더를 열면, THE Shared_State SHALL 디버그나 flow를 끝내고 수정 모드로 돌아간 뒤 Project_Folder를 바꾼다.
6. WHEN 사용자가 폴더 하나를 끌어 놓으면, THE Disk_Access SHALL "Open folder…"와 같은 규칙(기준 1–5)으로 Project_Folder를 정하거나 바꾼다.
7. IF 사용자가 폴더 두 개 이상을 한 번에 끌어 놓으면, THEN THE Disk_Access SHALL 첫 번째 폴더만 Project_Folder로 열고 "Only one folder can be the project. Opened <name>."을 알린다.

### Requirement 3: 다시 불러와도 프로젝트 유지

**User Story:** 사용자로서, 새로 고침한 뒤에도 같은 프로젝트 폴더에서 이어 작업하길 원한다.

#### Acceptance Criteria

1. WHEN 앱을 다시 불러오고 저장된 Project_Folder에 핸들이 있으면, THE Shared_State SHALL 그 폴더를 Pending_Project로 복원하고 저장된 편집 내용과 탭을 되살린다.
2. WHEN 앱을 다시 불러오고 브라우저가 Pending_Project의 권한을 아직 가지고 있으면, THE Disk_Access SHALL 묻지 않고 폴더를 다시 읽어 Writable_Project로 바꾼다(`reconnectFolders`).
3. WHILE Project_Folder가 Pending_Project인 동안, THE Explorer SHALL "Grant access" 동작을 보이고, 사용자가 누르면 THE Disk_Access SHALL 권한을 요청한다.
4. WHEN 앱을 다시 불러오고 저장된 Project_Folder에 핸들이 없으면, THE Explorer SHALL 그 폴더를 Read_Only_Project로 보이고 "Open the folder again to restore it."을 알린다.
5. IF 저장소에 Project_Folder가 2개 이상 있으면(예전 버전), THEN THE Persistence SHALL 가정 P4의 규칙으로 하나만 남기고 나머지 폴더의 파일 기록, 폴더 정보, 핸들을 저장소에서 지운다.
6. IF 저장소에 Standalone_File 기록(`origin`이 `local` 또는 `user`)이 있으면, THEN THE Persistence SHALL 그 기록을 상태에 넣지 않고 저장소에서 지우며, 복원할 탭 목록에서 그 id를 뺀다.
7. IF 저장소에 Standalone_File의 파일 핸들이 있으면, THEN THE Persistence SHALL 그 핸들을 핸들 목록에 넣지 않고 저장소에서 지운다.
8. IF 저장소 기록을 읽다가 실패하면, THEN THE Persistence SHALL 지금처럼 "Saved files could not be loaded. Changes in this session will not be kept."를 알리고 앱을 연다.
9. FOR ALL Project_Folder 하나와 Standalone_File 기록이 섞인 저장 상태, THE Persistence SHALL 복원 결과에 Project_File만 남기고 Project_File의 이름과 text를 저장 전과 같게 되살린다(왕복 속성, fast-check).

### Requirement 4: 폴더 밖 파일 기능 지우기

**User Story:** 사용자로서, 파일 하나를 따로 여는 기능이 없길 원한다. 그래야 모든 작업이 프로젝트 폴더 안에서 일어난다.

#### Acceptance Criteria

1. THE Workspace_UI SHALL "Open file…" 버튼과 아이콘을 빈 작업 공간 화면, Explorer 머리, Explorer의 프로젝트 안내 영역 어디에도 보이지 않는다.
2. THE Disk_Access SHALL 폴더 선택(`showDirectoryPicker`, 업로드 대체 `webkitdirectory`)만 제공하고, 파일 선택(`showOpenFilePicker`)과 파일 업로드 입력을 제공하지 않는다.
3. IF 사용자가 폴더가 아닌 파일을 끌어 놓으면, THEN THE Disk_Access SHALL 그 파일을 열지 않고 "Drop a folder to open it as the project. Single files cannot be opened."을 알린다.
4. IF 사용자가 폴더와 파일을 섞어 끌어 놓으면, THEN THE Disk_Access SHALL 폴더만 Requirement 2 기준 6, 7로 열고 기준 3의 알림을 보인다.
5. WHILE 사용자가 파일을 끌고 있는 동안, THE Workspace_UI SHALL 끌어 놓기 안내에 "Drop a folder to open it as the project"를 보인다.
6. THE Shared_State SHALL `origin`이 `local` 또는 `user`인 파일을 만들지 않는다.
7. WHEN 사용자가 Example_File을 고치려 하면, THE Workspace_UI SHALL 편집을 받지 않고 "Read-only"를 보인다(가정 P1). THE Shared_State SHALL 예제 사본을 만들지 않는다.
8. THE Explorer SHALL "Opened files" 묶음과 브라우저 전용 파일 묶음을 보이지 않는다.

### Requirement 5: 프로젝트가 없을 때

**User Story:** 사용자로서, 프로젝트를 열기 전에는 무엇을 해야 하는지 바로 알고 싶다.

#### Acceptance Criteria

1. WHILE Project_Folder가 없는 동안, THE Explorer SHALL "No project folder open" 안내와 "Open folder…" 버튼 하나를 보인다.
2. WHILE Project_Folder가 없는 동안, THE Explorer SHALL Example_File 묶음을 읽기 전용으로 보인다(가정 P1).
3. WHILE Project_Folder가 없고 열린 탭이 없는 동안, THE Workspace_UI SHALL "No file is open", "Open folder…" 버튼, "Open a folder in Files, or drop a folder anywhere." 안내를 보인다.
4. WHILE Project_Folder가 없는 동안, THE Workspace_UI SHALL "New file" 동작(탭 바 "+", `Mod+Alt+N`)을 끄거나 숨긴다(가정 P2).
5. WHILE Project_Folder가 없는 동안 사용자가 Example_File을 열면, THE Shared_State SHALL 그 파일을 읽기 전용 탭으로 연다. 브리지가 있으면 START DEBUG와 START는 지금처럼 동작한다.
6. WHEN Project_Folder가 정해지면, THE Shared_State SHALL Example_File 탭을 닫는다.

### Requirement 6: 프로젝트 안 파일 작업 유지

**User Story:** 사용자로서, 프로젝트 폴더 안에서는 지금처럼 파일을 고치고, 저장하고, 만들고, 지우고 싶다.

#### Acceptance Criteria

1. WHEN 사용자가 Writable_Project의 Project_File을 저장하면(`Mod+S` 또는 저장 동작), THE Shared_State SHALL 그 text를 폴더 핸들로 디스크에 쓴다.
2. WHILE Project_Folder가 Read_Only_Project인 동안, THE Workspace_UI SHALL "Read-only: edits are saved in this browser only"를 보이고, 편집을 브라우저 저장소에 두며, Dirty_File에 "Download" 동작을 보인다.
3. WHEN 사용자가 Writable_Project에서 "New file"(Explorer 묶음의 "+", 탭 바 "+", `Mod+Alt+N`)을 고르고 이름을 적으면, THE Disk_Access SHALL 프로젝트 폴더 안에 그 파일을 만들고 폴더를 다시 읽은 뒤 그 파일을 연다(`createFileInFolder`).
4. IF 새 파일 이름이 비었거나, `.c`·`.h`가 아니거나, `/`로 시작하거나, `..`을 담으면, THEN THE Disk_Access SHALL 파일을 만들지 않고 이유를 알린다.
5. WHEN 사용자가 Writable_Project의 Project_File을 지우고 파일 경로를 적은 확인 창에서 확인하면, THE Disk_Access SHALL 디스크에서 그 파일을 지우고 폴더를 다시 읽는다(`deleteFileInFolder`).
6. WHILE Project_Folder가 Read_Only_Project나 Pending_Project인 동안, THE Explorer SHALL 새 파일과 지우기 동작을 끈다.
7. THE Shared_State SHALL Project_Folder 밖으로 풀리는 경로를 읽거나 쓰지 않는다(`isPathContained`).
8. THE Help_Screen SHALL 단축키 목록 B에 "New file in project folder (`Mod+Alt+N`)"와 "Open folder (`Mod+Alt+O`)"를 보인다.

### Requirement 7: 셸 터미널 작업 디렉터리

**User Story:** 사용자로서, 셸 터미널이 프로젝트 폴더에서 열리길 원한다.

#### Acceptance Criteria

1. WHERE 셸이 켜져 있으면(`BOOBUG_SHELL=1`), WHEN Project_Folder가 정해지거나 바뀌면, THE Shell_Bridge SHALL 지금의 폴더 탐색으로 찾은 Project_Folder 경로로 셸을 `cd`한다.
2. WHERE 셸이 켜져 있으면, IF Project_Folder 경로를 찾지 못하거나 Project_Folder가 없으면, THEN THE Shell_Bridge SHALL 개발 서버 폴더에서 셸을 연다.
3. THE Shell_Bridge SHALL 폴더 탐색 요청에 파일 이름과 크기만 받고 파일 text를 받지 않는다.

### Requirement 8: 계약과 확인

**User Story:** 개발자로서, 계약 변경과 검사가 협업 규칙을 지키길 원한다.

#### Acceptance Criteria

1. WHEN `src/state/`의 필드, 타입, export를 지우거나 바꾸면, THE PR SHALL 같은 PR에서 쓰는 곳을 모두 고치고 제목 앞에 `[계약]`을 붙이며 설명에 바뀐 것과 영향받는 곳을 적는다(C1–C3).
2. THE Shared_State SHALL `react`, `three`, `@codemirror/*`, DOM을 import하지 않는다(A1).
3. WHEN 이 spec의 작업이 끝나면, THE 저장소 SHALL `pnpm typecheck`, `pnpm test`, `pnpm build`를 통과한다(S11, Q2).
4. WHEN `src/state/`의 동작을 바꾸면, THE 테스트 SHALL `node:test`로 바뀐 동작을 단언하고, 기존 Standalone_File 관련 테스트는 새 동작을 확인하도록 고치거나 지운다(Q1, Q4).
5. THE Shared_State SHALL 프로젝트를 여러 번 바꾼 뒤에도 Project_Folder가 1개 이하이고, 모든 파일의 origin이 `example`이거나 지금 Project_Folder의 `folder:<id>`임을 fast-check 속성 테스트로 확인받는다.
6. WHEN 바뀐 줄이 400줄을 넘으면(`pnpm-lock.yaml`·생성 파일 제외), THE 작업 SHALL PR을 나눈다(G4).
7. THE README.ko.md와 README.md SHALL "Open file…", 파일 끌어 놓기, "My files" 설명을 지우고 프로젝트 폴더 하나 규칙을 적는다.
