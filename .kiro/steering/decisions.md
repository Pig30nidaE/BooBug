---
inclusion: always
---

# 결정 기록

이미 정한 기술 결정이다. 근거는 README와 아래 실험 결과에 있다.
아래와 다른 방향을 제안하려면, 먼저 그 결정의 "이유"를 반박할 근거를 댄다. 근거 없이 다른 방향으로 코드를 쓰지 않는다.

2026-11-24: 웹 방향으로 바꾸기로 동료와 합의함 (2026-11-24).
Phaser 4 + CodeMirror 6 + React + Vite + TypeScript 해석기로 만들고, pnpm을 쓰며, 웹 브라우저에서 실행한다.
이전 결정(A: VSCodium 확장, B: 단독 Electron 앱)은 "버린 대안"에 남겼다.

2026-11-29: clang + LLDB를 다시 쓰기로 정함.

2026-11-29: C는 clang + lldb-dap으로만 돌린다. TypeScript 해석기는 C 실행과 진단에 쓰지 않는다. 브리지가 없으면 C를 돌리지 않고 필요한 것을 알린다. `src/interp/`는 공통 타입(`types.ts`)과 테스트용 기록 만들기에만 남는다. 내장 예제는 실제 C(`examples/c/`)다.

2026-12-05: Biome을 쓰지 않기로 정함.

## 근거

`feat/codemirror-spike` 브랜치의 `.kiro/specs/codemirror-spike/results.md` (2026-11-24 비교 실험):

- 되감기는 해석기를 다시 돌리지 않고 저장된 상태를 읽어 2–10 ms 안에 된다. 코드를 고치면 고친 문장 앞까지 상태를 유지하고 이어서 실행한다(무작위 편집 300개에서 처음부터 실행한 결과와 같음).
- Node와 pnpm만으로 브라우저에서 바로 열린다(첫 설치 3.3초, 첫 화면 약 0.8초). 대신 해석기가 지원하는 C 범위가 좁아서, 포인터와 입출력부터 넓혀야 한다.

## 현재 진행 상태

