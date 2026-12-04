# Legacy Biome·Dead Code Cleanup Bugfix Design

## Overview

저장소가 설치한 적 없는 Biome을 포맷·린트 도구로 적고, 지운 기능(2.5D 호출 맵, Phaser, 해석기 기반 C 진단)의 코드와 문구를 남기고 있다. 그래서 규칙 S4, S6, S8, S10, A1–A3은 검사 담당이 없는데도 있는 것처럼 읽히고, `src/app.tsx`는 아무도 읽지 않는 cue 상태를 계산한다.

고치는 방향은 세 가지다.

1. Biome 흔적(훅 2개, 소스 주석 1개, README·steering의 행과 절)을 지우고, 규칙 담당 표를 tsc와 PRoof 모델 검사기 두 곳으로 다시 쓴다. 새 도구나 의존성은 더하지 않는다.
2. 읽는 곳이 없는 상태·export·CSS 규칙을 지운다. 지우기 전에 문자열로 만든 이름, 동적 import, 데모 별칭까지 확인한다.
3. 지운 기능을 지금 것처럼 적은 코드 주석을 고친다.

안 쓰는 모델 파일과 `media/haunted-manor/README.md`는 PR #53(`532fce2`)이 이미 정리했다. 이 설계는 그 파일들을 다루지 않고, #53이 남긴 그대로 둔다(bugfix.md 3.14).

상단 바의 `v2.5D` 배지(`src/shell/shell-parts.tsx:127`)는 사람이 그대로 두기로 정했다(bugfix.md 3.13). `src/state/game-api.ts`의 export와 테스트도 그대로 둔다(3.10). 주석 한 줄만 고친다.

작업은 4개 PR로 나눈다. 각 PR은 G4의 약 400줄 안에 들고, `src/state/`를 건드리는 PR은 `[계약]`을 붙인다(C1–C3).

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
END FUNCTION
```

`referencesOutsideDeclaration`은 선언 자신과 그 선언만 시험하는 테스트를 뺀 참조다. 예를 들어 `computeDiagnostics`는 `diagnostics.test.ts`만 부르므로 참조가 없는 것으로 본다.

### Examples

- `.kiro/hooks/biome-on-save.json`(16줄)이 저장마다 `biome-saved-file.mjs`(64줄)를 돌린다. 스크립트 45행이 `biome.json`이 없으면 `process.exit(0)`해서 아무것도 검사하지 않는데, 훅 이름은 "Biome check on saved file (S2-S6, S8, S10, A1, A3)"다. 기대: 두 파일이 없다
- `src/app.tsx:650` `const [, setCue] = useState<ManorCue | null>(null);` 뒤로 `setCue`를 13곳(1212, 1233, 1319, 1327, 1404, 1419, 1430, 1445, 1451, 1463행 등)에서 부르고, 1236행은 단계마다 `manorStepCue(...)`를 계산한다. 값은 읽지 않는다. 기대: cue 관련 코드가 없고 화면은 같다
- `src/state/diagnostics.ts`의 `computeDiagnostics`, `interpreterAccepts`는 `diagnostics.test.ts`만 부른다. 기대: `maskLine`만 남는다
- `team-rules.md`는 S2를 tsc 담당으로 적지만 tsc strict는 `const x: any = 1`을 오류로 내지 않는다. 기대: S2는 PRoof 모델 담당이다
- 경계 경우: `src/styles.css`의 `.help-chip`은 `.help-chips`와 이름이 겹친다. 둘 다 정적 문자열로도, `` `help-${x}` `` 같은 조합으로도 쓰지 않음을 따로 확인한 뒤 지운다
- 경계 경우: `v2.5D` 배지는 지운 화면을 가리키지만 사람이 남기기로 정했으므로 C에 들지 않는다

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

## Correctness Properties

Property 1: Bug Condition - Biome·지운 기능·안 쓰는 코드 흔적 제거

_For any_ 저장소 항목 item where isBugCondition(item) returns true, 고친 저장소 SHALL 그 항목을 지우거나(훅, 상태, export, CSS 규칙) 지금 사실대로 다시 적는다(문서, 주석). 그 결과 `rg -i biome`가 이 spec 폴더, 끝난 spec 기록, decisions.md의 바뀐 결정·버린 대안 칸 밖에서 아무것도 찾지 않고, 규칙 S1–S11, A1–A4가 README.ko.md `### 도구 검사`와 team-rules.md 표에서 담당을 정확히 하나씩 가지며, 지운 심볼과 클래스 이름이 `src/`, `server/`, `scripts/`, `index.html`, `vite*.config.ts`에서 검색되지 않는다.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12**

