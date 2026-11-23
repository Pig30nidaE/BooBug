# BooBug

코드를 따라 움직이는 게임. 첫 언어는 **C**다.

- 코드가 곧 게임 맵이다. 함수는 **방**, 프로세스와 스레드는 **주민**이 된다.
- 코드를 실행하면 주민이 방을 오가고, `malloc`, `fork`, `lock` 같은 문장에서 무언가가 생긴다.
- 코드 에디터와 게임 맵은 **양방향으로** 맞춰진다.

BooBug는 두 가지 형태로 돈다.

| 형태 | 설명 |
|---|---|
| **A — VSCodium 확장** | VSCodium(Code-OSS) 안에 들어가는 `boobug-studio` 확장. 에디터, 파일 트리, 디버그 화면을 그대로 쓴다. |
| **B — 단독 Electron 앱** | `desktop/main.cjs`로 실행되는 단독 앱. VSCodium 없이 Electron 하나로 돈다. |

두 형태는 `src/` 코어(분석·빌드·디버그)와 던전 렌더러(`desktop/`)를 공유한다.

> **실행 조건**
> - macOS Apple Silicon(arm64) 전용이다.
> - Xcode Command Line Tools가 있어야 한다: `clang`, `lldb`, `lldb-dap`.
> - 프로젝트 코드는 내 컴퓨터에서 내 사용자 권한으로 실행된다.

## 양방향 반영

| 방향 | 무엇을 하면 | A | B |
|---|---|---|---|
| 에디터 → 게임 | C 코드 수정 | 같은 VS Code 문서가 바뀜. 맵을 소스에서 다시 만듦. 디버그 중이면 세션이 멈추고 기록이 무효 → 다시 빌드 | 맵을 소스에서 다시 만듦. 디버그 중이면 세션이 멈추고 기록이 무효 → 다시 빌드 |
| 실행 → 게임 | 빌드 후 디버그 | 두 레이아웃이 같은 LLDB 세션을 봄. 멈춘 프레임은 금색, 기록된 실행은 보라색. 끝나면 기록으로 리플레이 | 같은 LLDB 세션. 멈춘 프레임은 금색, 기록된 실행은 보라색. 끝나면 기록으로 리플레이 |
| 게임 → 에디터 | 방을 고르고 수정 요청 → 확인 후 적용 | `applyRoomEdit`. VS Code 문서의 C 코드가 바뀜 (원본 파일·버전이 같을 때만) | 확인 중 (작업 2.2) |
| 게임 → 실행 | 맵에서 지금 상태만 바꾸는 행동 | 아직 없음. LLDB 세션에 적용하는 방법 검토 중 (2.2) | 아직 없음. 검토 중 (2.2) |

### A (VSCodium 확장)

원본은 하나다. 확장 호스트가 가진 **VS Code 문서**(TextDocument)다. BooBug IDE의 Monaco도, VS Code Style의 에디터도 이 문서를 보고 고친다. 그래서 어느 배치에서 고쳐도 같은 코드가 바뀐다.

화면 배치는 두 가지다.

| 화면 배치 | 모습 |
|---|---|
| BooBug IDE | 2.5D 던전과 Monaco 소스 에디터를 한 webview에 둔다 |
| VS Code Style | VS Code 기본 워크벤치 뷰를 쓰고, 던전은 따로 연다 |

두 배치는 같은 VS Code 문서, 같은 LLDB 디버그 세션, 같은 실행 기록을 공유한다. `workbench/layout.cjs`가 `boobug.layout` 설정값(`dungeon` / `code`)으로 전환한다.

### B (단독 Electron 앱)

원본은 `desktop/main.cjs`가 직접 `fs.readFile`로 읽은 C 파일이다. `doc = { file, text }`로 보관하고, 편집·저장·디버그를 Electron IPC(`ipcMain.handle('ide', ...)`)로 처리한다. 레이아웃 전환 없이 Monaco + 던전이 한 화면에 고정된다.

```mermaid
flowchart LR
  subgraph A[A — VSCodium 확장]
    IDE[BooBug IDE<br/>Monaco + 던전] -- 메시지 --> DOC[(VS Code 문서<br/>확장 호스트)]
    VSC[VS Code Style<br/>에디터] --> DOC
  end
  subgraph B[B — 단독 Electron 앱]
    UI[Monaco + 던전<br/>단일 화면] -- IPC --> MAIN[desktop/main.cjs<br/>Electron 메인]
  end
  DOC -- tree-sitter 분석 --> MAP[방·변수 모델]
  MAIN -- tree-sitter 분석 --> MAP
  MAP --> IDE
  MAP --> UI
  DOC -- clang 빌드 + 추적 --> RUN[실행 파일]
  MAIN -- clang 빌드 + 추적 --> RUN
  RUN -- lldb-dap --> DBG[LLDB 세션]
  DBG --> IDE
  DBG --> UI
  RUN -- 호출·스레드·힙 이벤트 --> REC[(실행 기록)]
  REC -- 리플레이 --> IDE
  REC -- 리플레이 --> UI
```

