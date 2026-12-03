# Requirements Document

## Introduction

대상은 왼쪽 아이콘 바의 **Inspector** 버튼(`src/shell/shell-parts.tsx`의 `RAIL` 항목 `{ name: 'inspector', label: 'Inspector' }`)으로 켜고 끄는 인스펙터 카드다. `src/app.tsx`가 `layout.inspector`일 때 `src/panels/notebook/notebook.tsx`의 `<Notebook>`을 맵 위 카드로 그린다. 카드 머리는 `INSPECTOR: MAIN()`이고, 그 아래에 NEXT LINE, STATUS, VARIABLES / STACK / HEAP 탭이 있다. 지금 Variables 탭은 `frame.vars`(정수만)를 `total 4`처럼 이름·값 줄로 보여 주고, Heap 탭은 블록 목록만 보여 준다. Stack 탭에서 프레임을 고르면 Variables 탭은 그 프레임을 보여 주지만, 단계가 바뀌면 맨 위 프레임으로 돌아간다.

이 spec은 LLDB에서 하듯 멈춘 프로그램의 변수와 메모리를 바꿔 가며 디버깅하는 기능을 Inspector에 더한다.

1. Variables 탭에서 변수 값을 고친다. 정수 같은 스칼라, 포인터(다른 주소, `NULL`, `&y`), 구조체 필드, 배열 원소를 고친다. 값 자리에는 C 식(`n + 1`, `&other`)을 쓸 수 있고, LLDB가 고른 프레임에서 계산한다. LLDB의 `expr x = 5`, `expr p = &y`, `expr s.a = 1`, `expr arr[2] = 7`에 해당한다.
2. Heap 탭에서 관측한 힙 블록의 바이트를 16진수로 고친다. 주소를 적어 바이트를 쓰는 편집기도 둔다. 둘 다 LLDB의 `memory write 0xADDR 0x01 0x02`에 해당한다.
3. `I` 키로 Inspector를 켜고 끈다. 왼쪽 아이콘 바 버튼을 누른 것과 같다.

값 고치기는 README 핵심 원칙 2의 **런타임 행동**이다. 소스 코드는 바뀌지 않고, 멈춰 있는 실제 프로그램의 지금 상태만 바뀐다. C는 clang + lldb-dap으로만 돌므로(2026-11-29 결정) 값 고치기는 live LLDB 세션(START DEBUG)에서만 된다. 바꾼 뒤 Bridge가 상태를 다시 읽고, 앱은 그 상태를 새 단계로 테이프 끝에 붙인다. 되감기는 테이프를 읽기만 한다(원칙 3). 과거 단계의 기록은 고치지 않는다. 콘솔에는 같은 일을 하는 LLDB 명령을 찍어서, 사용자가 LLDB 명령을 익히게 한다.

지금 live 세션의 상태 읽기(`server/bridge/live-session.ts`의 `capture`)는 녹화 실행(`server/bridge/trace.ts`)과 달리 구조체·배열의 자식 값과 힙 바이트를 읽지 않는다. 고칠 줄과 바이트가 화면에 있어야 하므로, live 세션도 녹화 실행과 같은 관측 한도(깊이 2, 노드마다 자식 12개, 프레임마다 64개, 최근 살아 있는 블록 6개에서 각각 최대 32바이트)로 읽는다(요구사항 9).

범위 밖: 레지스터 고치기, 코드(명령어) 메모리 고치기, 변수 밖의 스택 메모리 원시 바이트, 과거 단계에서 값 고치기, 포인터를 따라간 필드(`p->x`, 상태 읽기가 포인터를 따라가지 않는다. 대신 Heap 탭 바이트나 주소 편집기를 쓴다), 관측 한도 밖의 자식·블록·바이트, 저택(`src/game/`)의 **Inspect values** 조사 창에서 고치기, 과거 단계에서 live로 다시 들어가는 새 흐름.

화면 문구는 영어다(S9). `src/state/`에 파일을 더하거나 `src/state/native/protocol.ts`의 `LiveCommand`·`NativeStep`을 넓히면 계약 변경이므로 PR 제목에 `[계약]`을 붙이고 영향을 적는다(C1–C3).

## 결정된 항목