Property 2: Preservation - 남은 동작과 남기기로 한 항목 유지

_For any_ 입력 where isBugCondition does NOT hold(디버그 조작 순서, C 소스 줄, 키 입력, 저택 모델 목록, 데모 시연, 훅 트리거, 남기기로 한 항목, #53이 정리한 파일), 고친 저장소 SHALL 고치기 전과 같은 결과를 낸다. `maskLine`과 `watchedValue`의 출력, `app.tsx` 핸들러가 store에 보내는 action 순서, `MODELS`의 경로 집합, `public/assets/manor-3d/`의 파일 목록, `media/haunted-manor/`, `v2.5D` 배지, `game-api.ts` export가 같고, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:demo`가 통과하며, `pnpm test:e2e`가 고치기 전과 같은 결과를 낸다.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14**

## Fix Implementation

### Changes Required

아래 줄 번호는 `origin/main` `532fce2`(#53 merge 뒤) 기준이다. #53은 `src/`, `server/`, `scripts/`를 바꾸지 않았으므로 소스 줄 번호는 그 전 `81dc07f`와 같고, README·steering 줄 번호는 #53이 더한 행만큼 밀린 값이다. 작업할 때 다시 확인한다.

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
| 1 | `chore/remove-biome` | `chore(docs): remove unused Biome tooling` | 훅 2개, `shell-parts.tsx` 주석, README.ko.md, README.md, tech.md, team-rules.md, decisions.md, 이 spec의 `tasks.md` 상태 | 약 150–200 |
| 2 | `refactor/drop-manor-cue` | `[계약] refactor(state): drop unused manor cue` | `app.tsx`, `manor-cue.ts`, `manor-cue.test.ts` | 약 130–160 |
| 3 | `refactor/drop-interp-diagnostics` | `[계약] refactor(state): drop interpreter diagnostics` | `diagnostics.ts`, `diagnostics.test.ts`, `supported-features.ts`, `types.ts`, `keys.ts`, `file-ops.ts`, `local-sources.ts`, `game-api.ts` 주석 | 약 230–270 |
| 4 | `chore/remove-dead-exports-css` | `chore(game): remove unused exports, css, notes` | `manor-keys.ts`, `layout.ts`, `styles.css`, `manor-play.css`, `code-patch.ts`, `interpreter.test.ts` | 약 80–120 |

- G3의 요약 50자 제한은 `[계약] ` 접두어를 뺀 Conventional Commit 부분에 적용한다. squash merge(G6) 커밋 메시지는 접두어 없이 `refactor(state): drop unused manor cue`로 쓴다
- PR 2와 3은 서로 다른 파일만 바꾸므로 순서가 없다. PR 1은 문서만 바꾸므로 먼저 올려도 된다
- PR 하나가 400줄을 넘으면(예: CSS 규칙이 예상보다 길면) 그 PR의 범위를 둘로 나눈다
- PR 설명은 `.github/pull_request_template.md`를 채운다(G5). 무엇을, 왜(이 spec의 `tasks.md` 작업 번호), 어떻게 확인했는지 적는다. 화면 변경은 없지만 PR 4는 CSS를 지우므로 저택·에디터·도움말 화면을 한 번 본 결과를 적는다
- 각 PR에서 `tasks.md`의 해당 작업 상태를 같이 바꾼다(K2). 사람이 읽고 이해한 뒤 PR을 올리고, Kiro는 merge하지 않는다(K3)

## Testing Strategy

### Validation Approach

먼저 고치기 전 코드에서 각 항목이 C에 든다는 증거(검색 결과, 훅이 아무것도 검사하지 않는 것, tsc가 명시적 `any`를 통과시키는 것)를 모은다. 그다음 PR마다 지운 뒤 같은 검색이 비고, 남은 동작이 같음을 테스트와 빌드로 확인한다. 새 테스트 도구는 쓰지 않는다. 테스트는 `node:test`와 fast-check(이미 devDependency)로 쓴다.

### Exploratory Bug Condition Checking

**Goal**: 고치기 전에 C에 드는 항목을 실제로 보여 준다. 근본 원인 가설(멈춘 Biome 도입, 한쪽만 지운 삭제)이 틀리면 다시 세운다.

**Test Plan**: `532fce2` 이상인 `main`에서 아래를 돌리고 결과를 PR 1 설명에 붙인다. 모델과 media 문서는 #53이 이미 고쳤으므로 탐색하지 않는다. 대신 그 결과가 그대로인지만 본다(테스트 6).

**Test Cases**:
1. **훅이 아무것도 검사하지 않음**: `echo '{"file_path":"src/app.tsx"}' | node .kiro/hooks/scripts/biome-saved-file.mjs; echo $?`가 출력 없이 0으로 끝난다(`biome.json`이 없어 45행에서 끝남). 스크립트는 stdin JSON의 `file_path`, `filePath`, `path`, `file`을 읽는다
2. **tsc가 S2를 못 잡음**: 임시 파일에 `export const x: any = 1;`을 두고 `pnpm exec tsc --noEmit`가 통과함을 보인 뒤 파일을 지운다. S2가 tsc 담당이 아니라는 근거다
3. **tsc가 S5를 잡음**: 임시로 `import { Snapshot } from './interp/types.ts';`(타입만 쓰는 값 import)를 두면 `verbatimModuleSyntax` 오류(TS1484)가 남을 보인다. S5를 tsc 담당으로 두는 근거다
4. **cue를 읽는 곳 없음**: `rg -n 'setCue|ManorCue|manorStepCue|manorPatchCue' src`가 `app.tsx`의 쓰기와 `manor-cue.ts`, 그 테스트만 보인다
5. **안 쓰는 export·CSS**: "제거가 정말 안 쓰이는지 확인하는 방법" 표의 검색이 선언 밖 결과 없이 끝난다
6. **#53 결과 확인(결함 아님)**: `ls public/assets/manor-3d/halloween/plaque_candles.glb public/assets/manor-3d/dungeon/stairs_long.glb public/assets/manor-3d/kenney/gravestone-round.glb`가 셋 다 없다고 하고, `rg -n -i 'asset gallery|public/assets/haunted-manor' media/haunted-manor/README.md`가 비어 있다. 하나라도 다르면 `main`이 `532fce2`보다 오래된 것이므로 사람이 `main`을 당긴 뒤 다시 돈다

**Expected Counterexamples**:
- 훅은 성공으로 끝나지만 어떤 규칙도 검사하지 않는다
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
pnpm typecheck       # tsc --noEmit. noUnusedLocals가 남은 import를 잡는다
pnpm test            # node --test src/ server/. 브리지 테스트는 clang·lldb-dap이 없으면 건너뜀
pnpm build           # dist/
pnpm build:demo      # dist-demo/, src/demo/ 별칭 확인
pnpm test:e2e        # scripts/e2e.sh. ego-browser가 없으면 건너뛰고 0으로 끝난다
```

- `pnpm test:e2e`가 건너뛰면 PR 설명에 "e2e skipped: ego-browser not installed"라고 적는다. 그때 PR 2·4는 사람이 `pnpm dev`에서 C 예제로 Step, Run to end, 되감기, Resume with edits, 브레이크포인트, 감시 변수를 한 번씩 확인한다. PR 4는 저택·에디터·도움말 화면이 전과 같은지 본다
- PR 4 뒤 `pnpm dev:demo`에서 README의 시연(누수 확인, `free(cache);` 추가, `while` 반복)을 한 번 확인한다
- PR 1 뒤 `.kiro/hooks/`에서 남은 훅이 Kiro에 그대로 보이는지 확인한다
