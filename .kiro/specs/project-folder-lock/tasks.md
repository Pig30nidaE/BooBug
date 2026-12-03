# Implementation Plan: project-folder-lock

## Overview

작업 공간을 프로젝트 폴더 하나로 고정한다. 구현은 TypeScript(strict)이고, 테스트는 `node:test`와 fast-check 4.11.0이다.

작업은 design.md의 "PR 나누기 (G4)" 표를 따라 PR 다섯 개로 나눈다. 최상위 작업 1, 3, 5, 7, 9가 각각 PR 하나다. 각 PR은 바뀐 줄이 약 400줄 이하여야 한다(`pnpm-lock.yaml`·생성 파일 제외). `src/state/`를 바꾸는 PR 1–4는 제목 앞에 `[계약]`을 붙이고, 설명에 바뀐 export와 영향받는 곳을 적고, 지운 export를 쓰는 곳을 같은 PR에서 모두 고친다(C1–C3). PR 설명은 `.github/pull_request_template.md`를 채우고(G5), 끝낸 작업의 이 파일 상태를 같은 PR에서 바꾼다(K2).

PR 경계마다 체크포인트(작업 2, 4, 6, 8, 10)에서 `pnpm typecheck`, `pnpm test`, `pnpm build`를 돌린다(S11, Q2). 각 PR은 혼자 컴파일되고 테스트를 통과해야 하므로, 지운 export를 쓰는 테스트 픽스처 정리는 선택 작업이 아니다.

## Tasks