| # | 결정할 것 | 결정 | 영향 요구사항 |
|---|---|---|---|
| D1 | 행동 종류 | 런타임 행동. 에디터 텍스트, `Session.source`, 브레이크포인트는 바꾸지 않는다 | 2, 8 |
| D2 | 고칠 수 있는 때 | live LLDB 세션이 열려 있고, 테이프 마지막 단계를 보고 있고, 프로그램이 멈춰 있고, 다른 live 명령이 돌고 있지 않을 때만. 그 밖에는 읽기 전용과 짧은 이유 | 7 |
| D3 | 기록 방식 | 바꾼 뒤 LLDB에서 다시 읽은 상태를 새 단계로 테이프 끝에 붙인다. 이전 단계는 그대로 남는다 | 8 |
| D4 | 단축키 | `I` 한 키(수정 키 없음, Shift+I 무시). 글자 입력 중에는 동작하지 않는다 | 10, 11 |
| D5 | 고칠 대상과 값의 출처 | 대상(프레임, 변수, 필드·원소 경로, 주소 범위)은 고른 줄에서만 정한다. 입력 칸 글자는 값(식 또는 바이트)만 정한다 | 3, 6, 12 |
| D6 | 값 식의 한도 | C 식 하나. 대입(`=`, `+=` 등), `++`/`--`, 함수 호출(`sizeof` 제외), `;`, `,`, `{`, `}`를 넣지 않는다. 한 번 고치면 대상 하나만 바뀌어야 새 단계와 이전 단계의 차이가 그 대상 하나로 읽히기 때문이다. 다른 상태를 바꾸는 식은 콘솔 `expr`로 한다 | 3, 12 |
| D7 | 주소로 쓰는 메모리 범위 | 아무 주소나 받지 않는다. 쓰는 범위 전체가 Writable_Range 하나 안에 있어야 한다. 이유: (1) 반환 주소, 할당기 메타데이터, 코드를 덮으면 프로세스가 테이프로 설명할 수 없는 방식으로 깨진다. (2) Bridge는 사용자 컴퓨터에서 돌고, 잘못된 쓰기는 lldb-dap까지 멈출 수 있다. (3) 화면에 보이는 값을 바꿔 결과를 비교하는 것이 배우는 목적에 맞다 | 6 |
| D8 | 쓸 수 있는 범위를 누가 정하나 | Bridge가 자기의 마지막 상태 읽기로 정한다. 브라우저가 보낸 범위나 크기를 믿지 않는다 | 6, 12 |
| D9 | Variables 탭 줄 목록 (설계 E4) | `frame.vars`와 `frame.values`의 이름을 합쳐 보여 준다. 구조체·배열·포인터·`double` 줄도 나온다 | 1 |
| D10 | 보는 프레임 유지 (설계 E5) | 새 단계에서 스택 크기가 같고 맨 아래부터 고른 프레임까지 프레임 `id`가 모두 같으면 같은 프레임을 계속 본다. 아니면 맨 위 프레임으로 돌아간다 | 1, 8 |

## 열린 항목

| # | 결정할 것 | 제안 | 영향 요구사항 |
|---|---|---|---|
| V1 | Bridge가 바꾸는 방법 | 변수는 DAP `setVariable`(자식의 변수 참조로 지정)과 그 프레임 `evaluate`(값 식 계산)를 섞거나, 고른 줄에서 만든 대상 식으로 `evaluate "<대상> = (<값>)"`을 쓴다. 메모리는 DAP `writeMemory`. `NULL`을 0으로 바꾸는 방법(매크로 정보가 없을 수 있음)도 여기서 정한다. design에서 정한다 | 2, 3, 4, 5, 6 |

## Glossary