## 무엇을 배우나

좀비 프로세스, 메모리 누수, 교착 상태 같은 버그를 눈으로 보고, 게임 안에서 고친다.

| 버그 | 게임에서 보이는 모습 | 고치는 법 |
|---|---|---|
| 좀비 프로세스 | 끝났는데 방에 남은 주민 | `waitpid` 주문서 붙이기 |
| 메모리 누수 | 주인 없이 쌓이는 물건 | 지금 치우기(`free`) 또는 `free(p);` 주문서 |
| 교착 상태 | 서로 기다리며 멈춘 주민 | 잠금 순서 바꾸기 |

## 구성

```mermaid
flowchart LR
  subgraph A[A — VSCodium 확장]
    WV[webview<br/>던전 + Monaco] <-- 메시지 --> EXT[boobug-studio 확장<br/>확장 호스트]
  end
  subgraph B[B — 단독 Electron 앱]
    UI2[BrowserWindow<br/>던전 + Monaco] <-- IPC --> EMAIN[desktop/main.cjs]
  end
  EXT --> CORE[코어 src/<br/>분석·빌드·디버그]
  EMAIN --> CORE
  CORE --> CLANG[clang · leaks]
  CORE --> DAP[lldb-dap]
  CORE --> NATIVE[native/<br/>추적 코드]
```

| 부분 | 하는 일 | 파일 |
|---|---|---|
| webview (A) | 던전 그리기, Monaco 에디터, 파일 트리, 리플레이 | `workbench/map.js`(입구) + 던전 렌더러 |
| A 확장 호스트 | 배치 전환, VS Code 문서 연결, 브레이크포인트, 수정 요청과 적용 | `workbench/extension.cjs`, `layout.cjs`, `source-host.cjs`, `model.cjs`, `trace.cjs` |
| B 메인 (Electron) | 파일 열기·저장, 빌드·디버그, 메모리 검사 | `desktop/main.cjs`, `desktop/preload.cjs` |
| B 렌더러 | 던전 그리기, Monaco 에디터 | `desktop/ui.js`, `desktop/index.html` |
| 코어 | 방·변수 분석(tree-sitter), 프로젝트 파일 찾기, clang 빌드, LLDB 세션, macOS `leaks` | `src/analyze.cjs`, `project.cjs`, `build.cjs`, `session.cjs`, `dap.cjs`, `leaks.cjs` |
| 던전 렌더러 | 2.5D 맵 그리기 (A·B 공유) | `desktop/dungeon.js`, `room-layout.js`, `room-design.js`, `graveyard.js`, `night-backdrop.js` |
| 추적 코드 | 실행 파일에 함께 링크되어 호출·pthread·힙 이벤트를 기록 | `native/trace.c`, `hooks.h`, `line_table.py` |

### 게임 행동 두 가지

| 행동 | 예 | 소스 코드 | 실행 상태 |
|---|---|---|---|
| **패치** | 주문서 붙이기 | 미리보기 → 확정하면 바뀜 | 기록이 무효가 됨 → 다시 빌드 |
| **런타임 행동** | free, kill, reap, close | 안 바뀜 | 지금만 바뀜. LLDB에 적용하는 방법은 검토 중 |

## 핵심 원칙

1. **진실은 소스 텍스트 하나.** A에서 원본은 확장 호스트의 VS Code 문서다. B에서 원본은 `desktop/main.cjs`가 보관하는 `doc.text`다. 프로그램 모델은 늘 "소스 + 미리보기 패치"에서 계산한다.
2. **패치와 런타임 행동을 나눈다.** 코드를 바꾸는 일과 지금만 바꾸는 일은 길이 다르다.
3. **기록 기반 리플레이.** 실행은 clang + LLDB로 실제로 한다. 리플레이는 그 실행 기록을 다시 보여 준다. 소스가 바뀌면 기록은 무효가 되고 다시 빌드한다.
4. **안정 ID.** 편집해도 같은 함수·문장은 같은 ID를 유지해 화면이 깜빡이지 않는다.
5. **두 레이아웃은 같은 상태를 공유한다(A).** BooBug IDE와 VS Code Style은 같은 VS Code 문서, 같은 LLDB 세션, 같은 실행 기록을 본다.

