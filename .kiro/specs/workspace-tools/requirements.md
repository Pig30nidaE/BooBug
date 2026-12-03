# Requirements Document

## 결정된 항목

2026-11-24에 사람이 정했다. 아래 결정대로 설계하고 요구사항에 반영했다.

| # | 결정할 것 | 결정 | 영향 요구사항 |
|---|---|---|---|
| O1 | 폴더 쓰기와 브라우저 지원 범위 | Chrome·Edge는 디스크에 저장한다. 나머지 브라우저는 읽기 전용이고 내려받기를 제공한다 | 요구사항 3 |
| O2 | 작업 공간 파일 저장소 | IndexedDB. 폴더 핸들도 IndexedDB에만 저장할 수 있다 | 요구사항 2, 3 |
| O3 | `.h` 파일을 탐색기에 보일지 | 목록에 보이고, 열면 읽기 전용이다 | 요구사항 3 |
| O4 | 폴더를 열 때 나열하는 최대 크기 | 파일 500개, 총 5 MB. 넘으면 나머지를 건너뛰고 알린다 | 요구사항 3 |
| O5 | `src/` 폴더 나누기 시점 | 이 spec의 첫 작업으로 나눈 뒤 기능을 더한다 | 요구사항 11 |
| O7 | 자동 저장 간격 | 입력이 멈춘 뒤 500 ms | 요구사항 2 |
| - | "Step in" 정의 | 호출 문장에서만 함수 안으로 들어가고, 호출이 아니면 "Step"과 같다 | 요구사항 5 |
| E | 에디터 단축키 | 목록 A(CodeMirror 기본)와 목록 B(저장, 브레이크포인트, 새 파일, 파일 닫기, 폴더 열기)를 정했다. 모두 에디터에 키보드 포커스가 있을 때만 동작한다. 요구사항 4 기준 28–32 | 요구사항 4, 9 |
| - | 파일·폴더 작업 순서 | 에디터와 함께 진행한다 (2026-11-24 결정) | tasks.md |

## 열린 항목

| # | 결정할 것 | 상태 | 영향 요구사항 |
|---|---|---|---|
| O6 | 디버거 단축키(Step over, Step in, Step out, Continue)와 진행/탐색 모드 전환 키 | (2026-11-29) 코드는 안 3으로 구현했다(커밋 48b4440): `F5` Continue, `F10` Step over, `F11` Step in, `Shift+F11` Step out, `F2` 진행/탐색 전환, 콘솔 명령 `c`/`n`/`s`/`finish`. Debug 모드에서만 동작한다. 사람 확인이 끝나면 "대기" 표시를 지운다. 아래 "O6 선택지" 참조. 에디터 단축키 목록 A·B와 겹치면 안 되고, `Mod+Enter`(CodeMirror `insertBlankLine`)와 `Mod+Shift+\`(짝 괄호 이동)는 쓰지 않는다. 이전에 제안한 `Mod+\`, `Mod+'`, `Mod+;`, `Mod+Shift+;`, `Mod+Shift+\`는 철회했다 | 요구사항 1, 5, 9 |

### O6 선택지

| 안 | 내용 | 주의 |
|---|---|---|
| 1 | `F5` Continue, `F10` Step over, `F11` Step in, `Shift+F11` Step out (옛 앱과 같음) | 일부 브라우저는 `F11` 전체 화면을 막지 못할 수 있다. macOS는 F 키에 `fn`이 필요하다. `F5`는 새로고침이므로 `preventDefault`가 필요하다 |
| 2 | LLDB 방식 콘솔 명령 `c` / `n` / `s` / `finish` | 콘솔에 입력 칸이 있어야 한다(요구사항 6 기준 10과 같은 입력 칸을 쓸 수 있다) |
| 3 | 1과 2를 모두 제공 | 두 방식이 같은 액션을 부른다 |

진행/탐색 모드 전환 키도 O6에서 함께 정한다. 정하기 전에는 모드 전환을 버튼으로만 한다.

## Introduction

BooBug의 게임 화면을 뺀 작업 도구를 만든다. 코드를 쓰고, 실행하고, 실행 상태를 들여다보는 도구다. 파일 탐색기, 에디터, 실행 툴바, 콘솔, 수첩(디버그 패널), 타임라인, 도움말이 여기에 든다. 맵(Phaser) 그리기, 캐릭터, 함정 효과는 범위 밖이다. 나중에 게임이 같은 상태를 읽고 따라갈 수 있도록 연결 지점만 남긴다.

