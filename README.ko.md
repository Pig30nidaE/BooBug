# BooBug

코드를 따라 움직이는 게임. 첫 언어는 **C**다.

- 코드가 곧 게임 맵이다. 함수는 **방**, 실행 위치는 **주민**이 된다.
- 코드를 한 단계씩 실행하면 주민이 방을 오가고, `malloc`과 `free`에서 물건이 생기고 사라진다.
- C는 로컬 Vite 서버(`pnpm start`, `pnpm dev`)의 **clang + LLDB 브리지**가 실제로 컴파일해 LLDB로 한 줄씩 돌린다. 그 기록을 같은 화면에서 되감는다.

> **실행 조건**
> - 개발에는 Node.js 24와 pnpm(corepack)이 있어야 한다. 화면은 최신 브라우저에서 본다.
> - 실제 C 실행에는 `clang`과 `lldb-dap`이 있어야 한다. macOS는 Xcode Command Line Tools(`xcrun -f lldb-dap`)를 설치한다. 확인한 곳은 macOS다. Linux는 LLVM을 설치해 `PATH`에 두면 되지만 아직 확인하지 않았고, Windows는 지원하지 않는다. `pnpm build` 뒤 `pnpm start`로 띄우면 빌드한 앱이 핫 리로드 없이 브리지와 함께 돈다. 개발할 때는 핫 리로드가 되는 `pnpm dev`를 쓴다. `dist/` 정적 파일만으로는 브리지가 없다.
> - clang이나 lldb-dap이 없거나 `pnpm build`로 만든 정적 파일이면 C를 돌리지 않는다. 화면과 에디터는 열린다.
> - Electron은 쓰지 않는다.

## Kiroween 제출용 브라우저 데모

