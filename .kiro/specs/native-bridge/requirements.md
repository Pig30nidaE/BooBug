# Requirements Document

## 배경

2026-11-29에 clang + LLDB를 다시 쓰기로 정했다(`.kiro/steering/decisions.md`). 이 spec은 이미 들어간 코드를 기준으로 쓴 것이다. 처음 구현은 PR #11(`eca1a3d`)로 main에 들어갔고, live LLDB는 `feat/live-lldb-and-tools`의 커밋 `1722693`, `5209847`에서 더해졌다. 아래 요구사항 중 "(미구현)"이 붙은 기준만 아직 코드가 없다.

TS 해석기(`src/interp/`)는 C 일부만 돌린다. 브리지는 개발 서버(`pnpm dev`)에서 실제 C를 `clang`으로 컴파일하고 `lldb-dap`으로 한 줄씩 실행해 기록한다. 그 기록은 해석기와 같은 `Session`으로 바뀌어서 에디터, 수첩, 타임라인, 맵이 같은 방식으로 읽는다. 브리지를 쓸 수 없으면 해석기만 쓴다.

화면 문구는 영어다(S9).

## 결정된 항목

| # | 결정할 것 | 결정 | 영향 요구사항 |
|---|---|---|---|
| D1 | clang + LLDB 사용 | 해석기와 함께 쓴다 (2026-11-29) | 전체 |
| D2 | 브리지 위치 | Vite 개발 서버 플러그인(`server/bridge/plugin.ts`). 따로 띄우는 서버는 없다 | 1, 2 |
| D3 | C 파일의 Start Debug | 브리지가 있으면 live LLDB 세션으로 시작한다(커밋 `5209847`) | 6, 7 |
| D4 | 디버거 명령 | 툴바 버튼, F 키(workspace-tools O6), 콘솔 명령이 같은 live 명령을 부른다 | 7 |

## 열린 항목

| # | 결정할 것 | 지금 동작 | 영향 요구사항 |
|---|---|---|---|
| N1 | 브리지 실행에서 Resume with edits | 처음부터 다시 컴파일하고 실행한다. 고친 곳부터 이어 가지 못한다 | 6 |
| N2 | 정적 배포(`pnpm build`)에서 실제 C 실행 | 브리지가 없어서 해석기만 쓴다 | 1 |
| N3 | 지원 OS | macOS(Apple clang 21, Xcode `lldb-dap`)에서 확인했다. Linux는 확인하지 않았다. Windows는 heap shim이 `unistd.h`, `fcntl.h`를 써서 안 된다 | 3 |
| N4 | 정수가 아닌 변수(구조체, 배열, `double`, 문자열) 표시 | `Frame.vars`가 `number`만 담아서 버린다. 보이려면 `src/interp/types.ts` 계약을 바꿔야 한다 | 5 |

## Glossary

- **Bridge**: `server/bridge/`. Vite 개발 서버 안에서 clang과 lldb-dap을 실행하는 Node 코드.
- **Bridge_Client**: `src/platform/bridge.ts`. 브라우저에서 Bridge에 요청을 보내는 코드.
- **Native_Run**: Bridge가 프로그램을 처음부터 끝까지(또는 한도까지) 돌려 기록한 결과(`NativeRunResult`).
- **Live_Session**: Bridge가 lldb-dap 프로세스를 멈춘 채로 들고 있고, 명령마다 조금씩 진행하는 세션(`LiveLldbManager`).
- **Native_Step**: 기록의 한 단계. 사용자 파일의 프레임과 변수, 그 단계까지 생긴 힙 사건, 출력(`NativeStep`).
- **Heap_Shim**: 모든 프로그램에 함께 컴파일하는 `malloc`/`calloc`/`realloc`/`free` 감싸개(`server/bridge/heap-shim.ts`).
- **Native_Session**: Native_Run이나 Live_Session 기록을 바꾼 `Session`(`native: true`).
- **Tape**: Native_Session의 기록. 되감기는 Tape를 읽기만 한다.
- **Project_Files**: 열린 폴더에서 진입 파일과 같은 폴더에 속한 `.c`, `.h` 파일.
- **Trusted_Request**: `X-BooBug: 1` 헤더가 있고, `Origin`이 없거나 같은 개발 서버(`127.0.0.1`, `localhost`)인 요청.

## Requirements

### Requirement 1: 브리지 사용 가능 여부

**User Story:** As a learner, I want the app to use real C when my computer can run it, so that I can debug programs the interpreter does not support.

#### Acceptance Criteria