- **Inspector**: 왼쪽 아이콘 바의 Inspector 버튼으로 켜고 끄는 카드. `src/panels/notebook/notebook.tsx`의 `Notebook` 컴포넌트다.
- **Rail_Button**: 왼쪽 아이콘 바(`Rail`, `src/shell/shell-parts.tsx`)의 Inspector 버튼.
- **Layout**: `src/shell/layout.ts`의 패널 표시 상태. `layout.inspector`가 Inspector 표시 여부다.
- **Inspected_Frame**: Inspector Variables 탭이 보여 주는 프레임. 기본은 맨 위 프레임이고, Stack 탭에서 고른 프레임으로 바뀐다.
- **Variable_Row**: Variables 탭의 한 줄. 프레임의 변수 하나, 또는 구조체 필드·배열 원소 하나다.
- **Child_Row**: 구조체·배열 Variable_Row를 펼치면 그 아래에 나오는 Variable_Row. 관측한 자식(`ObservedValue.children`)마다 하나다.
- **Value_Path**: Variable_Row가 가리키는 변수 경로. 변수 이름 뒤에 필드 이름(`.a`)이나 원소 번호(`[2]`)를 붙인 것이다. 예: `s.items[1].x`.
- **Value_Cell**: Variable_Row의 값 칸.
- **Value_Editor**: Value_Cell을 고치는 동안 그 자리에 나오는 한 줄 입력 칸.
- **Value_Expression**: Value_Editor에 적는 C 식. LLDB가 Inspected_Frame에서 계산한다.
- **Edit_Target**: 고칠 변수. Inspected_Frame의 스택 위치(아래에서부터 번호), 스택 크기, 함수 이름, Value_Path로 정한다.
- **Heap_Byte_Grid**: Heap 탭에서 관측한 블록 하나의 바이트를 16진수 칸으로 보여 주는 표.
- **Memory_Editor**: 주소와 바이트를 적어 메모리를 쓰는 Inspector 안의 입력 칸.
- **Byte_Text**: 바이트를 적는 글자. 공백으로 나눈 16진수 바이트 1–32개다. 예: `0x07 ff 1a`.
- **Memory_Target**: 쓸 메모리. 시작 주소와 바이트 수로 정한다.
- **Writable_Range**: 메모리를 쓸 수 있는 범위. (a) Tape_Tail에서 해제되지 않은 관측 힙 블록의 관측한 바이트(시작은 블록 주소, 길이는 읽은 바이트 수, 최대 32), (b) Inspected_Frame의 관측 변수가 차지하는 저장 공간(시작은 변수 주소, 길이는 LLDB가 알려 준 그 형의 크기) 중 하나다.
- **Live_Session**: Bridge가 lldb-dap 프로세스를 멈춘 채 들고 있는 세션(START DEBUG).
- **Tape**: 지금 Session의 단계 기록(`Session.log`).
- **Tape_Tail**: Tape의 마지막 단계. Live_Session이 지금 멈춰 있는 상태다.
- **Selected_Step**: Inspector가 보여 주는 단계(`Session.selected`).
- **Edit_Policy**: `src/state/`에 둘 순수 함수. 앱 상태와 Edit_Target 또는 Memory_Target을 받아 고칠 수 있는지와 읽기 전용 이유를 돌려준다.
- **Set_Value_Command**: 변수 고치기를 Bridge에 보내는 live 명령. 형식은 design에서 정한다(V1).
- **Write_Memory_Command**: 메모리 쓰기를 Bridge에 보내는 live 명령. 형식은 design에서 정한다(V1).
- **Command_Builder**: `src/state/`에 둘 순수 함수. Edit_Target과 Value_Expression, 또는 Memory_Target과 Byte_Text로 명령을 만들거나 입력 오류를 돌려준다.
- **Observation_Limits**: 상태 읽기 한도. 깊이 2, 노드마다 자식 12개, 프레임마다 자식 64개, 최근 살아 있는 힙 블록 6개, 블록마다 최대 32바이트. `server/bridge/trace.ts`와 같다.
- **Bridge**: `server/bridge/`. Vite 개발 서버 안에서 clang과 lldb-dap을 실행하는 Node 코드.
- **Manor**: `src/game/`의 3D 저택. Selected_Step을 읽어 그린다.
- **Inspector_Shortcut**: Inspector를 켜고 끄는 `I` 키.
- **Text_Entry_Target**: 글자를 입력받는 곳. `input`, `textarea`, `select`, `contenteditable` 요소와 그 안쪽이다. CodeMirror 에디터, Value_Editor, Memory_Editor, 콘솔 입력, xterm 터미널(숨은 `textarea`), 저택 안의 코드 입력 칸과 옷장 검색 칸이 여기에 든다.

## Requirements

### Requirement 1: Variables 탭이 보여 주는 줄

**User Story:** As a learner, I want to see every local variable, including structs, arrays and pointers, so that I can pick the exact value I want to change.

#### Acceptance Criteria