공통 원칙은 "상태는 한 곳에 둔다"이다. 소스 텍스트, 열린 파일, 현재 실행 위치, 실행된 줄, 변수, 호출 스택, 힙 할당 목록, 브레이크포인트, 출력, 종료 결과를 `src/state/`가 가진다. 에디터, 콘솔, 수첩, 타임라인, 탐색기, 나중의 게임은 그 상태를 읽고, 바꿀 때는 상태에 요청한다.

현재 해석기는 `int` 함수·매개변수·호출·`return`, `int` 선언과 대입, `+ - * / %`, 비교, 괄호, `if`/`else`, `while`, 흉내 `malloc`/`free`, `//` 주석만 지원한다. 포인터, NULL, 배열, `++`/`--`, `printf`/`scanf`, `for`가 필요한 표시는 `interpreter-pointers` spec이 해석기에 기능을 더한 뒤에 켠다. 그런 요구사항은 "해석기가 X를 제공하면"으로 쓰고 의존을 밝힌다. 의존하는 기능이 없을 때 그 표시는 나타나지 않고, 나머지 기능은 그대로 동작한다.

기존 55개 테스트는 계속 통과해야 한다. 화면 문구는 영어다(S9).

## Glossary

- **Workspace_UI**: 패널 배치와 크기를 맡는 화면 조립 부분(`src/app.tsx`와 `src/panels/`).
- **Shared_State**: `src/state/`가 가진 공통 상태와 그 변경 요청 함수. 소스, 열린 파일, 실행 기록, 선택한 단계, 브레이크포인트, 출력, 종료 결과를 포함한다.
- **Panel**: 에디터, 콘솔, 수첩, 타임라인, 탐색기 중 하나. 맵 영역은 Panel이 아니다.
- **Map_Area**: 게임 맵이 들어가는 영역. 닫을 수 없다.
- **Editor**: CodeMirror 6 기반 코드 편집 패널.
- **Explorer**: 작업 공간 파일을 나무 모양으로 보여 주는 패널.
- **Console**: 프로그램 출력과 종료 결과를 보여 주는 패널.
- **Notebook**: 변수, 호출 스택, 힙 장부를 보여 주는 디버그 패널.
- **Timeline**: 되감기 막대와 이벤트 점을 보여 주는 패널.
- **Toolbar**: 실행 버튼 묶음(Run to end, Step, Step in, Step out, Continue, Reset, Resume with edits).
- **Help_Screen**: 지원하는 C 범위를 보여 주는 화면.
- **Interpreter**: `src/interp/`의 C 해석기.
- **Snapshot**: 한 단계가 끝난 뒤의 실행 상태. 호출 스택, 변수, 힙을 가진다.
- **Run_Log**: Snapshot의 순서 있는 기록.
- **Selected_Step**: 화면이 보여 주는 Run_Log의 단계.
- **Breakpoint**: 실행을 멈출 줄. 줄 번호로 식별한다.
- **Executed_Line**: 현재 Run_Log의 Selected_Step까지 실행된 적 있는 줄.
- **Workspace_File**: 작업 공간에 속한 `.c` 또는 `.h` 파일. 예제, 사용자가 만든 파일, 열린 폴더의 파일이 있다.
- **Folder_Source**: 사용자가 고른 로컬 폴더에서 온 파일 묶음.
- **Writable_Folder**: 쓰기 권한을 받은 Folder_Source(File System Access API의 핸들).
- **Read_Only_Folder**: 쓰기 권한이 없는 Folder_Source(`webkitdirectory` 업로드 또는 권한 거절).
- **Run_Event**: 실행 중 일어나는 사건. `call`, `return`, `malloc`, `free`, `error`, `exit`이 있다.
- **Interpreter_Pointers**: 포인터, NULL, 배열, `printf` 등을 더하는 `interpreter-pointers` spec.
- **Mod**: Windows·Linux에서 Ctrl 키, macOS에서 Cmd 키.
- **Narrow_Window**: 너비 600 px 이상 1280 px 이하인 브라우저 창.

## Requirements

### Requirement 1: 작업 공간 배치

**User Story:** As a learner, I want to show, hide and resize each panel, so that I can fit the tools to my window while the map stays visible.

#### Acceptance Criteria