## 기술

| 영역 | 선택 | 적용 |
|---|---|---|
| A 앱 | VSCodium 1.143.17232 (darwin-arm64, 고정) | `workbench/package.mjs`가 zip을 받아 BooBug.app을 만든다 |
| B 앱 | Electron 45.4.1 | `desktop/main.cjs`가 BrowserWindow를 열고 IPC로 코어를 부른다 |
| 게임 | 2.5D 던전 렌더러 (Pixelbolt 스프라이트) | `desktop/dungeon.js` 등. A·B 공유 |
| 에디터 | monaco-editor 0.52.2 | A: webview에 직접 넣음. B: BrowserWindow에 직접 넣음 |
| 파서 | web-tree-sitter 0.26.3 + tree-sitter-c 0.24.1 | `src/analyze.cjs`. 방·변수·분기 표시를 소스에서 뽑음 |
| 빌드·실행 | clang (`execFile`, shell 없음) + lldb-dap | `src/build.cjs`, `src/session.cjs`, `src/dap.cjs` |
| 기록·리플레이 | `native/trace.c`가 남긴 이벤트 (최대 20,000개) | 실행이 끝난 뒤에도 앞뒤로 다시 봄 |
| 메모리 검사 | macOS `leaks` | `src/leaks.cjs`. 종료 시 누수 주소를 그 실행과 맞춤 |
| 번들 | esbuild 0.28.2 | A: `workbench/map.js` + Monaco worker. B: `desktop/ui.js` + Monaco worker |
| 테스트 (A) | Playwright(CDP)로 BooBug.app 직접 확인 | `scripts/workbench-acceptance.cjs` (`npm run verify:desktop`) |
| 테스트 (B) | Playwright `_electron`으로 단독 앱 확인 | `scripts/acceptance.cjs` (확인 중) |
| 포맷·린트 | Biome | `biome.json` 아직 없음 |
| 타입 검사 | tsc (`allowJs` + `checkJs`) | tsconfig 아직 없음 |
| 패키지 | npm | `package-lock.json` |

실행은 clang으로 실제 빌드하고 LLDB로 실제 디버깅한다. 해석기는 쓰지 않는다.
리플레이는 실행 기록을 다시 보여 준다. 처음부터 다시 실행하지 않는다.
코드는 JavaScript다. 새 파일과 계약은 TypeScript 또는 `.d.ts`로 쓴다 (S1).
패키지는 하나다. 모노레포는 쓰지 않는다. 폴더 경계는 협업 규칙 A1–A4로 지킨다.

### 버전

| 도구 | 버전 |
|---|---|
| macOS | Apple Silicon (arm64) |
| Node | 24 LTS |
| Electron | 45.4.1 |
| VSCodium | 1.143.17232 (darwin-arm64, 고정) |
| VS Code 엔진 | `^1.99.0` |
| monaco-editor | 0.52.2 |
| web-tree-sitter / tree-sitter-c | 0.26.3 / 0.24.1 |
| Biome | 2.6.8 |
| esbuild | 0.28.2 |
| playwright-core | 1.65.1 |
| Xcode Command Line Tools | `clang`, `lldb`, `lldb-dap` |

## 언어

| 언어 | 상태 |
|---|---|
| C | 첫 목표 |
| 그 밖 | 나중에. tree-sitter 문법을 더하는 식으로 넓힌다 |

## 작업 범위

| 번호 | 작업 | 상태 |
|---|---|---|
| 1 | 코드 에디터: VSCodium + Monaco, clang 빌드 | CodeEditor 브랜치에 있음 (main에 아직 안 합침) |
| 2.1 | 코드 기반 맵: 게임 움직임, 디버깅 (LLDB, 리플레이) | CodeEditor 브랜치에 있음 (main에 아직 안 합침) |
| 2.2 | 게임 내 수정을 에디터와 실행에 반영 | **진행 중**. 시작점은 `applyRoomEdit`. A(VS Code 문서)와 B(`main.cjs`의 `doc.text`)에 각각 반영 경로가 필요하고, 메시지 형식은 `contracts/`로 공유한다 |

## 시작하기

Node.js 24와 Xcode Command Line Tools가 있어야 한다.

### A — VSCodium 확장으로 실행

```sh
npm ci
npm start
```

