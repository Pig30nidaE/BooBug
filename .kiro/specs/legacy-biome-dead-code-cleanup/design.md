# Legacy Biome·Dead Code Cleanup Bugfix Design

## Overview

저장소가 설치한 적 없는 Biome을 포맷·린트 도구로 적고, 지운 기능(2.5D 호출 맵, Phaser, 해석기 기반 C 진단)의 코드와 문구를 남기고 있다. 그래서 규칙 S4, S6, S8, S10, A1–A3은 검사 담당이 없는데도 있는 것처럼 읽히고, `src/app.tsx`는 아무도 읽지 않는 cue 상태를 계산한다.

고치는 방향은 세 가지다.

1. Biome 흔적(훅 2개, 소스 주석 1개, README·steering의 행과 절)을 지우고, 규칙 담당 표를 tsc와 PRoof 모델 검사기 두 곳으로 다시 쓴다. 새 도구나 의존성은 더하지 않는다.
2. 읽는 곳이 없는 상태·export·CSS 규칙을 지운다. 지우기 전에 문자열로 만든 이름, 동적 import, 데모 별칭까지 확인한다.
3. 지운 기능을 지금 것처럼 적은 코드 주석을 고친다.

안 쓰는 모델 파일과 `media/haunted-manor/README.md`는 PR #53(`532fce2`)이 이미 정리했다. 이 설계는 그 파일들을 다루지 않고, #53이 남긴 그대로 둔다(bugfix.md 3.14).

상단 바의 `v2.5D` 배지(`src/shell/shell-parts.tsx:127`)는 사람이 그대로 두기로 정했다(bugfix.md 3.13). `src/state/game-api.ts`의 export와 테스트도 그대로 둔다(3.10). 주석 한 줄만 고친다.

작업은 4개 PR로 나눈다. `src/state/`를 건드리는 PR은 `[계약]`을 붙인다(C1–C3). PR 2–4는 G4의 약 400줄 안에 든다.