1. THE Workspace_UI SHALL provide one toggle per Panel (Editor, Console, Notebook, Timeline, Explorer) that opens or closes that Panel without affecting the other Panels.
2. THE Workspace_UI SHALL keep the Map_Area visible in every Panel open/close combination.
3. WHEN the user drags the border between two Panels or between a Panel and the Map_Area, THE Workspace_UI SHALL resize them to follow the pointer and keep each at or above a minimum size of 120 px.
4. WHEN the user uses the mode toggle (a button, and the key fixed by open item O6), THE Workspace_UI SHALL switch between progress mode (Map_Area at least 60% of the window width, Editor narrowed) and explore mode (Editor at least 60% of the window width, Map_Area narrowed).
5. WHILE the window width is within the Narrow_Window range, THE Workspace_UI SHALL show the Editor and the Map_Area side by side with non-overlapping bounding boxes, each with width greater than 0 and inside the viewport.
6. WHEN the window width changes, THE Workspace_UI SHALL recompute Panel sizes so that criterion 5 holds without a page reload.
7. THE Workspace_UI SHALL size the code Panel with a proportional or flexible width, not a fixed 480 px width.
8. WHEN the application first loads in a 713 x 915 px window, THE Workspace_UI SHALL place `.cm-editor` with left edge at or below 713 px minus its own width, width greater than 0, and the Phaser canvas left edge at 0 or greater (regression of the observed defect: `.cm-editor` left 723 and width 0, canvas left -57 and width 760).
9. IF a Panel size from a previous layout would violate criterion 5 for the current window, THEN THE Workspace_UI SHALL replace that size with a default that satisfies criterion 5.

### Requirement 2: 예제와 파일 열기, 자동 저장

**User Story:** As a learner, I want to start from an example or a new file and keep my work, so that I never lose code after a reload.

#### Acceptance Criteria

1. THE Workspace_UI SHALL list the examples from `examples/interp/` (the current prototype example and the leak example) in an example list.
2. WHERE the Interpreter provides NULL support (Interpreter_Pointers), THE Workspace_UI SHALL add a NULL example to the example list.
3. WHEN the user chooses an example, THE Shared_State SHALL open it as a Workspace_File and THE Editor SHALL show its text. (project-folder-lock이 대체)
4. WHEN the user chooses "New file", THE Shared_State SHALL create a Workspace_File whose text is an empty `main` template (`int main() { return 0; }` split over lines, one statement per line) and THE Editor SHALL show it. (project-folder-lock이 대체)
5. WHEN the Editor text changes, THE Shared_State SHALL write the text of that Workspace_File to IndexedDB within 500 ms after the last change. (project-folder-lock이 대체)
6. WHEN the application is loaded again, THE Shared_State SHALL restore each stored Workspace_File text and the open file selection. (project-folder-lock이 대체)
7. IF browser storage rejects a write, THEN THE Workspace_UI SHALL show the notice "Could not save. Download the file to keep your work." and keep the in-memory text.
8. THE Workspace_UI SHALL NOT overwrite an example's original text; WHEN the user edits an example, THE Shared_State SHALL keep the edit as a separate stored copy.

### Requirement 3: 파일 탐색기와 폴더 열기

**User Story:** As a learner, I want a file explorer and the ability to open a local folder, so that I can work on my own C files.

#### Acceptance Criteria