- [x] 1. PR 1 `refactor/drop-user-files` · `[계약] refactor(state): drop user files and example copies`
  - [x] 1.1 `'user'` origin과 예제 사본을 상태 계약과 파일 동작에서 지운다
    - `src/state/types.ts`: `WorkspaceFile.origin`에서 `'user'`를 빼고 `copyOfId`를 지운다(`'local'`은 PR 2에서 지움)
    - `src/state/files/examples.ts`: `createExampleFiles`가 `readOnly: true`를 넣는다
    - `src/state/files/file-ops.ts`: `nextUserId`, `USER_ID_PREFIX`, `newFileName`, `copyName`, `nameTaken`, `createUserFile`, `checkRename`, `renameFileState`, `resolveName`, `checkDelete`, `deleteFileState`, `editOpenFileState`의 예제 사본 분기, `openFileById`의 `copy` 찾기를 지운다. `checkFileName`은 남긴다
    - `src/state/files/file-ops.ts`에 `resolveNewFilePath(raw)`를 더한다. 확장자가 없으면 `.c`를 붙이고, `isSourcePath`, `/` 시작, `..`, `isPathContained`로 거른다. 이유 문구는 `File name is empty.`, `Enter a valid relative .c or .h file path.`를 그대로 쓴다
    - `src/state/files/new-file-template.ts`를 지운다
    - `src/state/source-history.ts`: `acceptedSource`, `hasUnappliedEdits`의 `copyOfId` 비교를 지운다
    - _Requirements: 4.6, 4.7, 6.4, 6.7_

  - [x] 1.2 저장소 코드에서 `'user'` 파일과 `copyOfId`를 지운다
    - `src/state/files/persistence.ts`: `parseStoredFile`의 `isOrigin`이 `'user'`를 받지 않게 하고 `copyOfId` 읽기를 지운다. `mergeLoaded`의 예제 사본 분기를 지운다
    - `src/state/files/idb-persistence.ts`: `saveFile` 레코드에서 `copyOfId`를 뺀다
    - 예전 `'user'` 기록은 이 PR에서는 읽히지 않고 저장소에 남는다. PR 4가 지운다
    - _Requirements: 4.6_

  - [x] 1.3 Explorer 모델과 단축키 목록을 고친다
    - `src/state/files/explorer-model.ts`: `ExplorerGroup.kind`에서 `'user'`를 빼고, `ExplorerEntry.canRename`을 지운다
    - `src/state/shortcut-list.ts`: `Mod+Alt+N` 항목 이름을 `New file in project folder`로 바꾼다. `Open folder`는 그대로 둔다
    - _Requirements: 4.8, 6.8_

  - [x] 1.4 세션 동작과 스토어에서 user 파일 동작을 지운다
    - `src/state/session-actions.ts`: `createFile()`, `renameFile()`, `deleteFile()`을 지운다. `flowResume`의 `copyOfId` 비교(약 350줄)를 `file.id === resume.fileId`로 줄인다
    - `app-store.ts`: `restored` 전에 `createFile`, `deleteFile`, `renameFile`을 막던 감싸기를 지운다
    - _Requirements: 4.6, 8.1_

  - [x] 1.5 화면과 플랫폼에서 user 파일 진입점을 바꾼다
    - `src/platform/local-files.ts`: `createFileInFolder`가 `resolveNewFilePath` 결과로 경로를 검사한다
    - `src/app.tsx`: 빈 화면의 "+ New file"을 지운다. 탭 줄 `onNew`와 에디터 `onNewFile`을 `newProjectFile()`로 바꾼다. 프로젝트가 `readwrite`이면 Explorer와 같은 `window.prompt` 문구로 이름을 받아 `createFileInFolder`를 부르고, 아니면 아무것도 하지 않는다. 에디터 `copyOfId` prop과 코딩 작업대의 `copyOfId` 비교(약 464, 972, 983줄)를 지운다. Explorer props에서 `onCreate`, `onRename`, `onDelete`를 지운다
    - `src/panels/editor/editor.tsx`: `copyOfId` prop과 그 분기(약 301–313줄)를 지운다
    - `src/panels/editor/editor-tabs.tsx`: `canCreate` prop을 더해 "+"를 끄고, title을 `New file in project folder (Mod+Alt+N)`로 바꾼다
    - `src/panels/explorer/explorer.tsx`: 머리의 "New file" 아이콘, `'user'` 묶음, 이름 바꾸기 입력, `confirmDelete`를 지운다
    - _Requirements: 4.7, 5.4, 6.3, 6.4, 6.6_

  - [x] 1.6 기존 테스트를 새 동작에 맞춘다
    - `src/state/files/file-ops.test.ts`: `createUserFile`, 이름 바꾸기, 예제 사본, `user:` id 테스트를 지운다
    - `store.test.ts`, `flow.test.ts`, `coding-targets.test.ts`, `native-run.test.ts`, `project.test.ts`: `'user'` 픽스처를 읽기만 하는 곳은 `'example'`, 편집하는 곳은 `folder:f1`로 바꾼다. `project.test.ts`는 예제를 열었을 때 방 목록이 그 파일 하나에서 나오는지 단언한다
    - `src/state/files/explorer-model.test.ts`: `canRename`과 `'user'` 묶음 단언을 지운다
    - `shortcut-list.test.ts`: B 묶음에 `New file in project folder`(`Mod+Alt+N`)와 `Open folder`(`Mod+Alt+O`)가 있는지 단언한다
    - 단언 없는 테스트를 남기지 않는다(Q4)
    - _Requirements: 6.8, 8.4_

  - [ ]* 1.7 Property 7 속성 테스트를 쓴다
    - **Property 7: 예제는 바뀌지 않는다**
    - 임의 예제와 임의 문자열에 대해 `editOpenFileState`가 같은 참조를 돌려주고 새 파일이 생기지 않는다. `src/state/files/file-ops.test.ts`, `numRuns` 100 이상, 이름 앞에 `Feature: project-folder-lock, Property 7: ...`
    - **Validates: Requirements 4.6, 4.7**

  - [ ]* 1.8 Property 9 속성 테스트를 쓴다
    - **Property 9: 새 파일 경로 검사**
    - `src/a.c`, `lib/b.h` 같은 경로와 `../x.c`, `/x.c`, 빈 문자열, 확장자 없는 이름을 섞어 생성한다. 돌려준 경로는 비어 있지 않고 `.c`·`.h`로 끝나며 `/`로 시작하지 않고 `..`이 없고 `isPathContained`가 참이다. 어기는 입력은 이유와 함께 거절된다. `src/state/files/file-ops.test.ts`
    - **Validates: Requirements 6.4, 6.7**