- `npm start`는 번들이 없으면 `npm run package:mac`을 먼저 돌린다.
- `release/BooBug-darwin-arm64/BooBug.app`을 열거나 위 명령으로 바로 실행할 수 있다.
- 패키징은 고정된 ARM64 VSCodium zip을 확인하고 `release/.cache`에 둔다. 이미 받은 파일은 `BOOBUG_CODIUM_ZIP`으로 넘길 수 있다.
- 확장이나 화면 코드를 고친 뒤에는 `npm run package:mac`을 다시 돌린다.

### B — 단독 Electron 앱으로 실행

확인 중. `desktop/build.mjs`로 번들을 만들고 `desktop/package.mjs`로 패키징하는 흐름이 있으나, npm scripts에 단독 실행 명령이 아직 없다.

## 사용법

A 기준이다. B는 화면 구성이 비슷하나 레이아웃 전환이 없다.

### 열기 (A)

- 처음 열면 화면 배치(BooBug IDE / VS Code Style)를 고른다.
- 빈 창에서 **Open folder…**로 내 C 프로젝트를 연다. **Try Lantern**은 고쳐 볼 수 있는 예제를 연다.
- VS Code Style에서는 상태 표시줄의 **Dungeon**으로 맵을 다시 연다.
- 포털 아이콘 옆 프로젝트 이름을 누르면 맵 위에 파일 트리가 열린다.
- 가운데 경계선을 끌거나, 경계선에 초점을 두고 화살표 키로 움직인다. 처음 비율은 맵 60, 에디터 40이다.
- 톱니 메뉴에서 배치를 바꾸거나 비율을 되돌린다.
- 실행이 멈추면 인스펙터가 열린다. 기록이 준비되면 맵 아래에 리플레이 버튼이 나온다.
- 워크스페이스 밖 C 파일을 열면, 그 파일과 그 파일이 쓰는 로컬 include만 맵·빌드·디버그 대상이 된다. 맵 제목에 그 파일 이름이 나온다.
- 소스 탭은 **×** 또는 **⌘W**로 닫는다. 저장하지 않은 파일은 저장할지 묻는다.
- **Preferences: Color Theme**로 테마를 고른다. 기본은 Dark Modern이다. 테마 파일 10개 중 8개(`dark_modern.json` 등)는 macOS VS Code의 MIT 라이선스 theme-defaults 확장에서 복사했고, 2개(`2026-dark.json`, `2026-light.json`)는 직접 만든 것이다([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 참고).

### 빌드와 디버그

- 프로젝트 메뉴의 **Build project**로 컴파일한다.
- **Debug**를 누르거나 **F5**(A)로 디버그한다. 디버그 전에 열린 수정 내용을 저장하고 컴파일한다.
- 프로그램의 작업 폴더는 열린 프로젝트 폴더다.
- 폴더 안 C 파일을 찾아 하나씩 디버그 정보와 함께 컴파일하고, 실행 파일 하나로 링크한다.
- 다른 C 파일이 include하는 C 파일은 clang 의존성 출력으로 찾는다.
- 예제 get_next_line의 `main`은 구현 파일 두 개를 직접 include한다. 그래도 C 파일 세 개의 소스 위치는 따로 남는다. 헤더만 include하는 보통 `main`도 같은 구현을 따로 링크한다.
- 한 폴더에 프로그램이나 구현이 여러 개면, 워크스페이스 설정 **BooBug: Sources**에 쓸 파일을 적는다. 경로는 폴더 기준이다.
- 자동으로 찾을 때 같은 이름의 `_bonus.c`가 있으면 일반 구현을 고른다. 직접 적으면 bonus를 고를 수 있다.
- 시스템 도구로 빌드되는 C 프로젝트만 된다. 외부 라이브러리, 직접 정한 컴파일 옵션, 생성 단계는 따로 붙여야 한다.

맵에서:

| 하면 | 일어나는 일 |
|---|---|
| 방 더블클릭 | 그 함수의 소스 탭이 열림 |
| 방 우클릭, 에디터 여백 | 함수 시작 브레이크포인트 켜고 끄기 |
| 헤더 버튼 (BooBug IDE) | 일시정지, 계속 |
| 인스펙터 | 한 줄씩 실행, LLDB 스택·스레드·변수 보기 |
| 금색 / 보라색 | 멈춘 프레임 / 기록된 실행 |

- VS Code Style에서는 기본 Run and Debug 뷰와 툴바를 쓴다.
- 디버그 중에 소스를 바꾸면 그 기록은 무효가 된다. 다시 빌드해야 한다.

맵 그림 (Pixelbolt 스프라이트):

| 그림 | 뜻 |
|---|---|
| 수문 | 입출력 함수 |
| 가마솥 | 메모리 함수 |
| 똬리 튼 뱀 | 재귀 함수 |
| 항아리 | static 저장소 |
| 두루마리 | 매개변수 |
| 잉크병 | 문자 버퍼 |

- 고른 방의 기호 목록에 소스 줄이 나온다. 바닥에 다 못 그린 변수도 나온다.
- 범례에 분기, 반복, switch 표시가 있다.
- **BooBug: Check Memory at Exit**는 macOS `leaks` 검사를 따로 돌리고, 확인된 주소를 그 실행과 맞춘다.

### 리플레이

- 리플레이는 기록된 함수, 흐름, pthread, 힙 이벤트를 읽는다 (최대 20,000개).
- 실행이 끝나면 시간 막대를 끌거나 추적한 스레드를 고른다.
- 한 걸음 버튼은 기록된 호출과 돌아오는 곳을 따라간다.
- 계속 버튼은 소스 브레이크포인트나 기록된 디버거 멈춤으로 간다.
- 변수 값은 디버거가 멈췄던 곳에서 잡은 값을 보여 준다.
- 시계는 실제로 걸린 시간을 보여 준다. 긴 기다림은 줄이고, 빠른 이벤트는 보기 좋게 벌린다.
- **Graveyard**는 할당이 남은 칸을 보여 준다. **Optimize map**은 기록된 호출 수로 맵을 다시 배치한다. 입구는 그대로다.

[던전 워크스페이스](examples/portal-workbench.png) · [멈춘 디버거](examples/portal-debugger.png) · [픽셀 그림 범례](examples/c-symbols.png) (CodeEditor 브랜치)

### 수정 요청 (`applyRoomEdit`)

이 흐름이 2.2(게임 → 에디터)의 시작점이다.

1. 방이나 변수를 고르고 지시를 적은 뒤 **Copy edit request**를 누른다.
2. BooBug가 소스 범위, 버전, 지시를 클립보드에 복사하고 `onDidRequestEdit`를 보낸다.
3. 로컬 확장은 `vscode.extensions.getExtension('boobug.boobug-studio').exports`로 구독하고 `applyRoomEdit(packet, replacement)`를 부른다.
4. BooBug는 원본 파일과 버전을 확인하고, 적용 전에 묻는다.

**Apply from clipboard**는 직접 복사한 수정본을 적용한다.

## 확인 중

아래 파일은 CodeEditor 브랜치에 있고 목적이 확인된 상태다. 단, A용 `npm run verify:desktop`에 해당하는 B용 단독 실행 명령과 테스트 흐름은 아직 정리가 필요하다. 정리가 끝날 때까지 협업 규칙 검사에서 뺀다.

| 파일 | 확인할 것 |
|---|---|
| `desktop/build.mjs`, `desktop/package.mjs` | B 번들·패키징 흐름. npm scripts에 단독 실행 명령 추가 필요 |
| `scripts/acceptance.cjs` | Playwright `_electron`으로 B를 띄우는 테스트. 현재 환경에서 동작 여부 확인 필요 |
| `src/session.cjs`, `src/dap.cjs` | A·B 공유 코드. `workbench/package.mjs` 번들 목록에는 없음 — A에서 간접 경로로 포함되는지 확인 필요. 협업 규칙 검사 대상임 |

레거시(C 묶음) — 어디서도 import하지 않는 파일. 삭제 여부를 결정한다.

| 파일 | 비고 |
|---|---|
| `src/extension.cjs` | `workbench/extension.cjs`와 별개. import 없음 |
| `src/run.cjs` | import 없음 |
| `native/debug_world.py` | import 없음 |
| `media/map.js` | `workbench/map.js`와 별개. import 없음 |
| `media/world.*` | import 없음 |

## 문서

- `.kiro/specs/live-sync/requirements.md`, `design.md`, `tasks.md` — Live Sync spec. 전제가 바뀌어 다시 쓸 예정. 이 문서를 근거로 코드를 짜지 않는다
- `CONTRIBUTING.md` — 부품별 폴더, 담당, 로컬 환경. 규칙은 README의 협업 규칙을 따른다
- `.kiro/steering/` — Kiro가 읽는 안내. 늘: 제품, 기술, 구조, 결정, 팀 규칙
- `.kiro/hooks/` — Kiro hook. G1 main 보호, G7 force push 금지, 저장한 JS·TS 파일 Biome 검사, tsc 타입 검사(tsconfig를 만들 때까지 꺼 둠)
- `.kiro` 폴더는 저장소 루트에 커밋한다. `.gitignore`하지 않는다 (K4)

## 협업 규칙

모든 PR에 적용한다. 자동 수정 '예'인 규칙은 작성자에게 묻지 않고 고칠 수 있다. `## 확인 중`의 파일은 검사에서 뺀다.
줄 끝에 "(제안)"이 붙은 규칙은 방향 변경으로 새로 제안한 것이다. 합의되면 표시를 지운다.

### 폴더 구조

```
workbench/   A 확장 (VSCodium에 들어감)
               확장 호스트: extension.cjs, layout.cjs, model.cjs, source-host.cjs, trace.cjs
               webview: map.js(입구), shell.js, source-editor.js(Monaco), explorer.js, replay.js, transport.js,
                        map.html, map.css, arcane.css, portal.png
               묶기·실행: package.mjs, start.mjs, mac-main.mjs, package.json(확장 정보), themes/
desktop/     던전 렌더러(A·B 공유): dungeon.js, room-layout.js, room-design.js, graveyard.js, night-backdrop.js
             B 호스트: main.cjs, ui.js, index.html, studio.css, preload.cjs, build.mjs, package.mjs
src/         코어 (A·B 공유, 확장 호스트·Electron 메인에서 돎):
               analyze.cjs, project.cjs, build.cjs, leaks.cjs, session.cjs, dap.cjs
native/      실행 파일에 링크하는 추적 코드: trace.c, hooks.h. LLDB가 읽는 line_table.py
media/       lantern-crypt.png, lantern-crypt.atlas.json
art/         픽셀 그림 만들기 (npm run art → media/)
scripts/     workbench-acceptance.cjs (A 확인), acceptance.cjs (B 확인, 확인 중)
examples/    lantern.c, get_next_line/, haunted_dungeon/
contracts/   계약 파일 (아직 없음, 제안)
```

코드는 세 곳에서 돈다.

> (제안) 던전 렌더러(`desktop/dungeon.js` 등)는 A·B 공유 코드이므로 `workbench/renderer/` 같은 별도 폴더로 이동을 검토한다. 아직 이동하지 않았다.

| 실행 위치 | 파일 |
|---|---|
| webview (A) | `workbench/{map,shell,source-editor,explorer,replay,transport}.js`, 던전 렌더러 |
| 확장 호스트 (A) | `workbench/*.cjs`, `src/*.cjs` |
| Electron 메인 (B) | `desktop/main.cjs`, `src/*.cjs` |
| Electron 렌더러 (B) | `desktop/ui.js`, 던전 렌더러 |

### 경계 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| A1 | webview 코드는 `vscode`, `electron`, `node:*`, `src/`를 직접 import하지 않는다. 확장 호스트·Electron 메인과는 메시지(A: `postMessage`, B: IPC)로만 통신한다 (제안) | webview·렌더러 파일 | 아니요 |
| A2 | 호스트↔webview 메시지와 수정 요청 packet 형식은 `contracts/*.d.ts` 한 곳에만 정의한다 (제안) | webview·렌더러 파일, `workbench/*.cjs`, `desktop/main.cjs` | 아니요 |
| A3 | 코어(`src/`)는 `vscode`, `electron`, `workbench/`, `desktop/`을 import하지 않는다. A·B가 함께 쓰는 순수 로직이다 (제안) | `src/**` | 아니요 || A4 | `workbench/`(A 호스트)와 `desktop/main.cjs`(B 호스트)는 서로 import하지 않는다 (제안) | `workbench/**`, `desktop/main.cjs` | 아니요 |

위반:

```js
// workbench/map.js
const fs = require('node:fs'); // A1
import { analyze } from '../src/analyze.cjs'; // A1
```

수정:

```js
// workbench/map.js
vscode.postMessage({ type: 'refresh' }); // 확장 호스트가 src/analyze.cjs를 부른다
```

### 스타일 규칙

"제품 코드"는 `## 확인 중` 레거시(C 묶음)를 뺀 `workbench/`, `desktop/`, `src/`, `scripts/`, `art/`의 `*.{js,cjs,mjs,ts,d.ts}`다.

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| S1 | JavaScript는 tsconfig의 `allowJs` + `checkJs`로 타입 검사한다. 새 파일과 계약(`contracts/`)은 TypeScript 또는 `.d.ts`로 쓴다 (제안) | tsconfig, 새 파일, `contracts/` | 아니요 |
| S2 | `any` 금지. `unknown`으로 받고 좁혀서 쓴다 | 제품 코드 | 아니요 |
| S3 | 이름: 변수·함수 camelCase, 타입·인터페이스·클래스·React 컴포넌트 PascalCase, 모듈 상수 UPPER_SNAKE_CASE | 제품 코드 | 예 |
| S4 | 파일 이름은 kebab-case. 예: `room-layout.js`, `source-host.cjs` (제안) | 제품 코드 | 예 (이름 바꾸고 import 수정) |
| S5 | 타입만 쓰는 import는 `import type` | 제품 코드의 `*.ts` | 예 |
| S6 | `==` 대신 `===`, `!=` 대신 `!==` | 제품 코드 | 예 |
| S7 | 프레임마다 도는 코드(던전 그리기 루프, 리플레이 재생 루프)에서 새 객체·배열을 만들지 않는다 | 던전 렌더러, `workbench/transport.js`, `workbench/replay.js` | 아니요 |
| S8 | `console.log`를 커밋하지 않는다. `console.warn`, `console.error`는 허용 | 제품 코드 | 예 (호출 삭제) |
| S9 | 코드 이름, 주석, 화면 문구는 영어 (제안) | 제품 코드 | 아니요 |
| S10 | 포맷: 들여쓰기 2칸, 작은따옴표, 세미콜론, 끝 쉼표, 한 줄 100자, LF. `examples/`는 포맷 검사에서 뺀다(42 Norm 코드) (제안) | 제품 코드 | 예 |
| S11 | 타입 오류가 있으면 위반. webview용과 호스트용 tsconfig를 나누고, 루트 tsconfig가 references로 묶는다. `npx tsc -b`가 통과해야 한다 (제안) | 제품 코드 | 아니요 |

### 도구 검사

Biome과 tsc로 바로 잡는 규칙이다. 표에 없는 규칙은 PRoof 모델이 검사기를 만든다. 확인 결과는 Biome 2.6.8 기준이다. Biome 설정은 `biome.json`에 둔다(아직 없음). `## 확인 중` 파일과 `examples/`는 설정에서 뺀다.

| ID | 도구 규칙 | 기본 상태 | 확인 결과 |
|---|---|---|---|
| S11 | `npx tsc -b` (`allowJs`, `checkJs`) | — | esbuild는 타입 오류를 안 잡으므로 따로 돌림. tsconfig가 아직 없음 |
| S2 | `suspicious/noExplicitAny` | 켜짐 (warn) | TS에서 잡힘. PR을 막으려면 error로 올림. JSDoc `@type {any}`는 안 잡힘 |
| S5 | `style/useImportType` | 켜짐 (warn), 안전 수정 | 잡힘 |
| S6 | `suspicious/noDoubleEquals` | 켜짐 (error) | 잡힘. `.js`, `.cjs`도 잡힘 |
| S8 | `suspicious/noConsole` | **꺼짐** | 켜야 함. `allow: ["warn", "error"]`를 안 주면 warn도 잡음. `.js`, `.cjs`도 잡힘 |
| S3 | `style/useNamingConvention` | 꺼짐 | 켜면 잡힘. 모듈 상수는 camelCase도 통과 → UPPER_SNAKE_CASE 강제는 안 됨 |
| S4 | `style/useFilenamingConvention`, `filenameCases: ["kebab-case"]` | 꺼짐, 자동 수정 없음 | 켜면 잡힘 |
| S10 | formatter, `javascript.formatter.quoteStyle: "single"` | 켜짐 (기본 들여쓰기는 탭, 큰따옴표) | `biome.json`에 2칸·작은따옴표를 꼭 적어야 함 |
| A1 | `style/noRestrictedImports` + overrides | 꺼짐 | 잡힘. `import`와 `require()` 모두 |
| A3 | `style/noRestrictedImports` + overrides | 꺼짐 | A1과 같은 방식 |

| 도구로 안 되는 규칙 | 맡는 곳 |
|---|---|
| A2, A4, S1, S2의 JSDoc `any`, S3의 모듈 상수, S7, S9, Q1–Q4, C1–C3, G1–G8, K1–K4 | PRoof 모델 검사기 |

### 공통 계약 규칙

`contracts/`(제안)는 A·B가 같이 쓰는 계약이다. webview↔A 호스트 메시지, B IPC 메시지, 수정 요청 packet, 확장이 내보내는 API(`onDidRequestEdit`, `applyRoomEdit`, `getSelection`, `getSelectedObject`)를 둔다.

| ID | 규칙 | 자동 수정 |
|---|---|---|
| C1 | 계약 파일을 바꾸는 PR은 제목 앞에 `[계약]`을 붙인다 | 예 (제목에 붙이기) |
| C2 | 계약의 필드나 export를 지우거나 이름을 바꾸면 같은 PR에서 쓰는 곳을 모두 고친다 | 아니요 |
| C3 | 계약 PR 설명에 무엇이 바뀌고 누가 영향을 받는지 적는다 | 아니요 |

### 테스트 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| Q1 | 코어를 바꾸면 그 코어의 단위 테스트가 통과해야 한다. 새 동작에는 새 테스트를 더한다 (제안) | `src/**` | 아니요 |
| Q2 | A의 확장·webview·코어를 바꾸면 `npm run verify:desktop`이 통과해야 한다 (제안) | `workbench/**`, 던전 렌더러, `src/**`, `native/**` | 아니요 |
| Q3 | 같은 기록이면 같은 리플레이가 나와야 한다. 리플레이 코드를 바꾸면 이를 확인하는 테스트가 통과해야 한다 (제안) | `workbench/replay.js`, `workbench/transport.js`, `workbench/trace.cjs` | 아니요 |
| Q4 | 테스트는 동작을 확인해야 한다. 단언이 없거나 반환값에 `toBeDefined()`만 하는 테스트는 위반 | `**/__tests__/**`, `**/*.test.{js,ts}`, `scripts/*.cjs` | 아니요 |

### 브랜치·커밋 규칙

| ID | 규칙 | 자동 수정 |
|---|---|---|
| G1 | main에 직접 커밋하지 않는다 | 아니요 |
| G2 | 브랜치 이름: `종류/짧은-설명`. 종류는 feat, fix, refactor, test, docs, chore. 예: `feat/patch-preview` | 아니요 |
| G3 | 커밋 메시지는 Conventional Commits: `종류(범위): 요약`. 요약은 명령형, 50자 이하. 예: `feat(live-sync): add patch commit` | 아니요 |
| G7 | force push는 어떤 경우에도 하지 않는다(`-f`, `--force`, `--force-with-lease`, `+` refspec 모두). 이미 push한 커밋은 새 커밋이나 `git revert`로 바로잡는다 | 아니요 |
| G8 | lockfile은 `package-lock.json`이다. 다른 lockfile을 커밋하지 않는다 (제안) | 아니요 |

### PR 규칙

| ID | 규칙 | 자동 수정 |
|---|---|---|
| G4 | PR은 작게. 바뀐 줄이 대략 400줄을 넘으면(`package-lock.json`·생성 파일 제외) 나눈다. CodeEditor 브랜치 첫 병합 PR은 예외 (제안) | 아니요 |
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

코드는 아직 CodeEditor 브랜치에 있다. 합치면 main에서 아래 명령이 돈다.

```sh
npm ci
npm run package:mac
npm start
```

확인:

| 명령·변수 | 하는 일 |
|---|---|
| `npm run verify:desktop` | A: 묶인 앱에서 이동, 브레이크포인트, LLDB 변수, 한 걸음, 종료, 리플레이를 확인. 프로젝트 복사본을 써서 원본은 그대로 |
| `npm run verify:startup` | A: 묶인 앱의 첫 화면 확인. 처음 켜기, 저장 안 한 편집이 있는 다시 켜기, 첫 프레임, 화면 나누기, 인스펙터, 창 크기 바꾸기 |
| `npm run verify:open` | A: workspace trust와 기본 대화상자를 켠 상태로 프로젝트 열기 확인 |
| `npm test` | 코어 단위 테스트 (`src/**/*.test.cjs`, Node 내장 `node:test`) |
| `BOOBUG_TEST_SEPARATE=1` | 같은 예제를 C 파일 세 개를 따로 링크해서 확인 |
| `BOOBUG_CAPTURE_DIR` | 실제로 멈춘 디버거 화면을 저장 |
| `BOOBUG_TEST_SHELL=1` | 직접 만든 디버거 버튼, 두 배치 사이 문서 수정, 화면 나누기 확인 |
| `BOOBUG_TEST_EMPTY=1` | 첫 화면에서 기본 예제 열기 확인 |
| `npm run art` | 픽셀 프로젝트를 로컬 Pixelbolt MCP로 보내 PNG와 프레임 아틀라스 생성 |