1. THE Inspector SHALL show one Variable_Row for every name in the Inspected_Frame's `vars` or `values`, with names from `values` first in their order and then names only in `vars`.
2. THE Value_Cell SHALL show the number from `vars` when the name has one, and otherwise the `text` of the observed value.
3. WHEN the user expands a struct or array Variable_Row, THE Inspector SHALL show one Child_Row per observed child, labeled with the field name or the element index (`[2]`).
4. IF an observed value is marked `truncated`, THEN THE Inspector SHALL show a `More not observed` line under the last Child_Row of that value.
5. WHEN a new Selected_Step has the same stack size and the same frame `id` for every frame from the bottom up to the Inspected_Frame, THE Inspector SHALL keep the same Inspected_Frame and keep expanded rows expanded.
6. WHEN a new Selected_Step breaks the condition of criterion 5, THE Inspector SHALL show the top frame.
7. THE Inspector SHALL keep the watch toggle on the variable name button working as before.

### Requirement 2: 값 고치기 입력

**User Story:** As a learner, I want to change a value right where the Inspector shows it, so that I can test a guess about my bug without typing an LLDB command.

#### Acceptance Criteria

1. WHILE the Edit_Policy reports a Variable_Row as editable, THE Inspector SHALL show an edit button with the accessible label `Edit <Value_Path>` next to that Value_Cell.
2. WHEN the user activates the edit button or double-clicks an editable Value_Cell, THE Inspector SHALL replace the Value_Cell with a Value_Editor that holds the current value text with the text selected.
3. WHEN the user presses Enter in the Value_Editor, THE Inspector SHALL request a value change for the Edit_Target with the Value_Editor text as the Value_Expression.
4. WHEN the user presses Escape in the Value_Editor or moves focus out of the Value_Editor without pressing Enter, THE Inspector SHALL close the Value_Editor and keep the previous value.
5. WHILE a change request is in progress, THE Inspector SHALL show the Value_Editor as busy and SHALL ignore further Enter presses.
6. WHEN the user changes a value while a lower frame is the Inspected_Frame, THE Bridge SHALL change the variable in that frame only, and a variable with the same name in another frame (including recursive calls of the same function) SHALL keep its value.

### Requirement 3: 값 식과 포인터

**User Story:** As a learner, I want to type a C expression or a new address as the value, so that I can redirect a pointer or compute a value the way I would in LLDB.

#### Acceptance Criteria

1. WHEN the Bridge receives a Set_Value_Command, THE Bridge SHALL evaluate the Value_Expression in the Edit_Target's frame and store the result in the Edit_Target.
2. WHEN the Value_Expression names a variable (for example `n + 1` or `&other`), THE Bridge SHALL resolve that name in the Edit_Target's frame.
3. WHEN the Edit_Target is a pointer and the Value_Expression is a hexadecimal address, `0`, `NULL`, a cast address such as `(int*)0x1000`, or an address expression such as `&y`, THE Bridge SHALL store that address in the pointer.
4. WHEN the Value_Expression is `NULL`, THE Bridge SHALL store the null pointer value in the Edit_Target, also when the program was compiled without macro information.
5. THE Bridge SHALL evaluate the Value_Expression as a C expression only, so that LLDB command names (`c`, `n`, `s`, `p`) in the text are read as variable names.
6. IF the Value_Expression contains an assignment operator, `++`, `--`, a function call other than `sizeof`, `;`, `,`, `{` or `}`, THEN THE Inspector SHALL keep the Value_Editor open, show `Enter one C expression without assignments or calls (up to 200 characters).` and send no Set_Value_Command.

### Requirement 4: 구조체 필드와 배열 원소

**User Story:** As a learner, I want to change one field of a struct or one element of an array, so that I can fix a single slot without retyping the whole value.

#### Acceptance Criteria

1. WHILE the Edit_Policy reports a Child_Row as editable, THE Inspector SHALL offer the same edit button and Value_Editor on that Child_Row as on a top-level Variable_Row.
2. WHEN the Bridge accepts a Set_Value_Command for a Child_Row, THE Bridge SHALL change only the field or element named by the Value_Path, and the other fields and elements of the same value SHALL keep their values.
3. THE Edit_Policy SHALL report a struct or array Variable_Row itself as read-only with the title `Edit a field or element below.`
4. IF a Child_Row label is neither a C identifier nor a decimal index in brackets (for example an anonymous union or a synthetic child), THEN THE Edit_Policy SHALL report that Child_Row as read-only with the title `Use expr in the console for this value.`