1. THE Explorer SHALL list Workspace_Files as a tree grouped by origin: examples, files the user created, and each opened Folder_Source. (project-folder-lock이 대체)
2. THE Workspace_UI SHALL let the user open and close the Explorer like any other Panel (Requirement 1, criterion 1).
3. WHEN the user selects a `.c` Workspace_File in the Explorer, THE Shared_State SHALL set it as the open file and THE Editor SHALL show its text.
4. WHEN the user chooses "Open folder…" and the browser provides `showDirectoryPicker` (Chrome, Edge), THE Workspace_UI SHALL request read and write permission, and WHEN permission is granted, THE Explorer SHALL show that folder as a Writable_Folder.
5. WHEN the user chooses "Open folder…" and the browser does not provide `showDirectoryPicker`, THE Workspace_UI SHALL open a folder upload input (`webkitdirectory`) and THE Explorer SHALL show the chosen folder as a Read_Only_Folder.
6. WHILE a Read_Only_Folder is shown, THE Explorer SHALL display the label "Read-only: edits are saved in this browser only" next to that folder.
7. WHEN the user opens a Folder_Source, THE Explorer SHALL list its `.c` files and, its `.h` files, and SHALL NOT list other file types.
8. WHEN the user opens a `.h` file, THE Editor SHALL show it as read-only with the notice "Header files are shown but not run."
9. IF a Folder_Source contains more files or bytes than the limit of 500 files or 5 MB in total, THEN THE Explorer SHALL list files up to the limit and show the notice "Showing the first N files; the rest were skipped."
10. WHEN the user saves a Workspace_File of a Writable_Folder (for example with `Mod+S`, Requirement 4, criterion 30), THE Shared_State SHALL write the text to that file on disk through the folder handle.
11. IF a Workspace_File belongs to a Read_Only_Folder or write permission was denied, THEN THE Workspace_UI SHALL keep the edit in browser storage and offer a "Download" action that downloads the file text.
12. WHEN the user creates, renames or deletes a Workspace_File in a Writable_Folder or in the user-created group, THE Shared_State SHALL apply the change to the Explorer and to storage; IF the target is in a Read_Only_Folder or in the examples group, THEN THE Explorer SHALL disable those actions. (project-folder-lock이 대체)
13. WHEN the user deletes a Workspace_File, THE Workspace_UI SHALL ask for confirmation naming the file before deleting.
14. THE Shared_State SHALL use the text of the open `.c` file as the only program source for running.
15. WHEN the open file contains `#include` or other features outside the supported C range, THE Editor SHALL show the unsupported-feature warning of Requirement 4, criterion 3 and THE Workspace_UI SHALL leave the file openable and editable.
16. WHILE a Workspace_File text differs from its last saved or loaded text, THE Explorer SHALL show an unsaved-changes dot next to that file name.
17. WHEN the user opens another Workspace_File, THE Shared_State SHALL keep the previous file's edits unchanged and available when the user reopens it.
18. WHEN the application is loaded again, THE Shared_State SHALL restore the last workspace: stored files, open file, and Folder_Source groups. (project-folder-lock이 대체)
19. WHEN the application is loaded again and a stored folder handle exists, THE Workspace_UI SHALL query its permission; IF permission is not granted, THEN THE Explorer SHALL show the folder with a "Grant access" action and not read any file until the user chooses it.
20. IF the browser keeps no folder handle (fallback upload), THEN THE Explorer SHALL show the folder name with the notice "Open the folder again to restore it." and keep the stored edits.
21. THE Shared_State SHALL read only files inside the folder the user picked and SHALL reject any path that resolves outside that folder.
22. THE application SHALL send no file text or file name to any server.

### Requirement 4: 에디터

**User Story:** As a learner, I want the editor to help me write valid code and to show the run state on the code, so that I can connect lines with behavior.

#### Acceptance Criteria