**[BooBug 온라인 데모](https://boobug.is-a.software/)**

실제 BooBug의 저택·에디터·인스펙터·타임라인 UI를 그대로 사용하며, 예제 실행 기록만 시뮬레이션한다.
실제 C 컴파일, 로컬 파일 접근, 서버 명령 실행은 없다.

```bash
pnpm install
pnpm dev:demo
```

정적 빌드로 확인하려면:

```bash
pnpm build:demo
pnpm preview:demo
```

**START DEBUG**를 눌러 끝까지 실행하면 메모리 누수를 볼 수 있다. `malloc(16)` 뒤에
`free(cache);`를 추가하고 적용하면 누수가 사라진다. 반환문 앞에
`while (coins < 9) { coins += 1; }`을 추가하면 반복 실행도 시연할 수 있다.
다른 프로그램을 실행하려면 로컬 BooBug를 설치한다.

GitHub Pages로 배포한다. [배포 절차](README.md#public-demo-deployment)를 참고한다.

## 에디터와 게임

| 방향 | 무엇을 하면 | 일어나는 일 |
|---|---|---|
| 에디터 → 실행 | 코드를 고치고 **Resume with edits** | 고친 문장 앞까지 실행 기록을 유지하고, 새 코드로 이어서 실행한다. 이어 갈 수 없으면 처음부터 다시 실행한다 |
| 실행 → 게임 | **Step**, **Run to end**, 시간 막대 | 같은 실행 기록을 에디터(다음 줄 강조), 인스펙터, 타임라인, 맵이 함께 본다 |
| 게임 → 에디터 | 저택에서 문장을 겨냥해 핫바 1–7로 넣기(`if`는 `else if`/`else`, 7은 맨 블록 `{ }`). 블록은 범위 선택 화면에서 W/S·↑/↓로 감쌀 문장을 고르고 Enter로 다음 본문·넣기, Esc로 취소(0문장이면 빈 블록). X로 지우기(블록이면 블록 전체), Shift+X로 if·while·for·do·`{ }`만 지우고 안의 문장은 남기기(왼쪽 위에 선택된 줄, 코드 패널에 지울 줄이 빨갛게, Shift+X로 지울 줄이 주황 빗금, 넣을 자리가 청록 선으로 보임), Ctrl/Cmd+Z로 되돌리기 | 바로 에디터 코드가 바뀐다. 미리보기 → 확정은 예정 |
| 게임 → 에디터 | 수정 모드에서 `return` 줄에 E(`return f(x);` 포함) | 방을 나가거나 함수에 들어가지 않고 반환값만 고치는 창이 열린다. void 함수는 값 없이, 그 밖은 값이 있어야 적용된다 |
| 게임 → 에디터 | 핫바 5(**Portal**)의 함수 칸에 이름 일부를 쳐서 프로젝트 함수를 검색하고 ↑/↓·Enter나 클릭으로 고른다 | 서명과 파일이 보이고, 인자 칸에 매개변수 이름이 채워진다. 다시 Enter로 호출을 넣는다 |
| 게임 → 에디터 | 핫바 9(**Include**)로 파일의 `#include`를 보고 ×로 지우거나, clang이 찾는 시스템 헤더·프로젝트 헤더를 검색해 넣기(목록에 없는 `.h`도 친 그대로) | 쓰는 호출에 빠진 헤더는 suggested로 먼저 보이고, 이미 있는 헤더는 넣지 않는다. 같은 종류의 마지막 `#include` 뒤에 들어간다. 브리지가 없으면 내장 표준 헤더만 찾는다 |
| 게임 → 에디터 | 핫바 8(**Function**)로 새 함수 창을 열어 반환 타입, 이름, 매개변수, 파일, 위치(함수 앞·뒤, 파일 끝)를 정하고 **Create**. Prototype을 켜면 첫 함수 위에 선언도 넣는다 | 그 파일에 함수가 생기고 탐험자가 새 방으로 간다. 디버그 중에는 Apply 뒤에 방이 생긴다 |
| 게임 → 실행 | 맵에서 지금 상태만 바꾸는 행동 | 예정 |

```mermaid
flowchart LR
  ED[panels/<br/>CodeMirror 6 에디터<br/>콘솔 · 수첩 · 타임라인] <-- 읽기 · 요청 --> ST[(state/<br/>공통 상태<br/>소스 · 실행 기록 · 선택)]
  GM[game/<br/>Three.js 3D 저택] <-- 읽기 · 요청 --> ST
  ST -- 파싱 · 한 단계 실행 --> IN[interp/<br/>TS C 해석기]
  IN -- 단계마다 상태 --> ST
  ST -- 실행 요청 · live 명령 --> BR[server/bridge/<br/>clang + lldb-dap]
  BR -- 줄마다 기록 --> ST
```

## 무엇을 배우나

메모리 누수 같은 버그를 눈으로 보고, 게임 안에서 고친다.

| 버그 | 게임에서 보이는 모습 | 고치는 법 | 상태 |
|---|---|---|---|
| 메모리 누수 | 끝날 때 인스펙터에서 누수로 표시된 살아 있는 블록 | `free(p);` 주문서 | 보이기는 됨. 주문서는 예정 |
| NULL·잘못된 메모리 접근 | 안내자 아래 구덩이 | **Rewind before fault**, **Open failing line** | NULL 접근은 됨(`manor-hazards`). 해제 후 사용·이중 free 감지는 예정 |
| 좀비 프로세스 | 끝났는데 방에 남은 주민 | `waitpid` 주문서 | 범위 밖 (`fork` 필요) |
| 교착 상태 | 서로 기다리며 멈춘 주민 | 잠금 순서 바꾸기 | 범위 밖 (스레드 필요) |

## 구성

| 부분 | 하는 일 | 폴더 |
|---|---|---|
| 해석기 | C 일부를 파싱하고 한 문장씩 실행한다. 단계마다 바뀌지 않는 상태(호출 스택, 변수, 힙)를 만든다 | `src/interp/` |
| 브리지 | Vite 서버 플러그인(`pnpm dev`, `pnpm start`). `clang -g -O0`으로 컴파일하고 `lldb-dap`으로 한 줄씩 실행해 프레임, 변수, `malloc`/`free`, 출력을 기록한다. live LLDB 세션도 연다 | `server/bridge/` |
| 브라우저 데모 | 실제 브리지·로컬 파일 접근 없는 실행 기록 및 메모리 작업 공간 | `src/demo/` |
| 공통 상태 | 소스, 실행 기록, 선택한 단계, 브레이크포인트, 출력을 한 곳에 둔다. 되감기와 이어서 실행을 한다. 게임이 붙는 연결 지점이다. 브리지 기록을 같은 세션 형식으로 바꾼다(`native/`) | `src/state/` |
| 패널 | 에디터(CodeMirror 6), 툴바, 인스펙터(수첩), 타임라인, 콘솔, 터미널(xterm), 도움말 | `src/panels/` |
| 게임 | 3D 저택. 방, 주민, 기록된 상태 조사를 그린다 | `src/game/` |
| 예제 | C 예제 파일 | `examples/` |
| 에셋 | 3D 모델, 동작, 음원 | `public/assets/manor-3d/` |
| 에셋 제작 원본 | 음원 생성 원본, 보존된 2D 아트 제작 자료 | `media/haunted-manor/` |

### 게임 행동 두 가지

| 행동 | 예 | 소스 코드 | 실행 상태 |
|---|---|---|---|
| **패치** | 주문서 붙이기 | 미리보기 → 확정하면 바뀜 | 고친 문장 앞까지 유지하고 이어서 실행 |
| **런타임 행동** | free, kill, reap, close | 안 바뀜 | 지금 상태만 바뀜. 예정 |

## 핵심 원칙

1. **진실은 한 곳.** 소스 텍스트와 실행 기록은 공통 상태(`src/state/`)에 있다. 에디터, 패널, 게임은 그 상태를 읽고, 바꿀 때는 상태에 요청한다.
2. **패치와 런타임 행동을 나눈다.** 코드를 바꾸는 일과 지금만 바꾸는 일은 길이 다르다.
3. **스냅샷 기반 되감기.** 해석기는 단계마다 상태를 저장한다. 되감기는 저장된 상태를 읽기만 하고 다시 실행하지 않는다. 코드를 고치면 고친 문장 앞까지 기록을 유지하고 이어서 실행한다.
4. **안정 ID.** 편집해도 같은 함수·문장은 같은 ID를 유지해 화면이 깜빡이지 않는다. 지금은 줄 번호를 쓴다. 줄이 밀리는 편집은 처음부터 다시 실행한다. 안정 ID는 예정이다.
5. **해석기와 상태는 화면을 모른다.** `interp/`와 `state/`는 React, Three.js, CodeMirror, DOM 없이 Node에서 테스트된다(A1).

## 기술

| 영역 | 선택 | 적용 |
|---|---|---|
| 앱 | React 19 + Vite 8, 웹 브라우저 | 저장소 루트. `pnpm build`는 정적 파일(`dist/`)을 만든다 |
| 게임 | Three.js 0.187.0 | 3D 저택. [에셋 라이선스](THIRD_PARTY_LICENSES.md) |
| 에디터 | CodeMirror 6 (`@codemirror/lang-cpp`) | `src/panels/editor/`. 문법 색, 줄 번호, 실행 줄 강조 |
| 실행 | 직접 짠 TypeScript C 해석기 (재귀 하강 파서, 명시적 호출 스택) | `src/interp/`. 단계마다 동결된 상태를 만든다 |
| 실제 C 실행 | clang + `lldb-dap`(Debug Adapter Protocol) | `server/bridge/`. `pnpm dev`와 `pnpm start`에서 돈다. 같은 출처와 `X-BooBug` 헤더가 있는 요청만 받는다. 녹화는 최대 3,000단계 |
| 되감기·이어서 실행 | 스냅샷 기록 | `src/state/`. 최대 10,000단계 |
| 언어 | TypeScript 7 strict | `tsconfig.json` |
| 테스트 | Node 내장 `node:test` + fast-check 속성 테스트 | `src/**/*.test.ts`, `server/**/*.test.ts`, `pnpm test`. 브리지 테스트는 clang이나 lldb-dap이 없으면 건너뛴다 |
| 검사 | tsc(`pnpm typecheck`) + PRoof 모델 검사기 | 별도 포맷·린트 도구 없음(2026-12-05) |
| 터미널 | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0, `node-pty` 1.1.0(개발 서버) | `src/panels/terminal/`, `server/bridge/terminal.ts` |
| 패키지 | pnpm 12.23.0 (corepack) | `pnpm-lock.yaml`. `pnpm-workspace.yaml`은 node-pty 설치 스크립트 허용(`allowBuilds`)만 담는다 |

패키지는 하나(저장소 루트)다. 모노레포는 쓰지 않는다. 폴더 경계는 협업 규칙 A1–A4로 지킨다.

### 버전

| 도구 | 버전 |
|---|---|
| Node | 24 LTS |
| pnpm | 12.23.0 |
| TypeScript | 7.0.2 |
| Vite | 8.3.8 (`@vitejs/plugin-react` 6.3.0) |
| React / react-dom | 19.3.1 |
| CodeMirror | `codemirror` 6.0.2, `@codemirror/view` 6.43.15, `@codemirror/state` 6.7.6, `@codemirror/language` 6.13.1, `@codemirror/lang-cpp` 6.0.3 |
| fast-check | 4.11.0 |
| xterm | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0 |
| node-pty | 1.1.0 (devDependency, 셸 터미널) |
| clang, lldb-dap | 설치된 버전 (macOS는 Xcode Command Line Tools) |

## 언어

C는 clang이 컴파일하는 그대로 돈다(2026-11-29부터 해석기로 C를 돌리지 않는다). 아래 표는 `src/interp/` 해석기의 범위이며, 지금은 테스트에서 기록을 만들 때만 쓴다.

| 지원 | 내용 |
|---|---|
| 함수 | `int` 함수 정의, `int` 매개변수, 호출, `return` |
| 변수 | `int` 선언과 대입 (함수 단위 범위) |
| 식 | 정수, `+ - * / %`, `< <= > >= == !=`, 괄호 (32비트) |
| 제어 | `if` / `else`, `while` |
| 메모리 | `malloc(n)` / `free(p)` 흉내 (블록 번호를 정수로 돌려줌) |
| 주석 | `//` |

제한: 호출은 대입·`return`의 오른쪽 전체로만, 한 줄에 문장 하나, 모든 함수는 `return`으로 끝남, 최대 10,000단계, 호출 깊이 100.

해석기 범위는 넓히지 않는다(2026-11-29). 포인터, 배열, `printf`, 오류 감지는 clang + LLDB 실행에서 다룬다. `interpreter-pointers` spec은 만들지 않는다.

범위 밖: `char` 문자열, 구조체, 전역 변수, 스레드, `fork`, 여러 파일과 헤더.

## 작업 범위

열린 작업만 적는다. 전체 목록과 상태는 `.kiro/steering/product.md`에 있다.

| spec | 작업 | 상태 |
|---|---|---|
| `codemirror-spike` | Phaser + CodeMirror + TS 해석기 비교 시제품 | 끝남 (`feat/codemirror-spike`, 비교 기록) |
| `workspace-tools` | 패널, 파일, 에디터, 실행 툴바, 콘솔, 수첩, 타임라인, 단축키, 도움말 | 1–10, 12, 13 끝남. 11(겹친 이벤트 점 쌓기), 14 체크포인트 남음 |
| `native-bridge` | clang + lldb-dap 기록 실행, live LLDB | 1, 2 끝남. 3 신뢰 경계 보강, 4 세션 변환 테스트, 5 live 제어를 `state/`로 옮기기 남음 |
| `manor-function-create` | 핫바 8 새 함수, 5 호출 검색, 9 include, return 값 고치기 | #47, #48로 main에 들어감. 5.3 디버그 중 Apply 브라우저 확인 남음 |
| `manor-integration` | 배열 다리, 포인터 밧줄 | 9번 남음 |
| `interpreter-pointers` | 해석기 확장 | 하지 않음 (2026-11-29) |

## 시작하기

앱은 저장소 루트에 있다. 시제품(`feat/codemirror-spike`의 `spike/codemirror/`)을 옮겨 왔고, 시제품 폴더는 그 브랜치에 비교 기록으로 남아 있다.

먼저 Node.js 24와 위 실행 조건에 있는 clang + LLDB 도구를 설치한다.

```sh
git clone https://github.com/Pig30nidaE/BooBug.git
cd BooBug
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

`corepack enable pnpm`은 `package.json`의 pnpm 12.23.0을 쓰게 한다. `pnpm build`는 `dist/`에 앱을 빌드하고, `pnpm start`는 `dist/`를 브리지와 함께 `http://127.0.0.1:5173/`에서 띄운다. 끌 때는 Ctrl+C를 누른다.

`http://127.0.0.1:5173/`을 열고 Files의 **Open folder**에서 로컬 C 프로젝트를 선택한다.
**Start Debug**로 내 코드를 실제 컴파일하고 탐색할 수 있다.

## 사용법

지금 되는 기능만 적는다. 예정인 기능은 "예정"으로 표시한다.

### 화면

| 자리 | 내용 |
|---|---|
| 상단 바 | **Run to end**, **Step**, 한 단계 뒤로, **Reset**, **Resume with edits** |
| 왼쪽 아이콘 바 | 코드 패널, 인스펙터, 타임라인을 켜고 끈다 |
| 가운데 | 3D 저택. 확대·축소 버튼, 미니맵 |
| 오른쪽 | 코드 패널(CodeMirror). 아래 줄에 다음 줄, 함수, 호출 깊이, 살아 있는 힙 크기 |
| 에디터 아래 또는 저택 옆 | 인스펙터: 다음 줄, 상태, Variables / Stack / Heap 탭 |
| 아래 | 실행 타임라인: 시간 막대, 이벤트 표시, 단계별 로그 |

좁은 창에서는 패널을 세로로 쌓고 작업 공간을 스크롤한다. 핫바와 타임라인 도구는 공간이 부족하면 가로로 스크롤한다. 에디터 탭에 포커스를 두고 ←/→로 전환하거나 Home/End로 첫/마지막 탭을 선택할 수 있다.

### 프로젝트 폴더

프로젝트 폴더는 하나다.

- **Open folder**(`Mod+Alt+O`)나 폴더 끌어 놓기로 연 폴더가 프로젝트가 된다. 파일 하나를 따로 열 수는 없다.
- 다른 폴더를 열면 프로젝트가 바뀐다. 디스크에 쓰지 않은 편집이 있으면 먼저 확인한다. 같은 폴더를 다시 열면 디스크를 다시 읽고 편집은 지킨다.
- 새로 고침 뒤에도 프로젝트가 남는다. 접근 권한이 풀렸으면 **Grant access**를 누른다.
- 예제는 읽기 전용이고, 열린 폴더가 없을 때만 보인다. 예제의 게임 편집 도구는 비활성화된다. 코드를 수정하려면 프로젝트 폴더를 연다.
- **New file**(`Mod+Alt+N`)은 쓸 수 있는 프로젝트 폴더 안에서만 된다. 같은 경로에 파일이 있으면 덮어쓰지 않는다.
- 셸 터미널은 프로젝트 폴더에서 뜬다.

### 실행

- **Step**은 문장 하나를 실행한다. **Run to end**는 끝나거나 오류가 날 때까지 실행한다. 끝나면 두 버튼이 비활성이 된다.
- **Reset**은 에디터의 지금 코드로 처음부터 다시 시작한다.
- 다음에 실행할 줄은 초록 띠, 실행 오류가 난 줄은 주황 띠로 보인다.
- 브리지가 있으면 C 파일의 **Start Debug**는 live LLDB 세션으로 시작한다. Step in, Step over, Step out, Continue와 브레이크포인트가 LLDB로 간다. 콘솔에서 `c`, `n`, `s`, `finish`, `jump`, `until`, `return`, `expr`을 쓸 수 있다.
- Reset과 Resume with edits는 처음부터 다시 컴파일하고 실행한다.
- 코드를 고치면 "Editor has unapplied edits"가 뜬다. **Resume with edits**를 누르면 고친 문장 앞까지 유지하고 이어서 실행한 뒤 "Kept 10 snapshots, dropped 21 (first changed line 13)."처럼 알려 준다. 문법 오류면 오류만 보여 주고 실행 기록은 그대로 둔다.

### 되감기

- 시간 막대를 끌거나, 이벤트 표시(할당은 보라, 해제는 초록, 오류와 종료 시 누수는 주황 `!`)나 로그 줄을 누르면 그 단계로 바로 간다. 다시 실행하지 않는다.
- 되감은 곳에서 **Step**을 누르면 그 뒤 기록을 버리고 새로 이어 간다.
- **Run 100 rewinds**는 되감기를 100번 해서 걸린 시간을 보여 준다.
- 브리지 실행은 기록한 테이프를 되감는다. 테이프의 한 단계에서 live LLDB로 다시 들어갈 수 있다(임시 브레이크포인트와 `hitCondition`으로 그 단계까지 실행).

### 터미널

- 아래 패널 위의 **Console / Terminal** 탭으로 바꾼다. Console은 LLDB 명령 콘솔 그대로다.
- **Shell**(첫 화면): `BOOBUG_SHELL=1 pnpm start`(또는 `pnpm dev`)로 띄웠을 때만 열린다. 이 컴퓨터의 로그인 셸이 앱에서 연 프로젝트 폴더에서 뜨고(다른 폴더를 열면 `cd`), 탭을 닫아도 살아 있다. 브라우저는 폴더의 실제 경로를 알려 주지 않아서, 브리지가 Spotlight로 같은 이름과 같은 파일(크기)을 가진 폴더를 찾는다. 못 찾거나 예제·새 파일이면 서버를 띄운 폴더에서 뜬다. 이 셸은 브라우저에서 이 컴퓨터의 명령을 실행하므로 필요할 때만 켠다.
- **Program**: START DEBUG(live LLDB) 중에만 나온다. 프로그램 출력이 바로 나오고, 친 줄이 Enter로 프로그램의 stdin에 간다(`scanf`, `getchar`). Ctrl+D는 입력 끝이다. Console의 Args / Stdin에 적은 stdin은 먼저 들어간다.

### flow 모드

- 수정 모드 상단 바의 **START**를 누르면 브리지가 녹화한 실행을 한 단계씩 천천히 따라간다. 모드 표시는 `FLOW`다. **START DEBUG**는 그 옆에 그대로 있다.
- 한 단계는 걷는 거리와 상관없이 Slow 1.6 s, Normal 0.9 s, Fast 0.4 s 안에 끝난다. 먼 줄이나 반복문 헤더로 돌아가는 길은 그만큼 빨리 움직인다. 브레이크포인트에서는 멈추지 않고, 끝나면 Finished로 기다린다.
- 함수를 부르면 주민이 호출 방 안의 호출 문으로 들어가 호출된 방 입구에서 나온다. return은 반대로 호출 문으로 돌아온다. 복도는 지나지 않는다.
- **STOP**을 누르면 그 단계에서 수정 모드로 돌아오고, 탐험자가 주민이 있던 자리에 선다. 다시 **START**를 누르면 그 자리에서 이어 간다. 프로젝트의 C·헤더 파일이 바뀌면 다시 녹화하고("Updating flow…"), 같은 함수·줄(밀린 줄 번호 보정)·도달 횟수의 단계에서 이어 간다. 그런 단계가 없으면 고친 줄 직전 단계에서 이어 가고 콘솔에 알린다.
- STOP 뒤 코드를 고치지 않고 **START DEBUG**를 누르면 그 단계에서 live LLDB로 들어간다. 고쳤으면 처음부터 시작한다.
- flow 중 실행 대상 코드를 고치면 그 단계에서 멈춘다. 파일 탭을 열고 닫거나 전환하는 것만으로는 실행이 멈추지 않는다. 녹화는 최대 3,000단계다.

### 3D 저택

- 디버깅에 들어가면 실행 위치를 조감도로 본다. 상단 도구줄에서 **Step in**, **Step over**, **Step out**을 사용한다. 수동 스텝은 즉시 반영하며 **Play trace**에서 호출·반환 이동을 재생한다.
- 디버깅 중 다른 파일을 열거나 실행 파일을 포함한 모든 탭을 닫아도 실행 세션과 중단점, 저택 및 실행 제어가 유지된다. 닫힌 소스 탭은 **Files**에서 다시 열며, 스텝 진행이 탭을 자동으로 열지 않는다.
- 저택은 편집·디버깅 모두 조감도와 원본 3D 재질·조명·그림자로 표현한다. 옷장은 3D 미리보기를 유지한다.
- 좌상단 호출 경로를 펼쳐 프레임을 선택하면 실행 위치를 바꾸지 않고 해당 호출의 코드와 값을 조사한다. 재귀 호출도 프레임별로 구분한다. 이동 중에는 도착 이후의 값을 먼저 보여주지 않는다.
- **Inspect values** 또는 값·힙 객체 클릭은 읽기 전용 조사를 연다. 소스 수정은 별도 편집 버튼으로 시작한다. 직접 걸으면 재생이 멈추고 전역 모드도 자유 탐색으로 바뀐다. **Focus execution**은 코드를 진행하거나 자동 재생하지 않고 실행 시점으로 돌아온다.
- 캐릭터를 직접 움직여도 코드 패널의 열림 상태와 크기가 유지된다. **Explore / Play** 전환 버튼 또는 F2를 직접 눌렀을 때만 소스 편집기의 너비를 바꾼다.
- 편집·탐색에서는 하단에 코드 편집 도구가 기본으로 표시된다. 상단 **Code tools**로 숨기거나 다시 열고 1–7 키로 문장을 구성할 수 있다. 소스 편집기, 작업대와 문장 편집 폼은 장면 위에 표시되며 게임 캔버스 크기를 바꾸지 않는다. 읽기 전용 예제에서는 편집할 수 없다는 안내가 표시된다.
- 문이 닫힌 빈 방은 어두운 안개로 가려지며, 문을 열면 내부가 드러난다.
- 과거 기록이나 여러 단계를 건너뛴 선택은 해당 상태로 바로 이동한다. 관측되지 않은 중간 실행은 연출하지 않는다. 모션 감소 설정에서는 단계 사이의 이동을 생략한다.

- **View tools → Wardrobe**에서 11종 캐릭터를 고르고 몸 재질·옷·모자·가면·색·소품을 바꾼다.
- 빅풋, 태엽인형, 호박 허수아비, 봉제인형, 해골집사, 뱀파이어 사서, 늑대 정원사,
  늪 수집가, 유령 등불지기가 기존 등불지기·역병의사와 함께 있다.
- 캐릭터마다 맞는 옷과 모자를 제공한다. 검색과 별 표시로 원하는 캐릭터를 찾는다.
- 선택은 미리보기다. **Apply**로 저장하고 **Cancel**이나 `Esc`로 되돌린다.
- **Saved looks**에 이름 붙인 착장을 12개까지 저장한다. 캐릭터마다 마지막 옷도 기억한다.
- **Studio light / Manor light**로 조명을, **Close view / Game scale**로 크기를 비교한다.
- **Try a motion**에서 걷기·달리기·조사·주문·반응을 미리 본다. 미리보기는 위치와 코드를 바꾸지 않는다.
- 옷장은 실행 장면을 잠시 멈춘다. 닫은 뒤 **Play trace**로 재생한다.
- 의상은 브라우저에 저장한다. 저장이 막혀도 현재 화면에는 적용된다.
- 탐험자는 따뜻한 등불, 실행 안내자는 청록색 의상으로 구분한다. 이동 속도에 맞춰 걸음과 달리기를 섞는다.
- 캐릭터를 가리는 방 이름표는 흐려진다. 모션 감소 설정에서는 천 흔들림·눈 깜빡임·발먼지를 끈다.

- 디버깅 시작 시 보조 패널을 접어 장면을 넓힌다. **Restore panels**로 다시 열 수 있고, 디버깅 종료 시 이전 배치로 돌아온다. **Focus game**은 수동으로 시야를 넓힌다.
- 실행은 이동 → 준비 → 적용 → 결과 순서로 보인다. 이동 중에는 이전 단계의 값이 유지된다.
- **Pause trace**는 장면 재생을 멈춘다. 정지 중에도 카메라를 돌릴 수 있다. 이미 끝난 네이티브 프로그램을 멈추는 버튼은 아니다.
- 상단 현재 단계를 누르면 **Trace details**에서 마지막 동작, 관측된 값 변화와 다음 실행할 코드를 구분해 보여준다. 소스 위치를 누르면 해당 줄을 열고 **Inspect values**에서 전체 관측값을 확인한다.
- 이동·연출 중에는 **Trace details**의 **Pause scene / Resume scene**으로 멈추거나 이어 볼 수 있다. **Skip animation**은 선택한 단계의 결과만 바로 보여준다.
- 변수 상자는 이름·타입·값을 표시한다. 포인터는 관측된 블록에 선으로 연결되며, 같은 블록을 가리키는 별칭은 목적지를 공유한다.
- 미니맵은 **View tools**에서 필요할 때 켠다. 한 동씩 보여주며 화살표로 동을 바꾸고 **Locate**로 현재 위치에 돌아온다. **Floor plan**은 함수 전체 이름으로 검색한다.
- 처음 배치할 때 알려진 함수 호출 관계를 활용한다. 편집 중 기존 방 위치는 유지한다.
- 네이티브 관측값은 초기화 여부를 보장하지 않는다. 구조체·배열은 깊이 2, 노드별 12개, 프레임별 64개 자식까지 읽는다.
- 메모리는 살아 있는 최근 6개 블록에서 각각 최대 32바이트를 읽는다. 나머지는 관측되지 않은 값이며, 부분 자료는 `partial`로 표시한다.
- 작은 예제는 `examples/interp/readable-flow.c`, 실제 포인터 예제는 `examples/native/readable-memory.c`다.

- **Minimap**은 탐험자(금색 원), 실행 안내자(청록 마름모), 이동 경로와 오류(!)를 표시한다. 방을 누르거나 키보드로 선택하면 걸어서 이동한다.
- 좁은 게임 화면에서는 **Details**로 실행 설명을, **Show**로 미니맵을 펼친다. 인스펙터는 별도 패널에 있어 게임 도구를 가리지 않는다.
- 함수 소스에 따라 입구, 메모리 작업실, 제어실, 출력실, 서재의 바닥과 가구 구역이 달라진다. 작업대에는 기록된 지역 변수·호출 깊이·살아 있는 힙 블록이 나타난다.
- 실제 분기 결과에는 TRUE/FALSE 표지, 반복에는 회전하는 바닥 문양이 나타난다. 네이티브 기록에 분기 결과가 없으면 추정해서 표시하지 않는다.
- NULL 접근 또는 다른 메모리 접근 위반은 안내자 아래의 구덩이로 표시한다. **Rewind before fault**로 이전 기록과 바닥을 복구하고 **Open failing line**으로 오류 줄을 연다. 일반 실행 오류는 구덩이와 구분한다.
- `examples/native/null-access.c`는 로컬 서버(`pnpm start`, `pnpm dev`)의 clang + LLDB로 추락을 확인하는 의도적인 오류 예제다. `free(NULL)` 또는 단순히 값이 0인 변수는 추락을 만들지 않는다. 모션 감소 설정에서는 낙하와 회전을 생략한다.
- 저택을 클릭하고 `WASD` 또는 방향키로 걷는다. `Shift`는 달리기, `E`는 상호작용이다.
- 드래그로 시점을 돌리거나 기울이고, 휠로 확대한다. `Q`와 `R`은 회전, `F`는 시점 복원이다.
- **Floor plan**에서 동과 방을 본다. 방을 고르면 걸어서 이동하며, `Esc`로 경로를 취소한다.
- 지도에서 금색은 내 방, 청록색은 실행 중인 함수 방이다.
- 디버그에서 **Play trace**를 누르면 C 실행을 한 동작씩 본다. 중단점에서는 멈춘다.
- 변수에는 룬이, 할당과 해제에는 상자와 묘비 변화가 나타난다.
- 저택의 실행 알림을 누르면 해당 코드 줄을 연다.
- `Find a room`은 복도를 따라 함수 방으로 안내한다. 작업대를 조사하면 편집기에 함수 선언이 열린다.
- `Follow execution`은 호출과 반환을 따라간다. 직접 움직이면 재생을 멈추고 현재 시점에서 자유 탐험으로 전환한다.
- **Inspect values**에서 힙 블록의 할당 위치, 크기, 살아 있음·해제됨 상태를 본다. 끝날 때 살아 있는 블록은 누수로 표시된다. 되감으면 선택한 단계의 힙을 보여 준다. 힙 묘지는 #50(2026-12-04)에서 지웠다.
- WebGL이 없어 3D 저택을 띄울 수 없으면 안내만 나온다. 2.5D 호출 맵과 에셋 갤러리는 2026-12-02에 지웠다.

### 예정 (workspace-tools)

같은 자리의 타임라인 이벤트 점을 세로로 쌓기(작업 11). 변수 호버, 패치 미리보기, 관찰 목록 같은 있으면 좋은 기능(작업 15)은 사람이 시작을 정한 뒤 만든다.

## 문서

- `.kiro/specs/codemirror-spike/` (`feat/codemirror-spike` 브랜치) — 비교 실험 spec과 결과(`results.md`)
- `.kiro/specs/workspace-tools/` — 패널, 파일, 에디터, 실행 툴바, 콘솔, 수첩, 타임라인, 도움말
- `.kiro/specs/project-folder-lock/` — 작업 공간을 프로젝트 폴더 하나로 고정
- `.kiro/specs/native-bridge/` — clang + LLDB 브리지 요구사항, 설계, 작업
- `.kiro/specs/terminal/` — xterm 터미널, 셸과 프로그램 입출력
- `.kiro/specs/inspector-value-edit/` — 인스펙터에서 live LLDB 값과 메모리 고치기
- `.kiro/specs/manor-flow/` — 방 안을 코드 흐름(갈림길, 반복 복도)으로 짜는 모듈과 저택 연결
- `.kiro/specs/manor-edit-flow/`, `manor-function-create/`, `manor-coding-loop/` — 저택에서 코드 고치기, 새 함수·호출·include, flow 모드
- `.kiro/specs/manor-3d/`, `manor-integration/`, `manor-playability/`, `manor-execution/`, `manor-hazards/`, `manor-readability/` — 현재 저택 구현과 검증 기록
- `.kiro/specs/manor-character/`, `manor-customization/` — 캐릭터와 옷장
- `.kiro/specs/first-person-debug/` — 디버깅 시점과 실행 표시. 1인칭 시점은 #46(2026-12-04)에서 조감도로 바꿨다
- 삭제한 데스크톱 설계와 아틀라스는 Git 이력에서 확인한다. 현재 구현의 근거로 쓰지 않는다
- `CONTRIBUTING.md` — 부품별 폴더, 담당, 로컬 환경. 규칙은 README의 협업 규칙을 따른다
- `.kiro/steering/` — Kiro가 읽는 안내. 늘: 제품, 기술, 구조, 결정, 팀 규칙
- `.kiro/hooks/` — main 보호, force push 금지, 작업 뒤 타입 검사·테스트·빌드
- `.kiro` 폴더는 저장소 루트에 커밋한다. `.gitignore`하지 않는다 (K4)

## 협업 규칙

모든 PR에 적용한다. 자동 수정 '예'인 규칙은 작성자에게 묻지 않고 고칠 수 있다.
줄 끝에 "(제안)"이 붙은 규칙은 방향 변경으로 새로 제안한 것이다. 합의되면 표시를 지운다.
줄 끝에 "(변경)"이 붙은 규칙은 2026-11-24 웹 방향 결정과 2026-11-29 clang + LLDB 브리지 결정에 맞춰 바꾼 것이다. 리뷰가 끝나면 표시를 지운다.

### 폴더 구조

지금 구조다. workspace-tools 작업 1에서 나눴다. (변경)

```
package.json, pnpm-lock.yaml, tsconfig.json, vite.config.ts, vite.demo.config.ts, index.html
examples/        c/(내장 C 예제), native/(clang + LLDB 예제), interp/(해석기 예제와 기대 결과)
public/assets/   manor-3d/(3D 모델, 동작, 음원 audio/)
media/           음원 생성 원본과 이전 2D 아트 제작 자료
scripts/         예제 회귀, e2e, 저택 브라우저 확인·녹화, 에셋 준비
server/bridge/   clang + lldb-dap 브리지 (Vite 서버 플러그인, Node)
.github/workflows/  정적 데모 배포
src/
  interp/        해석기: parser.ts, interpreter.ts, types.ts (순수 TS)
  state/         공통 상태: 소스, 실행 기록, 선택, 브레이크포인트, 출력. 되감기·이어서 실행. 게임 연결 지점
  panels/        React 패널: editor/(CodeMirror), 툴바, 콘솔, 수첩(인스펙터), 타임라인, 도움말
  game/          Three.js 3D 저택: 세계, 방 배치, 흐름 방, 코드 패치 (변경)
  shell/         상단 바, 왼쪽 아이콘 바, 크기 조절
  platform/      브라우저 디스크 접근, 브리지 클라이언트
  demo/          브라우저 데모의 실행 기록 및 메모리 작업 공간
  test-support/  테스트 도우미
  main.tsx, app.tsx   화면 조립
```

| 실행 위치 | 파일 |
|---|---|
| 브라우저 | `src/**` 전부 |
| Node (테스트) | `src/interp/**`, `src/state/**`, 순수 모델 파일과 `*.test.ts` |
| Node (개발 서버) | `server/**`. clang과 lldb-dap을 실행한다 (변경) |

### 경계 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| A1 | `interp/`와 `state/`는 `react`, `three`, `@codemirror/*`, DOM을 import하지 않는다 (변경) | `src/interp/**`, `src/state/**` | 아니요 |
| A2 | `game/`과 `panels/`는 서로 import하지 않는다. 둘 다 `state/`를 통해서만 읽고 바꾼다 (변경) | `src/game/**`, `src/panels/**` | 아니요 |
| A3 | `three`는 `game/`에서만, `@codemirror/*`는 `panels/editor/`에서만 import한다 (변경) | `src/**` | 아니요 |
| A4 | 두 폴더 이상이 쓰는 타입은 `state/`와 `interp/types.ts`에만 둔다. 같은 타입을 두 곳에 선언하지 않는다 (변경) | `src/**` | 예 (옮기고 import 수정) |

위반:

```ts
// src/game/map-scene.ts
import { highlightLine } from '../panels/editor/editor.tsx'; // A2
// src/state/session.ts
import { Scene } from 'three'; // A1
```

수정:

```ts
// src/game/map-scene.ts
import { selectLine } from '../state/index.ts'; // 에디터는 state의 선택을 읽고 줄을 강조한다
```

### 스타일 규칙

"제품 코드"는 `src/` 아래 `*.{ts,tsx}`다. (변경)

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| S1 | 코드는 TypeScript strict(`tsconfig.json`의 `strict: true`)로 쓴다. 계약(`src/state/`, `src/interp/types.ts`)도 TypeScript로 쓴다 (변경) | 제품 코드, `tsconfig.json` | 아니요 |
| S2 | `any` 금지. `unknown`으로 받고 좁혀서 쓴다 | 제품 코드 | 아니요 |
| S3 | 이름: 변수·함수 camelCase, 타입·인터페이스·클래스·React 컴포넌트 PascalCase, 모듈 상수 UPPER_SNAKE_CASE | 제품 코드 | 예 |
| S4 | 파일 이름은 kebab-case. 예: `map-scene.ts`, `timeline-events.ts` (변경) | 제품 코드 | 예 (이름 바꾸고 import 수정) |
| S5 | 타입만 쓰는 import는 `import type` | 제품 코드의 `*.ts` | 예 |
| S6 | `==` 대신 `===`, `!=` 대신 `!==` | 제품 코드 | 예 |
| S7 | 프레임마다 도는 코드(맵 그리기 루프, 되감기 재생 루프)에서 새 객체·배열을 만들지 않는다 (변경) | `src/state/**`, `src/game/**` | 아니요 |
| S8 | `console.log`를 커밋하지 않는다. `console.warn`, `console.error`는 허용 | 제품 코드 | 예 (호출 삭제) |
| S9 | 코드 이름, 주석, 화면 문구는 영어 (제안) | 제품 코드 | 아니요 |
| S10 | 포맷: 들여쓰기 2칸, 작은따옴표, 세미콜론, 끝 쉼표, 한 줄 100자, LF. C 예제 폴더 `examples/`는 포맷 검사에서 뺀다 (변경) | 제품 코드 | 예 |
| S11 | 타입 오류가 있으면 위반. `pnpm typecheck`(`tsc --noEmit`)가 통과해야 한다 (변경) | 제품 코드 | 아니요 |

### 도구 검사

| 담당 | 규칙 | 근거 |
|---|---|---|
| tsc (`pnpm typecheck`, 자동) | S11 | `tsc --noEmit`, `strict: true` |
| tsc (`pnpm typecheck`, 자동) | S5 | `verbatimModuleSyntax: true`라서 타입만 쓰는 값 import를 `import type` 없이 쓰면 오류 |
| PRoof 모델 검사기 | S1, S2, S3, S4, S6, S7, S8, S9, S10, A1, A2, A3, A4, Q1–Q4, C1–C3, G1–G8, K1–K4 | 도구 설정이 없다. 새 도구는 사람에게 먼저 묻는다 |

S2: strict는 명시적 `any`를 잡지 않는다.
S10: 포맷터가 없으므로 2칸·작은따옴표·세미콜론·끝 쉼표·100자·LF를 PR에서 본다. `examples/`는 제외한다.

### 공통 계약 규칙

계약은 `src/state/`(공통 상태와 그 타입)와 `src/interp/types.ts`(해석기 상태 타입)다. 패널, 게임, 해석기가 같이 쓰는 형식이다. A4와 맞춘다. (변경)

| ID | 규칙 | 자동 수정 |
|---|---|---|
| C1 | 계약 파일을 바꾸는 PR은 제목 앞에 `[계약]`을 붙인다 | 예 (제목에 붙이기) |
| C2 | 계약의 필드나 export를 지우거나 이름을 바꾸면 같은 PR에서 쓰는 곳을 모두 고친다 | 아니요 |
| C3 | 계약 PR 설명에 무엇이 바뀌고 누가 영향을 받는지 적는다 | 아니요 |

### 테스트 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| Q1 | 해석기나 공통 상태를 바꾸면 그 단위 테스트가 통과해야 한다. 새 동작에는 새 테스트를 더한다 (변경) | `src/interp/**`, `src/state/**` | 아니요 |
| Q2 | 앱 코드를 바꾸면 `pnpm test && pnpm build`가 통과해야 한다 (변경) | `src/**`, `index.html`, `package.json`, `vite.config.ts`, `tsconfig.json` | 아니요 |
| Q3 | 같은 기록이면 같은 리플레이가 나와야 한다. 리플레이 코드를 바꾸면 이를 확인하는 테스트가 통과해야 한다 (변경) | `src/state/**`, `src/game/**` | 아니요 |
| Q4 | 테스트는 동작을 확인해야 한다. 단언이 없거나 반환값에 `toBeDefined()`만 하는 테스트는 위반 (변경) | `**/*.test.{ts,tsx}`, `scripts/*.ts` | 아니요 |

### 브랜치·커밋 규칙

| ID | 규칙 | 자동 수정 |
|---|---|---|
| G1 | main에 직접 커밋하지 않는다 | 아니요 |
| G2 | 브랜치 이름: `종류/짧은-설명`. 종류는 feat, fix, refactor, test, docs, chore. 예: `feat/patch-preview` | 아니요 |
| G3 | 커밋 메시지는 Conventional Commits: `종류(범위): 요약`. 요약은 명령형, 50자 이하. 예: `feat(live-sync): add patch commit` | 아니요 |
| G7 | force push는 어떤 경우에도 하지 않는다(`-f`, `--force`, `--force-with-lease`, `+` refspec 모두). 이미 push한 커밋은 새 커밋이나 `git revert`로 바로잡는다 | 아니요 |
| G8 | lockfile은 `pnpm-lock.yaml`이다. 다른 lockfile을 커밋하지 않는다 (변경) | 아니요 |

### PR 규칙

| ID | 규칙 | 자동 수정 |
|---|---|---|
| G4 | PR은 작게. 바뀐 줄이 대략 400줄을 넘으면(`pnpm-lock.yaml`·생성 파일 제외) 나눈다. 웹 앱을 루트로 옮기는 첫 PR(#7)은 예외 (변경) | 아니요 |
| G5 | PR 설명에 무엇을, 왜(`.kiro/specs/*/tasks.md`의 작업 번호), 어떻게 확인하는지 적는다. 화면 변경은 캡처나 짧은 녹화를 붙인다 | 아니요 |
| G6 | 상대방이 승인한 뒤 squash merge로 합친다 | 아니요 |

### Kiro 규칙

| ID | 규칙 |
|---|---|
| K1 | 새 모듈이나 큰 기능은 설계(`.kiro/specs/*/design.md`)와 작업 목록(`.kiro/specs/*/tasks.md`)을 먼저 만든다 |
| K2 | 작업을 끝낸 PR에서 `.kiro/specs/*/tasks.md`의 해당 작업 상태도 같이 바꾼다 |
| K3 | Kiro가 만든 코드도 같은 규칙을 따른다. 작성자가 직접 읽고 이해한 뒤 PR을 올린다 |
| K4 | `.kiro` 폴더는 저장소 루트에 커밋한다. `.gitignore`하지 않는다 |

## 소스에서 빌드하기

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev`는 핫 리로드가 되는 개발 서버와 브리지를 `http://127.0.0.1:5173/`에서 띄운다.

실제 C 실행에는 `clang`과 `lldb-dap`이 필요하다. macOS는 `xcode-select --install`을 실행한다. Linux(확인 안 함)는 LLVM을 설치하고 `clang --version`과 `lldb-dap`이 `PATH`에서 찾히는지 확인한다. Windows는 지원하지 않는다. 없으면 C를 돌리지 않는다. 자세한 내용은 `.kiro/specs/native-bridge/`에 있다.

확인:

| 명령 | 하는 일 |
|---|---|
| `pnpm start` | `pnpm build`가 만든 `dist/`를 브리지와 함께 `http://127.0.0.1:5173/`에서 띄운다. 핫 리로드 없음 |
| `pnpm dev` | 개발 서버(핫 리로드)와 브리지. 주소는 같은 `http://127.0.0.1:5173/` |
| `pnpm build` | 정적 빌드(`dist/`). 정적 파일만으로는 브리지가 없다 |
| `pnpm dev:demo` | 브라우저 데모 개발 서버. 브리지 없음. 기본 주소 `http://127.0.0.1:5173/` |
| `pnpm build:demo` | 데모 정적 빌드(`dist-demo/`) |
| `pnpm preview:demo` | `dist-demo/`를 `http://127.0.0.1:4173/`에서 띄운다 |
| `pnpm test` | 해석기, 상태, 맵 모델, 타임라인 이벤트, 브리지 테스트 (`node --test`, fast-check 속성 테스트 포함, 감시 모드 없음). 브리지 테스트는 clang이나 lldb-dap이 없으면 건너뛴다 |
| `pnpm typecheck` (`pnpm exec tsc --noEmit`) | strict 타입 검사 |
| `pnpm test:e2e` | 앱과 데모를 빌드해 브라우저로 검사한다. 아래 문단 |
| `pnpm hooks:install` | `.githooks/`를 Git 훅 폴더로 정한다. 그 뒤 `git push`가 `pnpm typecheck`와 `pnpm test:e2e`를 돌린다 |

포트: `pnpm start`, `pnpm dev`, `pnpm dev:demo`는 모두 5173을 쓰므로 한 번에 하나만 띄운다. `pnpm preview:demo`는 4173(Vite 기본값)을 쓴다. 포트가 차 있으면 Vite가 다음 빈 포트로 옮기고 그 주소를 출력하므로, 출력된 주소를 연다.

`pnpm test:e2e`는 `pnpm build`와 `pnpm build:demo`를 한 뒤 앱을 `pnpm start`로 5173에, 데모를 `pnpm preview:demo`로 4173에 띄워 ego-browser로 검사하고 서버를 끈다. 두 서버는 `--strictPort`로 뜬다. 두 포트가 비어 있어야 하고, 차 있으면 그 프로세스를 알리고 실패한다. 먼저 `pnpm dev`나 `pnpm start`를 끈다. 시작할 때 ego-browser 기본 프로필에서 두 출처(`http://127.0.0.1:5173`, `http://127.0.0.1:4173`)의 브라우저 저장소를 지우므로, 그 브라우저로 쓰던 BooBug 작업 공간(열어 둔 폴더, 탭, 디스크에 쓰지 않은 편집)이 지워진다. 앱은 수정 모드, 에디터, 패널, 도움말을 보고, 데모는 메모리 누수 흐름을 본다. ego-browser가 없으면 SKIPPED를 출력하고 0으로 끝나며, `REQUIRE_E2E=1`이면 실패한다. `/bridge/health`가 clang이나 lldb-dap이 없다고 하면 실제 C 디버그 검사를 건너뛰었다고 알리고 나머지를 돌린다. `REQUIRE_E2E=1`이면 이것도 실패다. 빌드 시간을 빼면 7초쯤 걸린다. `pnpm hooks:install` 뒤에는 `git push`가 `pnpm typecheck`와 함께 돌리고, `SKIP_E2E=1 git push`로 건너뛴다.

## 라이선스

MIT — [LICENSE](LICENSE).