### Requirement 5: Heap 탭 바이트 고치기

**User Story:** As a learner, I want to see and overwrite the bytes of a heap block, so that I can watch how raw memory changes affect my program.

#### Acceptance Criteria

1. WHEN the user opens a heap block in the Heap tab, THE Inspector SHALL show a Heap_Byte_Grid with the observed bytes of that block in hexadecimal, eight bytes per row, each row labeled with its byte offset.
2. IF the block has more bytes than were observed, THEN THE Heap_Byte_Grid SHALL show `Showing <n> of <size> bytes.` under the last row.
3. WHEN the user selects one byte or a contiguous range of bytes in an editable Heap_Byte_Grid and enters Byte_Text, THE Inspector SHALL request a memory write starting at the first selected byte with the bytes of the Byte_Text.
4. IF the start offset plus the number of bytes in the Byte_Text exceeds the number of observed bytes of the block, THEN THE Inspector SHALL keep the input open, show `Outside observed memory. Pick a heap block or a variable.` and send no Write_Memory_Command.
5. IF the block is freed in the Tape_Tail, THEN THE Edit_Policy SHALL report the Heap_Byte_Grid as read-only with the title `Freed block. Bytes are read-only.`
6. IF the Tape_Tail has no observed bytes for the block, THEN THE Inspector SHALL show `Bytes not observed.` instead of the Heap_Byte_Grid.

### Requirement 6: 주소로 메모리 쓰기

**User Story:** As a learner, I want to write bytes at an address I see in a pointer, so that I can try LLDB's memory write on memory the Inspector shows.

#### Acceptance Criteria

1. WHILE the Edit_Policy reports memory writes as allowed, THE Inspector SHALL show a Memory_Editor in the Heap tab with an address field and a Byte_Text field.
2. WHEN the user submits the Memory_Editor, THE Inspector SHALL request a memory write for the Memory_Target made of the entered address and the number of bytes in the Byte_Text.
3. WHEN the Bridge receives a Write_Memory_Command, THE Bridge SHALL write the bytes only if the whole Memory_Target lies inside one Writable_Range computed from the Bridge's latest state capture.
4. IF the Memory_Target is not inside one Writable_Range, THEN THE Bridge SHALL answer `stage: 'command'` with the message `Outside observed memory. Pick a heap block or a variable.` and write no byte.
5. IF the address is not a hexadecimal number with the `0x` prefix, THEN THE Inspector SHALL keep the Memory_Editor open, show `Enter an address like 0x16fdff0a8.` and send no Write_Memory_Command.
6. WHEN the user activates a pointer Value_Cell's `Write memory here` button, THE Inspector SHALL fill the Memory_Editor address with the pointer's address text.

### Requirement 7: 읽기 전용일 때

**User Story:** As a learner, I want the Inspector to tell me briefly why a value cannot be changed, so that I do not expect an edit to affect a recording.

#### Acceptance Criteria

1. THE Edit_Policy SHALL report a Variable_Row, a Heap_Byte_Grid or the Memory_Editor as editable only when a Live_Session is open for the debugged file, the Tape_Tail status is `running`, the Selected_Step is the Tape_Tail, no live command is in progress, and the row-specific rules of Requirements 4 and 5 allow it.
2. IF no Live_Session is open (recorded run, flow run, Interpreter session, or the Bridge is unavailable), THEN THE Inspector SHALL show the values as read-only with the title `Start Debug to edit values.`
3. IF the Tape_Tail status is not `running`, THEN THE Inspector SHALL show the values as read-only with the title `Program finished. Values are read-only.`
4. IF a Live_Session is open, the Tape_Tail status is `running` and the Selected_Step is earlier than the Tape_Tail, THEN THE Inspector SHALL show the values as read-only with the title `Past step is read-only. Go to the latest step to edit.`
5. WHILE another live command is in progress, THE Inspector SHALL show the values as read-only with the title `Waiting for LLDB…`
6. IF a Variable_Row value has kind `unavailable`, THEN THE Edit_Policy SHALL report that Variable_Row as read-only with the title `Use expr in the console for this value.`
7. WHEN the Live_Session ends or the Selected_Step changes, THE Inspector SHALL close any open Value_Editor and clear any Memory_Editor error.
8. THE Edit_Policy SHALL return the same result for the same app state and target.