- [x] 2. 체크포인트: PR 1 확인
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. 바뀐 줄이 400줄을 넘으면 design.md대로 "예제 사본"과 "user 파일"로 PR을 다시 나눈다. Ensure all tests pass, ask the user if questions arise.

- [ ] 3. PR 2 `refactor/drop-local-files` · `[계약] refactor(state): drop files opened outside a folder`
  - [ ] 3.1 `'local'` origin을 지우고 끌어 놓기 분류 함수를 더한다
    - `src/state/types.ts`: `origin`을 `'example' | \`folder:${string}\``로 줄인다
    - `src/state/files/local-sources.ts`: `nextLocalId`, `AddLocalFile`, `addLocalFileState`를 지운다
    - `src/state/files/local-sources.ts`에 `DropKind`, `DropPlan`, `classifyDrop(kinds, names)`를 더한다. design.md 4절 표대로 `open`은 첫 폴더 위치(없으면 null), 문구는 `Only one folder can be the project. Opened <name>.`과 `Drop a folder to open it as the project. Single files cannot be opened.`이며 둘 다 해당하면 한 칸 띄워 잇는다
    - DOM 타입을 import하지 않는다(A1)
    - _Requirements: 2.6, 2.7, 4.3, 4.4, 4.6, 8.2_

  - [ ] 3.2 저장소 코드에서 로컬 파일을 지운다
    - `src/state/files/persistence.ts`: `liveHandleIds`가 `state.folders`의 id만 보게 한다. `savedByStorage`를 지우고 `writePending`의 `stored` 계산과 `finish`의 `savedText` 갱신을 뺀다. `parseStoredFile`이 `folder:*`만 받게 하고 `disk` 변수를 지워 `backing`을 늘 정한다. `mergeLoaded`의 `origin === 'local'` 분기를 지운다
    - _Requirements: 3.6, 3.7, 4.6_

  - [ ] 3.3 Explorer 모델과 세션 동작에서 로컬 파일을 지운다
    - `src/state/files/explorer-model.ts`: `ExplorerGroup.kind`를 `'examples' | 'folder'`로 줄이고 `LOCAL_LABEL`과 `'local'` 묶음을 지운다. 폴더 묶음이 있으면 예제 묶음을 숨기는 규칙은 그대로 둔다
    - `src/state/session-actions.ts`: `addLocalFile()`과 `NewLocalFile`을 지운다
    - _Requirements: 1.4, 4.8, 5.1, 5.2_

  - [ ] 3.4 플랫폼과 화면에서 파일 열기를 지운다
    - `src/platform/local-files.ts`: `openFiles`, `openFileHandle`, `openPlainFiles`, `showOpenFilePicker` 타입, `fileHandleFor`의 `'local'` 분기, `ONLY_SOURCES` 문구, 파일 업로드 입력을 지운다. `openDropped`가 이벤트 안에서 모든 항목의 핸들·entry를 먼저 받은 뒤, 종류와 이름을 `classifyDrop`에 넘기고 `open` 항목만 폴더로 열며 `notice`를 `actions.setNotice`로 보인다
    - `src/app.tsx`: 빈 화면(약 307–313줄)의 "Open file…"을 지우고 "Open folder…" 버튼과 `Open a folder in Files, or drop a folder anywhere.`를 둔다. 끌어 놓기 카드(약 206줄) 둘째 줄을 `Drop a folder to open it as the project`로 바꾼다. Explorer props에서 `onOpenFiles`를 지운다
    - `src/panels/explorer/explorer.tsx`: 머리와 CTA의 "Open file…", `'local'` 묶음 처리를 지운다. CTA 문구 `No project folder open`과 "Open folder…" 버튼은 그대로 둔다
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.8, 5.1, 5.3_

  - [ ] 3.5 기존 테스트를 새 동작에 맞춘다
    - `src/state/files/local-sources.test.ts`: `addLocalFileState` 테스트를 지운다
    - `src/state/files/persistence.test.ts`: `'local'`·`'user'` 복원 테스트를 지우고, 그 기록이 상태에 들어오지 않는지 단언하는 테스트로 바꾼다. 저장 실패 알림(3.8) 테스트는 유지한다
    - `src/state/files/explorer-model.test.ts`: `'local'` 묶음 단언을 지운다
    - 그 밖에 `'local'` 픽스처를 쓰는 테스트를 `folder:f1`이나 `'example'`로 바꾼다
    - _Requirements: 3.8, 8.4_

  - [ ]* 3.6 Property 8 속성 테스트를 쓴다
    - **Property 8: 끌어 놓기 분류**
    - 임의 `'directory' | 'file'` 배열과 이름에 대해 `open`은 첫 폴더 위치이고, `notice`는 폴더가 정확히 하나이고 파일이 없을 때만 null이다. `src/state/files/local-sources.test.ts`
    - **Validates: Requirements 2.6, 2.7, 4.3, 4.4**

  - [ ]* 3.7 끌어 놓기 문구 단위 테스트를 쓴다
    - 폴더 두 개, 파일만, 폴더와 파일 섞음의 `notice`가 design.md "새 문구" 표와 글자까지 같은지 단언한다. `src/state/files/local-sources.test.ts`
    - _Requirements: 2.7, 4.3_

  - [ ]* 3.8 Property 10 속성 테스트를 쓴다
    - **Property 10: Explorer 묶음**
    - 임의 파일 목록과 폴더 0–1개에 대해 `buildExplorerGroups`는 폴더가 있으면 폴더 묶음 하나만, 없으면 예제 묶음만 돌려준다. `'user'`·`'local'` 묶음이 없고, 접근이 `readwrite`가 아니면 `canCreate`와 모든 `canDelete`가 거짓이다. `src/state/files/explorer-model.test.ts`
    - **Validates: Requirements 1.4, 4.8, 5.1, 5.2, 6.6**