1. WHEN the user presses Enter inside a `{ }` block, THE Editor SHALL indent the new line by 2 spaces relative to the block's opening line.
2. WHEN the caret is next to a bracket `(`, `)`, `{`, `}`, `[` or `]`, THE Editor SHALL highlight that bracket and its matching bracket.
3. WHEN the source contains a construct outside the supported C range, THE Editor SHALL underline it in a warning color and show the reason at that position (for example "`for` is not supported yet").
4. IF the Interpreter's parser returns a syntax error, THEN THE Editor SHALL underline the error position in red and show the error message at that line.
5. WHEN the source changes, THE Editor SHALL update the underlines within 500 ms and remove an underline when its cause is gone.
6. THE Editor SHALL show Executed_Lines at normal brightness and lines not yet executed dimmed, according to the Selected_Step.
7. WHEN the user selects another step, THE Editor SHALL update the bright and dim lines to the Executed_Lines of that step.
8. WHILE execution is paused at a step, THE Editor SHALL show at the end of each line that holds a variable use, in gray, the current values of that line's variables in the form `n = n + 1;  // n = 3`. With the current Interpreter, THE Editor SHALL show only `int` variables of the current frame.
9. WHERE the Interpreter provides NULL, uninitialized and freed states (Interpreter_Pointers), THE Editor SHALL show those values in the warning color (for example `// p = NULL`).
10. WHEN the user clicks the gutter next to a line number, THE Shared_State SHALL toggle a Breakpoint on that line and THE Editor SHALL show or hide a red dot ("on" marker) in the gutter.
11. WHEN an edit adds or removes lines above a Breakpoint, THE Shared_State SHALL move that Breakpoint with its statement; IF the statement no longer exists, THEN THE Shared_State SHALL remove that Breakpoint.
12. WHEN the next line to run changes, THE Editor SHALL scroll that line into view if it is outside the visible range.
13. WHILE the program has a runtime error, THE Editor SHALL mark the error line with the existing orange band, an error mark in the gutter, and a one-line explanation of the error at that line.
14. WHEN the user types `(`, `{`, `[` or `"`, THE Editor SHALL insert the matching closing character after the caret.
15. WHEN the user presses `Mod+/`, THE Editor SHALL toggle the `//` line comment on the selected lines.
16. WHEN the user presses `Mod+F`, THE Editor SHALL open find and replace.
17. THE Editor SHALL highlight the line that holds the caret.
18. WHEN the user presses `Mod+Z` or `Mod+Shift+Z`, THE Editor SHALL undo or redo the last edit.
19. WHEN a line has a syntax error or an unsupported-feature warning, THE Editor SHALL show a mark in the gutter of that line, in red for an error and in the warning color for a warning.
20. THE Editor SHALL highlight the next line to run with the existing green band.
21. WHILE a run exists, THE Editor SHALL accept edits, and THE Editor SHALL mark the lines changed since the run started.
22. WHILE the Editor text differs from the source of the run, THE Editor SHALL show the notice "Editor has unapplied edits" with a link that performs "Resume with edits".
23. WHEN the caret position or the selection changes, THE Editor SHALL report the caret line and the selected line or variable to the Shared_State (Requirement 10, criterion 3).
24. WHEN the user clicks a call stack entry in the Notebook, THE Editor SHALL move the caret to that entry's line and highlight that line.
25. THE Editor SHALL show above the code area the name of the open file and, WHILE the file has unsaved changes, an unsaved marker.
26. WHILE the open file is read-only (a `.h` file or a file of a Read_Only_Folder without write permission), THE Editor SHALL reject edits and show the label "Read-only".
27. IF a debugger or mode-toggle key fixed by open item O6 is pressed while the Editor has focus, THEN THE Editor SHALL let the Toolbar shortcut take precedence over the Editor keymap. THE chosen keys SHALL NOT collide with the Editor shortcuts of criteria 28 and 29, and SHALL NOT be `Mod+Enter` or `Mod+Shift+\`.
28. THE Editor SHALL provide the shortcuts of list A below, which CodeMirror `basicSetup` already provides; THE Editor SHALL keep them enabled and SHALL NOT rebind them.

   | Action | Shortcut (Mod = Ctrl on Windows/Linux, Cmd on macOS) |
   |---|---|
   | Undo / redo | Mod+Z / Mod+Y (macOS: Cmd+Shift+Z) |
   | Line comment | Mod+/ |
   | Block comment | Alt+Shift+A (macOS: Ctrl+Shift+A) |
   | Find and replace panel | Mod+F |
   | Next / previous match | Mod+G / Mod+Shift+G, F3 / Shift+F3 |
   | Select next occurrence | Mod+D |
   | Select all occurrences | Mod+Shift+L |
   | Go to line | Mod+Alt+G |
   | Move line | Alt+Up / Alt+Down |
   | Copy line | Shift+Alt+Up / Shift+Alt+Down |
   | Delete line | Mod+Shift+K |
   | Indent | Tab, Mod+] / Mod+[ |
   | Matching bracket | Mod+Shift+\ |
   | Add cursor above / below | Mod+Alt+Up / Mod+Alt+Down |
   | Fold / unfold | Ctrl+Shift+[ / ] (macOS: Cmd+Alt+[ / ]) |
   | Leave the editor | Esc, then Tab |

29. THE Editor SHALL provide the shortcuts of list B below.

   | Action | Shortcut |
   |---|---|
   | Save | Mod+S |
   | Toggle breakpoint on the caret line | Mod+Alt+B |
   | New file | Mod+Alt+N |
   | Close file | Mod+Alt+W |
   | Open folder | Mod+Alt+O |

   `Mod+N` and `Mod+W` are reserved by the browser and a page cannot block them, so the file keys use `Mod+Alt`.
30. WHEN the user presses `Mod+S` while the Editor has keyboard focus, THE Editor SHALL call `preventDefault` so that the browser "save page" dialog does not open, and THE Shared_State SHALL write the open file to disk if it belongs to a Writable_Folder, and otherwise mark it as saved in workspace storage.
31. WHEN the user presses `Mod+Alt+B` while the Editor has keyboard focus, THE Shared_State SHALL toggle the Breakpoint on the caret line with the same action as the gutter click of criterion 10. WHEN the user presses `Mod+Alt+N`, `Mod+Alt+W` or `Mod+Alt+O` while the Editor has keyboard focus, THE Shared_State SHALL create a new file (Requirement 2, criterion 4), close the open file, or open the folder chooser (Requirement 3, criterion 4 or 5), respectively. (project-folder-lock이 대체)
32. THE Editor SHALL handle the shortcuts of lists A and B only WHILE the Editor has keyboard focus (the caret is in the editor, for example after clicking it); WHILE focus is elsewhere, THE application SHALL NOT handle them and the browser default SHALL happen. Pointer hover alone SHALL NOT activate them, so that keyboard-only users can use them.
33. THE Help_Screen SHALL list the shortcuts of lists A and B (Requirement 9, criterion 7). With layouts that use Ctrl+Alt as AltGr (some European Windows layouts), the list B keys may not work; Korean and English layouts are supported.

### Requirement 5: 실행 툴바와 단축키

**User Story:** As a learner, I want standard debugger controls, so that I can walk through code the way I do in other tools.

#### Acceptance Criteria

1. THE Toolbar SHALL provide the buttons "Run to end", "Step", "Step in", "Step out", "Continue", "Reset" and "Resume with edits".
2. WHEN the user presses "Step", THE Shared_State SHALL run until the next statement in the same call depth is reached, treating a called function as one step.
3. WHEN the next statement is a call to a user function and the user presses "Step in", THE Shared_State SHALL run exactly one statement so that the new frame's first statement is next.
4. WHEN the next statement is not a user function call and the user presses "Step in", THE Shared_State SHALL behave as "Step".
5. WHEN the user presses "Step out", THE Shared_State SHALL run until the current function returns to its caller and stop at the statement after the call.
6. IF the current function is `main` and the user presses "Step out", THEN THE Shared_State SHALL run to the end of the program.
7. WHEN the user presses "Continue", THE Shared_State SHALL run until a Breakpoint line is about to run, a runtime error occurs, or the program ends, whichever comes first.
8. WHEN the user presses "Run to end", THE Shared_State SHALL run until a runtime error occurs or the program ends and SHALL ignore Breakpoints.
9. WHEN the user uses a debugger key fixed by open item O6 (see "O6 선택지"), THE Toolbar SHALL perform its action and SHALL call `preventDefault` so that the browser does not also act on the key. This criterion is pending O6; no key is fixed yet, and until then the actions are available through the buttons and tooltips show no key.
10. WHILE the Run_Log's last step has status `terminated` or `error`, THE Toolbar SHALL disable "Run to end", "Step", "Step in", "Step out" and "Continue".
11. WHILE the Selected_Step is earlier than the last step and the user presses a step button, THE Shared_State SHALL drop the later Run_Log entries and continue from the Selected_Step.
12. IF a run reaches the 10,000-step limit, THEN THE Shared_State SHALL stop with the Interpreter's step-limit error and THE Console SHALL show it.
13. WHEN the user presses "Reset", THE Shared_State SHALL start a new Run_Log from the open file's current text and clear the Console output.
14. WHEN O6 is decided, THE Toolbar SHALL show each debugger key in the tooltip of its button, and THE Help_Screen SHALL list those keys (Requirement 9).
15. WHERE a debugger key is a letter or symbol key, THE Toolbar SHALL match it by physical key position (`KeyboardEvent.code`) so that it works while a Korean (Hangul) input mode is active.
16. WHILE no run session accepts the action (for example after the program has exited), THE Toolbar SHALL ignore the shortcut and keep the matching button disabled.

### Requirement 6: 콘솔

**User Story:** As a learner, I want to see program output and how the program ended, so that I understand the result and any error.

#### Acceptance Criteria

1. WHERE the Interpreter provides `printf` (Interpreter_Pointers), THE Console SHALL show the text the program printed up to the Selected_Step, in print order.
2. WHEN the user selects an earlier step, THE Console SHALL show only the output printed up to that step.
3. WHEN the program ends normally, THE Console SHALL show "Program exited with value N", where N is the return value of `main`.
4. IF the program stops with a runtime error, THEN THE Console SHALL show the error kind, the line number, and one plain-language sentence explaining it.
5. WHERE the Interpreter reports a NULL pointer access (Interpreter_Pointers), THE Console SHALL show a sentence of the form "NULL pointer: line 12 followed a pointer that points to nothing."
6. WHERE the Interpreter reports out-of-range access, use after free, or double free (Interpreter_Pointers), THE Console SHALL show one plain sentence per kind that names the line.
7. WHEN the user clicks the line number in an error message, THE Editor SHALL move the caret to that line and scroll it into view.
8. WHEN the program terminates with live heap blocks, THE Console SHALL show a warning "N block(s) were never freed" with each block's allocation line.
9. WHILE the Selected_Step has status `running`, THE Console SHALL show no exit result.
10. WHERE the Interpreter supports `scanf` and input waiting (later group of Interpreter_Pointers, optional), THE Console SHALL show an input field while the program waits and send the entered text to the Interpreter when the user presses Enter.

### Requirement 7: 수첩 (변수, 호출 스택, 힙 장부)

**User Story:** As a learner, I want to see variables, the call stack and heap blocks, so that I can see what the program holds at each step.

#### Acceptance Criteria

1. THE Notebook SHALL show the variables of the current function at the Selected_Step as a table with the columns name and value.
2. WHERE the Interpreter provides variable types (Interpreter_Pointers), THE Notebook SHALL add a type column.
3. WHEN the Selected_Step changes, THE Notebook SHALL update the variable table, the call stack and the heap ledger to that step.
4. THE Notebook SHALL show the call stack with the innermost call on top, each entry giving the function name and its current line.
5. WHEN the user clicks a call stack entry, THE Editor SHALL move the caret to that entry's current line and scroll it into view, and THE Notebook SHALL show that entry's variables.
6. THE Notebook SHALL show the heap ledger with one row per `malloc` block: allocation number, size, allocation line and state "live" or "freed".
7. WHERE the Interpreter provides pointer values (Interpreter_Pointers), THE Notebook SHALL show in each live row the name of the variable that points to the block now.
8. WHERE the Interpreter provides pointer values, THE Notebook SHALL mark a live block pointed to by no variable with the label "leak".
9. WHEN the program has terminated and a block is still live, THE Notebook SHALL mark it with the label "leak" even without pointer information.
10. WHEN the user hovers or selects a heap ledger row, THE Shared_State SHALL record that block as the selected item (Requirement 10, criterion 3).

### Requirement 8: 타임라인

**User Story:** As a learner, I want to move through the run and see where important events happened, so that I can jump to them.

#### Acceptance Criteria

1. THE Timeline SHALL keep the rewind bar: dragging it or clicking a position sets the Selected_Step without running the Interpreter again.
2. THE Timeline SHALL draw one dot on the bar for each Run_Event of kind `call`, `malloc`, `free` and `error`, at the position of its step.
3. THE Timeline SHALL draw each kind with a distinct color and a text label in its tooltip ("call", "malloc", "free", "error").
4. WHEN the user clicks a dot, THE Shared_State SHALL set the Selected_Step to that event's step.
5. WHEN the Run_Log changes, THE Timeline SHALL recompute the dots from the new Run_Log.
6. WHEN more dots would fall on the same pixel column, THE Timeline SHALL draw them stacked and still allow selecting each dot.

### Requirement 9: 도움말

**User Story:** As a learner, I want a help screen listing what C the tool supports, so that I know why a warning appears.

#### Acceptance Criteria

1. WHEN the user presses the "Help" button or "F1", THE Workspace_UI SHALL open the Help_Screen.
2. THE Help_Screen SHALL list the supported C range: `int` functions, parameters, calls and `return`; `int` declaration and assignment; `+ - * / %`; comparisons; parentheses; `if`/`else`; `while`; `malloc`/`free`; `//` comments.
3. THE Help_Screen SHALL list the limits: a call only as the whole right side of an assignment or `return`, one statement per line, every function ends with `return`, 10,000 steps, call depth 100.
4. THE Help_Screen SHALL list what is not supported yet (`char` strings, structs, globals, threads, `fork`, multiple files and headers).
5. WHERE the Interpreter gains features (Interpreter_Pointers), THE Help_Screen SHALL read its list from one supported-feature list shared with the Editor's unsupported-feature warnings, so that both change together.
6. WHEN the user presses "Escape" or the close button, THE Workspace_UI SHALL close the Help_Screen and return focus to the previously focused element.
7. THE Help_Screen SHALL list the Editor shortcuts of lists A and B (Requirement 4, criteria 28 and 29) and, once O6 is decided, the debugger keys of Requirement 5, criterion 9.

