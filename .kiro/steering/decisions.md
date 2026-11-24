---
inclusion: always
---

# 결정 기록

이미 정한 기술 결정이다. 근거는 README와 아래 실험 결과에 있다.
아래와 다른 방향을 제안하려면, 먼저 그 결정의 "이유"를 반박할 근거를 댄다. 근거 없이 다른 방향으로 코드를 쓰지 않는다.

2026-11-24: 웹 방향으로 바꾸기로 동료와 합의함 (2026-11-24).
Phaser 4 + CodeMirror 6 + React + Vite + TypeScript 해석기로 만들고, pnpm을 쓰며, 웹 브라우저에서 실행한다.
이전 결정(A: VSCodium 확장, B: 단독 Electron 앱, clang + LLDB 실행)은 "버린 대안"에 남겼다.

## 근거

`feat/codemirror-spike` 브랜치의 `.kiro/specs/codemirror-spike/results.md` (2026-11-24 비교 실험):

- 되감기는 해석기를 다시 돌리지 않고 저장된 상태를 읽어 2–10 ms 안에 된다. 코드를 고치면 고친 문장 앞까지 상태를 유지하고 이어서 실행한다(무작위 편집 300개에서 처음부터 실행한 결과와 같음).
- Node와 pnpm만으로 브라우저에서 바로 열린다(첫 설치 3.3초, 첫 화면 약 0.8초). 대신 해석기가 지원하는 C 범위가 좁아서, 포인터와 입출력부터 넓혀야 한다.

## 현재 진행 상태

- 비교 시제품은 `feat/codemirror-spike`의 `spike/codemirror/`에 있다. main에 머지하지 않고 비교 기록으로 남긴다.
- 제품 코드는 저장소 루트에 있다(`src/`, `package.json`, `index.html` 등). 시제품을 옮겨 왔고, 폴더 나누기(`src/{interp,state,panels,game}/`)는 workspace-tools 작업에서 한다.
- 다음 spec: `workspace-tools`(패널, 파일, 에디터, 툴바, 콘솔, 수첩, 타임라인, 단축키, 도움말), `interpreter-pointers`(포인터, 배열, printf, 오류 감지).
- 옛 코드(`workbench/`, `desktop/`, 옛 `src/`, `native/`, 옛 `scripts/`, `art/`, `contracts/`, npm 설정)는 2026-11-24에 지웠다. 지금 `scripts/`에는 새로 만든 `examples-regression.ts`만 있다. Monaco도 함께 없어졌다.

## 바뀐 결정

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 앱은 웹 앱이다. React 19 + Vite 8, 브라우저에서 실행한다 | 설치 없이 열리고 OS를 가리지 않는다 | A: VSCodium 확장. macOS 앱 묶음과 확장 호스트·webview 메시지 길이 필요해 무겁다 |
| | | B: 단독 Electron 앱. 실행 방식은 A와 같고 껍데기만 다르며, 웹보다 배포가 무겁다 |
| 실행은 TypeScript로 만든 C 해석기. 단계마다 상태를 저장한다 | 되감기와 "고친 곳 앞까지 유지하고 이어서 실행"이 된다 | clang + LLDB 실행. 실제 프로그램을 돌리지만, 코드를 바꾸면 기록이 무효가 되어 이어서 실행할 수 없다 |
| 에디터는 CodeMirror 6 | 작고 브라우저에서 바로 뜬다. 줄 강조, 여백 표시, 장식을 직접 다룬다 | Monaco |
| 게임 화면은 Phaser 4 (2.5D 아이소메트릭, 픽셀 아트) | 기존 Pixelbolt 스프라이트를 그대로 쓴다. 타일, 카메라, 트윈이 기본으로 있다 | 직접 짠 Canvas 던전 렌더러(`desktop/dungeon.js`) |
| 언어는 TypeScript strict | 해석기 상태와 패널이 같은 타입을 본다 | JavaScript + `checkJs` |
| 패키지는 pnpm (`pnpm-lock.yaml`) | 시제품에서 문제없이 썼다. corepack으로 버전을 고정한다 | npm (`package-lock.json`) |

## 유지되는 결정

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 패키지는 하나다(저장소 루트). 모노레포는 쓰지 않는다 | 폴더 경계는 협업 규칙 A1–A4로 지킨다 | 폴더별 패키지(workspaces) |
| 진실은 한 곳이다. 소스 텍스트와 실행 기록은 공통 상태(`src/state/`)에 있다 | 에디터, 콘솔, 수첩, 타임라인, 게임이 어긋나지 않는다 | 패널마다 따로 들고 있기 |
| 게임 행동은 패치(코드 변경)와 런타임 행동(지금 상태만 변경)으로 나눈다 | 코드를 바꾸는 일과 지금만 바꾸는 일은 길이 다르다 | 한 길로 처리 |
| 편집해도 같은 함수·문장은 같은 ID | 화면이 깜빡이지 않는다. 지금은 줄 번호를 쓰고, 안정 ID는 예정 | 매번 새 ID |
| 포맷·린트는 Biome, 타입 검사는 tsc, 나머지 팀 규칙은 PRoof 모델 검사기 | 기계로 잡히는 규칙은 도구로, 맥락이 필요한 규칙은 모델로 나눈다 | ESLint + Prettier |

## 미결 사항

| 항목 | 상태 |
|---|---|
| 해석기 C 범위 확장(포인터, NULL, 배열, `++`/`--`, `printf`, 오류 감지) | interpreter-pointers spec에서 정함 |
| 런타임 행동(free, kill, reap, close)을 해석기 상태에 적용하는 방법 | 미정 |
| 좀비 프로세스·교착 상태 예제에 필요한 `fork`, 스레드 | 범위 밖. 나중에 정함 |
| Kiro 훅 | `post-task-verify`, `examples-regression`, `biome-on-save`(새 구조 `src`·`scripts`, `.tsx` 포함으로 수정함), `kiro-usage-log`, `ui-english-check`를 `.kiro/hooks/`에 만들었다. 프롬프트 훅 둘은 실제 발동을 아직 확인하지 못했다 |
| `typecheck-on-stop` 훅 | 꺼 둔 채 남아 있다. `post-task-verify`와 겹치므로 지울지 정함 |
| 예제 회귀의 출력 비교 | 해석기에 `printf`가 없어 종료 값·상태·누수 개수·오류·단계 수만 비교한다. `interpreter-pointers`에서 출력 필드를 더함 |
| `biome.json` 작성 | 준비 중 |
| 스프라이트 다시 만드는 방법(`art/`를 지웠으므로) | 미정. 원본은 `media/lantern-crypt.*`, 앱은 `public/assets/`의 복사본을 쓴다 |