- [ ] 4. 체크포인트: PR 2 확인
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. 바뀐 줄이 약 400줄 이하인지 본다. Ensure all tests pass, ask the user if questions arise.

- [ ] 5. PR 3 `feat/one-project-folder` · `[계약] feat(state): replace the project when a folder opens`
  - [ ] 5.1 프로젝트 바꾸기 순수 함수를 만든다
    - `src/state/files/local-sources.ts`에 `projectFolder(state)`, `replaceBlockers(state)`를 더한다
    - `addFolderState`를 `replaceProjectState(state, ctrl, folder)`로 바꾼다. 순서: 새 폴더 id를 지우기 전 상태의 `nextFolderId`로 구함 → 지금 폴더를 `closeFolderState`로 닫음 → 모드가 `'debug'`·`'flow'`면 `mode: 'edit'`, `debugFileId: null`, `flowResume: null` → 예제 탭을 늘 닫음 → 새 폴더 항목과 파일을 넣고 `entryFile`을 엶
    - `src/state/types.ts`: `folders` 주석에 "항목은 0개 또는 1개, 다른 폴더를 열면 바뀜"을 적는다
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 2.1, 2.2, 2.5, 5.6_

  - [ ] 5.2 세션 동작을 `openProject`로 바꾸고 복원 중에는 막는다
    - `src/state/session-actions.ts`: `addFolder(folder, handle)`를 `openProject(folder, handle)`로 바꾸고 `replaceProjectState`를 부른다. 핸들은 새 id로 `setHandle`한다
    - `app-store.ts`: `restored` 전에는 `openProject`를 막고 `Restoring saved files. Try again in a moment.`을 `setNotice`로 보인다
    - `addFolder`를 쓰는 곳을 모두 고친다(C2)
    - _Requirements: 1.2, 2.1, 2.4, 8.1_

  - [ ] 5.3 플랫폼에서 폴더 열기를 바꾸기로 잇는다
    - `src/platform/local-files.ts`에 `ProjectSwitch`와 `connectProjectSwitch(hooks)`를 더한다
    - `openDirectoryHandle(handle)`: 지금 프로젝트와 `isSameEntry`면 `reconnectFolder(id, false)`로 다시 읽고 끝낸다. `replaceBlockers`가 있으면 `Open "<new>" as the project? <n> file(s) in "<old>" have edits not written to disk; they will be lost.`로 `window.confirm`하고 취소하면 끝낸다. 그 뒤 폴더를 읽고, 성공하면 `hooks.leaveRun()`과 `actions.openProject(...)`를 부른다
    - 업로드(`webkitdirectory`)와 핸들 없는 끌어 놓기는 늘 바꾸기로 보고 확인·`leaveRun`·`openProject` 순서를 같게 쓴다
    - `src/app.tsx`: 시작할 때 `connectProjectSwitch({ leaveRun })`을 부른다. `leaveRun`은 `mode === 'debug'`면 `onStopDebug()`, `'flow'`면 `actions.stopFlow()`
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 7.1_

  - [ ] 5.4 기존 폴더 테스트를 `replaceProjectState`로 바꾼다
    - `src/state/files/local-sources.test.ts`: `addFolderState` 테스트를 `replaceProjectState`로 바꾸고, 다른 폴더를 열면 이전 폴더 파일·탭이 없고 새 폴더 id가 이전 id와 다른지 단언한다
    - `addFolder`를 부르던 다른 테스트를 `openProject`로 바꾼다
    - _Requirements: 2.1, 8.4_

  - [ ]* 5.5 Property 1 속성 테스트를 쓴다
    - **Property 1: 프로젝트 폴더는 하나 이하**
    - `replaceProjectState`, 같은 폴더 `mergeFolderScan`, `closeFolderState`, `openFileById`, `closeTabState`, `editOpenFileState`의 임의 순서 뒤 매 단계 I1–I5를 단언한다. 새 파일 `src/state/files/project-invariants.test.ts`
    - **Validates: Requirements 1.1, 1.2, 4.6, 8.5**

  - [ ]* 5.6 Property 2 속성 테스트를 쓴다
    - **Property 2: 바꾸면 이전 프로젝트가 남지 않는다**
    - 모드 edit/debug/flow와 임의 새 폴더에 대해 이전 폴더 파일·탭·`parked`·예제 탭이 없고, `mode === 'edit'`, `debugFileId`와 `flowResume`이 null, 새 id가 이전 id와 다르고, `.c`가 있으면 `openFileId === entryFile(...)`이다. `closeFolderState`도 확인한다. 새 파일 `src/state/files/project-replace.test.ts`
    - **Validates: Requirements 1.3, 1.6, 2.1, 2.5, 5.6**

  - [ ]* 5.7 Property 3 속성 테스트를 쓴다
    - **Property 3: 바꾸기 확인 개수**
    - `replaceBlockers(state)`가 프로젝트 파일 중 `text !== savedText`인 것과 정확히 같고, 예제는 들어가지 않으며, 프로젝트가 없으면 빈 목록이다. `src/state/files/local-sources.test.ts`
    - **Validates: Requirements 2.2**

  - [ ]* 5.8 Property 4 속성 테스트를 쓴다
    - **Property 4: 같은 폴더 다시 읽기는 편집을 지킨다**
    - 임의 프로젝트 상태와 새 스캔에 대해 `mergeFolderScan`이 폴더 id를 지키고, 편집 중 파일의 `text`는 그대로·`savedText`만 디스크 내용, 편집 없는 파일은 디스크 내용이 되며 I1–I5를 지킨다. `src/state/files/local-sources.test.ts`
    - **Validates: Requirements 2.3**