### Requirement 10: 게임 연결 지점

**User Story:** As a future game developer, I want to read the same state and subscribe to its changes without importing panels, so that the map can follow the run.

#### Acceptance Criteria

1. THE Shared_State SHALL expose, as read-only values, the current execution location (function name and line), the Selected_Step, the Run_Log, the open file, the Breakpoints and the output.
2. THE Shared_State SHALL expose a subscribe function that calls a listener each time one of the values in criterion 1 changes.
3. THE Shared_State SHALL expose the selected line or variable, set by Editor, Notebook or a future game module through request functions.
4. WHEN a Breakpoint is added or removed, THE Shared_State SHALL notify subscribers with the line and the kind of change.
5. WHEN the Run_Log gains or selects a step that contains a Run_Event, THE Shared_State SHALL notify subscribers with that Run_Event, whose kind is one of `call`, `return`, `malloc`, `free`, `error`, `exit`.
6. THE Shared_State SHALL deliver the same Run_Event sequence for the same source and the same step requests (Q3).
7. THE Shared_State SHALL NOT import `react`, `phaser`, `@codemirror/*` or DOM types (A1).
8. THE Panels and the future game module SHALL read and request changes only through Shared_State and SHALL NOT import each other (A2).
9. WHEN a Run_Event consumer unsubscribes, THE Shared_State SHALL stop calling that listener.