- 비교 시제품은 `feat/codemirror-spike`의 `spike/codemirror/`에 있다. main에 머지하지 않고 비교 기록으로 남긴다.
- 제품 코드는 저장소 루트에 있다(`src/`, `package.json`, `index.html` 등). 폴더 나누기(`src/{interp,state,panels,game}/`)는 workspace-tools 작업 1에서 끝냈다. 그 뒤 `src/shell/`(공통 화면 틀), `src/platform/`(브라우저 디스크 접근, 브리지 클라이언트), `server/bridge/`가 더해졌다.
- (2026-11-29) workspace-tools는 작업 1–10, 12, 13이 main(PR #11, #12)과 `feat/live-lldb-and-tools`에 들어갔다. 남은 것은 11(겹친 점 쌓기), 14 체크포인트, 선택 속성 테스트다. `interpreter-pointers` spec은 아직 만들지 않았다.
- (2026-11-29) 게임은 Phaser 2.5D 호출 맵에 더해 Three.js 3D 저택(`src/game/manor-*`)이 들어갔다. spec은 `manor-3d`, `manor-integration`이다.
- (2026-12-02) 2.5D 호출 맵, 에셋 갤러리, 2D 아틀라스와 쓰지 않는 음원, `phaser` 의존성을 지웠다. 게임은 3D 저택만 쓴다. 음원 11개는 `public/assets/manor-3d/audio/`로 옮겼다.
- (2026-12-04) 디버깅 시점을 1인칭에서 조감도로 바꿨다(#46). `manor-first-person.ts`, `manor-interior.ts`를 지웠고, 닫힌 빈 방은 안개로 가린다. 실행 세션은 에디터 탭과 따로 산다(#49): 탭을 바꾸거나 모두 닫아도 live LLDB, flow, 브레이크포인트, 콘솔이 유지된다. 저택 새 함수·호출 검색·return 값(#47)과 include(#48)가 main에 들어갔다. 힙 묘지를 지우고 살아 있음·해제됨·누수 블록을 Inspect에서 보여 준다(#50).
- (2026-11-29) clang + lldb-dap 브리지가 들어갔다(PR #11에서 main에 머지, `feat/live-lldb-and-tools`에서 live LLDB로 넓힘). 2026-11-29에 쓰기로 정했다. spec은 `native-bridge`다.
- 옛 코드(`workbench/`, `desktop/`, 옛 `src/`, `native/`, 옛 `scripts/`, `art/`, `contracts/`, npm 설정)는 2026-11-24에 지웠다. Monaco도 함께 없어졌다. 지금 `scripts/`에는 `examples-regression.ts`, `e2e.sh`, `prepare-manor-assets.py`와 저택 브라우저 확인·녹화 스크립트(`verify-manor-*.mjs`, `record-manor-*.mjs`, `manor-browser-tools.mjs`)가 있다.

## 바뀐 결정

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 앱은 웹 앱이다. React 19 + Vite 8, 브라우저에서 실행한다 | 설치 없이 열리고 OS를 가리지 않는다. 실제 C 실행만 개발 서버와 clang, lldb-dap이 필요하다 | A: VSCodium 확장. macOS 앱 묶음과 확장 호스트·webview 메시지 길이 필요해 무겁다 |
| | | B: 단독 Electron 앱. 실행 방식은 A와 같고 껍데기만 다르며, 웹보다 배포가 무겁다 |
| C는 clang + lldb-dap으로만 돌린다 (2026-11-29) | C 프로그램은 실제 컴파일러로 돌려야 한다. 해석기는 C 일부만 읽어서 실제 C(`argv[1]`, `!`, 포인터)에 엉뚱한 오류를 냈다 | 해석기와 브리지 두 경로. 해석기가 읽는 파일만 해석기로 돌리면, 같은 C가 파일에 따라 다르게 돌고 해석기 오류가 섞인다 |
| clang + lldb-dap 브리지는 실제 C를 컴파일해 줄마다 기록하고, 그 기록을 해석기와 같은 `Session`으로 바꾼다. C 파일의 Start Debug는 브리지가 있으면 live LLDB로 시작한다 (2026-11-29) | 실제 C 전체를 돌리고, 되감기·타임라인·맵을 해석기 실행과 같이 쓴다. jump, until, return, expr을 LLDB로 한다 | clang + LLDB만 쓰기. 코드를 바꾸면 기록이 무효가 되어 고친 곳부터 이어서 실행할 수 없다(브리지 실행은 처음부터 다시 돈다). 개발 서버와 도구 설치가 필요해 정적 배포에서는 못 쓴다 |
| 터미널은 xterm + node-pty, 셸은 `BOOBUG_SHELL=1`일 때만 (2026-12-02) | 실제 터미널처럼 색·커서·탭 완성·전체 화면 프로그램이 된다. 셸은 이 컴퓨터의 명령을 실행하므로 켤 때만 연다. 전송은 새 WebSocket 없이 fetch 스트림 + POST | 직접 만든 줄 단위 화면, macOS `script` 명령으로 만든 가상 터미널 |
| 앱 실행은 `pnpm build` 뒤 `pnpm start`(`vite preview`), 개발은 `pnpm dev`(`vite`) (2026-12-05) | 앱을 쓰기만 할 때는 핫 리로드가 필요 없다. `pnpm build`가 만든 `dist/`를 preview 서버로 띄우고, 같은 브리지 플러그인을 preview 서버에도 붙여(`configurePreviewServer`) 실제 C를 돌린다. 빌드와 실행은 따로 둔다. 코드를 고치는 사람은 그대로 `pnpm dev`를 쓴다 | `pnpm dev`를 `pnpm start`로 바꾸기(개발에 핫 리로드가 없어짐), `start`를 `vite`의 별칭으로 두기(이름만 다르고 HMR·파일 감시가 그대로 돈다), `start`에 빌드까지 묶기(실행할 때마다 다시 빌드한다) |
| 에디터는 CodeMirror 6 | 작고 브라우저에서 바로 뜬다. 줄 강조, 여백 표시, 장식을 직접 다룬다 | Monaco |
| 게임 화면은 Three.js 3D 저택 하나 (2026-12-02) | 실제로 쓰는 화면은 3D 저택뿐이고, 2.5D 맵은 WebGL이 없을 때만 나와 관리 비용만 들었다. CC0 3D 팩으로 방·복도를 만든다(힙 묘지는 2026-12-04 #50에서 지움) | Phaser 4 2.5D 호출 맵(2026-11-24 결정, 2026-12-02 지움), 직접 짠 Canvas 던전 렌더러(`desktop/dungeon.js`) |
| 언어는 TypeScript strict | 해석기 상태와 패널이 같은 타입을 본다 | JavaScript + `checkJs` |
| 패키지는 pnpm (`pnpm-lock.yaml`) | 시제품에서 문제없이 썼다. corepack으로 버전을 고정한다 | npm (`package-lock.json`) |
| 포맷·린트 도구를 쓰지 않는다. 타입 검사는 tsc, 나머지 팀 규칙은 PRoof 모델 검사기 (2026-12-05) | Biome은 `package.json`에도 `biome.json`에도 들어온 적이 없다. 훅은 `biome.json`이 없어 아무것도 검사하지 않았고, 그 사이 규칙 S4, S6, S8, S10, A1–A3은 실제로 PRoof 모델이 봤다. 쓰지 않는 도구를 담당으로 적으면 검사하는 곳이 잘못 읽힌다. 새 의존성 없이 tsc(S11, `verbatimModuleSyntax`로 S5)와 PRoof 모델 검사기로 나눈다 | Biome 2.6.8(2026-11-24 결정, 설치하지 않음), ESLint + Prettier |

## 유지되는 결정

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 패키지는 하나다(저장소 루트). 모노레포는 쓰지 않는다 | 폴더 경계는 협업 규칙 A1–A4로 지킨다 | 폴더별 패키지(workspaces) |
| 진실은 한 곳이다. 소스 텍스트와 실행 기록은 공통 상태(`src/state/`)에 있다 | 에디터, 콘솔, 수첩, 타임라인, 게임이 어긋나지 않는다 | 패널마다 따로 들고 있기 |
| 게임 행동은 패치(코드 변경)와 런타임 행동(지금 상태만 변경)으로 나눈다 | 코드를 바꾸는 일과 지금만 바꾸는 일은 길이 다르다 | 한 길로 처리 |
| 편집해도 같은 함수·문장은 같은 ID | 화면이 깜빡이지 않는다. 지금은 줄 번호를 쓰고, 안정 ID는 예정 | 매번 새 ID |

## 미결 사항

| 항목 | 상태 |
|---|---|
| 브리지 지원 OS | macOS에서 확인. Linux 확인 안 함. Windows는 heap shim이 POSIX라 안 됨 (`native-bridge` N3) |
| 정수가 아닌 변수 표시(구조체, 배열, `double`, 문자열) | `Frame.vars`가 숫자만 담아 버린다. 계약 변경 필요 (`native-bridge` N4) |
| 브리지 실행에서 이어서 실행 | 지금은 Resume with edits가 처음부터 다시 컴파일하고 실행한다. 고친 곳부터 이어 가는 방법은 미정 |
| 브리지 배포 | 브리지는 Vite 서버 플러그인이라 `pnpm dev`와 `pnpm start`(`dist/`를 띄우는 preview 서버)에서만 돈다. `pnpm build` 결과물만 정적 배포하면 브리지가 없다. 정적 배포에서 실제 C를 돌릴 방법은 미정 |
| 해석기 C 범위 확장 | 하지 않음(2026-11-29). C는 clang이 돌린다. `interpreter-pointers` spec은 만들지 않는다 |
| 저택에서 코드 고치기(핫바 넣기, Space 지우기)의 확정 단계 | 지금은 미리보기 없이 바로 에디터 텍스트를 바꾼다. 핵심 원칙 2(패치는 미리보기 → 확정)와 맞출지 정해야 한다 (`manor-flow` 10.6) |
| 런타임 행동(free, kill, reap, close)을 해석기 상태에 적용하는 방법 | 미정 |
| 좀비 프로세스·교착 상태 예제에 필요한 `fork`, 스레드 | 범위 밖. 나중에 정함 |
| Kiro 훅 | `guard-main`, `post-task-verify`, `examples-regression`, `kiro-usage-log`, `ui-english-check`를 `.kiro/hooks/`에 만들었다. 프롬프트 훅 둘은 실제 발동을 아직 확인하지 못했다 |
| 예제 회귀의 출력 비교 | 해석기에 `printf`가 없어 종료 값·상태·누수 개수·오류·단계 수만 비교한다. `interpreter-pointers`에서 출력 필드를 더함 |
| 에셋 다시 만들기 | 음원은 `media/haunted-manor/soundkit.py`의 원본을 보존한다. 재생성 절차는 `media/haunted-manor/README.md`를 따른다. 이전 2D 아틀라스와 그 제작 원본은 현재 앱과 분리한다. `scripts/prepare-manor-assets.py`가 선택한 3D 모델을 가져온다. 제작 원본과 라이선스를 유지한다 |