- [ ] 6. 체크포인트: PR 3 확인
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. `boundaries.test.ts`가 A1을 지키는지 본다. Ensure all tests pass, ask the user if questions arise.

- [ ] 7. PR 4 `fix/migrate-stored-workspace` · `[계약] fix(state): clean up stored files from older versions`
  - [ ] 7.1 예전 저장 상태 정리 계획을 만든다
    - `src/state/files/persistence.ts`: `LoadedWorkspace.legacyFileIds`, `legacyFileId(value)`, `RestorePlan`, `planRestore(loaded)`를 더한다. 규칙은 design.md 9절(가정 P4로 폴더 하나 고름, 레거시·다른 폴더 파일과 핸들을 지울 목록에, 탭·`openFileId`에서 지운 id 뺌)
    - `purgeStale(persistence, plan)`을 더한다. `deleteFile`, `deleteFolderHandle`을 부르고 `rewriteLayout`이면 `saveFolderSources`, `saveOpenTabs`, `saveOpenFileId`를 쓴다. 실패는 `console.warn`만 한다
    - `restoreWorkspace`를 `loadAll` → `planRestore` → `mergeLoaded(state, ctrl, plan.kept)` → `purgeStale` 순서로 바꾼다. 읽기 실패는 지금처럼 `LOAD_FAILED_NOTICE`
    - `mergeLoaded`: 지금 상태에 폴더가 있으면 저장된 폴더를 넣지 않는다. 폴더가 들어오면 예제 탭을 닫고 `restoreTabs`를 부른다. 핸들은 `kept.folders`만 등록한다
    - _Requirements: 3.1, 3.4, 3.5, 3.6, 3.7, 3.8, 5.6_

  - [ ] 7.2 저장소 구현이 예전 기록 id를 돌려주게 한다
    - `src/state/files/idb-persistence.ts`: `loadAll`이 `parseStoredFile`이 null인 레코드에 `legacyFileId`를 불러 `legacyFileIds`에 모은다. `DB_VERSION`과 object store는 그대로 둔다
    - `src/state/files/memory-persistence.ts`: `legacy: Map<string, unknown>`을 더하고 `loadAll`이 그 키를 `legacyFileIds`로 돌려주며, `deleteFile`이 `legacy`에서도 지운다
    - _Requirements: 3.6, 3.7_

  - [ ] 7.3 복원 테스트를 정리 동작에 맞춘다
    - `src/state/files/persistence.test.ts`: 3.5에서 바꾼 테스트를 "예전 `'user'`·`'local'` 기록과 `local:<n>` 핸들이 복원 뒤 저장소에서 지워지고 탭 목록에서 빠진다"로 바꾼다. 폴더 두 개가 저장된 경우 P4 규칙으로 하나가 남는지 단언한다. 저장 실패 알림 테스트는 유지한다
    - _Requirements: 3.5, 3.6, 3.7, 3.8, 8.4_

  - [ ]* 7.4 Property 5 속성 테스트를 쓴다
    - **Property 5: 저장 왕복**
    - 프로젝트 폴더 하나(`readwrite`·`readonly`)와 임의 편집·탭을 autosave로 `createMemoryPersistence`에 쓰고(`flush`) 새 초기 상태에 `restoreWorkspace`하면, 프로젝트 파일 id·이름·`path`·`text`와 탭 순서가 같고 폴더가 하나(`readwrite`는 `prompt`, `readonly`는 그대로)다. 폴더를 바꾼 뒤 `flush`하면 이전 폴더의 파일 기록·핸들·폴더 정보가 없다. 레거시 기록을 섞어도 프로젝트 파일만 남는다. 새 파일 `src/state/files/persistence-roundtrip.test.ts`
    - **Validates: Requirements 2.4, 3.1, 3.4, 3.9**

  - [ ]* 7.5 Property 6 속성 테스트를 쓴다
    - **Property 6: 예전 저장 상태 정리**
    - 폴더 0–4개, 폴더 파일, `legacyFileIds`, `f<n>`·`local:<n>` 핸들, 임의 탭을 가진 `LoadedWorkspace`에 대해 design.md 9절의 조건(폴더 ≤ 1, P4 선택, 남긴 파일과 지울 파일이 겹치지 않고 합치면 전부, 핸들 분리, 탭은 남긴 파일만, 멱등)과 `mergeLoaded` 결과의 I1–I5를 단언한다. 새 파일 `src/state/files/restore-plan.test.ts`
    - **Validates: Requirements 3.5, 3.6, 3.7**