### Requirement 11: 폴더 구조와 기존 동작 보존

**User Story:** As a maintainer, I want the code split by the agreed folders without breaking current behavior, so that later work stays inside the boundary rules.

#### Acceptance Criteria

1. THE code base SHALL place interpreter files in `src/interp/`, shared state in `src/state/`, Panels in `src/panels/` (Editor in `src/panels/editor/`), and map files in `src/game/`, with file names in kebab-case (S4).
2. THE code base SHALL import `phaser` only from `src/game/` and `@codemirror/*` only from `src/panels/editor/` (A3).
3. WHEN a type is used by two or more folders, THE code base SHALL declare it only in `src/state/` or `src/interp/types.ts` (A4).
4. WHEN the folder split is finished, THE test suite (`pnpm test`) SHALL pass the 55 existing tests with unchanged assertions, except import paths.
5. WHEN the folder split is finished, `pnpm exec tsc --noEmit` and `pnpm build` SHALL succeed.
6. THE existing behaviors in README.ko.md `## 사용법` (Step, Run to end, Reset, Resume with edits, rewind, Run 100 rewinds, map drawing from the Run_Log) SHALL keep working after each task of this spec.
7. WHEN the shared state or its types change, THE pull request title SHALL start with `[계약]` (C1).
8. THE pure logic added by this spec (step over/in/out, breakpoint movement, executed-line computation, event extraction, path containment check) SHALL be written in `src/state/` or `src/interp/` and covered by `node:test` tests, including a property test for each of: breakpoint movement and path containment (Q1).
9. FOR ALL source text and breakpoint sets, running "Continue" repeatedly from step 0 SHALL stop at each Breakpoint line in program order and end with the same final Snapshot as "Run to end" (equivalence property).
10. FOR ALL workspace states, saving to storage and then restoring SHALL produce the same Workspace_File names and texts (round-trip property).