1. WHEN the app starts, THE Bridge_Client SHALL request `GET /bridge/health` and mark the bridge available only if both `clang` and `lldbDap` are non-null.
2. THE Bridge SHALL look up `clang --version`, then `xcrun -f lldb-dap`, then `which lldb-dap`, and SHALL cache the result for the life of the dev server.
3. IF the health request fails or either tool is missing, THEN THE app SHALL run C files only with the Interpreter and SHALL NOT send run requests to the Bridge.
4. THE static build (`pnpm build`) SHALL work without the Bridge, using only the Interpreter.

### Requirement 2: 신뢰 경계

**User Story:** As a developer, I want only the app itself to reach the bridge, so that other web pages cannot compile and run code on my computer.

#### Acceptance Criteria

1. THE Bridge SHALL answer `403` to any request that is not a Trusted_Request.
2. THE Bridge SHALL reject request bodies larger than 8 MB and answer `400` to bodies that are not JSON.
3. THE Bridge SHALL answer `400` to a run or live start request whose `main` or `files` entries lack string `path` and `text`, or whose `stdin` is not a string.
4. THE Bridge SHALL write project files only under its temporary work folder and SHALL skip any path that is absolute, contains `\`, or has an empty, `.` or `..` segment.
5. THE Bridge SHALL run one compile-and-run job at a time; a second request SHALL wait for the first.
6. THE dev server SHALL listen on `127.0.0.1` (`vite.config.ts`).
7. (미구현) IF a request comes from a non-loopback remote address, THEN THE Bridge SHALL answer `403`, so that `pnpm dev --host` does not expose it to the network.
8. (미구현) THE Bridge SHALL answer `400` to a live command whose `kind` and fields do not match the `LiveCommand` type.

### Requirement 3: 컴파일

**User Story:** As a learner, I want my folder project to compile like it would in a terminal, so that headers and other source files work.

#### Acceptance Criteria

1. THE Bridge SHALL compile the main file with `clang -g -O0 -fno-omit-frame-pointer -Wall`, with the project `src` folder and the main file's folder on the quote include path, and with the Heap_Shim header force-included.
2. WHEN the open file has no `main`, THE app SHALL use the folder's entry file instead, preferring `main.c`, then any sibling `.c` file that defines `main`.
3. THE Bridge SHALL compile the other Project_Files `.c` files that do not define `main`, and SHALL link only those that define a symbol `main` still needs, skipping any object that would define a symbol twice.
4. IF the main file does not compile, THEN THE Bridge SHALL return `stage: 'compile'` with diagnostics (file, line, column, severity, message) parsed from clang's output.
5. IF linking fails, THEN THE Bridge SHALL return the missing symbols (up to five) and the first error of each sibling file that failed to compile.
6. WHEN compilation fails, THE app SHALL return to edit mode, underline the word at each diagnostic's column in the right file, and show the first error.
7. THE app SHALL show compiler warnings on the main file as diagnostics after a successful run.

### Requirement 4: 기록 실행

**User Story:** As a learner, I want the real program recorded line by line, so that I can step and rewind through it like an interpreter run.

#### Acceptance Criteria

1. THE Bridge SHALL stop at `main` and then step one source line at a time (`stepIn`, granularity `line`), recording a Native_Step at every stop inside the user's files.
2. THE Native_Step SHALL hold only frames whose source file is under the project folder, bottom-first, with their local variables.
3. WHEN execution stops inside a library function, THE Bridge SHALL step out of it without recording; WHEN `main` has returned, THE Bridge SHALL continue to the program's end.
4. THE Heap_Shim SHALL record every successful `malloc`, `calloc`, `realloc` (as a free and an alloc) and non-null `free` with its address, size and source line, and THE Bridge SHALL attach those events to the step where they happened.
5. THE Bridge SHALL pass `stdin` text and `args` to the program and SHALL attach program output to the step where it was printed.
6. IF the program stops for an exception or a signal, THEN THE run SHALL end with `status: 'error'`, the debugger's description and the top user frame's line.
7. IF the run reaches 3,000 steps (default `maxSteps`) or 60 seconds, THEN THE run SHALL end with `status: 'error'` and the message `Step limit reached (N steps)`.
8. THE Bridge SHALL delete its temporary work folder after every run, whether it succeeded or failed.

### Requirement 5: 세션으로 바꾸기

**User Story:** As a learner, I want a real C run to look the same as an interpreter run, so that every panel and the map work without special cases.

#### Acceptance Criteria

1. THE app SHALL turn a Native_Run into a Session with one Snapshot per Native_Step plus one final Snapshot for the end.
2. THE Snapshot SHALL keep each frame's integer variables; a pointer whose address is a live heap block SHALL show that block's number, and other non-integer values SHALL be left out.
3. THE Snapshot heap SHALL number blocks from 1 in allocation order, mark a block freed when its address is freed, and record the allocating function and line.
4. THE Snapshot SHALL carry the top frame's file and line, and the program output so far (`stdout`).
5. THE final Snapshot SHALL be `terminated` with the exit code as `returnValue`, or `error` with the error line and message and the last frames.
6. THE Session program SHALL list the function definitions found in the source for the map, and SHALL include `main` even if it was not found.
7. THE Native_Session SHALL rewind by reading the Tape only, without running the program again.

### Requirement 6: 어느 쪽으로 실행할지

**User Story:** As a learner, I want the app to pick the right engine for my file, so that I do not have to choose.

#### Acceptance Criteria

1. WHEN the bridge is available and the user starts debugging a C file, THE app SHALL start a Live_Session (Requirement 7).
2. WHEN the bridge is available and the Interpreter rejects the open C file, THE app SHALL run it on the Bridge instead of showing the Interpreter's error.
3. WHEN the current Session is a Native_Session, THE Reset and Resume with edits actions SHALL compile and run the open file again from the start (see N1).
4. IF the user switches to another file while a Native_Run is in progress, THEN THE result SHALL only update the bridge status and SHALL NOT replace the other file's Session.

### Requirement 7: live LLDB 세션

**User Story:** As a learner, I want to control the real program while it is paused, so that I can step, jump, return early and change variables.

#### Acceptance Criteria

1. THE Bridge SHALL keep at most one Live_Session; starting a new one SHALL stop the previous one.
2. WHEN a Live_Session starts, THE Bridge SHALL apply the user's breakpoints by project file and SHALL return the steps recorded up to the first stop.
3. THE Live_Session SHALL accept these commands: `step` (`in`, `over`, `out`, `continue`), `jump` to a line in the same function, `until` a line, `return` with an optional value, `expr` to evaluate an expression or assign a variable, and `breakpoints` to replace the breakpoint set.
4. WHEN a command produces a new stop, THE app SHALL drop the Tape after the Selected_Step and append the new steps.
5. WHEN the user changes breakpoints during a Live_Session, THE app SHALL send the new set to the Bridge.
6. WHEN the user presses Run to end during a Live_Session, THE app SHALL clear the breakpoints and continue.
7. THE console SHALL accept `c`/`continue`, `n`/`next`, `s`/`step`, `finish`/`out`, `jump`/`j`, `until`/`u`, `return`/`ret`, `expr`/`e`/`p`/`set` and `help`/`?`, and SHALL print the command and the debugger's reply.
8. IF a command arrives for a session that is not the current one or has ended, THEN THE Bridge SHALL answer `stage: 'command'` with a message.
9. THE Bridge SHALL stop a Live_Session after 10 minutes without commands, and when the dev server closes; THE app SHALL stop it when it unmounts.

### Requirement 8: 테이프에서 다시 들어가기

**User Story:** As a learner, I want to rewind the tape and continue live from that point, so that I can try a different path without restarting by hand.

#### Acceptance Criteria

1. WHEN the user re-enters live LLDB at a Tape step, THE app SHALL count how many times that step's file and line were reached up to it, and SHALL start a Live_Session with a temporary breakpoint on that line whose `hitCondition` is that count.
2. WHEN the temporary breakpoint is hit, THE Bridge SHALL remove it and restore the user's breakpoints.
3. IF the step has no file or line, THEN THE app SHALL start a Live_Session that steps from the start until it reaches the step number (`targetStep`).
4. IF the current Session is not a Native_Session, THEN re-entry SHALL only select that step in the Interpreter session.

### Requirement 9: 테스트

**User Story:** As a developer, I want the bridge covered by tests, so that changes do not break real C runs.

#### Acceptance Criteria

1. THE tests SHALL run with `pnpm test` and SHALL skip, not fail, the tests that need clang or lldb-dap when either is missing.
2. THE pure functions (`isTrustedRequest`, `parseDiagnostics`, `toValue`, `objectSymbols`, `pickObjects`, `functionsOf`, `compilerDiagnostics`, `nativeSession`) SHALL have unit tests.
3. (미구현) `liveNativeSession` and `appendLiveSteps` SHALL have unit tests, including that appending after a rewound step drops the later Tape.
4. (미구현) THE live LLDB control now in `src/app.tsx` SHALL be testable in Node without React (A1, Q1).