- [ ] 8. 체크포인트: PR 4 확인
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인한다. Ensure all tests pass, ask the user if questions arise.

- [ ] 9. PR 5 `docs/one-project-folder` · `docs: describe the one project folder rule`
  - [ ] 9.1 README.ko.md를 고친다
    - "Open file…", 파일 끌어 놓기, "My files"(브라우저 전용 파일) 설명을 지운다
    - 사용법에 프로젝트 폴더 하나 규칙을 적는다: Open folder(`Mod+Alt+O`)나 폴더 끌어 놓기로 연 폴더가 프로젝트, 다른 폴더를 열면 바뀜(쓰지 않은 편집이 있으면 확인), 새로 고침 뒤 유지(Grant access), 예제는 읽기 전용, New file(`Mod+Alt+N`)은 프로젝트 폴더 안에만, 셸 터미널은 프로젝트 폴더에서 뜸
    - _Requirements: 8.7_

  - [ ] 9.2 README.md를 같은 내용으로 고친다
    - 9.1과 같은 항목을 영어로 고친다
    - _Requirements: 8.7_

  - [ ] 9.3 `workspace-tools` 요구사항에 대체 표시를 단다
    - `.kiro/specs/workspace-tools/requirements.md`의 요구사항 2.3–2.6, 3.1, 3.12, 3.18, 4.31, 12.10 옆에 "project-folder-lock이 대체"를 적는다. 본문은 지우지 않는다
    - _Requirements: 8.7_

