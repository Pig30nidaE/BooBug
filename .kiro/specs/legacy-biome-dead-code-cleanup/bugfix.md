# Bugfix Requirements Document

## Introduction

저장소에는 없는 도구와 지운 기능을 지금 있는 것처럼 적은 코드와 문서가 남아 있다.

- Biome은 설치한 적이 없다(`package.json`에 없고 `biome.json`도 없다). 그런데 훅, 소스 주석, README, steering이 Biome을 포맷·린트 도구로 적고, 규칙 S4, S6, S8, S10, A1, A2, A3의 검사 담당을 Biome으로 둔다. 그래서 이 규칙들은 실제로 검사하는 곳이 없는 것처럼 읽힌다.
- 2.5D 호출 맵, 에셋 갤러리, 2D 아틀라스, Phaser(2026-12-02 지움), 해석기 기반 C 진단(2026-11-29부터 쓰지 않음)의 흔적이 코드, 주석, 문서에 남아 있다.
- 지금 소스에서 아무도 쓰지 않는 export, 상태, CSS 클래스가 있다.

이미 해결됨(#53에서 해결됨): 처음 이 spec을 쓸 때 결함으로 적은 두 항목은 PR #53 "chore: clean unused assets and archive generated media"(커밋 `532fce2`)가 `main`에서 고쳤다. 그래서 결함 목록에서 빼고 번호를 다시 매겼다.

- 안 쓰는 모델 `halloween/plaque_candles.glb`, `dungeon/stairs_long.glb`, `kenney/gravestone-round.glb`(#53은 `halloween/crypt.glb`도 지움)
- `media/haunted-manor/README.md`의 Asset gallery·Phaser 안내. #53이 이 파일을 2D/Phaser 원본과 `soundkit.py`의 보관 설명으로 다시 썼고, `art-upgrade-plan.md`에 보관 안내를 더했다

이 파일들은 #53이 남긴 그대로 둔다(3.14).

사용자 결정(확정): Biome은 다시 들이지 않고 완전히 지운다. 대신 ESLint, Prettier 같은 다른 린터도 더하지 않는다(새 도구는 사람에게 먼저 묻는다). Biome이 맡던 규칙은 tsc나 PRoof 모델 검사기로 옮긴다.

범위 밖: 상단 바의 `v2.5D` 배지(사람이 그대로 두기로 정함, 3.13), 같은 파일 안에서만 쓰는 심볼의 `export` 키워드 떼기(약 100개, 동작 변화 없는 정리라 이번에는 하지 않음), `src/interp/` 해석기 삭제(테스트 기록과 `types.ts`에 씀), `examples/` 포맷, 끝난 spec의 기록 문서(`results.md` 등).

PR 1에 더한 문제(2026-12-05, 사람이 정함): PR #52 "chore: run the app with pnpm start"(커밋 `0d85e15`)가 `main`에 들어간 뒤, 제출 전 마지막 변경으로 아래 세 가지를 PR 1(`chore/remove-biome`)에 같이 넣는다.

- A. README의 명령 블록을 복사해 macOS 기본 셸(대화형 zsh)에 붙여 넣으면 실패한다. 명령 뒤에 붙인 `# 설명`이 주석이 아니라 인자로 넘어간다(1.13, 1.14)
- B. `pnpm test:e2e`(`scripts/e2e.sh`, `.githooks/pre-push`가 부름)가 `main`에서도 실패하고, 실패하지 않을 때도 검사하지 않은 부분을 통과로 보고한다. e2e를 통째로 다시 쓰고, 빌드한 앱(`pnpm start`)과 브라우저 데모(`pnpm preview:demo`)를 검사한다(1.15–1.18)
- C. #52 뒤 README가 포트, `pnpm start`/`pnpm dev` 차이, `pnpm test:e2e`를 설명하지 않고, 브리지가 개발 서버에서만 돈다는 옛 문장이 남아 있다(1.19, 1.20)

현재 기준: `origin/main`(`0d85e15`, #52·#53 포함)에서 `pnpm exec tsc --noEmit`이 통과한다. 이 작업은 `main`이 아닌 브랜치에서 하고(G1), 바뀐 줄이 400줄을 넘으면 PR을 나눈다(G4). PR 1은 A–C를 더해 400줄을 넘을 수 있다. 사람이 PR 1에 넣기로 정했으므로 나누지 않고, 줄 수와 이유를 PR 설명에 적는다.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN 제품 코드 파일을 저장하면 THEN the system `.kiro/hooks/biome-on-save.json`이 `.kiro/hooks/scripts/biome-saved-file.mjs`를 돌리고, 이 스크립트는 `biome.json`이 없어서 아무 검사 없이 끝난다. 훅 이름은 "Biome check on saved file (S2-S6, S8, S10, A1, A3)"라서 그 규칙을 검사하는 것처럼 보인다

1.2 WHEN `src/shell/shell-parts.tsx`의 `ResizeHandle`을 읽으면 THEN the system 설치되지 않은 도구용 주석 `// biome-ignore lint/a11y/useSemanticElements: ...`를 보여 준다

1.3 WHEN README.ko.md를 읽으면 THEN the system `## 기술` 표의 "포맷·린트 | Biome 2.6.8", `### 버전` 표의 Biome 행, `## 문서`의 "`.kiro/hooks/` — ... 저장 시 Biome 검사", `### 도구 검사` 절의 Biome 설명과 Biome 규칙 표로 Biome을 쓰는 도구처럼 적는다

1.4 WHEN README.md를 읽으면 THEN the system 1.3과 같은 내용을 영어로 적는다(`Format/lint | Biome 2.6.8`, 버전 표의 Biome 행, 도구 검사 절)

1.5 WHEN `.kiro/steering/tech.md`를 읽으면 THEN the system 버전 표에 "Biome 2.6.8 (아직 `package.json`에 없음)" 행과 도구 검사 현황 표에 Biome 행을 둔다

1.6 WHEN `.kiro/steering/team-rules.md`의 규칙 검사 담당 표를 읽으면 THEN the system S4, S6, S8, S10, A1, A2, A3의 담당을 "Biome (자동)"으로 적고 "`biome.json`은 아직 없어서 Biome 검사는 준비 중"이라고 적는다. 또 S2(`any` 금지)를 tsc 담당으로 적지만 tsc strict는 명시적 `any`를 잡지 않는다

1.7 WHEN `.kiro/steering/decisions.md`를 읽으면 THEN the system 유지되는 결정에 "포맷·린트는 Biome ..."을 두고, 미결 사항에 `biome-on-save` 훅과 "`biome.json` 작성 | 준비 중"을 남긴다

1.8 WHEN `src/app.tsx`가 디버그 단계, 패치, 브레이크포인트를 처리하면 THEN the system 읽는 곳이 없는 상태 `setCue`(주석: "Only the removed 2.5D call map drew it")를 계속 계산해 넣고, 이를 위해 `src/state/manor-cue.ts`의 `ManorCue`, `manorStepCue`, `manorPatchCue`를 부른다

1.9 WHEN `src/state/diagnostics.ts`와 `src/state/supported-features.ts`를 보면 THEN the system 제품 코드가 부르지 않는 해석기 기반 진단 `computeDiagnostics`, `interpreterAccepts`와 그 전용 표 `UNSUPPORTED_FEATURES`를 테스트(`src/state/diagnostics.test.ts`)만을 위해 남겨 둔다

1.10 WHEN 아래 export를 찾으면 THEN the system 선언만 있고 어느 파일에서도 쓰지 않는 export를 남겨 둔다: `src/game/manor-keys.ts`의 `MANOR_KEY_CODES`, `src/shell/layout.ts`의 `MIN_PANEL`, `src/state/files/file-ops.ts`의 `checkFileName`, `src/state/files/local-sources.ts`의 `unsavedDiskFiles`, `src/state/keys.ts`의 `Key`, `src/state/types.ts`의 `LineChange`

1.11 WHEN 스타일 파일을 보면 THEN the system 소스 어디에서도 붙이지 않는 CSS 클래스 규칙을 남겨 둔다: `src/styles.css`의 `ex-input`, `editor-only`, `boxed`, `editor-notes`, `help-chips`, `help-chip`, `src/game/manor-play.css`의 `manor-composer-num`

1.12 WHEN 코드 주석을 읽으면 THEN the system 지운 기능을 지금 것처럼 적는다: `src/game/code-patch.ts` 첫 줄 "for 2.5D manor editing", `src/state/game-api.ts`의 "Imports no React, Phaser, ...", `src/interp/interpreter.test.ts`의 경계 검사 정규식에 든 `phaser`

1.13 WHEN 사람이 README.ko.md `## 시작하기` 블록이나 README.md `## Getting started` 블록을 복사해 대화형 zsh(`interactivecomments`가 꺼진 macOS 기본 셸)에 붙여 넣으면 THEN the system 명령 뒤의 `# 설명`을 인자로 넘긴다. `pnpm build                        # build the app into dist/`는 `vite build '#' build the app into dist/`가 되어 `CACError: Unused args: build, the, app, into, dist/`로 끝나고, `pnpm start` 줄과 `corepack enable pnpm` 줄도 같은 식으로 `#` 뒤 낱말을 인자로 받는다

1.14 WHEN 사람이 다른 복사용 셸 블록을 같은 셸에 붙여 넣으면 THEN the system 같은 방식으로 실패한다: README.ko.md `## 소스에서 빌드하기`의 `pnpm dev  # ...`, README.md 데모 블록의 한 줄짜리 `# Static deployment:`(명령 `#`로 실행됨), `.kiro/steering/tech.md` `## 빌드` 블록의 `# ...`가 붙은 일곱 줄. 또 데모 블록은 계속 도는 `pnpm dev:demo` 뒤에 `pnpm build:demo`, `pnpm preview:demo`를 이어 적어서, 블록을 통째로 붙이면 뒤 두 명령은 개발 서버를 끌 때까지 돌지 않는다

1.15 WHEN ego-browser 프로필에 `http://127.0.0.1:5173`의 IndexedDB(`boobug-workspace`)가 열린 탭 없는 상태로 남아 있을 때 `pnpm test:e2e`를 돌리면 THEN the system 첫 화면에 에디터가 없어 "Expected CodeMirror editor to render"로 실패한다. 같은 실패가 `main`에서도 난다. e2e는 깨끗한 작업 공간(첫 예제 탭이 열린 상태)을 가정하지만 지난 실행이나 사람이 남긴 브라우저 저장소를 그대로 쓴다

1.16 WHEN `pnpm test:e2e`를 돌릴 때 5173 포트에 이미 어떤 서버가 떠 있으면 THEN the system 그 서버가 무엇인지 확인하지 않고 그대로 검사한다(다른 브랜치의 `pnpm dev`, 다른 앱이어도 검사한다). 떠 있지 않으면 빌드한 앱이 아니라 `pnpm dev`를 띄운다. 그래서 README가 안내하는 실행 방법(`pnpm build` 뒤 `pnpm start`)은 검사하지 않는다

1.17 WHEN `pnpm test:e2e`가 끝나면 THEN the system 띄운 `pnpm` 프로세스만 끝내고 그 자식 Vite 서버는 남긴다. 다음 실행은 1.16에 따라 남은 서버를 다시 쓴다

1.18 WHEN `pnpm test:e2e`가 예제 탭을 찾지 못하면 THEN the system Start Debug, Step in/out, Explore/Play, 콘솔 `help`, Stop Debug 검사를 알리지 않고 건너뛰고 "All assertions passed!"를 출력한다. clang·lldb-dap이 없을 때도 건너뛴 사실을 보고하지 않는다. 브라우저 데모(`pnpm build:demo`, `pnpm preview:demo`)와 README의 데모 시연(끝까지 실행하면 누수가 보임)은 검사하지 않는다

1.19 WHEN #52 뒤 README.ko.md `## 소스에서 빌드하기`의 확인 표나 README.md를 읽으면 THEN the system `pnpm start`와 `pnpm dev`의 차이와 주소(`http://127.0.0.1:5173/`), 데모 preview 주소, `pnpm test:e2e`(무엇을 빌드하는지, 어떤 포트를 쓰는지, ego-browser가 필요하다는 것, 언제 건너뛰는지)를 적지 않는다. README.md에는 이런 명령 표가 아예 없다

1.20 WHEN #52 뒤 README와 steering의 브리지 설명을 읽으면 THEN the system `pnpm start`(preview 서버)에서도 도는 브리지를 개발 서버에서만 도는 것처럼 적는다: README.ko.md "개발 서버의 clang + LLDB 브리지", "Vite 개발 서버 플러그인", "개발 서버에서만 돈다", README.md "on the dev server", "Vite dev server plugin", "Dev server only", tech.md "실제 C 실행, 개발 서버에서만", structure.md "Vite dev 서버 플러그인"

### Expected Behavior (Correct)

2.1 WHEN 제품 코드 파일을 저장하면 THEN the system SHALL Biome 훅을 돌리지 않는다. `.kiro/hooks/biome-on-save.json`과 `.kiro/hooks/scripts/biome-saved-file.mjs`는 지운다

2.2 WHEN `ResizeHandle`을 읽으면 THEN the system SHALL `biome-ignore` 주석 없이 같은 `role="separator"` 마크업을 보여 준다. 남길 이유는 Biome과 상관없는 일반 주석으로만 적는다

2.3 WHEN README.ko.md를 읽으면 THEN the system SHALL Biome을 쓰는 도구로 적지 않는다. `### 도구 검사` 절은 tsc가 잡는 규칙과 PRoof 모델 검사기가 맡는 규칙만 적고, 규칙 S1–S11, A1–A4 각각의 담당이 한 곳씩 있다

2.4 WHEN README.md를 읽으면 THEN the system SHALL 2.3과 같은 내용을 영어로 적는다

2.5 WHEN `.kiro/steering/tech.md`를 읽으면 THEN the system SHALL 버전 표와 도구 검사 현황 표에 Biome 행이 없다

2.6 WHEN `.kiro/steering/team-rules.md`의 규칙 검사 담당 표를 읽으면 THEN the system SHALL "Biome (자동)" 행과 "준비 중" 문장 없이, tsc 행에는 tsc가 실제로 잡는 규칙(S11, `verbatimModuleSyntax`로 S5)만 두고, S2, S4, S6, S8, S10, A1, A2, A3는 PRoof 모델 행에 둔다. 각 규칙은 담당이 정확히 하나다

2.7 WHEN `.kiro/steering/decisions.md`를 읽으면 THEN the system SHALL "Biome을 쓰지 않는다"는 바뀐 결정을 날짜와 이유(설치한 적이 없고, tsc와 PRoof 모델 검사기가 규칙을 맡는다)와 함께 적고, Biome은 버린 대안으로 옮기고, 미결 사항에서 `biome-on-save`와 "`biome.json` 작성"을 지운다. ESLint, Prettier는 계속 버린 대안이다

2.8 WHEN `src/app.tsx`가 디버그 단계, 패치, 브레이크포인트를 처리하면 THEN the system SHALL 읽지 않는 cue 상태를 만들지 않는다. `setCue`, `ManorCue`, `manorStepCue`, `manorPatchCue`와 그 테스트를 지운다. 계속 쓰는 `ManorWatch`, `watchedValue`, `ManorMapHandle`은 남긴다. `src/state/` 계약이 바뀌므로 PR 제목에 `[계약]`을 붙이고 영향을 PR 설명에 적는다(C1–C3)

2.9 WHEN `src/state/diagnostics.ts`를 보면 THEN the system SHALL 제품 코드가 쓰는 `maskLine`만 남기고 `computeDiagnostics`, `interpreterAccepts`, `src/state/supported-features.ts`와 그 테스트를 지운다(C1–C3)

2.10 WHEN 1.10의 export를 찾으면 THEN the system SHALL 그 선언을 지운다. 선언 안의 값을 다른 코드가 쓰면 그 값만 남긴다

2.11 WHEN 스타일 파일을 보면 THEN the system SHALL 1.11의 클래스 규칙을 지운다. 지우기 전에 클래스 이름을 문자열 조합으로 만드는 곳이 없는지 확인하고, 있으면 남긴다

2.12 WHEN 코드 주석을 읽으면 THEN the system SHALL 지운 기능(2.5D, Phaser)을 지금 것처럼 적지 않는다. `interpreter.test.ts`의 경계 검사는 `phaser` 대신 지금 쓰는 화면 라이브러리(`three` 등)를 막는다

2.13 WHEN 사람이 README.ko.md `## 시작하기`나 README.md `## Getting started` 블록을 대화형 zsh(`zsh -f -i`)에 붙여 넣으면 THEN the system SHALL 각 줄을 적힌 명령 그대로(덧붙은 인자 없이) 실행한다. 복사용 셸 블록에는 줄 끝 주석도 한 줄짜리 주석도 없고, 각 명령의 설명은 블록 밖 문장이나 표에 있다

2.14 WHEN 사람이 README.ko.md, README.md, `.kiro/steering/tech.md`의 다른 복사용 셸 블록(`sh`, `bash`)을 같은 셸에 붙여 넣으면 THEN the system SHALL 2.13과 같이 덧붙은 인자 없이 실행한다. 계속 도는 서버 명령(`pnpm dev`, `pnpm start`, `pnpm dev:demo`, `pnpm preview:demo`)은 블록의 마지막 줄에만 두고, 한 블록에 서버 명령을 둘 이상 두지 않는다

2.15 WHEN `pnpm test:e2e`를 돌리면 THEN the system SHALL 브라우저에서 앱을 열기 전에 검사할 출처(`http://127.0.0.1:5173`, `http://127.0.0.1:4173`)의 저장소(IndexedDB, localStorage, sessionStorage, Cache Storage, service worker)를 그 출처에 한해 지우고, 첫 화면이 깨끗한 작업 공간(앱은 `lantern-sample.c`, 데모는 `sample.c` 탭 하나가 열림)인지 먼저 단언한다. 브라우저 프로필 전체를 지우지 않는다

2.16 WHEN `pnpm test:e2e`를 돌리면 THEN the system SHALL `pnpm build` 뒤 `pnpm start`로 빌드한 앱을 `http://127.0.0.1:5173/`에, `pnpm build:demo` 뒤 `pnpm preview:demo`로 데모를 `http://127.0.0.1:4173/`에 띄워 검사한다. 포트는 다른 포트로 옮기지 않는다(strict). 서버를 띄우기 전에 포트에 이미 서버가 있으면 그 프로세스를 알리고 실패하며, 모르는 서버를 다시 쓰지 않는다

2.17 WHEN `pnpm test:e2e`가 끝나면(통과, 실패, Ctrl+C 모두) THEN the system SHALL 자신이 띄운 서버의 프로세스 그룹 전체를 끝내고, 두 포트가 비었는지 확인한다

2.18 WHEN `pnpm test:e2e`가 검사 일부를 돌리지 못하면 THEN the system SHALL 그 사실을 이름과 이유로 보고한다. clang이나 lldb-dap이 없으면(`/bridge/health`가 `clang` 또는 `lldbDap`을 `null`로 줌) 앱의 실제 C 디버그 부분(Start Debug, Step in/out, Explore/Play, 콘솔 `help`, Stop Debug)을 "skipped"로 보고하고, 나머지 검사와 데모 검사는 돌린다. `REQUIRE_E2E=1`이면 이 건너뜀도 실패로 끝난다(2026-12-05 사람 결정). 예제 탭, 버튼, 모드 표시가 없으면 건너뛰지 않고 실패한다. 데모는 README 시연대로 START DEBUG로 끝까지 실행해 누수가 보이고, `free(cache);`를 넣어 다시 실행하면 누수가 사라지는지 검사한다

2.19 WHEN README.ko.md `## 소스에서 빌드하기`의 확인 표와 README.md의 같은 표를 읽으면 THEN the system SHALL `pnpm start`(`dist/`와 브리지, 핫 리로드 없음, `http://127.0.0.1:5173/`), `pnpm dev`(핫 리로드, 같은 주소), `pnpm dev:demo`, `pnpm build:demo`, `pnpm preview:demo`(`http://127.0.0.1:4173/`), `pnpm test:e2e`(무엇을 빌드하는지, 쓰는 포트 5173·4173이 비어 있어야 한다는 것, ego-browser가 필요하다는 것, 없으면 건너뛰고 `REQUIRE_E2E=1`이면 실패한다는 것, clang·lldb-dap이 없으면 실제 C 부분을 건너뛴다고 알린다는 것, pre-push가 돌리고 `SKIP_E2E=1`로 건너뛴다는 것)를 적는다. 한국어와 영어 README의 내용이 같고, `.kiro/steering/tech.md`도 같은 사실을 적는다

2.20 WHEN README와 steering의 브리지 설명을 읽으면 THEN the system SHALL 브리지가 `pnpm dev`와 `pnpm start`의 Vite 서버에서 돌고, `dist/`만 정적으로 배포하면 없다고 적는다(1.20의 문장들)

### Unchanged Behavior (Regression Prevention)

3.1 WHEN `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`를 돌리면 THEN the system SHALL CONTINUE TO 모두 통과한다(Q1, Q2, S11)

3.2 WHEN PR 2–4에서 `pnpm test:e2e`(`.githooks/pre-push`)를 돌리면 THEN the system SHALL CONTINUE TO PR 1이 들어간 `main`에서와 같은 결과를 낸다. PR 1은 e2e를 다시 쓰므로(2.15–2.18) PR 1의 기준은 이 문장이 아니라 3.16이다

3.3 WHEN 제품 코드 파일을 저장하거나 spec 작업을 끝내면 THEN the system SHALL CONTINUE TO 남은 훅 `guard-main`, `post-task-verify`, `examples-regression`, `kiro-usage-log`, `ui-english-check`를 그대로 돌린다

3.4 WHEN 디버그에서 Step, Run to end, 되감기, Resume with edits, 브레이크포인트를 쓰면 THEN the system SHALL CONTINUE TO 저택, 에디터, 인스펙터, 타임라인, 콘솔에 같은 상태와 연출을 보여 준다. 감시 변수 값(`watchedValue`)도 같다

3.5 WHEN 에디터가 C 파일을 검사하면 THEN the system SHALL CONTINUE TO 브리지(clang)의 진단을 보여 주고, `maskLine`을 쓰는 `line-values.ts`, `project.ts`, `changed-lines.ts`의 결과가 바뀌지 않는다

3.6 WHEN 패널 경계를 키보드나 끌기로 움직이면 THEN the system SHALL CONTINUE TO `ResizeHandle`이 같은 ARIA 속성(`role="separator"`, `aria-orientation`, `aria-label`, `tabIndex`)과 크기 조절 동작을 가진다

3.7 WHEN 저택을 띄우면 THEN the system SHALL CONTINUE TO `src/game/manor-models.ts`의 `MODELS`가 가리키는 모든 모델과 `public/assets/manor-3d/audio/`의 음원 11개를 불러온다

3.8 WHEN 브라우저 데모(`pnpm dev:demo`)를 쓰면 THEN the system SHALL CONTINUE TO `vite.demo.config.ts`의 별칭으로 `src/demo/` 파일을 쓰고, 같은 시연(누수, `free` 추가, `while` 반복)이 된다

3.9 WHEN 테스트가 기록을 만들면 THEN the system SHALL CONTINUE TO `src/interp/` 해석기(`runLog` 등)와 `src/test-support/`, `src/state/files/memory-persistence.ts`를 쓴다. 이 파일들은 테스트만 쓰더라도 지우지 않는다

3.10 WHEN `src/state/game-api.ts`를 보면 THEN the system SHALL CONTINUE TO 지금 export와 테스트를 유지한다. 제품 코드는 아직 이 API를 부르지 않지만 README가 게임 연결 지점으로 적고 있으므로, 지울지는 이번 작업에서 정하지 않는다

3.11 WHEN `examples/`, `scripts/`의 확인·녹화 스크립트, 끝난 spec의 기록 문서(`.kiro/specs/*/results.md` 등), 지운 기능의 이력을 적은 문장(예: decisions.md의 2026-12-02 기록, README의 "2.5D 호출 맵과 에셋 갤러리는 2026-12-02에 지웠다")을 보면 THEN the system SHALL CONTINUE TO 그 내용을 그대로 둔다

3.12 WHEN 새 린트나 포맷 도구가 필요해 보이면 THEN the system SHALL CONTINUE TO 사람에게 먼저 묻고, 이번 작업에서는 ESLint, Prettier, 그 밖의 의존성을 더하지 않는다. `package.json`의 의존성은 모두 지금 쓰이므로 바꾸지 않는다

3.13 WHEN 상단 바의 브랜드 영역을 보면 THEN the system SHALL CONTINUE TO `src/shell/shell-parts.tsx`의 `v2.5D` 배지를 그대로 보여 준다. 사람이 그대로 두기로 정했다(2026-12-05)

3.14 WHEN PR #53(`532fce2`)이 정리한 파일을 보면 THEN the system SHALL CONTINUE TO #53이 남긴 그대로 둔다. 지운 모델 4개(`halloween/plaque_candles.glb`, `halloween/crypt.glb`, `dungeon/stairs_long.glb`, `kenney/gravestone-round.glb`)를 되살리지 않고, `media/haunted-manor/README.md`, `art-upgrade-plan.md`, `draw.py`와 decisions.md의 "에셋 다시 만들기" 행을 이 작업에서 다시 고치지 않는다

3.15 WHEN A–C를 고친 뒤 앱과 데모를 쓰면 THEN the system SHALL CONTINUE TO 같은 동작을 한다. A–C는 문서(`README.ko.md`, `README.md`, `.kiro/steering/tech.md`, `.kiro/steering/structure.md`)와 e2e(`scripts/e2e.sh`, 새 `scripts/e2e-*.mjs`, 필요하면 `.agents/` 훅의 제한 시간)만 바꾼다. `src/`, `server/`, `index.html`, `vite.config.ts`, `vite.demo.config.ts`, `package.json`, `pnpm-lock.yaml`은 바꾸지 않는다

3.16 WHEN `git push`가 `.githooks/pre-push`를 부르면 THEN the system SHALL CONTINUE TO `pnpm typecheck` 뒤 `pnpm test:e2e`를 돌리고, 하나라도 실패하면 push를 막는다. `SKIP_E2E=1`이면 둘 다 돌리지 않고 통과한다. ego-browser가 없으면 e2e는 건너뛴다고 알리고 0으로 끝나며, `REQUIRE_E2E=1`이면 1로 끝난다. `.agents/hooks/pre-push-e2e.mjs`(Antigravity 훅)도 같은 두 단계를 `REQUIRE_E2E=1`로 돌린다

3.17 WHEN 사람이 README의 명령을 쓰면 THEN the system SHALL CONTINUE TO 같은 `package.json` 스크립트 이름(`start`, `dev`, `build`, `dev:demo`, `build:demo`, `preview:demo`, `test`, `test:e2e`, `typecheck`, `hooks:install`)과 같은 기본 주소(`pnpm start`와 `pnpm dev`는 `http://127.0.0.1:5173/`)를 쓴다. 문서는 명령의 설명을 옮길 뿐 명령을 바꾸지 않는다

3.18 WHEN PR 1 브랜치를 `0d85e15` 위로 옮긴 뒤 보면 THEN the system SHALL CONTINUE TO 커밋 `44000d2`의 Biome 정리(2.1–2.7)를 그대로 담고, #52가 `main`에 넣은 `pnpm start` 관련 문장(README 실행 조건, 터미널 Shell 안내, decisions.md의 `pnpm start` 결정 행과 "브리지 배포" 미결 행, tech.md의 `pnpm start` 설명)을 잃지 않는다. 작업 2의 stash 두 개("pbt maskLine", "pbt watchedValue")는 그대로 둔다

3.19 WHEN 끝난 spec의 기록 문서(`.kiro/specs/workspace-tools/design.md`의 폴더 트리 등)나 `examples/`의 셸 예시를 보면 THEN the system SHALL CONTINUE TO 그대로 둔다. 이들은 복사해 붙이는 안내가 아니다
