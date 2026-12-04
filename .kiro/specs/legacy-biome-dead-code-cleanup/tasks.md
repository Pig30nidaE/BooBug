# Implementation Plan

## Overview

`design.md`의 PR 4개 순서로 작업한다. 작업 1과 2는 고치기 전 `main`(`532fce2` 이상)에서 했다. 작업 3–6은 PR 하나씩이고, 각 PR은 `main`에서 새 브랜치를 만드는 것으로 시작해 확인과 PR 설명으로 끝난다.

- 기준 커밋은 `origin/main` `0d85e15`(PR #52 "chore: run the app with pnpm start" merge)다. 그 전 `532fce2`(PR #53)가 안 쓰는 모델과 `media/haunted-manor/README.md`를 이미 정리했으므로 이 작업 목록에는 그 일이 없다(bugfix.md 3.14). 작업 1, 3.1–3.8은 `532fce2` 위에서 했고, `0d85e15` 위로 rebase해 커밋 `3f6d4b1`(`chore/remove-biome`, 아직 push 안 함)에 있다. 로컬 `main`은 아직 `532fce2`다
- PR 1에 A(붙여 넣으면 깨지는 README 명령), B(e2e 다시 쓰기), C(#52 뒤 포트·실행·e2e 문서)를 더한다(2026-12-05 사람이 정함). 작업 3.9–3.15다. 그래서 PR 1은 400줄을 넘을 수 있고, 나누지 않는 대신 줄 수와 이유를 PR 설명에 적는다(G4)
- 시작 전과 브랜치를 만들 때마다 **사람이** 로컬 `main`을 당긴다(`git switch main && git pull --ff-only`). Kiro는 `main`에서 pull·merge하지 않는다(`guard-main` 훅). 로컬 `main`이 `532fce2`보다 오래됐으면 Kiro는 멈추고 사람에게 당겨 달라고 한다
- `main`에 직접 커밋하지 않는다(G1). 브랜치 이름은 `design.md` `### PR 나누기와 브랜치` 표를 따른다(G2)
- 커밋 메시지는 Conventional Commits, 요약 50자 이하(G3). `[계약]` 접두어는 PR 제목에만 붙인다(C1)
- 바뀐 줄이 약 400줄을 넘으면 그 PR을 둘로 나눈다(G4)
- PR 설명은 `.github/pull_request_template.md`를 채운다(G5). 계약 PR은 `## 계약 변경`에 바뀐 export와 영향을 적는다(C3)
- 각 PR에서 이 파일의 해당 작업 상태를 바꾼다(K2)
- Kiro는 PR을 올리거나 merge하지 않는다. 사람이 diff와 설명을 읽고 이해한 뒤 PR을 올리고, 상대방 승인 뒤 squash merge한다(K3, G6)
- `package.json`, `pnpm-lock.yaml`은 바꾸지 않는다. 새 린트·포맷 도구를 더하지 않는다(3.12)
- spec 폴더(`.kiro/specs/legacy-biome-dead-code-cleanup/`)는 지금 `main`에 없다. PR 1에 같이 커밋한다(K4). PR 2–4 브랜치는 PR 1이 `main`에 들어간 뒤 만든다. 그래야 각 PR이 이 파일의 상태를 바꿀 수 있다(K2)

## Tasks

- [x] 1. 버그 조건 탐색 테스트 작성·실행 (고치기 전 `main`)
  - **Property 1: Bug Condition** - Biome·지운 기능·안 쓰는 코드 흔적 제거
  - **CRITICAL**: 이 검사는 고치기 전 코드에서 실패해야 한다. 실패가 버그가 있다는 증거다
  - **실패해도 검사나 코드를 고치지 않는다**
  - **NOTE**: 이 검사는 기대 동작을 적은 것이다. 작업 3–6을 마친 뒤 통과하면 고친 것이 확인된다
  - **GOAL**: C에 드는 항목을 실제로 보여 주는 반례를 모은다
  - 먼저 사람이 로컬 `main`을 `532fce2` 이상으로 당긴다(`git switch main && git pull --ff-only`). Kiro는 `git log -1 --format=%h main`과 `git merge-base --is-ancestor 532fce2 main`으로 확인만 하고, 오래됐으면 멈추고 사람에게 알린다
  - **Scoped PBT Approach**: 버그가 결정적이므로 `design.md` `isBugCondition`이 참인 구체 항목 목록(bugfix.md 1.1–1.12)으로 범위를 좁힌다. 각 항목에 대해 "고친 뒤 없거나 사실대로 적혀 있다"를 단언한다
  - 새 테스트 도구나 저장소 파일을 더하지 않는다. `design.md` `### Exploratory Bug Condition Checking`의 명령을 돌리고 결과를 기록한다
  - 확인할 단언(각각 지금 실패해야 함):
    - 훅: `echo '{"file_path":"src/app.tsx"}' | node .kiro/hooks/scripts/biome-saved-file.mjs; echo $?`가 출력 없이 0으로 끝난다. 기대는 두 훅 파일이 없음 (1.1)
    - Biome 흔적: `rg -n -i biome --glob '!release/**' --glob '!node_modules/**' --glob '!dist*/**' .`가 `shell-parts.tsx`, README.ko.md, README.md, tech.md, team-rules.md, decisions.md, `.kiro/hooks/`를 찾는다. 기대는 이 spec 폴더, 끝난 spec 기록, decisions.md의 바뀐 결정 행만 남음 (1.2–1.7)
    - S2 담당: 임시 파일 `src/tmp-any.ts`에 `export const x: any = 1;`을 두고 `pnpm exec tsc --noEmit`이 통과함을 본 뒤 파일을 지운다. S2가 tsc 담당이 아니라는 근거 (1.6)
    - S5 담당: 임시로 타입만 쓰는 값 import(`import { Snapshot } from './interp/types.ts';`)를 두면 TS1484가 남을 본 뒤 되돌린다. S5를 tsc 담당으로 두는 근거
    - cue: `rg -n 'setCue|ManorCue|manorStepCue|manorPatchCue' src`가 `app.tsx`의 쓰기와 `manor-cue.ts`, 그 테스트만 찾는다 (1.8)
    - 해석기 진단: `rg -n 'computeDiagnostics|interpreterAccepts|UNSUPPORTED_FEATURES' src server scripts index.html vite.config.ts vite.demo.config.ts`가 선언과 `diagnostics.test.ts`만 찾는다 (1.9)
    - export·CSS: `design.md` `### 제거가 정말 안 쓰이는지 확인하는 방법` 표의 검색이 선언 밖 결과 없이 끝난다 (1.10, 1.11)
    - 주석: `code-patch.ts` 1행 "2.5D", `game-api.ts` 2행 "Phaser", `interpreter.test.ts` 105행 `phaser`가 있다 (1.12)
  - 결함이 아닌 확인(#53 결과, 지금 통과해야 함): 모델 `halloween/plaque_candles.glb`, `dungeon/stairs_long.glb`, `kenney/gravestone-round.glb`가 `public/assets/manor-3d/`에 없고, `rg -n -i 'asset gallery|public/assets/haunted-manor' media/haunted-manor/README.md`가 비어 있다. 다르면 `main`이 오래된 것이므로 사람이 당긴 뒤 다시 돈다. 이 두 가지는 반례로 적지 않는다 (3.14)
  - **EXPECTED OUTCOME**: 1.1–1.12 단언이 모두 실패한다(흔적이 있다). 버그가 있다는 확인이다. #53 확인은 통과한다
  - 반례와 원인(멈춘 Biome 도입, 삭제 때 만드는 쪽을 남김, `noUnusedLocals`가 export·CSS를 못 잡음, tsc strict가 명시적 `any`를 허용)을 적어 두고 PR 1 설명 `## 왜`에 붙인다
  - 검사를 실행하고 실패를 기록하면 끝난 것으로 본다. 상태는 PR 1에서 바꾼다(K2)
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 3.14_

- [x] 2. 보존 속성 테스트 작성 (고치기 전 `main`, 커밋하지 않음)
  - **Property 2: Preservation** - 남은 동작과 남기기로 한 항목 유지
  - **IMPORTANT**: 관찰 먼저. 고치기 전 코드에서 C에 들지 않는 입력의 동작을 보고, 그 동작을 속성으로 적는다
  - 관찰: `maskLine`을 `//` 주석, 문자열, 문자 리터럴, 이스케이프(`"a\"b"`), 닫히지 않은 따옴표가 든 줄로 불러 출력을 본다
  - 관찰: `watchedValue`를 감시 없음(`null`), 함수 없음, 변수 없음, 같은 함수의 재귀 프레임으로 불러 출력을 본다
  - `src/state/diagnostics.test.ts`에 `maskLine` 속성 테스트(fast-check)를 더한다
    - 생성기: `fc.string()`과, ASCII 글자에 `"`, `'`, `\`, `/`를 많이 섞은 생성기
    - 속성: 출력 길이가 입력과 같다
    - 속성: 따옴표 밖이고 `//` 앞인 글자는 그대로다
    - 예제 단언: 위에서 관찰한 주석, 문자열, 문자 리터럴, 이스케이프, 닫히지 않은 따옴표 출력(Q4)
    - 고치기 전 구현의 사본을 테스트에 두지 않는다. 관찰한 속성만 단언한다
  - `src/state/manor-cue.test.ts`에 `watchedValue` 속성 테스트(fast-check)를 더한다
    - 생성기: 임의의 프레임 배열(`fn`, `vars`)과 `ManorWatch | null`
    - 속성: 감시 대상과 같은 함수인 가장 안쪽 프레임(`findLast` 규칙)의 변수 값을 돌려주고, 없으면 `undefined`다
    - 예제 단언: 감시 없음, 함수 없음, 변수 없음, 재귀 프레임 중 가장 안쪽 선택
  - `pnpm test`로 돌린다
  - **EXPECTED OUTCOME**: 새 테스트가 고치기 전 코드에서 통과한다. 지켜야 할 기준 동작이 확인된다
  - `main`에 커밋하지 않는다(G1). 파일별로 보관한다
    - `git stash push -m "pbt watchedValue" -- src/state/manor-cue.test.ts` (작업 4.2에서 꺼냄)
    - `git stash push -m "pbt maskLine" -- src/state/diagnostics.test.ts` (작업 5.2에서 꺼냄)
  - 테스트를 쓰고, 돌리고, 고치기 전 코드에서 통과하면 끝난 것으로 본다. 상태는 PR 2(`watchedValue`)와 PR 3(`maskLine`)에서 바꾼다(K2)
  - _Requirements: 3.1, 3.4, 3.5_

- [x] 3. PR 1: Biome 제거와 규칙 담당 표, README 명령·e2e·실행 문서 (`chore/remove-biome`)
  - 3.1–3.8은 끝남(커밋 `3f6d4b1`). 3.9–3.15는 사람이 PR 1에 더하기로 정한 A–C다

  - [x] 3.1 브랜치 만들기
    - 사람이 `git switch main && git pull --ff-only`로 `main`을 `532fce2` 이상으로 당긴다(Kiro는 `main`에서 pull·merge하지 않는다)
    - `git merge-base --is-ancestor 532fce2 main`이 0으로 끝나는지 본 뒤 `git switch -c chore/remove-biome main`
    - 작업 트리에 작업 2의 테스트 변경이 없는지 본다(`git stash list`에 두 항목이 있고 `git status`에 두 테스트 파일이 없다)
    - _Requirements: 3.1_

  - [x] 3.2 Biome 훅과 소스 주석 지우기
    - `.kiro/hooks/biome-on-save.json`, `.kiro/hooks/scripts/biome-saved-file.mjs`를 지운다
    - `src/shell/shell-parts.tsx` `ResizeHandle`(408행 근처)의 `// biome-ignore lint/a11y/useSemanticElements: ...`를 도구와 상관없는 영어 주석으로 바꾼다(S9). 예: `// A focusable div with role="separator" is the ARIA pattern for a resize handle; <hr> cannot take focus.`
    - 마크업(`role="separator"`, `aria-orientation`, `aria-label`, `tabIndex`)과 127행 `v2.5D` 배지는 그대로 둔다
    - _Bug_Condition: isBugCondition(item) where describesBiomeAsInUse(item), 1.1, 1.2_
    - _Expected_Behavior: Property 1, 2.1, 2.2_
    - _Preservation: 3.3 남은 훅, 3.6 ResizeHandle ARIA, 3.13 v2.5D 배지_
    - _Requirements: 2.1, 2.2, 3.3, 3.6, 3.13_

  - [x] 3.3 README.ko.md, README.md 고치기
    - 줄 번호(`532fce2` 기준): README.ko.md 111(`## 기술`), 130(`### 버전`), 316(`## 문서`), 398–419(`### 도구 검사`, 400 첫 문장, 402–414 Biome 표, 411 S10 행, 416–418 도구로 안 되는 규칙 표, 420은 `### 공통 계약 규칙`), README.md 161, 177
    - #53이 더한 행(`src/demo/`, `media/`, `.github/workflows/`, `test-support/`)은 건드리지 않는다
    - README.ko.md `## 기술` 표: "포맷·린트 | Biome 2.6.8" 행을 "검사 | tsc(`pnpm typecheck`) + PRoof 모델 검사기 | 별도 포맷·린트 도구 없음(2026-12-05)"으로 바꾼다
    - README.ko.md `### 버전` 표의 Biome 행을 지운다
    - README.ko.md `## 문서`의 "저장 시 Biome 검사, "를 지운다
    - README.ko.md `### 도구 검사`: 첫 문장과 두 표를 `design.md`의 담당 표 하나(tsc: S11, S5 / PRoof 모델: S1, S2, S3, S4, S6, S7, S8, S9, S10, A1–A4, Q1–Q4, C1–C3, G1–G8, K1–K4)로 바꾸고, S2와 S10 설명 두 줄을 더한다
    - 경계 규칙·스타일 규칙 표의 "자동 수정" 열은 바꾸지 않는다
    - README.md `## Tech stack` 표의 `Format/lint | Biome 2.6.8` 행을 `Checks | tsc (\`pnpm typecheck\`) + PRoof model checker | no separate format/lint tool (2026-12-05)`로 바꾸고, `### Versions` 표의 Biome 행을 지운다
    - 삭제 이력 문장(예: "2.5D 호출 맵과 에셋 갤러리는 2026-12-02에 지웠다")은 그대로 둔다(3.11)
    - _Bug_Condition: isBugCondition(item) where describesBiomeAsInUse(item), 1.3, 1.4_
    - _Expected_Behavior: Property 1. S1–S11, A1–A4가 담당을 정확히 하나씩 가진다, 2.3, 2.4_
    - _Preservation: 3.11 삭제 이력 문장_
    - _Requirements: 2.3, 2.4, 3.11_

  - [x] 3.4 steering 고치기
    - `.kiro/steering/tech.md`: 버전 표와 도구 검사 현황 표의 Biome 행을 지우고, tsc 행에 "S11, S5(`verbatimModuleSyntax`)"를 적는다
    - `.kiro/steering/team-rules.md` `## 규칙 검사 담당`: 표를 `design.md`의 두 행(tsc: S11, S5 / PRoof 모델: 나머지)으로 바꾸고 "`biome.json`은 아직 없어서 ...", "준비되기 전까지는 ..." 두 문장을 지운다. "`examples/`는 포맷 검사에서 제외한다"는 남긴다
    - 줄 번호(`532fce2` 기준): tech.md 23, 34행, team-rules.md 14, 18–19행, decisions.md 58, 72, 74행. decisions.md 75행 "에셋 다시 만들기"는 #53이 고친 행이므로 건드리지 않는다(3.14)
    - `.kiro/steering/decisions.md`: 맨 위에 "2026-12-05: Biome을 쓰지 않기로 정함."을 더하고, `## 바뀐 결정` 표에 `design.md`의 행(날짜, 이유, 버린 대안 Biome 2.6.8과 ESLint + Prettier)을 더한다. `## 유지되는 결정`의 "포맷·린트는 Biome ..." 행을 지운다. `## 미결 사항`의 Kiro 훅 행에서 `biome-on-save` 부분을 지우고 "`biome.json` 작성 | 준비 중" 행을 지운다
    - _Bug_Condition: isBugCondition(item) where describesBiomeAsInUse(item), 1.5, 1.6, 1.7_
    - _Expected_Behavior: Property 1, 2.5, 2.6, 2.7_
    - _Preservation: 3.12 새 도구를 더하지 않음_
    - _Requirements: 2.5, 2.6, 2.7, 3.12_

  - [x] 3.5 PR 1 범위의 버그 조건 검사 다시 돌리기
    - **Property 1: Expected Behavior** - Biome 흔적 제거 (PR 1 부분)
    - **IMPORTANT**: 작업 1의 같은 명령을 다시 돌린다. 새 검사를 만들지 않는다
    - Biome 검색이 이 spec 폴더, 끝난 spec 기록, decisions.md의 바뀐 결정 행만 찾는다
    - README.ko.md `### 도구 검사`와 team-rules.md 표에서 S1–S11, A1–A4가 각각 한 번씩 나온다(눈으로 확인)
    - **EXPECTED OUTCOME**: 1.1–1.7 단언이 통과한다. 1.8–1.12는 아직 실패한다(PR 2–4 범위)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [x] 3.6 보존 확인과 PR 1 검증
    - **Property 2: Preservation** - 남은 훅과 빌드·테스트 결과
    - `.kiro/hooks/`에 `guard-main`, `post-task-verify`, `examples-regression`, `kiro-usage-log`, `ui-english-check` 다섯 훅이 있고 `scripts/`의 `guard-main.mjs`, `post-task-verify.mjs`가 그대로다
    - `rg -n 'v2\.5D' src/shell/shell-parts.tsx`가 배지를 찾는다
    - `git diff --stat main -- package.json pnpm-lock.yaml`이 비어 있다
    - `git diff --stat main -- public media THIRD_PARTY_LICENSES.md`가 비어 있다(3.14)
    - `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`, `pnpm test:e2e`를 이 순서로 돌린다. e2e가 건너뛰면 그 사실을 적는다("e2e skipped: ego-browser not installed")
    - **EXPECTED OUTCOME**: 모두 통과한다(e2e는 고치기 전과 같은 결과)
    - _Requirements: 3.1, 3.2, 3.3, 3.12, 3.13, 3.14_

  - [x] 3.7 tasks.md 상태 갱신과 커밋 (K2)
    - 이 파일에서 작업 1, 3, 3.1–3.8을 끝남으로 바꾼다
    - 이 spec 폴더(`bugfix.md`, `design.md`, `tasks.md`, `.config.kiro`)를 같이 커밋한다(K4)
    - 파일 이름을 지정해 스테이징한다. 커밋 예: `chore(docs): remove unused Biome tooling`
    - _Requirements: 2.1, 2.7_

  - [x] 3.8 PR 1 설명 쓰기 (G5)
    - `.github/pull_request_template.md`를 채운다. 제목: `chore(docs): remove unused Biome tooling`
    - `## 무엇을`: Biome 훅·주석·문서 행 삭제, 규칙 담당 표를 tsc와 PRoof 모델로 다시 씀
    - `## 왜`: 이 spec의 작업 1, 3. 작업 1의 반례(훅이 아무것도 검사하지 않음, tsc가 명시적 `any`를 통과시킴)를 붙인다
    - `## 어떻게 확인했나`: 3.6의 명령 결과. 화면 변경 없음
    - `## 계약 변경`: 없음
    - `## 남은 확인`: e2e 건너뜀 여부, Kiro에서 남은 훅이 보이는지 사람이 확인할 것
    - 줄 수가 약 400줄 안인지 `git diff --shortstat main`으로 본다(G4)
    - Kiro는 PR을 올리거나 merge하지 않는다. 사람이 diff와 설명을 읽고 올린다(K3, G6)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [x] 3.9 브랜치를 `origin/main`(`0d85e15`) 위로 옮기고 충돌 풀기
    - `design.md` `#### PR 1을 0d85e15 위로 옮기기`를 따른다
    - `git fetch origin` 뒤 `git log -1 --format=%h origin/main`이 `0d85e15` 이상인지 본다. 더 새 커밋이 있으면 그 위로 옮기고, 아래 충돌 지점 표를 다시 본다
    - `git ls-remote origin chore/remove-biome`가 비어 있으면(push한 적 없음) `git rebase origin/main`. 결과가 있으면 rebase하지 않고 `git merge origin/main`. 어느 쪽이든 force push는 하지 않는다(G7)
    - rebase 전에 `git stash`하지 않는다. `tasks.meta.json`의 로컬 변경 때문에 rebase가 멈추면 사람에게 묻는다. stash의 "pbt maskLine", "pbt watchedValue"는 그대로 둔다(3.18)
    - 로컬 `main`은 건드리지 않는다. 사람이 `git switch main && git pull --ff-only`로 당긴다(Kiro는 `main`에서 pull·merge하지 않는다)
    - 시험 merge(`git merge-tree --write-tree origin/main chore/remove-biome`)는 2026-12-05에 충돌이 없었다. 충돌이 나면 두 쪽 문장을 모두 살리고, 판단이 필요하면 사람에게 묻는다
    - 옮긴 뒤 뜻을 확인할 곳: README.ko.md `### 도구 검사`(PR 1)와 `## 시작하기`·`## 소스에서 빌드하기`·실행 조건·Shell 안내(#52), README.md `## Tech stack`(PR 1)과 Requirements·Getting started(#52), tech.md 도구 검사 표(PR 1)와 브리지 문장·`## 빌드`의 `pnpm start`(#52), decisions.md 바뀐 결정 표의 Biome 행(PR 1)과 `pnpm start` 행(#52), 미결 사항의 "브리지 배포" 행(#52)과 지운 `biome.json` 행(PR 1), `shell-parts.tsx`의 `biome-ignore` 대체 주석(PR 1)과 `args-field` title(#52)
    - `git log --oneline origin/main..HEAD`가 커밋 하나를 보이고, `pnpm typecheck`가 통과한다
    - A–C의 반례를 고치기 전에 모은다: `design.md` `### Exploratory Bug Condition Checking` 7–11. 결과를 PR 설명 `## 왜`에 붙인다
    - _Bug_Condition: isBugCondition(item) for 1.13–1.20 (탐색만)_
    - _Preservation: 3.18 `3f6d4b1`의 정리와 #52 문장이 둘 다 남는다, stash 그대로_
    - _Requirements: 1.13, 1.14, 1.15, 1.16, 1.17, 1.18, 1.19, 1.20, 3.18_

  - [x] 3.10 붙여 넣으면 깨지는 명령 블록 고치기 (A)
    - `design.md` `#### PR 1 추가 A`의 규칙과 표를 따른다. 줄 번호는 `0d85e15` 기준이므로 옮긴 뒤 다시 찾는다
    - 먼저 `design.md`의 `scan` 명령으로 대상 블록을 모두 찾는다. 결과는 README.ko.md 데모 블록, `## 시작하기`, `## 소스에서 빌드하기`, README.md 데모 블록, `## Getting started`, tech.md `## 빌드`여야 한다. 다르면 표를 고치고 같이 다룬다
    - 복사용 셸 블록에서 `#` 주석을 모두 뺀다. 설명은 블록 바로 뒤 문장이나 표(3.12)로 옮긴다. 명령은 바꾸지 않는다(3.17)
    - 데모 블록은 개발용(`pnpm install`, `pnpm dev:demo`)과 정적 빌드 확인용(`pnpm build:demo`, `pnpm preview:demo`) 두 블록으로 나눈다. 두 README가 같은 모양이다
    - README.md `## Getting started` 블록은 README.ko.md `## 시작하기`와 같은 여섯 줄(`git clone ...`, `cd BooBug`, `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm start`)로 줄이고, `pnpm dev`, `pnpm test`, `pnpm exec tsc --noEmit`은 3.12의 `## Build from source`로 옮긴다
    - tech.md `## 빌드` 블록은 `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm start`로 줄이고 나머지는 표로 옮긴다(3.12). 중복된 `pnpm exec tsc --noEmit` 줄은 `pnpm typecheck` 행에 합친다
    - 서버 명령은 블록마다 마지막 줄에 하나만 둔다
    - CONTRIBUTING.md에는 셸 블록이 없다. `.kiro/specs/workspace-tools/design.md`의 폴더 트리와 `examples/`는 건드리지 않는다(3.19)
    - 고친 뒤 `scan`이 README.ko.md, README.md, `.kiro/steering/*.md`, CONTRIBUTING.md에서 아무것도 내지 않는다
    - _Bug_Condition: isPasteUnsafeShellBlock(block), 1.13, 1.14_
    - _Expected_Behavior: Property 1, 2.13, 2.14_
    - _Preservation: 3.17 명령과 주소 그대로, 3.19 끝난 spec·examples 그대로_
    - _Requirements: 2.13, 2.14, 3.17, 3.19_

  - [x] 3.11 e2e 다시 쓰기 (B)
    - 시작 전에 ego-browser 스킬을 불러 `ego-browser skill` 안내와 `references/clearing-state.md`를 읽는다. 프로필 전체를 지우는 명령은 쓰지 않는다
    - 먼저 두 가지를 작은 스크립트로 확인하고 결과를 적는다: (1) `ego-browser nodejs`에서 던진 오류가 0이 아닌 종료 코드가 되는지, (2) `help("profiles")`로 e2e 전용 프로필을 사람 확인 없이 만들거나 다시 쓸 수 있는지. (2)가 되면 전용 프로필을 쓰고, 안 되거나 사람 확인이 필요하면 출처 저장소 지우기를 쓴다. 고른 방법을 PR 설명에 적는다
    - `design.md` `#### PR 1 추가 B`대로 `scripts/e2e.sh`를 다시 쓰고 `scripts/e2e-browser.mjs`를 새로 만든다
      - 도구 확인: ego-browser가 없으면 "SKIPPED"를 출력하고 0, `REQUIRE_E2E=1`이면 1(3.16)
      - 포트 확인: 5173(`BOOBUG_E2E_PORT`), 4173(`BOOBUG_E2E_DEMO_PORT`)에 리스너가 있으면 `lsof` 줄을 보이고 1. 모르는 서버를 다시 쓰지 않는다
      - app: `pnpm build` → `pnpm start --port 5173 --strictPort`(프로세스 그룹으로 띄움) → 응답과 리스너 PGID 확인 → `X-BooBug: 1` 헤더로 `/bridge/health` → 브라우저 검사 A1–A9 → 서버 그룹 종료
      - demo: `pnpm build:demo` → `pnpm preview:demo --port 4173 --strictPort` → D1–D3 → 서버 그룹 종료
      - 설정은 `node -e`가 만든 `const E2E = {...};` 한 줄을 `e2e-browser.mjs` 앞에 붙여 표준 입력으로 넘긴다. 셸 값을 스크립트 문자열에 그대로 끼우지 않는다
      - 출처 저장소를 지운 뒤 앱을 연다(`about:blank` → `Storage.clearDataForOrigin` → 주소). 지우기 직전에 무엇을 지우는지 출력한다
      - `trap`으로 EXIT, INT, TERM에서 띄운 그룹을 모두 끝내고 두 포트가 비었는지 본다. 원래 종료 코드를 지킨다
      - 마지막에 app, app native debug(passed 또는 skipped와 이유), demo 세 줄 요약을 출력한다. 통과 표시 줄 `[e2e] PASS <target>`이 없으면 실패로 본다
    - 선택자는 `design.md`의 검사 목록 표를 쓰고, 쓰기 전에 지금 `src/`에서 한 번 더 찾아 본다. 고정 대기(`setTimeout`) 대신 조건 기다림과 제한 시간을 쓴다
    - Vite 8이 `--port`, `--strictPort`를 받았는지 서버 로그의 주소 줄로 본다. 4173이 데모 preview의 실제 기본값인지, `pnpm start`·`pnpm preview:demo`가 `--strictPort` 없이 포트가 차면 다음 포트로 가는지도 한 번 확인해 3.12 문서에 쓴다
    - 실행 시간을 재고, `.agents/hooks/pre-push-e2e.mjs`의 `spawnSync` `timeout: 110_000`과 `.agents/hooks.json`의 `timeout: 120`보다 길면 두 값을 잰 시간의 두 배 이상으로 늘린다. 짧으면 바꾸지 않는다
    - `.githooks/pre-push`, `src/`, `server/`, `vite*.config.ts`, `package.json`은 바꾸지 않는다(3.15, 3.16)
    - 새 의존성을 더하지 않는다. `lsof`, `curl`, `ps`는 macOS 기본 도구다(3.12)
    - `pnpm test:e2e`를 돌려 통과하는지 본다. 실패하면 앱 버그인지 검사 버그인지 가려서, 앱 버그면 고치지 말고 사람에게 알린다
    - _Bug_Condition: isE2eDefect(run), 1.15, 1.16, 1.17, 1.18_
    - _Expected_Behavior: Property 1, 2.15, 2.16, 2.17, 2.18_
    - _Preservation: 3.15 앱 코드 그대로, 3.16 pre-push·SKIP_E2E·REQUIRE_E2E 뜻 그대로_
    - _Requirements: 2.15, 2.16, 2.17, 2.18, 3.15, 3.16_

  - [x] 3.12 README와 steering에 포트·실행·e2e 적기 (C)
    - `design.md` `#### PR 1 추가 C`의 표와 문장을 따른다. 한국어와 영어는 같은 행, 같은 순서, 같은 사실로 쓴다
    - README.ko.md `## 소스에서 빌드하기`의 확인 표를 `pnpm start`, `pnpm dev`, `pnpm build`, `pnpm dev:demo`, `pnpm build:demo`, `pnpm preview:demo`, `pnpm test`, `pnpm typecheck`(`pnpm exec tsc --noEmit`), `pnpm test:e2e` 행으로 넓히고, 표 아래에 포트 문장과 `pnpm test:e2e` 문단을 둔다
    - README.md에 `## Build from source` 절을 `## License` 앞에 새로 두고, README.ko.md와 같은 블록(`corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm dev`), 같은 표, 같은 문단을 영어로 적는다. clang·lldb-dap 설치 문장도 README.ko.md `## 소스에서 빌드하기`와 맞춘다
    - `pnpm test:e2e` 문단에 적을 것: 무엇을 빌드하는지(`pnpm build`, `pnpm build:demo`), 띄우는 서버와 포트(`pnpm start` 5173, `pnpm preview:demo` 4173), 두 포트가 비어 있어야 함, ego-browser가 필요하고 없으면 건너뛰고 `REQUIRE_E2E=1`이면 실패, ego-browser 브라우저 저장소를 그 두 출처에 한해 지움(3.11에서 전용 프로필을 쓰게 되면 그 사실), clang·lldb-dap이 없으면 실제 C 디버그 검사를 건너뛰었다고 알림, `pnpm hooks:install` 뒤 `git push`가 `pnpm typecheck`와 함께 돌리고 `SKIP_E2E=1`로 건너뜀
    - 포트 문장은 3.11에서 확인한 실제 동작대로 쓴다
    - `.kiro/steering/tech.md` `## 빌드`: 3.10에서 줄인 블록 아래에 같은 명령 표를 짧게 둔다. 24행 "개발 서버에서만"을 고친다
    - 1.20의 문장을 고친다: README.ko.md 7, 75, 107, 284, 336행, README.md 7, 125, 157, 250행, tech.md 24행, `.kiro/steering/structure.md` 20행, README.ko.md 230행 Shell 안내의 "개발 서버 폴더"(줄 번호는 `0d85e15` 기준)
    - README 실행 조건(11–12행)은 #52가 고친 그대로 둔다
    - 확인: `design.md` `### Integration Tests`의 "문서 대조(C)" 검색이 비어 있고, 두 README의 표 행 수가 같다
    - _Bug_Condition: describesRunSetupWrongly(item), 1.19, 1.20_
    - _Expected_Behavior: Property 1, 2.19, 2.20_
    - _Preservation: 3.17 명령과 주소 그대로, 3.18 #52 문장 유지_
    - _Requirements: 2.19, 2.20, 3.17, 3.18_

  - [x] 3.13 PR 1 전체 검증
    - **Property 1: Expected Behavior** - Biome 흔적 제거, 붙여 넣기 안전한 명령, 새 e2e, 실행 문서
    - **Property 2: Preservation** - 남은 훅, 앱 코드, pre-push, 명령 이름, #52 문장
    - **IMPORTANT**: 3.5, 3.6의 검사를 다시 돌리고, `design.md` `### Integration Tests`의 PR 1 추가 검사를 돌린다. 새 검사 도구를 만들지 않는다
    - `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`, `pnpm test:e2e`를 이 순서로 돌린다
    - `pnpm test:e2e`의 요약 세 줄을 그대로 적는다. native가 skipped면 이유를 적는다
    - e2e 자체 검사: 끝난 뒤 두 포트가 빔, 5173을 다른 서버로 채웠을 때 1로 끝나고 다시 쓰지 않음, Ctrl+C 뒤 두 포트가 빔, ego-browser 없을 때 SKIPPED·0과 `REQUIRE_E2E=1`이면 1, 남은 브라우저 상태(열린 탭 없음)에서도 A1 통과(사람에게 먼저 알림)
    - 붙여 넣기 검사: `scan`이 비어 있고, 두 README와 tech.md의 블록 줄마다 `printf 'print -rl -- %s\nexit 0\n' '<줄>' | zsh -f -i -s`의 낱말이 적힌 그대로다. 서버를 띄우지 않는 줄(`corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm build:demo`)은 저장소 루트에서 `printf '%s\nexit 0\n' '<줄>' | zsh -f -i -s`로 실제로 돌려 0으로 끝난다. 서버 줄은 낱말 확인과 e2e로 갈음한다. `zsh -f -i -c`로는 이 문제가 재현되지 않으므로 쓰지 않는다
    - 고치기 전 줄(`pnpm build                        # build the app into dist/`)을 같은 방법으로 넣어 `CACError: Unused args`가 나는 것을 한 번 보여 검사가 문제를 잡는다는 것을 확인한다
    - 3.6의 보존 확인을 다시 본다: 남은 훅 다섯 개, `v2.5D` 배지, `git diff --stat origin/main -- package.json pnpm-lock.yaml public media THIRD_PARTY_LICENSES.md`가 빔
    - 앱 코드 그대로: `git diff --stat origin/main -- src server index.html vite.config.ts vite.demo.config.ts`가 `src/shell/shell-parts.tsx` 한 곳(주석)만 보인다. `.githooks/pre-push`의 diff가 비어 있다
    - G4 줄 수를 잰다: `git diff --shortstat origin/main`, `git diff --shortstat origin/main -- . ':!.kiro/specs'`, `git diff --numstat origin/main -- scripts .agents`. 결과를 이 작업 아래와 PR 설명에 적는다
    - **EXPECTED OUTCOME**: 모두 통과한다. 1.1–1.7, 1.13–1.20 단언이 통과하고, 1.8–1.12는 PR 2–4 범위라 아직 실패한다
    - 잰 줄 수(`origin/main` `0d85e15` 대비, 새 파일 `scripts/e2e-browser.mjs` 포함): 전체 16 files, +2,357 −286. spec 밖 11 files, +633 −286. 그중 `scripts/` +517 −139(`e2e.sh` +190 −139, `e2e-browser.mjs` +327). `.agents/` 변경 없음. spec 문서 +1,724, 그중 생성 파일 `tasks.meta.json` +462
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20, 3.1, 3.3, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19_

  - [x] 3.14 tasks.md 상태 갱신과 커밋 (K2)
    - 이 파일에서 3.9–3.15와 작업 3을 끝남으로 바꾸고, 3.13에서 잰 줄 수를 적는다
    - 파일 이름을 지정해 스테이징하고, 관심사별로 커밋한다(G3, 요약 50자 이하)
      - `docs(readme): make commands paste-safe` (3.10)
      - `test(e2e): rewrite browser e2e suite` (3.11)
      - `docs(readme): document ports, start and e2e` (3.12)
      - spec 문서(`bugfix.md`, `design.md`, `tasks.md`)의 이번 변경은 마지막 커밋에 같이 넣거나 `docs(spec): add PR 1 scope for README and e2e`로 따로 커밋한다
    - `tasks.meta.json`은 Kiro가 관리하는 파일이다. 사람이 커밋하라고 하지 않으면 스테이징하지 않는다
    - push하지 않는다. 첫 push는 사람이 한다(`git push -u origin chore/remove-biome`). pre-push가 새 e2e를 돈다. force push는 하지 않는다(G7)
    - _Requirements: 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20_

  - [x] 3.15 PR 1 설명 고치기 (G5)
    - `/tmp/boobug-pr1-description.md`를 고친다. `.github/pull_request_template.md`의 절 순서를 지킨다
    - 제목: 범위가 넓어졌으므로 `chore(repo): remove Biome, fix README and e2e`(45자)를 제안하고 사람이 정한다. squash merge 메시지는 이 제목을 쓴다(G3, G6)
    - `## 무엇을`: 지금 Biome 항목 아래에 A(README 셸 블록의 `#` 주석 제거, 데모 블록 나누기), B(e2e를 빌드한 앱과 데모 대상으로 다시 씀, 깨끗한 출처 저장소, strict 포트, 프로세스 그룹 정리, 건너뜀 보고), C(포트·`pnpm start`/`pnpm dev`·데모 주소·`pnpm test:e2e` 문서, "개발 서버에서만" 문장 고침)를 더한다. 브랜치를 `0d85e15` 위로 옮긴 사실과 방법(rebase 또는 merge)을 적는다
    - `## 왜`: 이 spec의 작업 3.9–3.12. 사람 보고(붙여 넣으면 `CACError: Unused args`), e2e가 `main`에서도 "Expected CodeMirror editor to render"로 실패한 원인(남은 IndexedDB, 모르는 서버 재사용, 남은 Vite, 조용히 건너뛴 블록), 3.9에서 모은 반례
    - `## 어떻게 확인했나`: 3.13의 명령 결과, e2e 요약 세 줄, e2e 자체 검사, 붙여 넣기 검사. 화면 변경 없음(캡처 없음)
    - `## 계약 변경`: 없음
    - `## 남은 확인`: 지금 적힌 "`pnpm test:e2e` 기존 실패" 항목을 지우고, 대신 e2e가 시작할 때 ego-browser의 두 출처 저장소를 지운다는 것(또는 전용 프로필), native가 skipped였다면 clang·lldb-dap이 있는 곳에서 사람이 돌릴 것, `.agents/` 제한 시간을 바꿨는지
    - G4: 3.13에서 잰 줄 수(spec 포함 전체, spec 밖, 그중 `scripts/`)와 400줄을 넘긴 이유(사람이 제출 전 마지막 변경으로 PR 1에 넣기로 정함)를 적는다. 기존 문장 "spec 문서가 아닌 변경은 135줄"은 새 값으로 바꾼다
    - Kiro는 PR을 올리거나 merge하지 않는다. 사람이 diff와 설명을 읽고 올린다(K3, G6)
    - _Requirements: 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20_

- [ ] 4. PR 2: `[계약]` cue 상태 제거 (`refactor/drop-manor-cue`)

  - [~] 4.1 브랜치 만들기
    - PR 1이 `main`에 들어간 뒤 사람이 `git switch main && git pull --ff-only`로 `main`을 당긴다(Kiro는 `main`에서 pull·merge하지 않는다)
    - `git switch -c refactor/drop-manor-cue main`
    - _Requirements: 3.1_

  - [~] 4.2 `watchedValue` 보존 테스트를 꺼내 먼저 커밋하기
    - `git stash list`에서 "pbt watchedValue"를 찾아 `git stash pop stash@{N}`로 꺼낸다
    - `pnpm test`로 고치기 전 코드에서 통과함을 다시 본다
    - 커밋 예: `test(state): add watchedValue properties`
    - _Requirements: 3.4_

  - [~] 4.3 cue 상태와 export 지우기
    - `src/app.tsx`: import에서 `type ManorCue`, `manorPatchCue`, `manorStepCue`를 뺀다(`type ManorWatch`, `watchedValue`는 남김). 649–650행 주석과 `const [, setCue] = useState<ManorCue | null>(null);`을 지운다
    - `src/app.tsx`: `setCue(...)` 문을 모두 지운다(`setCue(null);` 줄, `stepWithCue` 끝, 브레이크포인트·sourceError 분기). `onResume`은 `actions.resumeWithEdits();`만 남긴다. `actions.reset()`, `captureBeat(...)`, `stoppedAtBreakpoint` 판단이 cue 밖에서 쓰이면 그 호출은 순서와 인자 그대로 둔다
    - `firstChangedLine`을 더 쓰지 않으면 import에서 뺀다(`pnpm typecheck`의 `noUnusedLocals`가 알려 준다)
    - `stepWithCue` 이름은 그대로 둔다(동작 변화 없음, PR을 작게)
    - `src/state/manor-cue.ts`: `ManorCue`, `manorStepCue`, `manorPatchCue`와 쓰지 않게 된 import(`peekNextLine`, `peekNextStmt`, `Program`)를 지운다. `ManorWatch`, `watchedValue`, `ManorMapHandle`은 남긴다. 파일 이름은 그대로다
    - `src/state/manor-cue.test.ts`: `manorStepCue`, `manorPatchCue` 테스트를 지운다. 감시 변수 테스트에서 `manorStepCue` 단언만 빼고 `watchedValue` 단언은 남긴다(Q1)
    - 지운 뒤 `rg -n 'setCue|ManorCue|manorStepCue|manorPatchCue' src server scripts index.html vite.config.ts vite.demo.config.ts`가 비어 있다
    - _Bug_Condition: isBugCondition(item) where item is a declaration with no reference outside itself and its own tests, 1.8_
    - _Expected_Behavior: Property 1, 2.8_
    - _Preservation: 3.4 디버그 상태·연출과 `watchedValue` 값이 같다_
    - _Requirements: 2.8, 3.4_

  - [~] 4.4 PR 2 범위의 버그 조건 검사 다시 돌리기
    - **Property 1: Expected Behavior** - cue 상태 제거 (PR 2 부분)
    - **IMPORTANT**: 작업 1의 cue 검색을 다시 돌린다. 새 검사를 만들지 않는다
    - **EXPECTED OUTCOME**: 1.8 단언이 통과한다
    - _Requirements: 2.8_

  - [~] 4.5 보존 확인과 PR 2 검증
    - **Property 2: Preservation** - `watchedValue`와 디버그 action 순서
    - **IMPORTANT**: 작업 2의 `watchedValue` 속성 테스트를 다시 돌린다. 새 테스트를 만들지 않는다
    - `git diff main -- src/app.tsx`를 읽어 지운 줄이 `setCue` 문과 그 값 계산에만 쓰인 지역 변수뿐인지 확인한다(`rewindTo`, `stepWithCue`, `onRun`, `onRunToEnd`, `onReset`, `onResume`, `onBench`)
    - `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`, `pnpm test:e2e`를 이 순서로 돌린다
    - e2e가 건너뛰면 사람이 `pnpm dev`에서 C 예제로 Step, Run to end, 되감기, Resume with edits, 브레이크포인트, 감시 변수를 한 번씩 확인하도록 PR 설명에 적는다
    - **EXPECTED OUTCOME**: 모두 통과한다(rewind·resume 속성 테스트 포함)
    - _Requirements: 3.1, 3.2, 3.4_

  - [~] 4.6 tasks.md 상태 갱신과 커밋 (K2)
    - 이 파일에서 작업 2의 `watchedValue` 부분을 끝남으로 적고, 작업 4, 4.1–4.7을 끝남으로 바꾼다. 작업 2 체크는 PR 3에서 `maskLine`까지 끝나면 표시한다
    - 커밋 예: `refactor(state): drop unused manor cue`
    - _Requirements: 2.8_

  - [~] 4.7 PR 2 설명 쓰기 (G5, C1–C3)
    - 제목: `[계약] refactor(state): drop unused manor cue`
    - `## 무엇을`: 읽는 곳이 없는 cue 상태 삭제. 화면 변화 없음
    - `## 왜`: 이 spec의 작업 2, 4
    - `## 어떻게 확인했나`: 4.5의 명령 결과와 action 순서 diff 확인
    - `## 계약 변경`: `src/state/manor-cue.ts`의 export `ManorCue`, `manorStepCue`, `manorPatchCue` 삭제. 쓰던 곳은 `src/app.tsx`뿐이고 같은 PR에서 고침(C2). `ManorWatch`, `watchedValue`, `ManorMapHandle`은 그대로
    - `## 남은 확인`: e2e 건너뜀 여부, 사람의 `pnpm dev` 확인 결과
    - squash merge 메시지는 접두어 없이 `refactor(state): drop unused manor cue`로 쓴다고 적는다(G3)
    - Kiro는 PR을 올리거나 merge하지 않는다(K3, G6)
    - _Requirements: 2.8_

- [ ] 5. PR 3: `[계약]` 해석기 진단과 안 쓰는 state export 제거 (`refactor/drop-interp-diagnostics`)

  - [~] 5.1 브랜치 만들기
    - PR 1이 `main`에 들어간 뒤 사람이 `git switch main && git pull --ff-only`로 `main`을 당긴다(Kiro는 `main`에서 pull·merge하지 않는다)
    - `git switch -c refactor/drop-interp-diagnostics main`. PR 2와 순서는 상관없다
    - _Requirements: 3.1_

  - [~] 5.2 `maskLine` 보존 테스트를 꺼내 먼저 커밋하기
    - `git stash list`에서 "pbt maskLine"을 찾아 `git stash pop stash@{N}`로 꺼낸다
    - `pnpm test`로 고치기 전 코드에서 통과함을 다시 본다
    - 커밋 예: `test(state): add maskLine properties`
    - _Requirements: 3.5_

  - [~] 5.3 해석기 진단 지우기
    - 지우기 전 `rg -n "import\(" src server`와 `vite.demo.config.ts`의 `alias`에 `supported-features.ts`, `diagnostics.ts`가 없는지 본다
    - `src/state/diagnostics.ts`: `scanUnsupported`, `errorSpan`, `interpreterAccepts`, `computeDiagnostics`와 쓰지 않게 된 import(`parseProgram`, `blankBlockComments`, `skipDirectives`, `UNSUPPORTED_FEATURES`, `Diagnostic`)를 지우고 `maskLine`만 남긴다. 1–2행 주석을 "Masks comments and literals in one C line so text scans skip them."처럼 바꾼다. 파일 이름은 그대로다
    - `src/state/supported-features.ts`를 지운다
    - `src/state/diagnostics.test.ts`: `computeDiagnostics`, `interpreterAccepts`, `UNSUPPORTED_FEATURES` 테스트를 지우고 `maskLine` 단언과 작업 2의 속성 테스트를 남긴다(Q1, Q4)
    - _Bug_Condition: isBugCondition(item) where item is referenced only by its own tests, 1.9_
    - _Expected_Behavior: Property 1, 2.9_
    - _Preservation: 3.5 브리지 진단과 `maskLine` 결과가 같다_
    - _Requirements: 2.9, 3.5_

  - [~] 5.4 안 쓰는 state export 지우기와 `game-api.ts` 주석
    - 지우기 전 심볼마다 `rg -n '\bNAME\b' src server scripts index.html vite.config.ts vite.demo.config.ts`로 선언 밖 결과가 없는지 본다
    - `src/state/types.ts`의 `LineChange`(주석 포함)를 지운다. `Diagnostic`은 남긴다
    - `src/state/keys.ts`의 `export type Key = ...`를 지운다. `KEY`, `KEY_CODE`는 남긴다
    - `src/state/files/file-ops.ts`의 `checkFileName`(주석 포함)을 지운다
    - `src/state/files/local-sources.ts`의 `unsavedDiskFiles`(주석 포함)를 지운다
    - `src/state/game-api.ts` 2행 "Imports no React, Phaser, CodeMirror, or DOM"을 "Imports no React, Three.js, CodeMirror, or DOM"으로 바꾼다. export와 테스트는 그대로다(3.10)
    - `src/interp/`, `src/test-support/`, `memory-persistence.ts`는 건드리지 않는다(3.9)
    - _Bug_Condition: isBugCondition(item) for 1.10의 `src/state/` 항목과 1.12의 `game-api.ts` 주석_
    - _Expected_Behavior: Property 1, 2.10, 2.12_
    - _Preservation: 3.9, 3.10_
    - _Requirements: 2.10, 2.12, 3.9, 3.10_

  - [~] 5.5 PR 3 범위의 버그 조건 검사 다시 돌리기
    - **Property 1: Expected Behavior** - 해석기 진단과 state export 제거 (PR 3 부분)
    - **IMPORTANT**: 작업 1의 같은 검색을 다시 돌린다. 새 검사를 만들지 않는다
    - `computeDiagnostics`, `interpreterAccepts`, `UNSUPPORTED_FEATURES`, `LineChange`, `checkFileName`, `unsavedDiskFiles`, `type Key`가 검색 범위에서 나오지 않고, `game-api.ts`에 "Phaser"가 없다
    - **EXPECTED OUTCOME**: 1.9, 1.10의 `src/state/` 부분, 1.12의 `game-api.ts` 부분이 통과한다
    - _Requirements: 2.9, 2.10, 2.12_

  - [~] 5.6 보존 확인과 PR 3 검증
    - **Property 2: Preservation** - `maskLine`과 `game-api.ts` export
    - **IMPORTANT**: 작업 2의 `maskLine` 속성 테스트를 다시 돌린다. 새 테스트를 만들지 않는다
    - `maskLine`을 쓰는 `line-values.ts`, `project.ts`, `changed-lines.ts`의 기존 테스트가 통과한다
    - `git diff main -- src/state/game-api.ts`가 주석 한 줄만 바꾼다
    - `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`, `pnpm test:e2e`를 이 순서로 돌린다. e2e가 건너뛰면 그 사실을 적는다
    - **EXPECTED OUTCOME**: 모두 통과한다
    - _Requirements: 3.1, 3.2, 3.5, 3.9, 3.10_

  - [~] 5.7 tasks.md 상태 갱신과 커밋 (K2)
    - 이 파일에서 작업 2(`watchedValue`는 PR 2에서 끝났으면 체크), 작업 5, 5.1–5.8을 끝남으로 바꾼다
    - 커밋 예: `refactor(state): drop interpreter diagnostics`
    - _Requirements: 2.9, 2.10_

  - [~] 5.8 PR 3 설명 쓰기 (G5, C1–C3)
    - 제목: `[계약] refactor(state): drop interpreter diagnostics`
    - `## 무엇을`: 테스트만 부르던 해석기 진단과 안 쓰는 state export 삭제. C 진단은 브리지(clang)가 계속 낸다
    - `## 왜`: 이 spec의 작업 2, 5
    - `## 어떻게 확인했나`: 5.6의 명령 결과와 심볼별 검색 결과
    - `## 계약 변경`: 지운 export `computeDiagnostics`, `interpreterAccepts`, `UNSUPPORTED_FEATURES`(파일째), `LineChange`, `Key`, `checkFileName`, `unsavedDiskFiles`. 제품 코드·스크립트·데모에서 쓰는 곳이 없어 영향받는 곳은 지운 테스트뿐(C2, C3). `maskLine`, `Diagnostic`, `game-api.ts` export는 그대로
    - `## 남은 확인`: e2e 건너뜀 여부
    - squash merge 메시지는 접두어 없이 쓴다고 적는다(G3)
    - Kiro는 PR을 올리거나 merge하지 않는다(K3, G6)
    - _Requirements: 2.9, 2.10, 2.12_

- [ ] 6. PR 4: 안 쓰는 game·shell export, CSS, 코드 주석 (`chore/remove-dead-exports-css`)
  - 모델 파일과 `media/haunted-manor/README.md`는 #53이 정리했으므로 이 PR에 없다. `public/`, `media/`는 건드리지 않는다(3.14)

  - [~] 6.1 브랜치 만들기
    - PR 1이 `main`에 들어간 뒤 사람이 `git switch main && git pull --ff-only`로 `main`을 당긴다(Kiro는 `main`에서 pull·merge하지 않는다)
    - `git switch -c chore/remove-dead-exports-css main`
    - _Requirements: 3.1_

  - [~] 6.2 안 쓰는 game·shell export 지우기
    - 심볼마다 선언 밖 참조가 없는지 다시 검색한다
    - `src/game/manor-keys.ts`의 `MANOR_KEY_CODES`(위 주석 포함)를 지우고 2행 주석을 지금에 맞게 고친다. `MANOR_MOVE_KEYS`는 남긴다
    - `src/shell/layout.ts`의 `MIN_PANEL`과 위 주석을 지운다. `MIN_DOCK`, `MIN_MAP`은 남긴다
    - _Bug_Condition: isBugCondition(item) for 1.10의 `src/game/`, `src/shell/` 항목_
    - _Expected_Behavior: Property 1, 2.10_
    - _Preservation: `MANOR_MOVE_KEYS`, `MIN_DOCK`, `MIN_MAP` 동작이 같다_
    - _Requirements: 2.10_

  - [~] 6.3 안 쓰는 CSS 규칙 지우기
    - 지우기 전 문자열 조합을 확인한다: `rg -n "(ex|editor|help|manor-composer)-\\$\\{" src`, `rg -n "'(ex|editor|help|manor-composer)-' *\+" src`, `rg -n "boxed" src index.html`, 클래스 이름 전체 검색(`rg -n -- 'help-chip' src index.html` 등). `classList`, `className=`에 변수로 붙이는 값 후보도 본다. 조합으로 만들 수 있는 이름은 남긴다
    - `src/styles.css`: `.ex-input`, `.editor-only`(두 곳), `.btn-icon.boxed`, `.editor-notes`, `.editor-notes .toast`, `.help-chips`, `.help-chip` 규칙을 지운다. 여러 선택자를 묶은 규칙이면 그 선택자만 뺀다
    - `src/game/manor-play.css`: `.manor-composer-fields input.manor-composer-num { ... }`를 지운다
    - _Bug_Condition: isBugCondition(item) where NOT builtFromString(item.name), 1.11_
    - _Expected_Behavior: Property 1, 2.11_
    - _Preservation: 남은 클래스의 화면이 같다_
    - _Requirements: 2.11_

  - [~] 6.4 지운 기능을 현재형으로 적은 코드 주석 고치기
    - `src/game/code-patch.ts` 1행 "for 2.5D manor editing"을 "for manor editing"으로 바꾼다
    - `src/interp/interpreter.test.ts` 105행 정규식의 `phaser`를 지금 화면 라이브러리로 바꾼다: `/from '(react|react-dom|three(\/[^']*)?|codemirror|@codemirror\/[a-z]+|@xterm\/[a-z-]+|node:[a-z]+)'/`
    - 바뀐 정규식이 `from 'three'`, `from 'three/addons/x.js'`, `from '@xterm/xterm'`과 맞는다는 단언을 더한다(Q4)
    - `media/haunted-manor/`는 #53이 보관 설명으로 다시 썼으므로 고치지 않는다(3.14)
    - `v2.5D` 배지, `examples/`, `scripts/`, 끝난 spec 기록은 건드리지 않는다(3.11, 3.13)
    - _Bug_Condition: isBugCondition(item) where describesRemovedFeatureAsCurrent(item), 1.12의 `code-patch.ts`, `interpreter.test.ts` 부분_
    - _Expected_Behavior: Property 1, 2.12_
    - _Preservation: 3.9 해석기 경계 테스트 통과, 3.11, 3.13, 3.14_
    - _Requirements: 2.12, 3.9, 3.11, 3.13, 3.14_

  - [~] 6.5 전체 버그 조건 검사 다시 돌리기
    - **Property 1: Expected Behavior** - Biome·지운 기능·안 쓰는 코드 흔적 제거
    - **IMPORTANT**: 작업 1의 모든 명령을 다시 돌린다. 새 검사를 만들지 않는다
    - PR 2, 3이 `main`에 들어가 있지 않으면 그 범위(1.8, 1.9, 1.10의 state 부분, 1.12의 `game-api.ts` 부분)는 작업 7에서 다시 본다
    - **EXPECTED OUTCOME**: 1.10의 game·shell 부분, 1.11, 1.12의 `code-patch.ts`·`interpreter.test.ts` 부분이 통과한다. PR 1–3이 들어가 있으면 1.1–1.12 모두 통과한다. 작업 1의 #53 확인도 계속 통과한다
    - _Requirements: 2.10, 2.11, 2.12_

  - [~] 6.6 보존 확인과 PR 4 검증
    - **Property 2: Preservation** - 저택 모델·음원, 데모, 남기기로 한 항목
    - **IMPORTANT**: 작업 2의 속성 테스트와 기존 테스트를 다시 돌린다. 새 테스트를 만들지 않는다
    - `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`, `pnpm test:e2e`를 이 순서로 돌린다
    - `git diff --stat main -- public media THIRD_PARTY_LICENSES.md`가 비어 있다(3.14). 빌드 뒤 `dist/assets/manor-3d/`와 `dist-demo/assets/manor-3d/`에 `MODELS`의 모든 파일과 음원 11개가 있다(3.7)
    - `rg -n 'v2\.5D' src/shell/shell-parts.tsx`가 배지를 찾는다
    - e2e가 건너뛰면 사람이 `pnpm dev`에서 저택·에디터·도움말 화면이 전과 같은지(지운 CSS 클래스를 쓰던 화면이 없는지) 보도록 PR 설명에 적는다
    - 사람이 `pnpm dev:demo`에서 README 시연(누수 확인, `free(cache);` 추가, `while` 반복)을 한 번 확인하도록 PR 설명에 적는다
    - **EXPECTED OUTCOME**: 모두 통과한다
    - _Requirements: 3.1, 3.2, 3.7, 3.8, 3.11, 3.13, 3.14_

  - [~] 6.7 tasks.md 상태 갱신과 커밋 (K2)
    - 이 파일에서 작업 6, 6.1–6.8을 끝남으로 바꾼다
    - 바뀐 줄이 약 400줄 안인지 `git diff --shortstat main`으로 본다. 넘으면 CSS와 나머지로 나눈다(G4)
    - 커밋 예: `chore(game): remove unused exports, css, notes`
    - _Requirements: 2.10, 2.11, 2.12_

  - [~] 6.8 PR 4 설명 쓰기 (G5)
    - 제목: `chore(game): remove unused exports, css, notes`
    - `## 무엇을`: 안 쓰는 game·shell export, CSS 규칙 삭제와 지운 기능(2.5D, Phaser)을 적은 코드 주석 수정
    - `## 왜`: 이 spec의 작업 6. 모델과 media 문서는 #53에서 정리됐다고 적는다
    - `## 어떻게 확인했나`: 6.6의 명령 결과, 문자열 조합 검색 결과
    - `## 계약 변경`: 없음(`src/state/`, `src/interp/types.ts`를 바꾸지 않음)
    - `## 남은 확인`: e2e 건너뜀 여부, 사람의 화면과 데모 시연 확인 결과
    - Kiro는 PR을 올리거나 merge하지 않는다(K3, G6)
    - _Requirements: 2.10, 2.11, 2.12_

- [~] 7. Checkpoint - 모든 테스트 통과 확인
  - PR 1–4가 모두 `main`에 들어간 뒤 사람이 `main`을 당기고, 그 `main`에서 작업 1의 명령을 모두 다시 돌린다. 1.1–1.12 단언이 모두 통과하고 #53 확인도 통과한다(Property 1)
  - `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`, `pnpm test:e2e`가 통과한다(Property 2)
  - `git stash list`에 작업 2의 보관 항목이 남지 않았다
  - 이 파일의 모든 작업이 끝남으로 바뀌었는지 본다. 남은 상태 변경은 `main`에 직접 커밋하지 않고 `docs/` 브랜치로 사람이 올린다(G1, K2)
  - 질문이 생기면 사람에게 묻는다
  - _Requirements: 3.1, 3.2_

## Notes

- 작업 1–8의 줄 번호는 `design.md`와 같이 `532fce2`(#53 merge 뒤) 기준이다. #53은 `src/`, `server/`, `scripts/`를 바꾸지 않았다. 3.9–3.15의 줄 번호는 `0d85e15`(#52 merge 뒤) 기준이다. #52는 `src/` 문구 몇 줄과 README·steering을 바꿨으므로 PR 2–4 브랜치를 만들 때도 다시 확인한다
- bugfix.md 번호는 #53 반영 때 다시 매겼다. 옛 1.12/2.12(모델)와 1.14/2.14(media README)는 #53에서 해결돼 빠졌고, 옛 1.13/2.13(코드 주석)이 지금 1.12/2.12다. #53이 정리한 파일을 그대로 두는 일은 3.14다
- 범위 밖: `v2.5D` 배지(3.13), 같은 파일 안에서만 쓰는 export의 `export` 키워드 떼기, `src/interp/` 해석기 삭제, `examples/` 포맷, 끝난 spec 기록
- `pnpm test:e2e`는 ego-browser가 없으면 건너뛰고 0으로 끝난다(`REQUIRE_E2E=1`이면 1). 그때는 PR 설명에 건너뛴 사실과 사람의 수동 확인 결과를 적는다. PR 1(3.11) 뒤의 e2e는 5173과 4173이 비어 있어야 돌고, clang·lldb-dap이 없으면 실제 C 디버그 부분만 skipped로 보고한다. PR 2–4는 이 새 e2e로 검사한다
- 작업 2의 stash 두 개("pbt maskLine", "pbt watchedValue")는 PR 1 작업 중에 건드리지 않는다. PR 2, 3에서 꺼낸다