기준 커밋은 `origin/main` `0d85e15`(PR #52 "chore: run the app with pnpm start")다. #52는 `pnpm start`(`vite preview`)를 더하고, `vite.config.ts`에 `preview: { host: '127.0.0.1', port: 5173 }`을 두고, 브리지를 preview 서버에도 붙였다(`configurePreviewServer`). README, tech.md, decisions.md, 화면 문구도 `pnpm start`로 바꿨다. PR 1 커밋 `44000d2`는 그 전 `532fce2` 위에 있고 아직 push하지 않았다.

사람의 결정(2026-12-05)으로 제출 전 마지막 변경 세 가지를 PR 1에 더한다.

4. **A. 붙여 넣으면 깨지는 README 명령**: 복사용 셸 블록에서 `#` 주석을 모두 빼고, 설명은 블록 밖 문장과 표로 옮긴다. 서버 명령은 블록 끝에 하나만 둔다.
5. **B. e2e 다시 쓰기**: `scripts/e2e.sh`를 서버 관리 스크립트로, 브라우저 검사를 `scripts/e2e-browser.mjs`로 나눈다. 빌드한 앱(`pnpm build` → `pnpm start`, 5173)과 데모(`pnpm build:demo` → `pnpm preview:demo`, 4173)를 각각 깨끗한 브라우저 저장소에서 검사하고, 포트가 차 있으면 실패하고, 끝나면 서버 프로세스 그룹을 끝내고, 건너뛴 검사는 이름과 이유로 보고한다.
6. **C. #52 뒤 실행 문서**: 두 README의 명령 표와 tech.md에 포트, `pnpm start`/`pnpm dev` 차이, 데모 주소, `pnpm test:e2e`를 같은 내용으로 적고, 브리지가 개발 서버에서만 돈다는 옛 문장을 고친다.

그래서 PR 1은 400줄을 넘을 수 있다. 사람이 PR 1에 넣기로 정했으므로 나누지 않고, 늘어난 줄 수와 이유를 PR 설명에 적는다(G4).

## Glossary

- **Bug_Condition (C)**: 저장소의 어떤 항목(파일, 문서 행, 주석, export, 상태, CSS 규칙)이 (a) 없는 도구(Biome)를 쓰는 도구로 적거나 담당으로 두거나, (b) 지운 기능을 지금 것처럼 적거나, (c) 제품 코드·스크립트·데모 어디에서도 읽지 않는 조건. 사람이 남기기로 정한 항목(`v2.5D` 배지, `game-api.ts`, 3.9·3.11의 항목)과 #53이 정리한 파일(3.14)은 제외한다
- **Property (P)**: C에 드는 항목이 고친 뒤 저장소에 없거나, 지금 사실대로 적혀 있고, 규칙 S1–S11, A1–A4가 담당을 정확히 하나씩 가진다
- **Preservation**: C에 들지 않는 모든 동작. 디버그 화면, 에디터 진단, 저택 모델·음원, 데모 시연, 남은 훅, 빌드·테스트 결과, #53이 정리한 파일
- **#53**: PR #53 "chore: clean unused assets and archive generated media"(커밋 `532fce2`). 안 쓰는 모델 4개를 지우고 `media/haunted-manor/README.md`를 보관 설명으로 다시 썼다. `src/`, `server/`, `scripts/`는 바꾸지 않았다. 이 spec의 기준 커밋이다
- **cue**: `src/state/manor-cue.ts`의 `ManorCue`. 지운 2.5D 호출 맵이 단계마다 그리던 연출 신호. `src/app.tsx`의 `const [, setCue] = useState<ManorCue | null>(null)`로 값을 넣기만 하고 읽지 않는다
- **해석기 진단**: `src/state/diagnostics.ts`의 `computeDiagnostics`, `interpreterAccepts`와 `src/state/supported-features.ts`의 `UNSUPPORTED_FEATURES`. 2026-11-29부터 C 진단은 브리지(clang)가 낸다
- **규칙 담당 표**: `.kiro/steering/team-rules.md`의 `## 규칙 검사 담당` 표와 README.ko.md의 `### 도구 검사` 절. 어떤 규칙을 어떤 도구가 검사하는지 적는다
- **PRoof 모델**: 도구로 잡을 수 없는 팀 규칙을 PR에서 검사하는 모델 검사기
- **계약**: `src/state/`와 `src/interp/types.ts`(README `### 공통 계약 규칙`)
- **#52**: PR #52 "chore: run the app with pnpm start"(커밋 `0d85e15`). 이 spec의 새 기준 커밋이다. `pnpm start` = `vite preview`, 주소 `http://127.0.0.1:5173/`(`vite.config.ts`의 `preview`), 브리지는 dev 서버와 preview 서버 둘 다에 붙는다
- **복사용 셸 블록**: README.ko.md, README.md, `.kiro/steering/tech.md`에서 언어를 `sh`나 `bash`로 적은 코드 블록. 사람이 통째로 복사해 터미널에 붙여 넣는다고 본다. 끝난 spec의 폴더 트리나 `examples/`는 아니다(bugfix.md 3.19)
- **대화형 zsh**: macOS 기본 셸. `interactivecomments` 옵션이 꺼져 있으면 붙여 넣은 줄의 `#`을 주석이 아니라 낱말로 읽는다. 표준 입력으로 줄을 넣는 `printf '%s\nexit 0\n' '<줄>' | zsh -f -i -s`로 같은 조건을 만든다(`-f`는 사용자 설정 파일을 읽지 않음). `zsh -f -i -c '<줄>'`은 이 조건을 만들지 못한다. `-c` 문자열의 `#`은 대화형이어도 주석으로 읽힌다(zsh 5.9에서 확인, 2026-12-05)
- **e2e 대상**: `app`(`pnpm build` → `pnpm start`, `http://127.0.0.1:5173/`, 브리지 있음)과 `demo`(`pnpm build:demo` → `pnpm preview:demo`, `http://127.0.0.1:4173/`, 브리지 없음)
- **실제 C 부분(native 부분)**: `app` 검사 가운데 clang + lldb-dap이 있어야 도는 부분. Start Debug, Step in/out, Explore/Play, 콘솔 `help`, Stop Debug
- **출처 저장소 지우기**: CDP `Storage.clearDataForOrigin`으로 한 출처의 IndexedDB, localStorage, sessionStorage, Cache Storage, service worker만 지우는 것. ego-browser 스킬의 `references/clearing-state.md`가 허용하는 범위다. 프로필 전체를 지우는 `Network.clearBrowserCookies`, `Network.clearBrowserCache`, `browserContextId` 없는 `Storage.clearCookies`는 쓰지 않는다

## Bug Details

### Bug Condition

항목이 Biome을 쓰는 도구처럼 적거나, 지운 기능을 현재형으로 적거나, 읽는 곳이 없을 때 버그다. 원인은 Biome 도입이 "준비 중"으로 멈춘 채 문서와 훅만 먼저 만들어졌고, 2026-12-02 2.5D·Phaser 삭제와 2026-11-29 해석기 진단 중단 때 쓰는 쪽만 지우고 만드는 쪽(상태, export, 스타일, 주석)을 남겼기 때문이다. 같은 원인으로 남은 에셋과 media 문서는 #53이 먼저 정리했다.

**Formal Specification:**
```
FUNCTION isBugCondition(item)
  INPUT: item of type RepoItem   // 파일, 문서 행·절, 주석, export, React 상태, CSS 규칙
  OUTPUT: boolean

  IF item IN KEPT_BY_DECISION THEN RETURN false
     // KEPT_BY_DECISION = { shell-parts.tsx의 `v2.5D` 배지 (3.13),
     //                      game-api.ts의 export와 테스트 (3.10),
     //                      src/interp/ 해석기, src/test-support/, memory-persistence.ts (3.9),
     //                      examples/, scripts/, 끝난 spec 기록, 삭제 이력 문장 (3.11),
     //                      #53이 정리한 모델·media 문서·decisions.md 에셋 행 (3.14) }

  RETURN describesBiomeAsInUse(item)            // 1.1–1.7
      OR describesRemovedFeatureAsCurrent(item) // 1.12 (2.5D, Phaser를 적은 코드 주석)
      OR (isDeclaration(item)                   // 1.8–1.11
          AND referencesOutsideDeclaration(item, PRODUCT_CODE ∪ SCRIPTS ∪ DEMO ∪ INDEX_HTML) = ∅
          AND NOT builtFromString(item.name))   // 문자열 조합 이름이나 동적 경로로 쓰이지 않음
      OR isPasteUnsafeShellBlock(item)          // 1.13, 1.14 (A)
      OR isE2eDefect(item)                      // 1.15–1.18 (B)
      OR describesRunSetupWrongly(item)         // 1.19, 1.20 (C)
END FUNCTION

FUNCTION isPasteUnsafeShellBlock(block)
  // block: README.ko.md, README.md, .kiro/steering/tech.md의 ```sh / ```bash 블록
  RETURN EXISTS line IN block.lines:
           pasteWords(line) ≠ intendedWords(line)  // zsh -f -i에서 `#` 뒤 낱말이 인자가 됨
      OR count(line IN block.lines WHERE isLongRunningServer(line)) > 1
      OR (EXISTS line WHERE isLongRunningServer(line) AND line ≠ last(block.lines))
END FUNCTION

FUNCTION isE2eDefect(run)
  // run: 한 번의 `pnpm test:e2e` 실행
  RETURN run.usesBrowserStorageFromEarlierRuns           // 1.15
      OR run.reusesUnknownServerOnPort                   // 1.16
      OR run.target ≠ { app via `pnpm start`, demo via `pnpm preview:demo` }  // 1.16, 1.18
      OR run.leavesServerProcessAfterExit                // 1.17
      OR EXISTS case IN run.cases: case.notRun AND NOT case.reportedAsSkipped  // 1.18
END FUNCTION
```

`pasteWords(line)`는 `printf 'print -rl -- %s\nexit 0\n' '<line>' | zsh -f -i -s`가 내는 낱말 목록이고, `intendedWords(line)`은 `#` 앞까지의 낱말이다. 지금 `pnpm build                        # build the app into dist/`는 `pnpm`, `build`, `#`, `build`, `the`, `app`, `into`, `dist/`를 내므로 참이다. `describesRunSetupWrongly`는 1.19의 빠진 명령·포트 설명과 1.20의 "개발 서버에서만" 문장에 참이다.

`referencesOutsideDeclaration`은 선언 자신과 그 선언만 시험하는 테스트를 뺀 참조다. 예를 들어 `computeDiagnostics`는 `diagnostics.test.ts`만 부르므로 참조가 없는 것으로 본다.

### Examples

- `.kiro/hooks/biome-on-save.json`(16줄)이 저장마다 `biome-saved-file.mjs`(64줄)를 돌린다. 스크립트 45행이 `biome.json`이 없으면 `process.exit(0)`해서 아무것도 검사하지 않는데, 훅 이름은 "Biome check on saved file (S2-S6, S8, S10, A1, A3)"다. 기대: 두 파일이 없다
- `src/app.tsx:650` `const [, setCue] = useState<ManorCue | null>(null);` 뒤로 `setCue`를 13곳(1212, 1233, 1319, 1327, 1404, 1419, 1430, 1445, 1451, 1463행 등)에서 부르고, 1236행은 단계마다 `manorStepCue(...)`를 계산한다. 값은 읽지 않는다. 기대: cue 관련 코드가 없고 화면은 같다
- `src/state/diagnostics.ts`의 `computeDiagnostics`, `interpreterAccepts`는 `diagnostics.test.ts`만 부른다. 기대: `maskLine`만 남는다
- `team-rules.md`는 S2를 tsc 담당으로 적지만 tsc strict는 `const x: any = 1`을 오류로 내지 않는다. 기대: S2는 PRoof 모델 담당이다
- 경계 경우: `src/styles.css`의 `.help-chip`은 `.help-chips`와 이름이 겹친다. 둘 다 정적 문자열로도, `` `help-${x}` `` 같은 조합으로도 쓰지 않음을 따로 확인한 뒤 지운다
- 경계 경우: `v2.5D` 배지는 지운 화면을 가리키지만 사람이 남기기로 정했으므로 C에 들지 않는다
- A(사람 보고): README.md `## Getting started` 블록을 zsh에 붙이면 `pnpm build` 줄이 `vite build '#' build the app into dist/`로 돌아 `CACError: Unused args: build, the, app, into, dist/`로 끝나고, `pnpm start` 줄도 같은 오류를 낸다. 기대: 블록에 `#`이 없고 각 줄이 적힌 그대로 돈다
- A: README.md 데모 블록 25행 `# Static deployment:`는 대화형 zsh에서 `zsh: command not found: #`이 된다. 같은 블록은 `pnpm dev:demo`(계속 돎) 뒤에 `pnpm build:demo`를 적어서 개발 서버를 끌 때까지 빌드가 돌지 않는다. 기대: 개발용 블록과 정적 빌드 블록을 나누고 각 블록 끝에 서버 명령 하나만 둔다
- B(사람 보고): `pnpm test:e2e`가 `main`에서도 "Expected CodeMirror editor to render"로 실패한다. ego-browser 프로필의 `127.0.0.1:5173` IndexedDB `boobug-workspace`에 열린 탭이 없는 작업 공간이 저장돼 있어서, 앱이 첫 예제 탭(`src/state/store.ts:52-54`) 대신 저장된 빈 탭 목록을 되살리고 에디터를 그리지 않는다(`src/app.tsx` 2155행 근처, 열린 파일이 없으면 dock이 비어 있음). 기대: 시작 전에 그 출처의 저장소를 지우고 `lantern-sample.c` 탭 하나로 시작한다
- B: 5173에 `pnpm dev`가 떠 있으면 `scripts/e2e.sh` 26행 `curl -sf`가 성공해 그 서버를 그대로 검사하고, 끝나도 그 서버는 남는다. 서버가 없을 때 띄우는 것도 `pnpm dev`다(28행). 기대: 포트가 차 있으면 실패하고, 빌드한 앱을 `pnpm start`로 띄운다
- B: `scripts/e2e.sh` 18–24행 `cleanup`은 `pnpm`의 PID만 `kill`한다. `pnpm`이 띄운 `vite`는 같은 프로세스 그룹의 자식이라 남는다. 기대: 프로세스 그룹 전체를 끝내고 포트가 비었는지 본다
- B: 95–155행은 예제 탭이 없으면(`hasExample === false`) 디버그 검사 전체를 조용히 건너뛰고 157행 "All assertions passed!"를 낸다. 기대: 탭이 없으면 실패하고, clang·lldb-dap이 없어 건너뛰는 부분만 "skipped"로 보고한다
- C: README.ko.md `## 소스에서 빌드하기` 확인 표(`0d85e15` 477–481행)는 `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm build`만 적는다. `pnpm start`, 데모 주소, `pnpm test:e2e`가 없다. README.md에는 같은 표가 없다. README.ko.md 107행 "개발 서버에서만 돈다", README.md 157행 "Dev server only"는 #52 뒤 사실이 아니다

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- 디버그의 Step, Run to end, 되감기, Resume with edits, 브레이크포인트가 저택·에디터·인스펙터·타임라인·콘솔에 같은 상태와 연출을 보인다. `watchedValue`로 계산하는 감시 변수 값(`src/app.tsx:795`)도 같다 (3.4)
- `actions.resumeWithEdits()`, `actions.reset()`, `captureBeat(...)`, `stoppedAtBreakpoint(...)`처럼 cue 계산과 같은 함수 안에 있는 호출은 순서와 인자가 그대로다 (3.4)
- 에디터는 브리지(clang) 진단을 보이고, `maskLine`을 쓰는 `line-values.ts`, `project.ts`, `changed-lines.ts`의 결과가 같다 (3.5)
- `ResizeHandle`의 `role="separator"`, `aria-orientation`, `aria-label`, `tabIndex`와 크기 조절이 같다 (3.6)
- `src/game/manor-models.ts`의 `MODELS`가 가리키는 모든 모델과 음원 11개를 불러온다 (3.7)
- 데모는 `vite.demo.config.ts` 별칭으로 `src/demo/` 파일을 쓰고 같은 시연을 한다 (3.8)
- 남은 훅 `guard-main`, `post-task-verify`, `examples-regression`, `kiro-usage-log`, `ui-english-check`가 그대로 돈다 (3.3)
- `v2.5D` 배지, `game-api.ts` export, `src/interp/`, `src/test-support/`, `memory-persistence.ts`, `examples/`, `scripts/`, 끝난 spec 기록, 삭제 이력 문장이 그대로다 (3.9–3.11, 3.13)
- #53이 지운 모델 4개는 되살리지 않고, `media/haunted-manor/README.md`, `art-upgrade-plan.md`, `draw.py`, decisions.md 75행("에셋 다시 만들기")은 #53이 남긴 그대로다 (3.14)
- `package.json`과 `pnpm-lock.yaml`이 바뀌지 않는다 (3.12)
- A–C는 `src/`, `server/`, `index.html`, `vite.config.ts`, `vite.demo.config.ts`를 바꾸지 않는다. 포트를 바꾸거나 고정하려고 Vite 설정을 고치지 않고, e2e가 `--port`, `--strictPort`를 명령줄로 넘긴다 (3.15)
- `.githooks/pre-push`는 그대로다: `SKIP_E2E=1`이면 바로 통과, 아니면 `pnpm typecheck` 뒤 `pnpm test:e2e`. e2e는 ego-browser가 없으면 건너뛰고 0, `REQUIRE_E2E=1`이면 1로 끝난다. `.agents/hooks/pre-push-e2e.mjs`는 같은 두 단계를 `REQUIRE_E2E=1`로 돌린다. 제한 시간만 필요하면 늘린다 (3.16)
- `package.json` 스크립트 이름과 기본 주소가 같다. 문서는 명령을 바꾸지 않고 설명 자리만 옮긴다 (3.17)
- 브랜치를 `0d85e15` 위로 옮겨도 `44000d2`의 Biome 정리와 #52의 `pnpm start` 문장이 둘 다 남고, stash 두 개는 그대로다 (3.18)
- 끝난 spec 기록(`.kiro/specs/workspace-tools/design.md`의 폴더 트리 등)과 `examples/`는 그대로다 (3.19)

**Scope:**
C에 들지 않는 항목은 이 작업으로 바뀌지 않는다. 특히:
- `src/state/manor-cue.ts`의 `ManorWatch`, `watchedValue`, `ManorMapHandle`과 그 테스트
- `src/state/diagnostics.ts`의 `maskLine`과 그 테스트, `src/state/types.ts`의 `Diagnostic`(브리지 진단이 씀)
- `src/game/manor-keys.ts`의 `MANOR_MOVE_KEYS`, `src/state/keys.ts`의 `KEY`, `KEY_CODE`, `src/shell/layout.ts`의 `MIN_DOCK`, `MIN_MAP`
- 같은 파일 안에서만 쓰는 export의 `export` 키워드(범위 밖)

## Hypothesized Root Cause

1. **멈춘 Biome 도입**: 훅, README `### 도구 검사`, steering 표를 `biome.json`보다 먼저 만들었고, `biome.json`과 `@biomejs/biome` 설치는 끝내 하지 않았다. 훅 스크립트가 `biome.json`이 없으면 조용히 끝나도록 짜여 있어 실패가 드러나지 않았다
2. **삭제의 한쪽만 정리**: 2026-12-02 2.5D 호출 맵을 지울 때 cue를 읽는 화면만 지우고 `app.tsx`의 `setCue` 호출은 남겼다. 코드 주석("Only the removed 2.5D call map drew it; the debug handlers still set it")이 이를 적고 있다
3. **진단 경로 교체 뒤 남은 코드**: 2026-11-29 C 진단을 clang으로 옮긴 뒤 `computeDiagnostics`를 부르던 에디터 코드는 바뀌었지만, 함수와 전용 표는 테스트가 붙어 있어 남았다
4. **`noUnusedLocals`가 못 잡는 종류**: `tsconfig.json`의 `noUnusedLocals`는 export와 CSS 규칙을 검사하지 않는다. 그래서 `MANOR_KEY_CODES` 같은 export와 `.ex-input` 같은 규칙이 남았다
5. **tsc 담당 오해**: S2를 tsc 담당으로 적었지만 strict는 암시적 `any`(`noImplicitAny`)만 막고 명시적 `any`는 허용한다
6. **줄 끝 주석을 단 명령 블록 (A)**: README 블록은 명령마다 뒤에 `# 설명`을 정렬해 붙였다. bash와 비대화형 zsh에서는 주석이지만, macOS 기본 셸인 대화형 zsh는 `interactivecomments`가 꺼져 있어 `#`을 낱말로 읽는다. pnpm은 스크립트 이름 뒤 낱말을 그대로 넘기므로 `vite build '#' ...`가 되고, Vite의 명령줄 파서(cac)가 남은 인자를 거부한다. 블록을 만든 사람의 셸(bash 또는 설정한 zsh)에서는 드러나지 않았다
7. **깨끗한 환경을 가정한 e2e (B)**: e2e는 사람 브라우저와 같은 ego-browser 프로필을 쓰면서 그 출처의 저장소를 지우지 않는다. 앱은 IndexedDB에서 작업 공간(열린 탭, 폴더, 편집)을 되살리므로 지난 상태에 따라 첫 화면이 다르다. 또 "포트에서 응답하면 다시 쓴다"는 지름길과 PID 하나만 끝내는 정리가 서로를 숨겼다. 남은 Vite가 다음 실행의 서버가 됐다
8. **조건부 블록이 통과로 끝남 (B)**: 디버그 검사를 `if (hasExample)` 안에 두고 그 밖에 결과를 알리지 않아, 검사를 못 해도 성공 문구가 나왔다
9. **#52가 바꾼 사실을 다 따라가지 못한 문서 (C)**: #52는 실행 조건과 시작 블록을 `pnpm start`로 바꿨지만 확인 표, 기술 표의 "개발 서버에서만", 구성 표의 "개발 서버 플러그인"은 그대로 두었다. 데모 preview 포트(Vite 기본 4173)와 e2e 동작은 처음부터 문서에 없었다

## Correctness Properties

Property 1: Bug Condition - Biome·지운 기능·안 쓰는 코드 흔적 제거

_For any_ 저장소 항목 item where isBugCondition(item) returns true, 고친 저장소 SHALL 그 항목을 지우거나(훅, 상태, export, CSS 규칙) 지금 사실대로 다시 적는다(문서, 주석). 그 결과 `rg -i biome`가 이 spec 폴더, 끝난 spec 기록, decisions.md의 바뀐 결정·버린 대안 칸 밖에서 아무것도 찾지 않고, 규칙 S1–S11, A1–A4가 README.ko.md `### 도구 검사`와 team-rules.md 표에서 담당을 정확히 하나씩 가지며, 지운 심볼과 클래스 이름이 `src/`, `server/`, `scripts/`, `index.html`, `vite*.config.ts`에서 검색되지 않는다. 또 README.ko.md, README.md, tech.md의 모든 복사용 셸 블록 줄이 `zsh -f -i`에서 적힌 낱말 그대로 돌고(`#` 없음, 서버 명령은 블록 끝에 하나), `pnpm test:e2e`가 매 실행 깨끗한 출처 저장소에서 빌드한 앱(5173)과 데모(4173)를 검사하고, 포트가 차 있으면 실패하고, 끝나면 띄운 프로세스 그룹이 없고, 돌리지 않은 검사를 이름과 이유로 보고하며, 두 README와 tech.md가 같은 포트·명령·e2e 설명을 담는다.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20**

Property 2: Preservation - 남은 동작과 남기기로 한 항목 유지

_For any_ 입력 where isBugCondition does NOT hold(디버그 조작 순서, C 소스 줄, 키 입력, 저택 모델 목록, 데모 시연, 훅 트리거, 남기기로 한 항목, #53이 정리한 파일), 고친 저장소 SHALL 고치기 전과 같은 결과를 낸다. `maskLine`과 `watchedValue`의 출력, `app.tsx` 핸들러가 store에 보내는 action 순서, `MODELS`의 경로 집합, `public/assets/manor-3d/`의 파일 목록, `media/haunted-manor/`, `v2.5D` 배지, `game-api.ts` export가 같고, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`가 통과한다. PR 2–4의 `pnpm test:e2e`는 PR 1이 들어간 `main`과 같은 결과를 낸다. A–C는 앱 코드와 Vite 설정을 바꾸지 않고, pre-push의 `typecheck` → `test:e2e` 순서와 `SKIP_E2E`, `REQUIRE_E2E` 뜻이 같고, `package.json` 스크립트 이름과 기본 주소가 같으며, `0d85e15` 위로 옮긴 브랜치가 `44000d2`의 정리와 #52의 문장을 둘 다 담는다.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19**

## Fix Implementation

### Changes Required

PR 1–4의 원래 작업 줄 번호는 `532fce2`(#53 merge 뒤) 기준이다. #53은 `src/`, `server/`, `scripts/`를 바꾸지 않았으므로 소스 줄 번호는 그 전 `81dc07f`와 같고, README·steering 줄 번호는 #53이 더한 행만큼 밀린 값이다. #52(`0d85e15`)는 `src/` 문구 5줄과 README·steering 몇 줄을 바꿨으므로 PR 2–4 브랜치를 만들 때 다시 확인한다. PR 1에 더한 A–C의 줄 번호는 `0d85e15` 기준이고, 브랜치를 옮긴 뒤(3.9) PR 1의 README 변경만큼 밀리므로 다시 확인한다.

#### PR 1. Biome 제거와 규칙 담당 표 (2.1–2.7)

**지울 파일**
- `.kiro/hooks/biome-on-save.json`
- `.kiro/hooks/scripts/biome-saved-file.mjs`

**`src/shell/shell-parts.tsx`** (`ResizeHandle`, 408행)
- `// biome-ignore lint/a11y/useSemanticElements: ...`를 `// A focusable div with role="separator" is the ARIA pattern for a resize handle; <hr> cannot take focus.`처럼 도구와 상관없는 영어 주석으로 바꾼다(S9). 마크업은 그대로다
- 127행 `v2.5D` 배지는 건드리지 않는다

**README.ko.md**
- `## 기술` 표(111행): "포맷·린트 | Biome 2.6.8 | `biome.json` 아직 없음" 행을 "검사 | tsc(`pnpm typecheck`) + PRoof 모델 검사기 | 별도 포맷·린트 도구 없음(2026-12-05)"으로 바꾼다
- `### 버전` 표(130행): Biome 행을 지운다
- `## 문서`(316행): "저장 시 Biome 검사, "를 지운다
- `### 도구 검사`(398행 제목, `### 공통 계약 규칙`(420행) 앞까지): 400행 첫 문장과 402–414행 Biome 규칙 표(411행 S10 행 포함)를 아래로 바꾼다. 416–418행 "도구로 안 되는 규칙" 표는 아래 표에 합친다

| 담당 | 규칙 | 근거 |
|---|---|---|
| tsc (`pnpm typecheck`, 자동) | S11 | `tsc --noEmit`, `strict: true` |
| tsc (`pnpm typecheck`, 자동) | S5 | `verbatimModuleSyntax: true`라서 타입만 쓰는 값 import를 `import type` 없이 쓰면 오류 |
| PRoof 모델 검사기 | S1, S2, S3, S4, S6, S7, S8, S9, S10, A1, A2, A3, A4, Q1–Q4, C1–C3, G1–G8, K1–K4 | 도구 설정이 없다. 새 도구는 사람에게 먼저 묻는다 |

  표 아래에 두 줄을 더한다. "S2: strict는 명시적 `any`를 잡지 않는다. S10: 포맷터가 없으므로 2칸·작은따옴표·세미콜론·끝 쉼표·100자·LF를 PR에서 본다. `examples/`는 제외한다."
- 경계 규칙·스타일 규칙 표의 "자동 수정" 열은 바꾸지 않는다. 자동 수정 '예'는 Kiro나 검사기가 묻지 않고 고쳐도 된다는 뜻이고 도구와 무관하다

**README.md**
- `## Tech stack` 표(161행): `Format/lint | Biome 2.6.8 | ...` 행을 `Checks | tsc (\`pnpm typecheck\`) + PRoof model checker | no separate format/lint tool (2026-12-05)`로 바꾼다
- `### Versions` 표(177행): Biome 행을 지운다
- README.md에는 협업 규칙과 도구 검사 절이 없으므로 더 바꿀 곳이 없다

**`.kiro/steering/tech.md`**
- 버전 표의 Biome 행(23행), 도구 검사 현황 표의 Biome 행(34행)을 지운다
- 도구 검사 현황 표의 tsc 행에 "S11, S5(`verbatimModuleSyntax`)"를 적는다

**`.kiro/steering/team-rules.md`** `## 규칙 검사 담당`
- 14행 "Biome (자동)" 행을 지우고 표를 아래 두 행으로 바꾸고, 18–19행("`biome.json`은 아직 없어서 ...", "준비되기 전까지는 ...")을 지운다

| 담당 | 규칙 |
|---|---|
| tsc (자동, `pnpm typecheck`) | S11, S5(`verbatimModuleSyntax`) |
| PRoof 모델 | S1, S2, S3, S4, S6, S7, S8, S9, S10, A1, A2, A3, A4, Q1–Q4, C1–C3, G1–G8, K1–K4 |

- `## Kiro가 일할 때`의 "`examples/`는 포맷 검사에서 제외한다"는 유지한다(S10 검사 범위)

**`.kiro/steering/decisions.md`**
- 맨 위 결정 날짜 목록에 "2026-12-05: Biome을 쓰지 않기로 정함."을 더한다
- `## 바뀐 결정` 표에 행을 더한다

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 포맷·린트 도구를 쓰지 않는다. 타입 검사는 tsc, 나머지 팀 규칙은 PRoof 모델 검사기 (2026-12-05) | Biome은 `package.json`에도 `biome.json`에도 들어온 적이 없다. 훅은 `biome.json`이 없어 아무것도 검사하지 않았고, 그 사이 규칙 S4, S6, S8, S10, A1–A3은 실제로 PRoof 모델이 봤다. 쓰지 않는 도구를 담당으로 적으면 검사하는 곳이 잘못 읽힌다. 새 의존성 없이 tsc(S11, `verbatimModuleSyntax`로 S5)와 PRoof 모델 검사기로 나눈다 | Biome 2.6.8(2026-11-24 결정, 설치하지 않음), ESLint + Prettier |

- `## 유지되는 결정` 표에서 "포맷·린트는 Biome, ..." 행(58행)을 지운다
- `## 미결 사항`: Kiro 훅 행(72행)에서 "`biome-on-save`(새 구조 ... 수정함), "를 지우고, "`biome.json` 작성 | 준비 중" 행(74행)을 지운다
- 75행 "에셋 다시 만들기" 행은 #53이 고친 문장이다. 건드리지 않는다(3.14)

#### PR 1을 `0d85e15` 위로 옮기기 (3.18)

PR 1은 아직 push하지 않았다(`git ls-remote origin chore/remove-biome`가 아무것도 내지 않음, 2026-12-05 확인). 그래서 merge 커밋 없이 rebase한다.

1. 작업 트리가 깨끗한지 본다. `tasks.meta.json`의 로컬 변경은 Kiro가 관리하는 파일이므로 커밋하지 않고 그대로 둔다(rebase 전에 `git stash`하지 않는다. stash 목록의 두 항목 "pbt maskLine", "pbt watchedValue"와 섞이지 않게 한다). rebase가 더러운 트리 때문에 멈추면 사람에게 묻는다
2. `git fetch origin` 뒤 `git ls-remote origin chore/remove-biome`를 다시 돌린다
   - 비어 있으면: `git rebase origin/main`. 첫 push는 그냥 `git push -u origin chore/remove-biome`이다. force push가 아니다
   - 무언가 나오면(그 사이 누가 push함): rebase하지 않는다. `git merge origin/main`으로 merge 커밋을 만든다. force push는 어떤 경우에도 하지 않는다(G7)
3. 로컬 `main`(`532fce2`)은 건드리지 않는다. 사람이 당긴다(`git switch main && git pull --ff-only`). Kiro는 `main`에서 pull·merge하지 않는다

`git merge-tree --write-tree origin/main chore/remove-biome`(상태를 바꾸지 않는 시험 merge)는 충돌 없이 끝났다(2026-12-05). 두 쪽이 같은 파일의 가까운 곳을 바꾼 지점은 아래와 같다. 글자 충돌은 없어도 뜻이 맞는지 rebase 뒤 눈으로 본다.

| 파일 | PR 1(`44000d2`)이 바꾼 곳 | #52(`0d85e15`)가 바꾼 곳 | rebase 뒤 볼 것 |
|---|---|---|---|
| README.ko.md | `## 기술` 검사 행, `### 버전` Biome 행, `## 문서` 훅 설명, `### 도구 검사` 절 | 11행 실행 조건, 172–178행 시작 블록, 230행 Shell 안내, 469–473행 `## 소스에서 빌드하기` 블록 | `### 도구 검사`(PR 1)와 `## 소스에서 빌드하기`(#52) 사이 문단이 둘 다 남는다. 소스에서 빌드하기 블록은 3.10에서 다시 쓴다 |
| README.md | `## Tech stack` 검사 행, `### Versions` Biome 행 | 11행 Requirements, 205–215행 Getting started 블록 | 기술 표(PR 1)와 시작 블록(#52) 둘 다 남는다. 시작 블록은 3.10에서 다시 쓴다 |
| `.kiro/steering/tech.md` | 23행 버전 표 Biome 행 삭제, 34행 도구 검사 표의 Biome 행 삭제와 tsc 행 | 28행 브리지 문장(`pnpm dev`와 `pnpm start`), 40–50행 `## 빌드` 블록의 `pnpm dev` 줄 설명과 `pnpm start` 줄 | 도구 검사 표에 Biome 행이 없고 tsc 행이 "S11, S5"다. `## 빌드` 블록에 `pnpm start`가 있다. 블록은 3.10에서 다시 쓴다 |
| `.kiro/steering/decisions.md` | 맨 위 날짜 줄, `## 바뀐 결정` 표 끝의 Biome 행, `## 유지되는 결정`의 Biome 행 삭제, `## 미결 사항`의 Kiro 훅 행과 `biome.json` 행 | `## 바뀐 결정` 표의 터미널 행 뒤 `pnpm start` 행, `## 미결 사항`의 "브리지 배포" 행 | 바뀐 결정 표에 `pnpm start` 행과 Biome 행이 둘 다 있다. 미결 사항의 "브리지 배포" 행은 #52 문장이고 `biome.json` 행은 없다 |
| `src/shell/shell-parts.tsx` | 408행 근처 `biome-ignore` 주석 | 143행 근처 `args-field` title 문구(`pnpm dev` → `pnpm start`) | 둘 다 남는다. `v2.5D` 배지(127행)는 그대로다 |

충돌이 나면(그 사이 `main`이 또 바뀐 경우) 두 쪽 문장을 모두 살리는 쪽으로 고치고, 판단이 필요한 곳은 사람에게 묻는다. rebase 뒤 `git log --oneline origin/main..HEAD`가 커밋 하나(`chore(docs): remove unused Biome tooling`)를 보이고, `git diff origin/main --stat`이 PR 1 파일만 보이는지 확인한다.

#### PR 1 추가 A: 붙여 넣어도 깨지지 않는 명령 블록 (2.13, 2.14)

규칙: 복사용 셸 블록(`sh`, `bash`)에는 `#`을 두지 않는다. 줄 끝 주석도, 한 줄짜리 주석도 없다. 각 명령이 하는 일은 블록 바로 뒤 문장이나 표에 적는다. 계속 도는 서버 명령(`pnpm start`, `pnpm dev`, `pnpm dev:demo`, `pnpm preview:demo`)은 블록 마지막 줄에만, 블록마다 하나만 둔다. 명령 자체는 바꾸지 않는다(3.17).

대상(`0d85e15` 기준, `scan` 명령으로 찾은 전부):

| 파일 | 블록 | 지금 | 고친 뒤 |
|---|---|---|---|
| README.ko.md | 22–27행 데모 `bash` | `pnpm install`, `pnpm dev:demo`, `pnpm build:demo`, `pnpm preview:demo` 한 블록 | 블록 1: `pnpm install`, `pnpm dev:demo`. 문장 "정적 빌드로 확인하려면:" 뒤 블록 2: `pnpm build:demo`, `pnpm preview:demo`. 주소는 아래 표 C로 |
| README.ko.md | 172–178행 `## 시작하기` `sh` | 174, 176, 177행에 `# ...` | `git clone ...`, `cd BooBug`, `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm start`. 블록 뒤 문장: corepack이 `package.json`의 pnpm 12.23.0을 쓰게 한다, `pnpm build`가 `dist/`를 만들고 `pnpm start`가 그것을 브리지와 함께 `http://127.0.0.1:5173/`에서 띄운다, 끌 때는 Ctrl+C |
| README.ko.md | 469–473행 `## 소스에서 빌드하기` `sh` | 472행 `pnpm dev  # ...` | `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm dev`. 설명은 확인 표(C)로 |
| README.md | 22–28행 데모 `bash` | 25행 `# Static deployment:` | README.ko.md와 같이 두 블록으로 나눈다. "To check the static build:" |
| README.md | 205–215행 `## Getting started` `sh` | 208, 210–214행에 `# ...`, 서버 명령 `pnpm start`, `pnpm dev` 둘 | README.ko.md 시작 블록과 같은 여섯 줄. `pnpm dev`, `pnpm test`, `pnpm exec tsc --noEmit`은 새 `## Build from source` 절(C)로 옮긴다 |
| `.kiro/steering/tech.md` | 40–50행 `## 빌드` `sh` | 43–46, 48, 49행에 `# ...`, `pnpm exec tsc --noEmit` 중복 줄 | `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm start`. 나머지 명령은 블록 아래 표로(C). `pnpm typecheck`와 `pnpm exec tsc --noEmit`은 같은 검사이므로 표에 한 줄로 적는다 |

CONTRIBUTING.md에는 셸 블록이 없다(`0d85e15` 확인). `.kiro/steering/`의 다른 파일, `media/haunted-manor/README.md`, `THIRD_PARTY_LICENSES.md`, `.github/pull_request_template.md`에도 `#`이 든 셸 블록이 없다. `.kiro/specs/workspace-tools/design.md` 60–124행의 `#`은 언어 표시 없는 폴더 트리이고 끝난 spec 기록이므로 그대로 둔다(3.19).

찾는 명령(`scan`). 저장소의 모든 `.md`에서 언어가 `sh`, `bash`, `zsh`, `shell`, `console`이거나 비어 있는 블록의 `#` 줄을 보인다. `examples/`와 `node_modules/`는 뺀다. 고친 뒤에는 README.ko.md, README.md, `.kiro/steering/*.md`, CONTRIBUTING.md에서 결과가 없어야 한다.

```
node -e "const fs=require('fs');const cp=require('child_process');for(const f of cp.execSync('git ls-files \"*.md\"').toString().split('\n').filter(f=>f&&!f.startsWith('examples/'))){let inb=false,lang='';fs.readFileSync(f,'utf8').split('\n').forEach((l,i)=>{const m=/^\s*(\`\`\`+|~~~+)\s*([\w-]*)/.exec(l);if(m){if(!inb){inb=true;lang=m[2];}else inb=false;return;}if(inb&&['sh','bash','zsh','shell','console',''].includes(lang)&&l.includes('#'))console.log(f+':'+(i+1)+': '+l);});}"
```

#### PR 1 추가 B: e2e 다시 쓰기 (2.15–2.18)

**파일**
- `scripts/e2e.sh`(다시 씀, bash): 도구 확인, 포트 확인, 빌드, 서버 시작·확인·종료, 브리지 상태 확인, 브라우저 검사 호출, 결과 요약
- `scripts/e2e-browser.mjs`(새 파일): `ego-browser nodejs`가 돌리는 브라우저 검사. 대상(`app`, `demo`)별 검사 목록
- `.githooks/pre-push`: 바꾸지 않는다(3.16)
- `.agents/hooks.json`, `.agents/hooks/pre-push-e2e.mjs`: 두 빌드가 더해져 e2e가 110초(`spawnSync` `timeout: 110_000`)와 120초(`hooks.json` `timeout`)를 넘으면 두 값만 늘린다. 3.13에서 잰 시간의 두 배 이상, 예: 600초. 늘리지 않아도 되면 바꾸지 않는다

**`scripts/e2e.sh` 흐름**

```
set -euo pipefail
ROOT=<저장소 루트>; APP_PORT=${BOOBUG_E2E_PORT:-5173}; DEMO_PORT=${BOOBUG_E2E_DEMO_PORT:-4173}
LOG_DIR=$(mktemp -d "${TMPDIR:-/tmp}/boobug-e2e.XXXXXX")

1. ego-browser 확인 (뜻은 지금과 같다, 3.16)
   없으면 "[e2e] SKIPPED: ego-browser is not installed" 출력
   REQUIRE_E2E=1이면 exit 1, 아니면 exit 0
2. 포트 확인: APP_PORT, DEMO_PORT 각각
   lsof -nP -iTCP:<port> -sTCP:LISTEN 결과가 있으면 그 줄(PID, 명령)을 보이고
   "Port <port> is in use. Stop that server (for example pnpm dev or pnpm start) and run again,
    or push with SKIP_E2E=1." 출력 후 exit 1. 모르는 서버를 다시 쓰지 않는다
3. trap cleanup EXIT; trap 'exit 130' INT; trap 'exit 143' TERM
4. app: pnpm build > $LOG_DIR/app-build.log
        start_server app "$APP_PORT" pnpm start --port "$APP_PORT" --strictPort
        health=$(curl -sf -H 'X-BooBug: 1' "http://127.0.0.1:$APP_PORT/bridge/health")
          (헤더가 없으면 403, server/bridge/plugin.ts isTrustedRequest)
        NATIVE=1 if health.clang != null AND health.lldbDap != null, 아니면 0과 이유
        run_browser app "http://127.0.0.1:$APP_PORT/" "$NATIVE"
        stop_server app
5. demo: pnpm build:demo > $LOG_DIR/demo-build.log
         start_server demo "$DEMO_PORT" pnpm preview:demo --port "$DEMO_PORT" --strictPort
         run_browser demo "http://127.0.0.1:$DEMO_PORT/" 0
         stop_server demo
6. 요약 출력 후 exit 0:
   [e2e] app: passed
   [e2e] app native debug: passed | SKIPPED: native debug (clang missing, lldb-dap missing)
   REQUIRE_E2E=1이고 native debug를 건너뛰었으면 요약 뒤 exit 1 (사람 결정, 2026-12-05)
   [e2e] demo: passed
```

- **서버 시작(`start_server`)**: `set -m`을 켠 채 `"$@" > "$LOG_DIR/<name>-server.log" 2>&1 &`로 띄우고 `set +m`한다. job control이 켜져 있으면 bash는 백그라운드 작업을 새 프로세스 그룹에 넣으므로 `$!`가 그룹 ID다. `pnpm`과 그 자식 `vite`가 같은 그룹에 든다. 그룹 ID를 배열에 넣는다. 0.5초마다 최대 60번 `curl -sf` 주소를 본다. 그 사이 `kill -0`으로 프로세스가 죽었으면(`--strictPort`라 포트가 차면 Vite가 끝남) 로그를 보이고 실패한다. 응답하면 `lsof -t`로 찾은 리스너 PID의 `ps -o pgid=`가 그 그룹 ID와 같은지 본다. 다르면 "port taken by another process"로 실패한다
- **명령줄 인자**: `pnpm start --port 5173 --strictPort`는 `vite preview --port 5173 --strictPort`로, `pnpm preview:demo --port 4173 --strictPort`는 `vite preview --config vite.demo.config.ts --mode demo --port 4173 --strictPort`로 넘어간다. 3.11에서 서버 로그의 주소 줄로 확인한다. `vite.config.ts`의 `preview.host`와 `vite.demo.config.ts`의 `server.host`(preview가 물려받음)가 `127.0.0.1`이다. 데모 config에는 preview 포트가 없어 Vite 기본값 4173을 쓴다. e2e는 이 값을 명령줄로 고정할 뿐 설정 파일은 바꾸지 않는다(3.15)
- **서버 종료(`stop_server`, `cleanup`)**: 그룹마다 `kill -TERM -- -<pgid>`, 0.2초마다 최대 5초 `kill -0 -- -<pgid>`로 기다린 뒤 남으면 `kill -KILL -- -<pgid>`. 끝으로 두 포트에 리스너가 없는지 `lsof`로 본다. 남아 있으면 PID를 보이고 종료 코드를 1로 한다. `cleanup`은 원래 종료 코드를 지키고(실패를 성공으로 바꾸지 않음), 이미 끝낸 그룹은 다시 끝내지 않는다
- **브라우저 검사 호출(`run_browser`)**: 설정을 환경 변수로 넘기지 않고, `node -e`가 `JSON.stringify`로 만든 한 줄 `const E2E = {"target":"app","url":"...","native":true};`을 `scripts/e2e-browser.mjs` 앞에 붙여 표준 입력으로 넘긴다: `{ node -e '...'; cat scripts/e2e-browser.mjs; } | ego-browser nodejs`. 셸 값이 스크립트 문자열에 그대로 끼지 않는다(지금 스크립트의 `const URL = "${URL}"` 대신). 출력을 `$LOG_DIR/<name>-browser.log`에도 남긴다. `ego-browser nodejs`의 종료 코드가 0이고 출력 마지막 줄이 `[e2e] PASS <target>`일 때만 통과로 본다. 던진 오류가 종료 코드에 드러나는지 3.11 첫 단계에서 확인하고, 드러나지 않아도 표시 줄이 없으면 실패한다
- **실패 보고**: 실패하면 무엇이 실패했는지(빌드, 서버 시작, 포트, 브라우저 단언 메시지)와 로그 파일 경로를 보인다. 통과하면 `LOG_DIR`를 지운다

**깨끗한 브라우저 상태 (2.15)**

ego-browser 스킬(3.11에서 먼저 불러 읽는다)의 `references/clearing-state.md`를 따른다. 출처 하나만 지운다.

```
await page.goto('about:blank');                 // 앱 문서가 열려 있지 않은 상태에서 지운다
await page.cdp('Storage.clearDataForOrigin', {
  origin: new URL(E2E.url).origin,              // http://127.0.0.1:5173 또는 :4173
  storageTypes: 'indexeddb,local_storage,session_storage,cache_storage,service_workers',
});
await page.goto(E2E.url);
```

- 지우는 것: IndexedDB `boobug-workspace`(열린 탭, 폴더 핸들, 편집 내용), localStorage `boobug-layout`, `boobug.character-style.v2`, `boobug.character-style.v1` 등 그 출처의 모든 값
- 지우고 나서 첫 단언이 깨끗한 상태를 확인한다(앱 `lantern-sample.c` 탭 하나, 데모 `sample.c` 탭 하나). 다르면 "Browser storage for <origin> was not clean. Close other ego-browser tabs on <origin> and run again."으로 실패한다. 같은 출처의 다른 탭이 저장소를 다시 쓸 수 있기 때문이다
- 대가: ego-browser 프로필은 사람의 탭과 같이 쓰인다. 사람이 ego-browser로 `http://127.0.0.1:5173/`에서 BooBug를 쓰고 있었다면, 그 출처에 저장된 작업 공간(열어 둔 폴더, 탭, 디스크에 쓰지 않은 편집)이 지워진다. 그래서 e2e는 지우기 직전에 "[e2e] Clearing browser storage for <origin> (ego-browser profile)"를 출력하고, README의 `pnpm test:e2e` 설명(C)에 이 사실을 적는다
- 다른 길: 3.11 첫 단계에서 `help("profiles")`로 ego-browser가 e2e 전용 프로필을 묻지 않고 만들거나 다시 쓸 수 있는지 본다. 된다면 전용 프로필("boobug-e2e")에서 같은 출처 지우기를 하고, 사람의 프로필은 건드리지 않는다. 프로필 선택은 스킬이 "사람이 요청할 때만"이라고 하므로, 사람이 이 spec에서 "fresh ego-browser profile"을 허용한 것을 근거로 쓰고 그 결정을 PR 설명에 적는다. 프로필을 만들려면 사람의 확인이 필요하면 출처 지우기로 간다
- 3.11 확인 결과(2026-12-05, ego-browser 2.2.1): `profiles()`는 있는 프로필 목록만 주고, 프로필을 만드는 API는 없다. 목록의 프로필은 모두 사람의 것이다. 그래서 전용 프로필 대신 기본 프로필에서 두 출처만 지운다. `ego-browser nodejs`에서 던진 오류와 거부된 promise는 종료 코드 1이 된다
- 프로필 전체를 지우는 명령은 쓰지 않는다
- 끝날 때 `task.finish({ keep: [] })`로 e2e 탭을 닫는다

**검사 목록 (`scripts/e2e-browser.mjs`)**

모든 기다림은 `waitForFunction`/`waitForSelector`에 제한 시간(기본 15초, 컴파일 30초)을 두고, 고정 대기는 쓰지 않는다. 제한 시간이 지나면 지금 값을 담은 메시지로 실패한다(예: "Expected DEBUG · PLAY, got EDIT · DAY"). 선택자는 `0d85e15`의 `src/`에서 확인했다.

| ID | 대상 | 검사 | 선택자·값 (확인한 곳) |
|---|---|---|---|
| A1 | app | 첫 화면 | `.mode-pill` 글자 `EDIT · DAY`(`src/shell/shell-parts.tsx:109,133`), `section.manor-play`(`src/game/manor-play.tsx:707`), `.cm-editor`, `[data-testid="editor-status"]`(`src/app.tsx:562`), `.etab` 하나와 `.etab-name` `lantern-sample.c`(`src/panels/editor/editor-tabs.tsx:129`, `src/state/files/example-sources.ts`), `.railbar .rail-btn[data-panel]` 중 `disabled` 없음(`shell-parts.tsx:367-372`) |
| A2 | app | 왼쪽 레일 | `.railbar [data-panel="console"]`, `"inspector"`, `"timeline"`을 눌러 `[data-testid="console"]`(`src/panels/console/console.tsx:71`), `[data-testid="inspector"]`(`src/panels/notebook/notebook.tsx:776`), `section.timeline`(`src/panels/timeline/timeline.tsx:96`)이 생긴다. 이미 열려 있으면 누르지 않는다. 버튼은 글자가 아니라 `data-panel`로 찾는다 |
| A3 | app | 도움말 | `button[aria-label="Help"]`(`shell-parts.tsx:326`)를 누르면 `#help-modal-title`(`src/panels/help/help.tsx:68`)이 생기고 Escape로 사라진다 |
| A4 | app | 예제 탭 | `.railbar [data-panel="files"]`로 Files를 열고 `.ex-name[title="leak.c"]`(`src/panels/explorer/explorer.tsx:143-146`)를 누르면 `.etab`이 둘이 되고 `.file-pill-name`이 `leak.c`다. `lantern-sample.c` 탭을 눌러 돌아온다 |
| A5 | app, native | Start Debug | `lantern-sample.c`에서 `.topbar .btn-run:not(.btn-flow)`(글자 `START DEBUG`, `shell-parts.tsx:172-181`)가 켜져 있고, 누르면 30초 안에 `.mode-pill`이 `DEBUG · PLAY`가 된다 |
| A6 | app, native | Step in/out | 디버그 시작 때 보조 패널이 접히므로(README "디버깅 시작 시 보조 패널을 접어") 타임라인을 A2처럼 다시 연다. `.manor-play button[aria-label="Step in"]`(`manor-play.tsx:751`, 상단 바의 같은 버튼은 `sceneTransport: true`라 그려지지 않음, `src/app.tsx:1896`)이 켜질 때까지 기다려 누르면 `[data-testid="status"]`의 `Step N`(`timeline.tsx:102-104`)이 커진다. `aria-label="Step out"`(`manor-play.tsx:755`)을 누른 뒤에도 모드가 `DEBUG · PLAY`이고 오류 토스트(`[data-testid="error"]`)가 없다 |
| A7 | app, native | Explore/Play | `.manor-viewport`(`manor-play.tsx:808`)의 `clientWidth`×`clientHeight`를 잰다. `.topbar button[title^="Switch between Play"]`(`shell-parts.tsx:286-293`)를 누르면 `DEBUG · EXPLORE`, `aside.dock`(`src/app.tsx:2128`) 너비 > 0, 뷰포트 크기가 같다. 다시 누르면 `DEBUG · PLAY` |
| A8 | app, native | 콘솔 help | 콘솔을 A2처럼 열고 `.console-input`에 `help`를 넣고 Enter. `.console-cmd-line` 중 하나가 `jump <line>`을 담는다(`src/app.tsx:1810`) |
| A9 | app, native | Stop Debug | `.topbar .btn-stop`(`shell-parts.tsx:295-303`)를 누르면 `EDIT · DAY` |
| A5–A9 | app, native 없음 | 건너뜀 보고 | `.topbar .btn-run:not(.btn-flow)`가 있는지만 보고, "[e2e] SKIPPED app native debug: clang missing, lldb-dap missing"처럼 `e2e.sh`가 준 이유를 출력한다 |
| D1 | demo | 첫 화면 | `.shell.demo-shell`(`src/app.tsx:339`), `.mode-pill` `EDIT · DAY`, `.cm-editor`, `.etab` 하나와 `.etab-name` `main.c`(데모는 `src/demo/local-files.ts`의 `Sample workspace`를 열어 `main.c` 하나를 보인다. 3.11에서 확인) |
| D2 | demo | 누수 보임 | START DEBUG → `DEBUG · PLAY`. 브레이크포인트가 없으므로 계속 버튼의 이름은 `Run to end`다(`src/app.tsx:2028`). `.manor-play button[aria-label="Run to end"]`(`manor-play.tsx:761`)가 켜질 때까지 기다려 누른다. 타임라인을 열고 `[data-testid="status"]`가 `terminated`와 `returned 7`을 담을 때까지 기다린다(`src/demo/trace.ts`의 기록: `coins` 1 → 3 → 7). `.timeline .marker.leak`(`timeline.tsx:33,216`)이 있다. 콘솔을 열면 `.console-warn`(`console.tsx:179`)이 `/^1 block\(s\) were never freed: line <N> \(#\d+, 16 B\)$/`와 맞는다(`src/panels/console/format.ts:27-31`). `<N>`은 에디터에서 `malloc(16)`이 든 줄 번호다. `DEMO_SOURCE`에는 빈 줄이 있어 3.11 확인 때 9행이었다. 검사는 줄 번호를 고정하지 않고 에디터에서 읽는다. 끝나면 Stop으로 `EDIT · DAY` |
| D3 | demo | `free` 넣으면 누수 없음 | 에디터의 `malloc(16)` 줄(`int * cache = malloc(16);`, 3.11 확인 때 9행) 끝에서 Enter 뒤 `free(cache);`를 친다. 괄호 자동 닫기가 있으므로 친 뒤 그다음 줄 `.cm-line` 글자가 공백을 뺀 `free(cache);`인지 단언한다. 에디터가 읽기 전용이면(`.cm-content[contenteditable="false"]`) Files의 `Open sample…`(`explorer.tsx:71-72`)을 먼저 누른다. START DEBUG → Run to end → `returned 7`, `.marker.leak` 없음, `.console-warn` 없음. `src/demo/trace.ts`는 `malloc` 바로 뒤 `free(cache);`를 기록에 있는 편집으로 받는다(`src/demo/bridge.test.ts`의 `fixed`) |

- 디버그 시작 뒤 패널이 접혀도 검사는 레일 버튼으로 필요한 패널을 연다. "Restore panels" 버튼 이름에 기대지 않는다
- 데모 콘솔의 `help`는 `Demo commands:`를 내므로(`src/app.tsx:1809`) 데모에서는 A8을 하지 않는다
- 각 검사는 시작할 때 `[e2e] <ID> <이름>`을, 통과하면 `ok`를 출력한다. 마지막 줄은 `[e2e] PASS <target>`이다
- `ego-browser nodejs`는 Node에서 돈다. 페이지 안 코드는 `page.evaluate()`에만 둔다. API는 스킬의 목록(`taskSpace`, `page.goto`, `page.click`, `page.fill`, `page.keyboard`, `page.waitForFunction`, `page.waitForSelector`, `page.evaluate`, `page.cdp`, `task.finish`)만 쓴다. 키 입력 API 이름(`keyboard.type` 등)은 스킬 안내에서 확인한다

#### PR 1 추가 C: 실행·포트·e2e 문서 (2.19, 2.20)

두 README의 표는 같은 행, 같은 순서, 같은 사실로 쓴다. 한국어는 README.ko.md `## 소스에서 빌드하기`의 확인 표를 넓히고, 영어는 README.md에 `## Build from source` 절을 `## License` 앞에 새로 둔다(지금 README.md에는 이 절이 없다). tech.md `## 빌드`는 같은 표를 짧게 적는다.

| 명령 | 하는 일 (README.ko.md 문장) | README.md 문장 |
|---|---|---|
| `pnpm start` | `pnpm build`가 만든 `dist/`를 브리지와 함께 `http://127.0.0.1:5173/`에서 띄운다. 핫 리로드 없음 | Serves the `pnpm build` output in `dist/` with the bridge at `http://127.0.0.1:5173/`. No hot reload |
| `pnpm dev` | 개발 서버(핫 리로드)와 브리지. 주소는 같은 `http://127.0.0.1:5173/` | Development server with hot reload and the bridge, at the same `http://127.0.0.1:5173/` |
| `pnpm build` | 정적 빌드(`dist/`). 정적 파일만으로는 브리지가 없다 | Static build into `dist/`. The static files alone have no bridge |
| `pnpm dev:demo` | 브라우저 데모 개발 서버. 브리지 없음. 기본 주소 `http://127.0.0.1:5173/` | Browser demo dev server, no bridge. Default address `http://127.0.0.1:5173/` |
| `pnpm build:demo` | 데모 정적 빌드(`dist-demo/`) | Static demo build into `dist-demo/` |
| `pnpm preview:demo` | `dist-demo/`를 `http://127.0.0.1:4173/`에서 띄운다 | Serves `dist-demo/` at `http://127.0.0.1:4173/` |
| `pnpm test` | 지금 문장 그대로 | `node --test` over `src/` and `server/`, fast-check properties, no watch mode. Bridge tests are skipped without clang or lldb-dap |
| `pnpm typecheck` (`pnpm exec tsc --noEmit`) | strict 타입 검사 | Strict type check |
| `pnpm test:e2e` | 아래 문단 | 아래 문단 |

표 아래 문장:
- 포트: `pnpm start`, `pnpm dev`, `pnpm dev:demo`는 5173이 차 있으면 다음 빈 포트를 쓰고 그 주소를 출력한다. `pnpm preview:demo`의 4173도 같다. 출력된 주소를 연다(3.11에서 Vite 8의 실제 동작을 확인하고 다르면 그대로 적는다)
- `pnpm test:e2e`: `pnpm build`와 `pnpm build:demo`를 한 뒤 앱을 `pnpm start`로 5173에, 데모를 `pnpm preview:demo`로 4173에 띄워 ego-browser로 검사하고 서버를 끈다. 두 포트가 비어 있어야 하고, 차 있으면 그 프로세스를 알리고 실패한다(먼저 `pnpm dev`나 `pnpm start`를 끈다). 시작할 때 ego-browser 프로필에서 두 출처(`http://127.0.0.1:5173`, `http://127.0.0.1:4173`)의 브라우저 저장소를 지우므로, 그 브라우저로 쓰던 BooBug 작업 공간(열어 둔 폴더, 탭, 디스크에 쓰지 않은 편집)이 지워진다. ego-browser가 없으면 건너뛰고 0으로 끝나며, `REQUIRE_E2E=1`이면 실패한다. clang이나 lldb-dap이 없으면 실제 C 디버그 검사를 건너뛰었다고 알리고 나머지를 돌린다. `REQUIRE_E2E=1`이면 이것도 실패다. `pnpm hooks:install` 뒤 `git push`가 `pnpm typecheck`와 함께 돌리고, `SKIP_E2E=1 git push`로 건너뛴다. 전용 프로필을 쓰게 되면(B) 지워지는 문장 대신 그 사실을 적는다

1.20 문장 고치기(뜻만 바꾸고 길이는 비슷하게):

| 파일:행(`0d85e15`) | 지금 | 고친 뒤 |
|---|---|---|
| README.ko.md:7 | C는 개발 서버의 **clang + LLDB 브리지**가 | C는 로컬 Vite 서버(`pnpm start`, `pnpm dev`)의 **clang + LLDB 브리지**가 |
| README.ko.md:75 | Vite 개발 서버 플러그인. | Vite 서버 플러그인(`pnpm dev`, `pnpm start`). |
| README.ko.md:107 | `server/bridge/`. 개발 서버에서만 돈다. | `server/bridge/`. `pnpm dev`와 `pnpm start`에서 돈다. |
| README.ko.md:336 | (Vite 개발 서버 플러그인, Node) | (Vite 서버 플러그인, Node) |
| README.ko.md:284 | 로컬 개발 서버의 clang + LLDB로 | 로컬 서버(`pnpm start`, `pnpm dev`)의 clang + LLDB로 |
| README.md:7 | the **clang + LLDB bridge** on the dev server | the **clang + LLDB bridge** in the local Vite server (`pnpm start`, `pnpm dev`) |
| README.md:125 | Vite dev server plugin. | Vite server plugin (`pnpm dev`, `pnpm start`). |
| README.md:157 | `server/bridge/`. Dev server only. | `server/bridge/`. Runs under `pnpm dev` and `pnpm start`. |
| README.md:250 | with the local development server's clang + | with the local server's (`pnpm start`, `pnpm dev`) clang + |
| tech.md:24 | (실제 C 실행, 개발 서버에서만) | (실제 C 실행, `pnpm dev`·`pnpm start`에서만) |
| structure.md:20 | Vite dev 서버 플러그인: | Vite 서버 플러그인(dev·preview): |

- README.ko.md 230행 터미널 Shell 안내의 "개발 서버 폴더에서 뜬다"는 서버를 띄운 폴더라는 뜻이므로 "서버를 띄운 폴더에서 뜬다"로 바꾼다. README.md에는 Shell 안내가 없다(`0d85e15` 확인)
- README의 실행 조건(11–12행)은 #52가 이미 고쳤다. 그대로 둔다
- 두 README를 나란히 놓고 표의 행 수·순서·포트·명령이 같은지 본다(3.13)

#### PR 2. `[계약]` cue 상태 제거 (2.8)

**`src/app.tsx`**
- 55–61행 import에서 `type ManorCue`, `manorPatchCue`, `manorStepCue`를 뺀다. `type ManorWatch`, `watchedValue`는 남긴다
- 649–650행 주석과 `const [, setCue] = useState<ManorCue | null>(null);`을 지운다
- `setCue(null);`만 있는 줄(1212, 1319, 1327, 1419, 1463행)을 지운다
- `stepWithCue`(1227행): 끝의 `setCue(...)` 문을 지운다. 이 함수는 `captureBeat`까지만 한다. 이름은 PR을 작게 하려고 그대로 둔다(동작 변화 없음)
- 1404행 `setCue(stoppedAtBreakpoint(after) ? ... : null);`, 1430행 `setCue(store.getState().sourceError !== null ? ... : null);`을 지운다. `actions.reset()`과 `captureBeat(current, after)`는 남긴다
- `onResume`(1437–1456행): `const before = session;`, `const after = ...`, sourceError 분기, `accepted`, `line`, 마지막 `setCue(...)`를 지우고 `actions.resumeWithEdits();`만 남긴다. `store.getState()`를 부르는 것은 부작용이 없다
- `firstChangedLine`을 `app.tsx`에서 더 쓰지 않으면 54행 import에서 뺀다(`noUnusedLocals`가 알려 준다). `src/state/session.ts`의 export는 다른 곳이 쓰므로 그대로다

**`src/state/manor-cue.ts`**
- `ManorCue`(4–7행), `manorStepCue`(26–52행), `manorPatchCue`(53–64행)를 지운다. 그 뒤 쓰지 않는 import(`peekNextLine`, `peekNextStmt`, `Program`)를 뺀다
- 파일 이름은 그대로 둔다. 남는 `ManorWatch`, `watchedValue`, `ManorMapHandle`을 `notebook.tsx`, `manor-play.tsx`, `app.tsx`가 import하므로 옮기면 PR이 커진다

**`src/state/manor-cue.test.ts`**
- `manorStepCue`, `manorPatchCue` 테스트를 지운다. 감시 변수 테스트(56–66행)는 `watchedValue` 단언과 `manorStepCue` 단언(59–60행)이 섞여 있으므로 `manorStepCue` 단언만 빼고 `watchedValue` 단언은 남긴다(Q1)

**PR 설명(C3)**: 바뀐 것은 `src/state/manor-cue.ts`의 export `ManorCue`, `manorStepCue`, `manorPatchCue` 삭제다. 쓰던 곳은 `src/app.tsx`뿐이고 같은 PR에서 고친다(C2). 화면은 이 값을 읽지 않으므로 바뀌지 않는다.

#### PR 3. `[계약]` 해석기 진단과 안 쓰는 state export 제거 (2.9, 2.10의 `src/state/` 부분, 2.12의 `game-api.ts`)

**`src/state/diagnostics.ts`**
- `scanUnsupported`, `errorSpan`, `interpreterAccepts`, `computeDiagnostics`를 지우고 `maskLine`만 남긴다
- 쓰지 않게 되는 import(`parseProgram`, `blankBlockComments`, `skipDirectives`, `UNSUPPORTED_FEATURES`, `Diagnostic`)를 뺀다. `directives.ts`의 두 함수는 `project.ts`, `coding-targets.ts`, `session.ts`, `native/to-session.ts`가 계속 쓴다
- 1–2행 파일 주석을 "Masks comments and literals in one C line so text scans skip them."처럼 지금 하는 일로 바꾼다
- 파일 이름은 그대로 둔다(import 3곳을 바꾸지 않으려고)

**`src/state/supported-features.ts`**: 지운다

**`src/state/diagnostics.test.ts`**: `computeDiagnostics`, `interpreterAccepts`, `UNSUPPORTED_FEATURES` 테스트를 지우고 `maskLine` 단언(32–33행)을 남긴다. 남는 테스트가 주석, 문자열, 문자 리터럴, 이스케이프를 다루도록 단언을 몇 개 더한다(Q1, Q4)

**`src/state/types.ts`**: `LineChange`(79–83행, 주석 포함)를 지운다. `Diagnostic`은 남긴다

**`src/state/keys.ts`**: `export type Key = ...`(23행)를 지운다

**`src/state/files/file-ops.ts`**: `checkFileName`(8–13행, 주석 포함)을 지운다. 새 파일 이름 검사는 `resolveNewFilePath`가 한다

**`src/state/files/local-sources.ts`**: `unsavedDiskFiles`(220–223행, 주석 포함)를 지운다

**`src/state/game-api.ts`**: 2행 주석 "Imports no React, Phaser, CodeMirror, or DOM"을 "Imports no React, Three.js, CodeMirror, or DOM"으로 바꾼다. export와 테스트는 그대로다(3.10)

**PR 설명(C3)**: 지운 export는 `computeDiagnostics`, `interpreterAccepts`, `UNSUPPORTED_FEATURES`(파일째), `LineChange`, `Key`, `checkFileName`, `unsavedDiskFiles`다. 제품 코드·스크립트·데모에서 쓰는 곳이 없어 영향받는 곳은 지운 테스트뿐이다. C 진단은 브리지(clang)가 계속 낸다.

#### PR 4. 안 쓰는 game·shell export, CSS, 코드 주석 (2.10의 나머지, 2.11, 2.12의 나머지)

모델 파일과 `media/haunted-manor/README.md`는 #53이 정리했으므로 이 PR에 없다(3.14).

**`src/game/manor-keys.ts`**: `MANOR_KEY_CODES`(12–19행, 위 주석 포함)를 지운다. `MANOR_MOVE_KEYS`는 `manor-world.ts`가 쓰므로 남긴다. 2행 "so tests can check other shortcuts against them"을 지금에 맞게 고친다

**`src/shell/layout.ts`**: `export const MIN_PANEL = 120;`과 위 주석(27–28행)을 지운다. `MIN_DOCK`, `MIN_MAP`은 그대로다

**`src/styles.css`**: 아래 규칙 블록을 지운다. 여러 선택자를 묶은 규칙이면 그 선택자만 뺀다
- `.ex-input`(1200행 근처)
- `.editor-only`(1379, 1846행 두 곳)
- `.btn-icon.boxed`(1583행)
- `.editor-notes`, `.editor-notes .toast`(1849, 1857행)
- `.help-chips`(2363행), `.help-chip`(2368행)

**`src/game/manor-play.css`**: 507행 `.manor-composer-fields input.manor-composer-num { ... }`를 지운다

**`src/game/code-patch.ts`** 1행: "for 2.5D manor editing"을 "for manor editing"으로 바꾼다

**`src/interp/interpreter.test.ts`** 105행: 정규식의 `phaser`를 지금 화면 라이브러리로 바꾼다.
`/from '(react|react-dom|three(\/[^']*)?|codemirror|@codemirror\/[a-z]+|@xterm\/[a-z-]+|node:[a-z]+)'/`
이 테스트는 `src/interp/`의 세 파일만 읽는다. 지금 세 파일은 이 라이브러리를 import하지 않으므로 통과해야 한다

**건드리지 않는 파일(3.14)**: `public/assets/manor-3d/`의 모델, `media/haunted-manor/`의 문서와 원본, `THIRD_PARTY_LICENSES.md`, `public/assets/manor-3d/licenses/`. #53이 정리한 상태 그대로다

### 제거가 정말 안 쓰이는지 확인하는 방법

각 PR에서 지우기 전과 지운 뒤에 돌린다. `rg`가 없으면 `grep -rn`을 쓴다. 검색 범위는 `src server scripts index.html vite.config.ts vite.demo.config.ts`이고, `dist/`, `dist-demo/`, `release/`, `node_modules/`는 뺀다.

| 대상 | 확인 | 남기는 조건 |
|---|---|---|
| export 심볼 | `rg -n '\bNAME\b' <범위>`. 선언과 그 심볼만 시험하는 테스트 밖에 결과가 없어야 한다 | 다른 파일이 쓰면 남긴다 |
| 동적 import | `rg -n "import\(" src server`로 나온 경로가 지울 파일(`supported-features.ts` 등)이 아닌지 본다. `vite.demo.config.ts`의 `alias` 키(`./platform/*`, `./files/example-sources.ts`)가 지울 파일을 가리키지 않는지 본다 | 동적 경로나 별칭에 있으면 남긴다 |
| 문자열 조합 이름 | `rg -n "(ex|editor|help|manor-composer)-\\$\\{" src`, `rg -n "'(ex|editor|help|manor-composer)-' *\+" src`, `rg -n "boxed" src index.html`. 클래스 이름 전체로 `rg -n -- 'help-chip' src index.html`처럼 CSS 밖 결과가 없는지 본다 | 조합으로 만들 수 있으면 남긴다 |
| CSS 규칙 | 위와 같고, `classList`, `className=` 근처에서 변수로 붙이는 값의 후보 목록도 본다 | 같음 |
| Biome 흔적 | `rg -n -i biome --glob '!release/**' --glob '!node_modules/**' --glob '!dist*/**' .` 결과가 이 spec 폴더, `.kiro/specs/*/results.md` 같은 끝난 기록, decisions.md의 바뀐 결정 행만 남는다 | — |
| 규칙 담당 | README.ko.md `### 도구 검사`와 team-rules.md 표에서 S1–S11, A1–A4가 각각 한 번씩 나온다(눈으로 확인) | — |

`81dc07f`에서 위 검색을 한 번 돌렸고 지금 목록의 모든 항목이 쓰이지 않음을 확인했다. #53(`532fce2`)은 검색 범위(`src server scripts index.html vite*.config.ts`)의 파일을 바꾸지 않았으므로 결과는 같다. 작업 브랜치에서 다시 돌려 그 사이 바뀐 것이 없는지 본다.

### PR 나누기와 브랜치

G1에 따라 `main`에서 직접 커밋하지 않는다. G2에 따라 PR마다 브랜치를 만든다. 브랜치는 `532fce2` 이상인 `main`에서 만든다. 로컬 `main`을 당기는 일(`git pull --ff-only`)은 사람이 한다. Kiro는 `main`에서 pull·merge하지 않는다(`guard-main` 훅). 줄 수는 추가+삭제 합이고 바이너리 파일은 줄로 세지 않는다.

| PR | 브랜치 (G2) | 제목 (G3 형식, C1) | 범위 | 예상 줄 |
|---|---|---|---|---|
| 1 | `chore/remove-biome` | `chore(repo): remove Biome, fix README and e2e`(제안, 사람이 정함) | 훅 2개, `shell-parts.tsx` 주석, README.ko.md, README.md, tech.md, team-rules.md, decisions.md, structure.md 한 줄, `scripts/e2e.sh`, `scripts/e2e-browser.mjs`, 필요하면 `.agents/` 제한 시간, 이 spec | 추가+삭제 합. spec 밖 `44000d2` 135줄(+20, −115) + A 약 40 + B 약 540(옛 e2e.sh 161줄 삭제, 새 e2e.sh 약 130줄, e2e-browser.mjs 약 250줄) + C 약 60 = 약 750–800. G4를 넘는다. 사람이 PR 1에 넣기로 정함 |
| 2 | `refactor/drop-manor-cue` | `[계약] refactor(state): drop unused manor cue` | `app.tsx`, `manor-cue.ts`, `manor-cue.test.ts` | 약 130–160 |
| 3 | `refactor/drop-interp-diagnostics` | `[계약] refactor(state): drop interpreter diagnostics` | `diagnostics.ts`, `diagnostics.test.ts`, `supported-features.ts`, `types.ts`, `keys.ts`, `file-ops.ts`, `local-sources.ts`, `game-api.ts` 주석 | 약 230–270 |
| 4 | `chore/remove-dead-exports-css` | `chore(game): remove unused exports, css, notes` | `manor-keys.ts`, `layout.ts`, `styles.css`, `manor-play.css`, `code-patch.ts`, `interpreter.test.ts` | 약 80–120 |

- G3의 요약 50자 제한은 `[계약] ` 접두어를 뺀 Conventional Commit 부분에 적용한다. squash merge(G6) 커밋 메시지는 접두어 없이 `refactor(state): drop unused manor cue`로 쓴다
- PR 2와 3은 서로 다른 파일만 바꾸므로 순서가 없다. PR 1은 문서와 e2e만 바꾸므로 먼저 올린다. PR 2–4는 PR 1의 새 e2e로 검사한다
- PR 1은 커밋을 관심사별로 나눈다(G3, 요약 50자 이하): `44000d2` `chore(docs): remove unused Biome tooling`, `docs(readme): make commands paste-safe`(A), `test(e2e): rewrite browser e2e suite`(B), `docs(readme): document ports, start and e2e`(C). squash merge 메시지는 PR 제목을 쓴다
- PR 1 설명의 G4 항목에 spec 문서를 뺀 줄 수와 그중 e2e 줄 수를 `git diff --shortstat origin/main -- . ':!.kiro/specs'`, `git diff --numstat origin/main -- scripts`로 재서 적고, 400줄을 넘긴 이유(사람이 제출 전 마지막 변경으로 PR 1에 넣기로 정함)를 적는다
- PR 하나가 400줄을 넘으면(예: CSS 규칙이 예상보다 길면) 그 PR의 범위를 둘로 나눈다
- PR 설명은 `.github/pull_request_template.md`를 채운다(G5). 무엇을, 왜(이 spec의 `tasks.md` 작업 번호), 어떻게 확인했는지 적는다. 화면 변경은 없지만 PR 4는 CSS를 지우므로 저택·에디터·도움말 화면을 한 번 본 결과를 적는다
- 각 PR에서 `tasks.md`의 해당 작업 상태를 같이 바꾼다(K2). 사람이 읽고 이해한 뒤 PR을 올리고, Kiro는 merge하지 않는다(K3)

## Testing Strategy

### Validation Approach

먼저 고치기 전 코드에서 각 항목이 C에 든다는 증거(검색 결과, 훅이 아무것도 검사하지 않는 것, tsc가 명시적 `any`를 통과시키는 것)를 모은다. 그다음 PR마다 지운 뒤 같은 검색이 비고, 남은 동작이 같음을 테스트와 빌드로 확인한다. 새 테스트 도구는 쓰지 않는다. 테스트는 `node:test`와 fast-check(이미 devDependency)로 쓴다.

### Exploratory Bug Condition Checking

**Goal**: 고치기 전에 C에 드는 항목을 실제로 보여 준다. 근본 원인 가설(멈춘 Biome 도입, 한쪽만 지운 삭제)이 틀리면 다시 세운다.

**Test Plan**: `532fce2` 이상인 `main`에서 아래 1–6을 돌리고 결과를 PR 1 설명에 붙인다(작업 1에서 끝남). 모델과 media 문서는 #53이 이미 고쳤으므로 탐색하지 않는다. 대신 그 결과가 그대로인지만 본다(테스트 6). A–C의 반례 7–11은 PR 1 브랜치를 `0d85e15` 위로 옮긴 뒤, 고치기 전에 모은다(작업 3.9 끝, 3.10·3.11 시작 전).

**Test Cases**:
1. **훅이 아무것도 검사하지 않음**: `echo '{"file_path":"src/app.tsx"}' | node .kiro/hooks/scripts/biome-saved-file.mjs; echo $?`가 출력 없이 0으로 끝난다(`biome.json`이 없어 45행에서 끝남). 스크립트는 stdin JSON의 `file_path`, `filePath`, `path`, `file`을 읽는다
2. **tsc가 S2를 못 잡음**: 임시 파일에 `export const x: any = 1;`을 두고 `pnpm exec tsc --noEmit`가 통과함을 보인 뒤 파일을 지운다. S2가 tsc 담당이 아니라는 근거다
3. **tsc가 S5를 잡음**: 임시로 `import { Snapshot } from './interp/types.ts';`(타입만 쓰는 값 import)를 두면 `verbatimModuleSyntax` 오류(TS1484)가 남을 보인다. S5를 tsc 담당으로 두는 근거다
4. **cue를 읽는 곳 없음**: `rg -n 'setCue|ManorCue|manorStepCue|manorPatchCue' src`가 `app.tsx`의 쓰기와 `manor-cue.ts`, 그 테스트만 보인다
5. **안 쓰는 export·CSS**: "제거가 정말 안 쓰이는지 확인하는 방법" 표의 검색이 선언 밖 결과 없이 끝난다
6. **#53 결과 확인(결함 아님)**: `ls public/assets/manor-3d/halloween/plaque_candles.glb public/assets/manor-3d/dungeon/stairs_long.glb public/assets/manor-3d/kenney/gravestone-round.glb`가 셋 다 없다고 하고, `rg -n -i 'asset gallery|public/assets/haunted-manor' media/haunted-manor/README.md`가 비어 있다. 하나라도 다르면 `main`이 `532fce2`보다 오래된 것이므로 사람이 `main`을 당긴 뒤 다시 돈다

7. **붙여 넣기 실패 재현(A)**: 저장소 루트에서 `printf '%s\nexit 0\n' 'pnpm build                        # build the app into dist/' | zsh -f -i -s`가 `CACError: Unused args: build, the, app, into, dist/`로 끝난다. 낱말만 보려면 `printf 'print -rl -- pnpm build  # build the app\nexit 0\n' | zsh -f -i -s`가 `pnpm`, `build`, `#`, `build`, `the`, `app`을 한 줄씩 낸다(2026-12-05 확인). 비교로 `zsh -f -c`나 `zsh -f -i -c`는 `#` 뒤를 주석으로 읽으므로 재현이 안 된다
8. **`#` 든 블록 목록(A)**: "PR 1 추가 A"의 `scan` 명령이 README.ko.md, README.md, tech.md의 줄을 낸다(위 표의 줄)
9. **남은 저장소로 실패(B)**: 사람이 이미 본 실패("Expected CodeMirror editor to render")를 기록한다. 다시 보려면 ego-browser에서 `http://127.0.0.1:5173/`의 탭을 모두 닫은 상태로 저장된 작업 공간을 두고 옛 `pnpm test:e2e`를 돌린다. 이 재현은 사람 브라우저 상태를 쓰므로 Kiro가 일부러 만들지 않는다
10. **모르는 서버 재사용과 남은 Vite(B)**: 옛 `scripts/e2e.sh`를 읽어 26행(응답하면 재사용), 28행(`pnpm dev`), 18–24행(PID 하나만 끝냄), 95–155행(`if (hasExample)`)을 근거로 적는다. 돌려서 확인할 때는 끝난 뒤 `lsof -nP -iTCP:5173 -sTCP:LISTEN`이 `node`(vite)를 보이는지 본다. 남은 서버는 사람에게 알리고 끈다
11. **문서 빈자리(C)**: README.ko.md 확인 표와 README.md에서 `pnpm start`, `4173`, `test:e2e`를 찾으면 확인 표에 없고, "개발 서버에서만", "Dev server only"가 나온다

**Expected Counterexamples**:
- 훅은 성공으로 끝나지만 어떤 규칙도 검사하지 않는다
- README 블록을 붙이면 `#` 뒤 낱말이 pnpm·vite 인자가 되어 실패한다
- e2e가 지난 브라우저 상태와 남은 서버에 따라 결과가 바뀌고, 검사하지 못한 부분을 통과로 보고한다
- 담당 표가 tsc에 S2를, Biome에 S4·S6·S8·S10·A1–A3을 두지만 둘 다 그 규칙을 실제로 잡지 않는다
- 원인: `biome.json`·설치 없이 문서와 훅만 만든 것, 삭제 때 만드는 쪽을 남긴 것

### Fix Checking

**Goal**: C에 드는 모든 항목이 고친 뒤 없거나 사실대로 적혀 있다.

**Pseudocode:**
```
FOR ALL item WHERE isBugCondition(item) DO
  repo' := applyCleanup(repo)
  ASSERT item NOT IN repo'                                   // 지운 항목
      OR (NOT describesBiomeAsInUse(item')
          AND NOT describesRemovedFeatureAsCurrent(item'))   // 다시 쓴 항목
END FOR
ASSERT FOR EACH rule IN {S1..S11, A1..A4}: count(owner(rule)) = 1
ASSERT search(removedNames, PRODUCT_CODE ∪ SCRIPTS ∪ DEMO ∪ INDEX_HTML) = ∅
FOR ALL block IN copyShellBlocks(README.ko.md, README.md, tech.md) DO      // A
  ASSERT NOT isPasteUnsafeShellBlock(block)
END FOR
FOR ALL run OF `pnpm test:e2e` DO                                          // B
  ASSERT run.startsWith(cleanOriginStorage(5173), cleanOriginStorage(4173))
     AND run.servers = { `pnpm start` on 5173 strict, `pnpm preview:demo` on 4173 strict }
     AND (portBusyBefore(run) ⇒ run.exitCode = 1 AND NOT run.reusedServer)
     AND listeners(5173) = ∅ AND listeners(4173) = ∅ after run
     AND FOR ALL case IN run.cases: case.passed OR case.reportedAsSkipped(reason)
END FOR
ASSERT rows(README.ko.md 확인 표) = rows(README.md Build from source 표)      // C
   AND search(stalePhrases, README.ko.md ∪ README.md ∪ .kiro/steering) = ∅
```

### Preservation Checking

**Goal**: C에 들지 않는 입력에서 고친 코드가 고치기 전과 같은 결과를 낸다.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT original(input) = fixed(input)
END FOR
```

**Testing Approach**: 속성 테스트로 남는 순수 함수의 출력을 고정한다. 입력 공간(C 소스 줄, 스냅샷과 감시 대상)이 넓어 손으로 고른 예로는 이스케이프, 따옴표 짝, 주석 위치 같은 경우를 놓치기 쉽다.

**Test Plan**: 고치기 전 코드에서 `maskLine`과 `watchedValue`의 동작을 관찰하고, 그 동작을 속성으로 적은 테스트를 PR 2·3에서 먼저 더한 뒤 지운다.

**Test Cases**:
1. **`maskLine` 유지**: 임의의 ASCII 줄에 대해 출력 길이가 입력과 같고, 따옴표 밖이고 `//` 앞인 글자는 그대로이며, 고치기 전 구현과 같은 출력을 낸다(고치기 전 구현을 테스트 안에 사본으로 두지 않고, 관찰한 속성을 단언한다)
2. **`watchedValue` 유지**: 임의의 프레임 목록과 감시 대상에 대해 가장 안쪽의 같은 함수 프레임 값을 돌려주고, 없으면 `undefined`다
3. **디버그 action 순서 유지**: `app.tsx`의 바뀐 핸들러(`rewindTo`, `stepWithCue`, `onRun`, `onRunToEnd`, `onReset`, `onResume`, `onBench`)를 diff로 읽어, 지운 줄이 `setCue` 문과 그 값 계산에만 쓰인 지역 변수뿐임을 확인한다. store 상태 전이는 기존 `src/state/` 테스트(`pnpm test`)가 덮는다
4. **에셋 유지**: 이 작업은 `public/`과 `media/`를 바꾸지 않는다. 각 PR에서 `git diff --stat main -- public media THIRD_PARTY_LICENSES.md`가 비어 있고, 빌드 뒤 `MODELS`의 모든 경로가 `dist/`에 있다 (3.7, 3.14)
5. **남기기로 한 항목**: `rg -n 'v2\.5D' src/shell/shell-parts.tsx`가 127행을 찾고, `game-api.ts`의 export 목록이 고치기 전과 같다
6. **남은 훅**: `.kiro/hooks/`에 `guard-main`, `post-task-verify`, `examples-regression`, `kiro-usage-log`, `ui-english-check` 다섯 파일이 있고 `scripts/`의 `guard-main.mjs`, `post-task-verify.mjs`가 그대로다
7. **앱 코드 그대로(A–C)**: `git diff --stat 44000d2..HEAD -- src server index.html vite.config.ts vite.demo.config.ts package.json pnpm-lock.yaml`이 비어 있다. 브랜치를 옮긴 뒤라면 `git diff --stat origin/main -- <같은 경로>`가 `44000d2`의 `src/shell/shell-parts.tsx` 주석 한 곳만 보인다 (3.15)
8. **pre-push 뜻 그대로**: `.githooks/pre-push`의 diff가 비어 있다. `SKIP_E2E=1 bash .githooks/pre-push`가 typecheck도 e2e도 돌리지 않고 0으로 끝난다. ego-browser가 없을 때 e2e는 0, `REQUIRE_E2E=1`이면 1이다 (3.16)
9. **명령 이름과 주소 그대로**: `git diff origin/main -- package.json`이 비어 있고, 두 README의 블록과 표가 `package.json` `scripts`에 있는 이름만 쓴다. 문서의 `pnpm start`, `pnpm dev` 주소가 `http://127.0.0.1:5173/`이다 (3.17)
10. **rebase 뒤 두 쪽 내용**: rebase 뒤 `git grep -n 'pnpm start' origin/main -- README.ko.md README.md .kiro/steering`의 문장이 HEAD에도 있고(3.10·3.12에서 옮긴 것은 같은 뜻으로), `git grep -n -i biome HEAD -- README.ko.md README.md .kiro/steering`이 decisions.md의 바뀐 결정 행만 보인다. `git stash list`에 두 항목이 그대로다 (3.18)

### Unit Tests

- `src/state/diagnostics.test.ts`: `maskLine`의 `//` 주석, 문자열, 문자 리터럴, 이스케이프(`"a\"b"`), 닫히지 않은 따옴표 예
- `src/state/manor-cue.test.ts`: `watchedValue`의 감시 없음, 함수 없음, 변수 없음, 재귀 프레임 중 가장 안쪽 선택
- `src/interp/interpreter.test.ts`: 바뀐 경계 정규식이 `from 'three'`, `from 'three/addons/x.js'`, `from '@xterm/xterm'`과 맞고, 지금 `src/interp/` 세 파일과는 맞지 않는다

### Property-Based Tests

- fast-check `fc.string()`(또는 ASCII 문자 모음에 `"`, `'`, `\`, `/`를 많이 섞은 생성기)로 `maskLine`의 길이 보존과 따옴표·주석 밖 글자 보존을 확인한다
- fast-check로 임의의 프레임 배열(`fn`, `vars`)과 `ManorWatch | null`을 만들어 `watchedValue`가 `findLast` 규칙대로 값을 돌려줌을 확인한다
- 기존 속성 테스트(`src/state/`의 rewind·resume 테스트)가 그대로 통과해 디버그 상태 전이가 같음을 보인다

### Integration Tests

PR마다 아래를 이 순서로 돌리고 결과를 PR 설명에 적는다(Q1, Q2, S11).

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm build:demo
pnpm test:e2e
```

| 명령 | 보는 것 |
|---|---|
| `pnpm typecheck` | `tsc --noEmit`. `noUnusedLocals`가 남은 import를 잡는다 |
| `pnpm test` | `node --test` src/, server/. 브리지 테스트는 clang·lldb-dap이 없으면 건너뜀 |
| `pnpm build` | `dist/` |
| `pnpm build:demo` | `dist-demo/`, `src/demo/` 별칭 확인 |
| `pnpm test:e2e` | PR 1 뒤: 앱(5173)과 데모(4173)를 빌드해 띄우고 검사한다. 요약의 세 줄(app, app native debug, demo)을 그대로 PR 설명에 붙인다. ego-browser가 없으면 건너뛰고 0으로 끝난다 |

- `pnpm test:e2e`가 건너뛰면 PR 설명에 "e2e skipped: ego-browser not installed"라고 적는다. 그때 PR 2·4는 사람이 `pnpm dev`에서 C 예제로 Step, Run to end, 되감기, Resume with edits, 브레이크포인트, 감시 변수를 한 번씩 확인한다. PR 4는 저택·에디터·도움말 화면이 전과 같은지 본다
- "app native debug: skipped"이면 PR 설명에 이유(clang 또는 lldb-dap 없음)를 적고, 사람이 clang·lldb-dap이 있는 컴퓨터에서 한 번 돌린 결과를 받는다
- PR 4 뒤 `pnpm dev:demo`에서 README의 시연(누수 확인, `free(cache);` 추가, `while` 반복)을 한 번 확인한다. 누수와 `free` 추가는 PR 1의 e2e D2, D3가 자동으로 본다
- PR 1 뒤 `.kiro/hooks/`에서 남은 훅이 Kiro에 그대로 보이는지 확인한다

PR 1에는 아래를 더한다(작업 3.13).

- **e2e 자체 검사(B)**:
  - 정상 실행: 위 요약이 나오고, 끝난 뒤 `lsof -nP -iTCP:5173 -sTCP:LISTEN`과 `lsof -nP -iTCP:4173 -sTCP:LISTEN`이 비어 있다(2.17)
  - 포트가 찼을 때: `python3 -m http.server 5173 --bind 127.0.0.1`을 따로 띄우고 `pnpm test:e2e`가 그 PID를 보이며 1로 끝나는지, 그 서버를 다시 쓰지 않는지 본다. 띄운 서버는 끈다(2.16)
  - 중간 실패: `BOOBUG_E2E_FAIL_AT`처럼 검사에 실패를 넣는 옵션은 만들지 않는다. 대신 실행 중 Ctrl+C(또는 `kill -INT`)로 멈춘 뒤 두 포트가 비었는지 본다(2.17)
  - ego-browser 없음: `PATH`에서 ego-browser를 뺀 셸(`env PATH=/usr/bin:/bin pnpm test:e2e`는 pnpm도 못 찾으므로 `PATH`에서 `~/.local/bin`만 빼는 식)로 "SKIPPED"와 종료 코드 0, `REQUIRE_E2E=1`이면 1을 본다(3.16)
  - 깨끗한 상태: `pnpm start`를 따로 띄우고 ego-browser에서 `http://127.0.0.1:5173/`을 열어 `lantern-sample.c` 탭을 닫고(열린 탭 없음, 1.15의 상태) Code 패널도 닫는다. 그 탭을 닫고 서버를 끈 뒤 `pnpm test:e2e`를 돌려 A1이 통과하는지 본다(2.15). 이 검사는 그 출처의 저장소를 쓰므로 사람에게 먼저 알린다
- **붙여 넣기 검사(A)**: `scan` 명령이 README.ko.md, README.md, `.kiro/steering/*.md`, CONTRIBUTING.md에서 아무것도 내지 않는다. 그리고 각 복사용 블록의 줄을 `printf 'print -rl -- %s\nexit 0\n' '<줄>' | zsh -f -i -s`로 넣어 낱말이 적힌 그대로인지 본다. 서버를 띄우지 않는 줄(`corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm build:demo`)은 저장소 루트에서 `printf '%s\nexit 0\n' '<줄>' | zsh -f -i -s`로 실제로 돌려 0으로 끝나는지 본다. 서버 줄(`pnpm start`, `pnpm dev`, `pnpm dev:demo`, `pnpm preview:demo`)은 낱말 확인과 e2e가 같은 명령을 띄운 것으로 갈음한다. `git clone`, `cd BooBug`는 낱말 확인만 한다
- **문서 대조(C)**: README.ko.md 확인 표와 README.md `## Build from source` 표의 행 수·순서·명령·주소가 같고, tech.md `## 빌드` 표의 명령·주소가 같다. `rg -n '개발 서버에서만|개발 서버의|개발 서버 플러그인|dev 서버 플러그인|Dev server only|dev server plugin|on the dev server|development server.s clang' README.ko.md README.md .kiro/steering`이 비어 있다