### Requirement 8: 바꾼 결과와 기록

**User Story:** As a learner, I want the change to show up everywhere, stay in the history and teach me the LLDB command, so that I can rewind, compare and repeat it in the console.

#### Acceptance Criteria

1. WHEN the Bridge accepts a Set_Value_Command or a Write_Memory_Command, THE Bridge SHALL capture the stopped process again within the Observation_Limits and return the captured state as one new step.
2. WHEN the Bridge returns the new step, THE app SHALL append the new step to the Tape and select the new step.
3. WHEN the new step is selected, THE Inspector, the timeline and the Manor SHALL show the values of the new step, including values read back from LLDB that differ from the entered text (for example truncation to the variable's type).
4. WHEN the Bridge accepts a Set_Value_Command, THE console SHALL print the equivalent LLDB command `expr <Value_Path> = <Value_Expression>` and then `<fn>().<Value_Path> = <value read back>`.
5. WHEN the Bridge accepts a Write_Memory_Command, THE console SHALL print the equivalent LLDB command `memory write <address> <bytes>` with each byte as `0x` and two lowercase hexadecimal digits.
6. THE app SHALL keep every Tape step before the new step unchanged, so that selecting an earlier step shows the state before the change.
7. THE app SHALL leave the editor text, the source of the Session and the breakpoints unchanged after a change.

### Requirement 9: live 세션의 관측

**User Story:** As a learner, I want the live session to show the same struct, array and heap detail as a recorded run, so that there is something to edit.

#### Acceptance Criteria

1. WHEN the Bridge captures a Live_Session step, THE Bridge SHALL read struct and array children within the Observation_Limits in the same way as a recorded run.
2. WHEN the Bridge captures a Live_Session step, THE Bridge SHALL read the bytes of the latest live heap blocks within the Observation_Limits in the same way as a recorded run.
3. THE Bridge SHALL read pointer values without following the pointer, as a recorded run does.
4. WHEN the Bridge captures a Live_Session step, THE Bridge SHALL record for each observed variable of each frame the address and byte size that LLDB reports, so that the Writable_Range of Requirement 6 can be computed.

### Requirement 10: `I` 키로 Inspector 켜고 끄기

**User Story:** As a learner, I want to press I to show or hide the Inspector, so that I can check values without reaching for the left rail.

#### Acceptance Criteria

1. WHEN the user presses the Inspector_Shortcut, THE app SHALL toggle `layout.inspector` through the same path as a Rail_Button click, so that the Rail_Button pressed state, the saved Layout and the Inspector card stay the same as after a click.
2. THE app SHALL recognize the Inspector_Shortcut by the physical key code `KeyI`, so that the key works with a Korean or other non-Latin keyboard layout.
3. IF Ctrl, Cmd, Alt or Shift is held, the key is a repeat, or an IME composition is in progress, THEN THE app SHALL leave `layout.inspector` unchanged.
4. IF the keyboard event target is inside a Text_Entry_Target, THEN THE app SHALL leave `layout.inspector` unchanged and let the key type `i` as before.
5. IF the Inspector is unavailable on the current screen (the Rail_Button is disabled), THEN THE app SHALL leave `layout.inspector` unchanged.
6. WHEN the Inspector_Shortcut hides the Inspector while focus is inside the Inspector, THE app SHALL move focus to the Rail_Button.
7. THE Rail_Button tooltip SHALL show the shortcut as `Inspector (I) · hide` or `Inspector (I) · show`.

### Requirement 11: 기존 키와 함께 쓰기

**User Story:** As a learner, I want I to work while I walk in the manor, so that one key does not break another.

#### Acceptance Criteria

1. WHILE the 3D manor host has focus, THE app SHALL toggle the Inspector on the Inspector_Shortcut, and THE Manor SHALL keep handling WASD, arrow keys, Shift, E, Q, R, F, X, Shift+X, hotbar 1–7, Esc and Ctrl/Cmd+Z as before.
2. WHILE the block range picker of the Manor is open, THE app SHALL keep the range picker keys (W/S, ↑/↓, Enter, Esc) working as before.
3. THE app SHALL leave the debugger shortcuts (F2, F5, F10, F11, Shift+F11), F1 help and the editor shortcuts working as before.
4. THE Inspector_Shortcut matcher SHALL be a pure function testable in Node, and a test SHALL check that no key in the debugger shortcut list or the Manor key list matches the Inspector_Shortcut.

### Requirement 12: 입력 검사와 오류

**User Story:** As a learner, I want a clear message when my input is wrong, so that a typo does not break my debug session.

#### Acceptance Criteria

1. IF the Value_Editor text is empty after trimming, contains a line break, or is longer than 200 characters, THEN THE Inspector SHALL keep the Value_Editor open, show `Enter one C expression without assignments or calls (up to 200 characters).` and send no Set_Value_Command.
2. IF the Byte_Text has no byte, more than 32 bytes, or a token that is not one or two hexadecimal digits with an optional `0x` prefix, THEN THE Inspector SHALL keep the input open, show `Enter 1–32 hex bytes, like 0x07 ff.` and send no Write_Memory_Command.
3. THE Command_Builder SHALL take the frame, function and Value_Path of a Set_Value_Command only from the Edit_Target, and the address and byte count of a Write_Memory_Command only from the Memory_Target and the parsed Byte_Text.
4. THE Bridge SHALL check every Set_Value_Command and Write_Memory_Command again with the rules of criteria 1 and 2 and Requirement 3 criterion 6, and SHALL answer `400` with no change when a check fails.
5. IF LLDB rejects the value or the write, or the Bridge answers with an error, THEN THE Inspector SHALL keep the input open with the user's text, show the error message under the input, and keep the Tape unchanged.
6. IF the frame of the Edit_Target is no longer on the Live_Session stack, or the stack size or the function at that position differs, when the Bridge receives the Set_Value_Command, THEN THE Bridge SHALL answer `stage: 'command'` with the message `That frame is no longer on the stack.` and change no variable.
7. THE Bridge SHALL accept a Set_Value_Command or a Write_Memory_Command only as a trusted request, with the same same-origin and `X-BooBug` header checks as other live commands.
8. THE Bridge SHALL pass the Value_Expression and the bytes to lldb-dap only as DAP request fields, and SHALL place neither in a shell command line.

### Requirement 13: 테스트와 경계

**User Story:** As a developer, I want the edit rules, input rules and shortcut rules tested without a browser, so that changes do not silently allow edits on recordings, writes outside observed memory or stolen letters.

#### Acceptance Criteria

1. THE Edit_Policy and the Command_Builder SHALL live in `src/state/` and SHALL import no React, Three.js, CodeMirror or DOM code (A1).
2. THE Edit_Policy SHALL have property tests that check, for generated app states and targets, that a target is editable only when every condition of Requirement 7 criterion 1 holds, and that a read-only result carries the title of the first failed condition.
3. THE Command_Builder SHALL have property tests that check, for generated Value_Expression texts, that every text breaking Requirement 12 criterion 1 or Requirement 3 criterion 6 is rejected, and that the frame, function and Value_Path of a built command always equal the Edit_Target's.
4. THE Command_Builder SHALL have property tests that check, for generated Byte_Text and offsets, that every Byte_Text breaking Requirement 12 criterion 2 and every range exceeding the observed bytes is rejected, and that formatting the parsed bytes and parsing them again gives the same bytes (round trip).
5. THE Bridge-side command check SHALL have a property test that checks that every command built by the Command_Builder passes the check after a JSON round trip, and that malformed commands fail.
6. THE Inspector_Shortcut matcher SHALL have tests that check, for generated key events, that only `KeyI` without modifiers, repeat or composition and outside a Text_Entry_Target toggles the Inspector.
7. THE Bridge SHALL have tests, skipped when clang or lldb-dap is missing, for: a lower-frame edit in a recursive program that changes only that frame; a pointer reassigned to `&y` and to `NULL`; an array element edit that leaves other elements unchanged; a struct field edit; a heap byte write read back in the new step; and a memory write outside every Writable_Range that is rejected with no byte changed.
8. THE Inspector SHALL import the Edit_Policy and the Command_Builder from `src/state/` and SHALL import nothing from `src/game/` (A2).