### Requirement 12: 있으면 좋은 기능 (MUST 뒤에 만든다)

**User Story:** As a learner, I want extra debugging conveniences, so that long sessions are less tedious.

#### Acceptance Criteria

1. WHEN the user hovers a variable name in the Editor while execution is paused, THE Editor SHALL show a tooltip with the variable's value at the Selected_Step.
2. WHEN the user edits code that changes lines, THE Editor SHALL show a preview that marks the lines that will change before the user confirms (patch preview), and SHALL apply the change only after confirmation.
3. WHEN the user chooses a font size control, THE Editor SHALL change the code font size and keep it for the next load.
4. THE Notebook SHALL provide a watch list where the user adds an expression or variable name and sees its value at the Selected_Step.
5. THE Notebook SHALL provide a breakpoint list where the user sees every Breakpoint and clicks one to go to its line or remove it.
6. WHEN the user chooses "Run to cursor", THE Shared_State SHALL run until the caret line is about to run, a runtime error occurs, or the program ends.
7. WHEN the user chooses "Jump to line" and enters a line number, THE Editor SHALL move the caret to that line.
8. WHEN the user presses the "previous event" or "next event" button, THE Shared_State SHALL set the Selected_Step to the nearest Run_Event step before or after the Selected_Step.
9. THE Workspace_UI SHALL provide a problems list showing every error and warning of the open file with line number, and WHEN the user clicks an entry, THE Editor SHALL move to that line.
10. WHERE a single-file import or a download of the open file is not already covered by Requirement 3, THE Workspace_UI SHALL provide "Open file…" for one local `.c` file and "Download" for the open file. (project-folder-lock이 대체)
11. WHEN the user changes Panel sizes or open/closed states, THE Workspace_UI SHALL store the layout and restore it on the next load, subject to Requirement 1, criterion 9.

### Requirement 13: 범위 밖

**User Story:** As a maintainer, I want the excluded work stated, so that this spec stays small.

#### Acceptance Criteria

1. THE spec workspace-tools SHALL NOT include drawing of the game map, characters or trap effects; the Map_Area SHALL keep its current content.
2. THE spec workspace-tools SHALL NOT include compiling multiple files together, header processing or `#include` handling.
3. THE spec workspace-tools SHALL NOT include autocomplete, themes, a thread panel, program arguments or LLDB.