- [ ] 10. 최종 체크포인트
  - `pnpm typecheck`, `pnpm test`, `pnpm build`가 통과하는지 확인하고, 이 파일에서 끝낸 작업의 상태가 바뀌었는지 본다(K2). Ensure all tests pass, ask the user if questions arise.

## Notes

- `*`가 붙은 작업은 선택 테스트다. 속성 테스트는 fast-check 4.11.0, `node:test`, `numRuns` 100 이상이고, 이름 앞에 `Feature: project-folder-lock, Property <n>: <제목>`을 단다.
- 기존 테스트를 고치는 1.6, 3.5, 5.4, 7.3은 선택이 아니다. 지운 export를 쓰는 테스트가 남으면 그 PR이 `pnpm typecheck`를 통과하지 못한다.
- PR 1–2가 들어가고 PR 4가 들어가기 전에는 예전 `'user'`·`'local'` 기록이 읽히지 않은 채 저장소에 남는다. 해는 없고 PR 4가 지운다.
- 셸 터미널(`server/bridge/terminal.ts`, `plugin.ts`)은 코드를 바꾸지 않는다(요구사항 7). 폴더가 하나가 되면 `app.tsx`의 `workingFolder`가 그 폴더를 보낸다.
- 브라우저에서만 확인할 수 있는 것(File System Access API, 확인 창 취소, Grant access, live LLDB 중 폴더 바꾸기, 셸 `pwd`, 화면 문구)은 자동 테스트 작업이 아니다. design.md "속성으로 하지 않는 것" 표대로 각 PR의 캡처와 수동 확인으로 한다(G5).
- 가정 P1–P4는 리뷰에서 사용자가 확정한다. 바뀌면 해당 작업(예제 읽기 전용은 1.1, 1.5, New file 동작은 1.5, 예전 폴더 선택은 7.1)을 고친다.
- Kiro는 PR을 혼자 merge하지 않는다. 작성자가 읽고 이해한 뒤 올린다(K3).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["1.5"] },
    { "id": 3, "tasks": ["1.6"] },
    { "id": 4, "tasks": ["1.7"] },
    { "id": 5, "tasks": ["1.8"] },
    { "id": 6, "tasks": ["2"] },
    { "id": 7, "tasks": ["3.1"] },
    { "id": 8, "tasks": ["3.2", "3.3"] },
    { "id": 9, "tasks": ["3.4"] },
    { "id": 10, "tasks": ["3.5"] },
    { "id": 11, "tasks": ["3.6", "3.8"] },
    { "id": 12, "tasks": ["3.7"] },
    { "id": 13, "tasks": ["4"] },
    { "id": 14, "tasks": ["5.1"] },
    { "id": 15, "tasks": ["5.2"] },
    { "id": 16, "tasks": ["5.3"] },
    { "id": 17, "tasks": ["5.4", "5.5", "5.6"] },
    { "id": 18, "tasks": ["5.7"] },
    { "id": 19, "tasks": ["5.8"] },
    { "id": 20, "tasks": ["6"] },
    { "id": 21, "tasks": ["7.1"] },
    { "id": 22, "tasks": ["7.2"] },
    { "id": 23, "tasks": ["7.3", "7.4", "7.5"] },
    { "id": 24, "tasks": ["8"] },
    { "id": 25, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 26, "tasks": ["10"] }
  ]
}
```
