# Implementation Plan: codemirror-spike

## Overview

2026-11-24 ~ 2026-11-25, 한 사람이 약 16시간 안에 끝내는 비교용 세로 조각이다. 모든 새 파일은 `spike/codemirror/` 아래에 두고, 결과는 `.kiro/specs/codemirror-spike/results.md`에 적는다. 구현 언어는 설계대로 TypeScript(strict, `erasableSyntaxOnly`)다. 코드 이름과 화면 문구는 영어, 작업 설명은 한국어다.

시간 예산은 design.md의 "작업별 시간 예산"(합계 14.5시간, 예비 1.5시간)을 따른다.

| 날짜 | 작업 | 예산 |
|---|---|---|
| Day 1 (11-24) | 1 뼈대·설치, 2 타입과 파서, 3 해석기, 4 세션, 5 체크포인트 | 7.5시간 |
| Day 2 (11-25) | 6 에디터, 7 맵, 8 앱 조립, 9 측정, 10 결과 문서, 11 체크포인트 | 7.0시간 |

## 확인된 사항 (2026-11-24 사람이 "전부 승인")

아래 해석과 추가 라이브러리 6개는 모두 승인되었다. pnpm은 `corepack enable pnpm`(추천안 a)으로 켠다.

- Req 9.2 해석: Resume 분기 지점 s를 "줄이 L 이상인 문장을 처음 실행하는 Step"보다 앞서 잡을 수 있게 넓힌다 (작업 4.2).
- Req 4.8 해석: "main의 끝"을 "main의 `return` 실행"으로 본다. 모든 함수 본문의 마지막 문장은 `return`이어야 한다 (작업 2.1, 3.1).
- Req 5.7 해석: 방 이름 목록은 `setRooms`로 따로 넘기고 실행 상태는 `showSnapshot(snapshot)` 하나로만 넘긴다 (작업 7.4).
- 문법 제한: 호출은 오른쪽 변 전체로만, `else if` 없음, 한 줄에 문장 하나. `results.md`의 Req 15.2에 그대로 적는다 (작업 10.1).
- 추가 라이브러리 승인(`@types/react`, `@types/react-dom`, `@vitejs/plugin-react`, `@codemirror/lang-cpp`, `fast-check`, `@types/node`)과 pnpm 전역 설치 승인은 작업 1.1에서 사람에게 묻는다.

## 공통 작업 규칙

모든 최상위 작업에 적용한다.

- 브랜치는 `feat/codemirror-spike`다. main에 직접 커밋하거나 병합하지 않는다. force push를 하지 않는다 (Req 10.8, 10.10, 10.11).
- 최상위 작업을 끝낼 때마다 커밋 한 개를 만든다. 메시지는 `종류(범위): 요약` 형식이고 요약은 명령형 50자 이하다. 본문에 작업 번호와 확인 방법을 적는다. 예: `feat(spike): add c parser` (Req 10.9, 10.12).
- 같은 커밋에서 이 파일의 해당 작업 체크박스를 바꾸고(K2), `results.md`의 Hour_Log에 실제 소요 시간을 더한다 (Req 10.13, 18.4).
- 작업이 계획 시간의 2배를 넘으면 아래 "자르는 순서"로 범위를 줄이고, 줄인 항목과 이유를 `results.md`에 적는다 (Req 18.3).
- 변경은 `spike/codemirror/`와 `.kiro/specs/codemirror-spike/` 안에서만 한다. `.kiro/specs/live-sync`, `workbench/`, `desktop/`, `src/`, `native/`, `contracts/`, 루트 `package.json`, `package-lock.json`, `decisions.md`, README는 건드리지 않는다 (Req 1.2, 17.6).
- 코드 규칙: `any` 금지, 파일 이름 kebab-case, `===`, `console.log` 금지, 들여쓰기 2칸·작은따옴표·세미콜론·끝 쉼표·100자·LF (Req 10.1–10.7).
- 속성 테스트는 `fast-check`가 승인되면 `fc.assert(fc.property(...), { numRuns: 100 })`로, 승인되지 않으면 시드 고정 `mulberry32` 반복문(속성당 100회 이상, 실패 시 시드와 소스 출력)으로 쓴다. 속성 번호와 태그 주석 형식은 같다: `// Feature: codemirror-spike, Property N: <제목>`.

## 자르는 순서 (계획 시간 2배 초과 시)

1. 툴팁(작업 7.4의 `pointerover`)과 `@codemirror/lang-cpp` 강조
2. `Run 100 rewinds` 버튼(작업 8.2)을 Node 스크립트로 대체
3. 속성 테스트의 변형 종류 줄이기 (선택 작업 `*`부터 건너뛰기)
4. Map 모양 다듬기

해석기(작업 3)가 늦어지면 `else`, `%`, `//` 주석을 먼저 뺀다.

## Tasks

### Day 1 (2026-11-24)

- [x] 1. 뼈대·설치 (예산 1.0시간)
  - [x] 1.1 브랜치, pnpm, 라이브러리 승인 확인
    - `git status`로 작업 트리를 확인하고 main에서 `feat/codemirror-spike` 브랜치를 만든다. 이미 있으면 그 브랜치로 옮긴다.
    - `pnpm -v`로 확인한다. 없으면 **사람에게 먼저 묻고** 승인되면 `corepack enable pnpm` 또는 `npm i -g pnpm`으로 설치한다. 거절되면 이 작업을 멈추고 사람에게 알린다.
    - `npm view`로 `vite`, `react`, `react-dom`, `typescript`, `phaser`, `codemirror`, `@codemirror/state`, `@codemirror/view`의 최신 버전을 다시 확인한다.
    - **사람에게 승인을 요청한다**: `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`, `@types/node`, `@codemirror/lang-cpp`, `fast-check` (이름과 확인한 버전을 함께 보인다). 답을 기다리지 않고 진행해야 하면 거절로 가정하고 폴백을 쓴다.
    - 폴백: JSX는 Vite 자체 변환 옵션(automatic runtime), React 타입이 거절되면 `.tsx` 검사 범위를 줄이는 방식으로 정한다, `@types/node`가 없으면 테스트 파일을 `tsc --noEmit`에서 빼고 Node 타입 제거만으로 실행한다, `lang-cpp`가 없으면 줄 번호만, `fast-check`가 없으면 시드 고정 반복문을 쓴다.
    - 승인 결과와 선택한 폴백을 작업 1.3의 `results.md`에 적을 수 있게 메모해 둔다.
    - _Requirements: 1.4, 1.5, 1.7, 10.8_

  - [x] 1.2 프로젝트 뼈대 만들기
    - `spike/codemirror/package.json`(scripts: `dev`, `build`, `test`, `typecheck`), `tsconfig.json`(`strict`, `noEmit`, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `erasableSyntaxOnly`), `vite.config.ts`, `index.html`, `src/main.tsx`(빈 React 화면)을 만든다.
    - `spike/codemirror/.gitignore`에 `node_modules`, `dist`를 적는다. 루트 `.gitignore`는 고치지 않는다.
    - 승인된 라이브러리와 폴백 결정에 따라 의존성을 설치하고 `pnpm-lock.yaml`을 `spike/codemirror/` 안에만 둔다. 루트에 lockfile이 생기면 커밋에서 뺀다.
    - `pnpm test`는 `node --test "src/**/*.test.ts"`(감시 모드 없음)로 정한다. 글롭이 동작하는지 빈 테스트 하나로 확인하고, 확인 뒤 그 빈 테스트는 지운다.
    - `pnpm exec tsc --noEmit`이 통과하고 `pnpm dev`가 빈 화면을 띄우는지 확인한다. clang, LLDB, Electron은 쓰지 않는다.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.8, 2.1, 2.2, 2.3, 11.7_

  - [x] 1.3 `results.md` 뼈대와 Hour_Log 시작
    - `.kiro/specs/codemirror-spike/results.md`를 만든다. 맨 앞 결론 표(기준 1–5, 아직 비어 있음), 기준 5개의 빈 절, "결정 영향" 절, "결정된 항목 처리" 절, Hour_Log 표(작업, 시작, 끝, 걸린 시간, 계획 시간, 비고)를 둔다.
    - 설치부터 첫 화면까지 걸린 시간(`time pnpm install`, `ready in … ms`, 스톱워치)과 사용한 명령 목록을 적는다. 승인 결과와 폴백 선택도 적는다.
    - 이 작업까지의 시간을 Hour_Log에 더하고 작업 1을 커밋한다 (`chore(spike): scaffold vite react project`).
    - _Requirements: 2.5, 14.1, 17.1, 17.5, 18.4_

- [x] 2. 타입과 파서 (예산 1.5시간)
  - [x] 2.1 `interp/types.ts`와 `interp/parser.ts` 구현
    - design.md의 `Expr`, `CallExpr`, `Stmt`, `FunctionDef`, `Program`, `SourceError`, `Result` 타입을 `src/interp/types.ts`에 쓴다. `Snapshot`, `Frame`, `HeapBlock`, `BlockRef`, `ContItem`, `PendingTarget`, `Status`도 같은 파일에 둔다.
    - `src/interp/parser.ts`에 토큰화(`//` 주석 버림, 토큰마다 줄 번호)와 재귀 하강 파서(비교 < 덧셈 < 곱셈)를 쓴다. `parseProgram(source): Result<Program>`을 내보낸다.
    - 파싱 뒤 검사: `main` 존재, 호출 대상(`malloc`/`free`/정의된 함수)과 인수 개수, `malloc`은 오른쪽 변만, `free`는 문장만, 함수 이름 중복 없음, 함수 본문의 마지막 문장은 `return`, 한 줄에 문장 시작은 하나.
    - 예외는 `parseProgram` 안에서 잡아 `{ ok: false, error: { line, message } }`로 바꾼다. 메시지는 영어다. AST를 소스로 되돌리는 출력기는 만들지 않는다.
    - _Requirements: 4.1, 4.2, 4.5, 4.8, 4.10, 10.1_

  - [x] 2.2 `example-program.ts`의 `EXAMPLE_SOURCE`
    - design.md의 예제 C 소스를 `EXAMPLE_SOURCE` 상수로 쓴다 (`square`, `fill`, `main`, `while` 하나, `if` 하나, `malloc` 둘, `free` 하나, 해제되지 않는 `malloc` 하나).
    - `parseProgram(EXAMPLE_SOURCE)`가 `ok`인지 확인하고 그 확인을 작업 2.3의 테스트로 옮길 수 있게 메모한다.
    - _Requirements: 2.4, 3.4, 6.5_

  - [x]* 2.3 `parser.test.ts` 단위 테스트
    - 예제가 파싱되고 AST가 호출, `if`, `while`, `malloc` 둘, `free` 하나를 가진다는 것을 구체 값으로 단언한다.
    - 지원 밖 문법마다(`for`, 포인터, 한 줄 두 문장, 마지막 문장이 `return`이 아님, 호출이 식 한가운데, `else if`) 오류 줄 번호와 메시지를 단언한다.
    - _Requirements: 3.4, 4.5, 11.1, 11.2_

  - [x]* 2.4 변형 소스 생성기 `src/test-support/mutate-source.ts`
    - 시드 고정 `mulberry32`로 `EXAMPLE_SOURCE`를 변형한다: 숫자 리터럴 바꾸기, 연산자 바꾸기, 한 줄 지우기, 한 줄 복제, 지원 문법의 줄 끼워 넣기, 무작위 문자열 섞기, `while (1)` 무한 반복.
    - 파싱에 성공한 변형을 100개 이상 모을 때까지 시드를 올리는 도우미 `collectParsable(count)`를 둔다. `fast-check`가 승인되면 같은 변형을 `fc.Arbitrary`로 감싼다.
    - 이 도우미가 `any`를 쓰지 않고 `mulberry32`가 같은 시드에서 같은 열을 내는지 작은 테스트 하나로 단언한다.
    - _Requirements: 11.3, 11.2_

- [x] 3. 해석기 (예산 3.0시간)
  - [x] 3.1 `initialSnapshot`, `step`, 동결
    - `src/interp/interpreter.ts`에 `MAX_STEPS = 10_000`, `MAX_CALL_DEPTH = 100`, `initialSnapshot(program)`, `step(prev, program)`을 쓴다.
    - design.md의 Step 알고리즘 1–7번을 따른다: `structuredClone` 후 변경, `takeNext`(`seq`/`loop`), 문장별 동작 표, `returnFrom`(같은 Step 안에서 `pending` 처리), 오류 시 직전 상태 복제 + `status: 'error'`, 끝에서 재귀 `deepFreeze`.
    - 런타임 오류(0으로 나누기, 없는 변수, 이중 선언, 잘못된·이중 `free`, `malloc` 크기 ≤ 0, 호출 깊이 초과, Step 10,000 초과)는 줄 번호와 영어 메시지를 가진 오류 Snapshot이 된다. 내부 불변식 위반은 일반 `Error`로 던진다.
    - `main`의 `return`에서 `terminated`와 `returnValue`를 채운다.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7, 4.8, 4.9, 8.7_

  - [x] 3.2 `peekNextLine`과 `validateSnapshot`
    - `peekNextLine(s, program)`: `terminated`면 `null`, 아니면 맨 위 프레임 `cont`를 pop하지 않고 `takeNext`와 같은 순서로 훑어 다음 문장의 줄을 돌려준다. 함수나 칸을 못 찾으면 `'unresolvable'`.
    - `validateSnapshot(s, program)`: 모든 프레임의 함수가 프로그램에 있고 모든 `cont` 항목이 풀리는지 검사해 문제가 있으면 영어 사유(예: `Function "square" no longer exists`)를 돌려준다.
    - _Requirements: 3.3, 9.2, 9.7_

  - [x] 3.3 예제 실행과 누수 테스트 (필수)
    - `src/interpreter.test.ts`에 예제를 끝까지 실행하는 테스트를 쓴다: 로그 길이 31(Step 30), 마지막 `status === 'terminated'`, `returnValue === 4`를 단언한다. Step 수가 30이 아니면 design.md의 계산을 고쳐 실제 값으로 맞추고 이유를 `results.md`에 메모한다.
    - 종료 Snapshot의 `heap`에서 `freed === false`인 블록이 정확히 하나이고 그 블록의 `size === 32`, `allocLine === 22`임을 단언한다.
    - _Requirements: 4.8, 6.5, 11.4, 11.2_

  - [x]* 3.4 속성 테스트: Property 1 결정적 실행
    - **Property 1: 결정적 실행**
    - 파싱된 소스와 Step 번호 n마다 처음부터 `step`을 n번 실행한 Snapshot이 로그의 `log[n]`과 `deepStrictEqual`로 같다.
    - **Validates: Requirements 4.4, 4.9**

  - [x]* 3.5 속성 테스트: Property 2 로그 모양
    - **Property 2: 로그 모양**
    - 모든 k에서 `log[k].step === k`, 로그 길이 ≤ 10,001, 마지막 외에는 `running`, 10,000 Step 초과 소스의 마지막은 `error`이고 메시지에 `Step limit exceeded`가 있다.
    - **Validates: Requirements 4.3, 4.7**

  - [x]* 3.6 속성 테스트: Property 3 힙 블록 불변식과 누수 목록
    - **Property 3: 힙 블록 불변식과 누수 목록**
    - 블록 id는 서로 다르고 1부터 순서대로 늘며, `freed`는 `false`에서 `true`로만 바뀌고, 종료 Snapshot의 누수 목록은 해제되지 않은 블록과 같다. 예제의 누수는 정확히 하나다.
    - **Validates: Requirements 4.2, 4.8, 6.5**

  - [x]* 3.7 속성 테스트: Property 4 Snapshot 불변성
    - **Property 4: Snapshot 불변성**
    - `step(p)` 호출 뒤에도 `p`가 호출 전에 `JSON`으로 떠 둔 값과 같고, `p`와 `step(p)`의 결과는 깊은 `Object.isFrozen`이다.
    - **Validates: Requirements 8.7, 4.3**

  - [x]* 3.8 속성 테스트: Property 5 오류는 값으로 돌려준다
    - **Property 5: 오류는 값으로 돌려준다**
    - 변형 소스와 무작위 조각에서 `parseProgram`이 예외 없이 `ok`이거나 `line ≥ 1`과 비어 있지 않은 영어 메시지를 가진 오류다. `ok`인 프로그램을 끝까지 실행해도 예외가 없고 마지막 `status`는 `terminated` 또는 `error`다.
    - **Validates: Requirements 4.5, 4.6**

  - [x]* 3.9 해석기 단위 테스트 (오류, 순수성)
    - 0으로 나누기, 이중 `free`, 없는 변수, `while (1)` 한도 초과 각각의 오류 줄 번호와 메시지를 단언한다.
    - `src/interp/*.ts` 소스 텍스트에서 `react`, `phaser`, `codemirror`, `node:` import가 없음을 단언한다.
    - Snapshot 크기 진단: `JSON.stringify(s).length`의 평균과 최댓값을 `t.diagnostic`으로 출력한다 (작업 9.2에서 쓴다).
    - _Requirements: 4.6, 4.7, 12.2, 11.1, 11.2_

- [ ] 4. 세션: 한 걸음, 되감기, 이어서 실행 (예산 2.0시간)
  - [ ] 4.1 `session.ts` 기본 동작
    - `src/session.ts`에 `Session`, `Controller`, `createController(stepFn = step)`을 쓴다. `createSession`, `advance`, `runToEnd`, `reset`, `select`를 구현한다.
    - `select`는 `[0, log.length - 1]`로 제한하고 `stepFn`을 부르지 않으며 같은 `log` 참조를 유지한다. 되감은 뒤 `advance`는 `log.slice(0, selected + 1)`에 `step` 하나를 붙인다.
    - 모든 함수는 인수 `Session`을 바꾸지 않고 새 `Session`을 돌려준다. `reset`의 파싱 실패는 `ok: false`다.
    - _Requirements: 7.1, 7.2, 7.4, 8.1, 8.2, 8.4_

  - [ ] 4.2 `firstChangedLine`과 `resume`
    - `firstChangedLine(oldSource, newSource)`를 줄 단위 비교로 구현한다. 같으면 `null`, 한쪽이 먼저 끝나면 짧은 쪽 길이 + 1.
    - `resume`은 design.md의 알고리즘 1–6을 따른다: 변화 없음 알림, 새 소스 파싱 실패 시 `ok: false`와 Session 불변, 분기 지점 s(`peekNextLine` 비교와 호출 매개변수 목록 비교로 가장 작은 k), `s = 없음`/`s = 0`/`validateSnapshot` 실패/그 밖의 네 경우, 이어서 `runToEnd`, `ResumeReport`로 만든 영어 알림 한 줄.
    - 이 작업은 위 "확인 대기 중인 사항"의 Req 9.2 넓은 해석을 쓴다.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10_

  - [ ] 4.3 되감기가 `step`을 부르지 않는지 테스트 (필수)
    - `src/session.test.ts`에서 `createController(countingStep)`로 호출 횟수를 세는 `stepFn`을 주입한다. 예제를 끝까지 실행한 뒤 `select`를 여러 번 호출해도 호출 횟수가 늘지 않고, 선택된 Snapshot이 `log[n]`과 같은 참조임을 단언한다.
    - 테스트 이름을 `results.md` 기준 1에 인용할 수 있게 메모한다.
    - _Requirements: 8.2, 8.3, 11.5, 11.2_

  - [ ] 4.4 Resume 다섯 경우 테스트 (필수)
    - `src/session.test.ts`에 각각 별도 테스트로 쓴다. 유지한 수, 버린 수, 재시작 여부, 알림 문자열을 구체 값으로 단언한다.
    - 이미 실행한 줄 수정 → 그 앞까지 유지(9.3). 한 번도 실행되지 않은 함수 수정 → 전체 유지(9.4). 첫 문장 수정 → `s = 0` 재시작(9.5). 파싱 실패 → Session 불변과 오류 줄(9.6). 호출 스택의 `square` 삭제 → 재시작(9.7).
    - 블록 끝에 줄을 끼워 넣는 경우가 처음부터 실행한 결과와 같은지 한 개를 더 단언한다. 현재 지점 뒤 줄 수정도 한 개 더 단언해 `results.md` 기준 2의 사례 표를 채울 수 있게 한다.
    - _Requirements: 9.3, 9.4, 9.5, 9.6, 9.7, 11.6, 13.1, 11.2_

  - [ ]* 4.5 속성 테스트: Property 6 되감기 왕복, Step 호출 없음
    - **Property 6: 되감기 왕복, Step 호출 없음**
    - 임의의 인덱스 열을 `select`했을 때 `log[selected]`가 `log[ni]`와 같은 참조이고 `stepFn` 호출 횟수가 늘지 않는다. `select(n)` 뒤 `select(m)`의 Snapshot은 `log[m]`이다 (Req 8.8).
    - **Validates: Requirements 8.2, 8.3, 8.8**

  - [ ]* 4.6 속성 테스트: Property 7 되감은 뒤 한 걸음은 로그를 자른다
    - **Property 7: 되감은 뒤 한 걸음은 로그를 자른다**
    - `n < log.length - 1`인 `n`에 대해 `advance(select(session, n))`의 로그가 이전 `log[0..n+1]`과 같고 길이 `n + 2`, `selected === n + 1`이다.
    - **Validates: Requirements 8.4, 7.1**

  - [ ]* 4.7 속성 테스트: Property 8 처음 바뀐 줄
    - **Property 8: 처음 바뀐 줄**
    - 두 소스 `A`, `B`에서 `firstChangedLine`은 `A === B`일 때만 `null`이고, 아니면 앞 `L - 1`줄이 같고 `L`번째 줄은 다르거나 한쪽에만 있다.
    - **Validates: Requirements 9.1**

  - [ ]* 4.8 속성 테스트: Property 9 Resume이 유지하는 접두사
    - **Property 9: Resume이 유지하는 접두사**
    - `kept + dropped === 이전 로그 길이`, 재시작이 아니면 새 로그의 앞 `kept`개가 이전과 깊은 비교로 같고 `peekNextLine`이 `L`보다 작거나 `null`이다. 재시작이면 시작이 `initialSnapshot(newProgram)`이고 `reason`이 비어 있지 않다.
    - **Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.7, 9.8, 9.9**

  - [ ]* 4.9 속성 테스트: Property 10 Resume 결과는 처음부터 실행과 같다
    - **Property 10: Resume 결과는 처음부터 실행과 같다**
    - 소스 `T`의 전체 로그를 `T'`로 `resume`한 결과가 `T'`를 처음부터 끝까지 실행한 로그와 전체가 같다. 오류 종료와 한도 초과 종료도 포함한다.
    - **Validates: Requirements 9.11, 9.3, 9.4**

  - [ ]* 4.10 속성 테스트: Property 11 파싱 실패는 Session을 바꾸지 않는다
    - **Property 11: 파싱 실패는 Session을 바꾸지 않는다**
    - 파싱 실패하는 새 소스에서 `resume`과 `reset`이 `ok: false`와 `line ≥ 1`을 돌려주고 인수 `Session`이 같은 참조·같은 값이다.
    - **Validates: Requirements 9.6, 4.5**

- [ ] 5. Day 1 체크포인트: 순수 로직 완료 (예산 0시간, 작업 4 커밋에 포함)
  - `pnpm test`와 `pnpm exec tsc --noEmit`을 한 번 실행해 통과를 확인한다. 실패하면 원인을 고치고, 해석기가 계획의 2배를 넘겼으면 "자르는 순서"를 적용한다.
  - 여기까지의 Hour_Log를 확인한다. 질문이 있으면 사람에게 묻는다.
  - _Requirements: 11.7, 18.3, 18.4_

### Day 2 (2026-11-25)

- [ ] 6. 에디터 (예산 1.0시간)
  - `src/editor.tsx`에 CodeMirror 6 `EditorView`를 `useRef`로 한 번 만들고 줄 번호를 보인다(`basicSetup`). `@codemirror/lang-cpp`가 승인되었으면 C 강조를 더하고, 아니면 줄 번호만 둔다.
  - `updateListener`가 바뀐 전체 텍스트를 `onChange(text)`로 올린다. 외부에서 받은 텍스트와 같으면 다시 올리지 않아 입력 순환을 막는다.
  - 강조할 줄은 `StateEffect` + `StateField<DecorationSet>`로 `Decoration.line` 하나만 건다. `null`이면 강조를 지운다. StrictMode 이중 마운트에서 `view.destroy()`로 정리한다.
  - `main.tsx`에서 임시로 `EXAMPLE_SOURCE`를 띄워 줄 번호, 편집, 줄 강조를 눈으로 확인한 뒤 커밋한다 (`feat(spike): add codemirror editor`). 이 확인은 작업 9.1의 스모크 목록에도 포함된다.
  - _Requirements: 3.1, 3.2, 3.3, 10.1, 10.2_

- [ ] 7. 맵 (예산 2.0시간)
  - [ ] 7.1 `map-model.ts` 순수 함수
    - `buildMapModel(s, roomNames): MapModel`을 쓴다. 방은 함수마다 하나(3열 격자), 현재 함수 방만 `active`, `terminated`면 `resident`는 `null`이고 `active` 방이 없다.
    - 해제되지 않은 블록은 `allocFn` 방의 물건 하나가 되고 해제된 블록은 나타나지 않는다. `terminated`일 때만 `leak: true`이고 `tooltip`은 블록 id, 크기, 할당 줄을 모두 포함한다(예: `block #2 · 32 bytes · line 22`).
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4_

  - [ ]* 7.2 `map-model.test.ts` 단위 테스트
    - 예제 종료 Snapshot에서 누수 물건이 하나이고 툴팁 문자열이 기대 값과 같음을 단언한다.
    - 호출이 일어나는 Step 전후에서 `resident`의 방 이름이 바뀜을 단언한다. 해제된 블록(블록 1)이 `free` 이후 사라짐도 단언한다.
    - _Requirements: 5.5, 6.2, 6.4, 6.5, 11.2_

  - [ ]* 7.3 속성 테스트: Property 12 Map 모델 불변식
    - **Property 12: Map 모델 불변식**
    - 실행 로그의 모든 Snapshot에서 방 수 = 함수 수, `status !== 'terminated'`이면 `resident` 정확히 하나이고 맨 위 프레임의 방이며 그 방만 `active`, `terminated`이면 `resident`가 `null`, 미해제 블록은 `allocFn` 방의 물건 하나, `leak`은 `terminated`에서만이고 툴팁에 id, 크기, 줄이 있다.
    - **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4**

  - [ ] 7.4 `map-scene.ts`와 `map-view.tsx`
    - 시작 시 `phaser@4`의 `Graphics`, `Text`, `setInteractive`가 예상대로 동작하는지 작은 예제로 확인하고 API가 다르면 설계의 호출을 맞춘다. 확인 결과는 `results.md` 비고에 한 줄 적는다.
    - `MapScene extends Phaser.Scene`에 `setRooms(names)`와 `showSnapshot(s)`를 쓴다. `showSnapshot`은 `buildMapModel`의 결과를 그리기만 하고 해석기 상태를 바꾸지 않는다. Scene 준비 전에 받은 Snapshot은 보관했다가 `create()`에서 그린다.
    - 캔버스 640×420, 방은 200×150 둥근 사각형과 함수 이름 글자, 현재 방은 파란 계열, 주민은 주황 원 하나, 힙 물건은 방 아래의 작은 사각형, 누수는 빨강과 `LEAK` 글자. 툴팁은 `pointerover`로 보인다. 매번 `children.removeAll(true)` 후 다시 그린다. 스프라이트는 쓰지 않는다.
    - `map-view.tsx`는 `useEffect`에서 `new Phaser.Game({ type: Phaser.AUTO, ... })`를 만들고 정리 함수에서 `game.destroy(true)`를 부른다. 초기화에 실패하면 `Map failed to start` 한 줄만 보인다.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 6.1, 6.3, 6.4_

- [ ] 8. 앱 조립 (예산 1.5시간)
  - [ ] 8.1 `app.tsx`: Session 상태, 버튼, 시간 막대
    - `useState<Session>` 하나가 상태를 소유한다. 버튼 `Step`, `Run to end`, `Reset`을 `advance`, `runToEnd`, `reset`에 연결한다. 선택된 Snapshot의 `status`가 `running`이 아니면 `Step`과 `Run to end`를 비활성으로 둔다.
    - 시간 막대는 `min 0`, `max log.length - 1`로 `select`에 연결한다. 선택된 Snapshot을 Editor(`peekNextLine`이 돌려준 줄을 강조)와 Map(`showSnapshot`)에 내려 준다. `setRooms`는 소스가 바뀔 때만 부른다.
    - 상태 줄(`Step 12 / 30 · running`)과 오류 띠(`Line 9: Division by zero`), 마지막 되감기 시간(`Last rewind: 0.2 ms`, `performance.now()` 측정)을 보인다. 화면 문구는 모두 영어다.
    - `main.tsx`가 `app.tsx`를 띄우고 Editor, Map, 컨트롤이 한 화면에 보이게 한다.
    - _Requirements: 2.1, 2.4, 3.2, 3.3, 7.1, 7.2, 7.3, 7.4, 7.5, 8.1, 8.2, 8.5_

  - [ ] 8.2 `bench.ts`와 `Run 100 rewinds` 버튼
    - `runRewindBench(ctrl, full, show, count)`를 쓴다: 끝까지 실행한 Session에서 `i % log.length`번을 `count`번 선택하고 `select`부터 `show` 호출까지를 `performance.now()`로 잰다. `median/min/max/total`을 돌려준다.
    - `app.tsx`에 `Run 100 rewinds` 버튼과 결과 표시를 더한다. 자르는 순서 2번에 해당하면 버튼 대신 Node 스크립트로 대체하고 이유를 `results.md`에 적는다.
    - _Requirements: 8.5, 8.6, 12.3_

  - [ ] 8.3 `Resume with edits`와 알림
    - Editor 텍스트가 `Session.source`와 다르면 `Editor has unapplied edits` 표시를 띄운다.
    - `Resume with edits` 버튼이 `resume`을 불러 성공하면 새 Session을 저장하고 알림 한 줄(`Kept 12 snapshots, dropped 18 (first changed line 13).` 등)을 보인다. 파싱 실패면 Session을 바꾸지 않고 오류 띠만 보인다. 변화가 없으면 `No changes`를 보인다.
    - 작업 8을 커밋한다 (`feat(spike): wire app controls and resume`).
    - _Requirements: 7.5, 9.1, 9.6, 9.9_

- [ ] 9. 수동 확인과 측정, 기준 1–3 작성 (예산 1.0시간)
  - [ ] 9.1 수동 스모크 목록과 타입 검사
    - `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`가 통과하는지 확인한다.
    - 브라우저에서 확인하고 `results.md`에 체크한다: 첫 화면에 Editor와 Map이 같이 보임, 한 걸음마다 강조 줄과 주민이 같이 움직임, 시간 막대를 끌면 즉시 바뀜, 누수 물건 툴팁, `Resume with edits` 알림, 문법 오류 시 오류 띠만 뜨고 상태 유지, 종료 후 버튼 비활성.
    - 확인하지 못한 항목은 이유와 함께 적고 해당 요구사항 번호를 `results.md`의 "끝내지 못한 요구사항" 표에 옮긴다.
    - _Requirements: 1.8, 2.1, 3.3, 7.3, 8.2, 9.6, 17.7_

  - [ ] 9.2 측정값 얻기
    - `Run 100 rewinds`를 실행해 `median/min/max/total`과 `total / 100`을 적는다. 단일 되감기 시간(`Last rewind`)도 몇 번 적는다.
    - 작업 3.9의 진단 출력(또는 해당 테스트를 건너뛰었다면 임시 스크립트)으로 전체 Step 수와 Snapshot 크기 평균·최댓값을 얻고, 필요하면 Chrome 메모리 스냅샷으로 실제 값을 확인한다. 설계 추정(Snapshot 1~3 KB, 로그 100 KB 미만)과 비교한다.
    - _Requirements: 8.5, 8.6, 12.2, 12.3_

  - [ ] 9.3 `results.md` 기준 1, 2, 3 절 쓰기
    - 기준 1: 되감기가 해석기를 실행하지 않았다는 근거(작업 4.3의 테스트 이름과 결과), Step 수·메모리 추정, 측정 시간, Existing_Direction 리플레이(최대 20,000개 이벤트)와의 한 문단 비교. 결론 "충족" 또는 "미충족"을 먼저 쓴다.
    - 기준 2: 작업 4.4의 다섯 사례(현재 지점 뒤 줄 수정, 이미 실행한 줄 수정, 실행되지 않은 함수 수정, 파싱 실패, 호출 스택 함수 삭제)별 유지·버림·재시작 결과 표, 줄 번호 이동 보정 안 함의 한계 한 문단, README `핵심 원칙` 3(소스가 바뀌면 기록이 무효가 되고 다시 빌드)과의 비교. 결론을 먼저 쓴다.
    - 기준 3: 작업 1.3에서 적은 설치 시간과 명령 목록, 필요한 로컬 도구 목록(clang, LLDB, Electron 없음), README `실행 조건`과의 비교. 결론을 먼저 쓴다.
    - 작업 9를 커밋한다 (`docs(spike): record measurements and criteria 1-3`).
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 13.1, 13.2, 13.3, 13.4, 14.1, 14.2, 14.3, 14.4_

- [ ] 10. `results.md` 마무리: 기준 4, 5와 요약 (예산 1.5시간)
  - [ ] 10.1 기준 4 절 쓰기
    - Supported_Features 표(기능 이름, 지원 여부, 해당 단위 테스트 이름)를 쓴다.
    - 만들지 못한 C 기능과 이유를 쓴다. 위 "확인 대기 중인 사항"의 문법 제한(호출은 오른쪽 변 전체, `else if` 없음, 한 줄 한 문장, 포인터·배열·구조체·문자열·`for`·`printf`·전역 변수·`void`·`fork`·스레드 없음)을 그대로 적는다.
    - `wc -l src/interp/*.ts`와 `wc -l src/*.test.ts` 줄 수, Hour_Log 작업별 표와 합계, Existing_Direction이 이미 지원하는 것(clang 컴파일, 포인터, 구조체, 라이브러리 함수, `fork`, pthread)과의 나란한 비교, BooBug 목표(좀비 프로세스, 메모리 누수, 교착 상태) 대비 범위 한 문단을 쓴다. 결론을 먼저 쓴다.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6_

  - [ ] 10.2 기준 5 절 쓰기
    - "가능", "어려움", "불가능" 중 하나를 먼저 쓴다.
    - 가정 목록(하루 작업 시간, 인원, Spike 실제 소요 시간, Hour_Log 합계), "전체 완성" 범위 목록(fork, 스레드, 교착 상태, 게임→에디터 패치, 디자인, 배포 각각 포함 여부), 범위 항목별 Hour_Log 비례 예상 시간과 합계, 가장 불확실한 항목 세 개 이상과 이유를 쓴다.
    - 2026-12-04까지 남은 일수와 예상 합계로 필요한 하루 작업 시간을 계산하고, Existing_Direction이 같은 범위를 끝내는 데 드는 시간을 같은 가정으로 나란히 추정한다.
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7_

  - [ ] 10.3 맨 앞 결론 표와 결정 영향 절
    - `results.md` 맨 앞 결론 표에 기준 1–5의 한 줄 결론을 채운다.
    - `decisions.md`의 어떤 결정(CodeMirror 6, Phaser 4, TS 해석기 + 결정적 재시뮬레이션, Vite + React 웹 앱, pnpm 등)이 영향을 받을 수 있는지 목록으로 쓰고 변경 여부는 "사람이 정함"이라고 적는다.
    - 결정된 항목(pnpm과 `pnpm-lock.yaml` 예외, 승인된 라이브러리 네 가지와 추가로 확인받은 라이브러리, 폴더, main 병합 없음과 G4 미적용)이 어떻게 처리되었는지 적는다.
    - 끝내지 못한 요구사항이 있으면 번호, 이유, 이미 쓴 시간을 적고 해당 기준을 "미충족" 또는 "측정 못 함"으로 적는다. Hour_Log의 마지막 합계를 확인한다.
    - 작업 10을 커밋한다 (`docs(spike): finish comparison results`).
    - _Requirements: 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 18.1, 18.4_

- [ ] 11. 최종 체크포인트
  - `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm build`가 모두 통과하는지 확인한다. 기존 폴더에 변경이 없는지 `git diff --stat main -- . ':!spike' ':!.kiro/specs/codemirror-spike'`로 확인한다.
  - 사람이 코드를 읽고 이해한 뒤 결과를 비교에 쓴다. main 병합과 PR은 이 작업에 포함하지 않는다. 질문이 있으면 사람에게 묻는다.
  - _Requirements: 1.2, 10.11, 10.14, 17.6_

## Notes

- `*`가 붙은 하위 작업은 선택이다. 건너뛰면 MVP가 빨라진다. 단 Req 11.4, 11.5, 11.6의 테스트(작업 3.3, 4.3, 4.4)는 필수다.
- 시간이 모자라면 선택 속성 테스트부터 줄인다. 줄인 속성은 `results.md`에 번호와 이유를 적는다. Req 11.3이 요구한 4.9, 8.8, 9.11 속성(Property 1, 6, 10)은 가능하면 마지막까지 남긴다.
- 최상위 작업마다 요구사항 번호와 시간 예산이 있다. 각 하위 작업은 이전 작업 위에 쌓이고 마지막 작업 8에서 모두 연결된다.
- 이 spec은 계획 문서다. 구현은 작업을 하나씩 시작해서 진행한다.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1"] },
    { "id": 3, "tasks": ["2.2", "3.1"] },
    { "id": 4, "tasks": ["2.3", "3.2"] },
    { "id": 5, "tasks": ["2.4", "3.3", "4.1"] },
    { "id": 6, "tasks": ["3.9", "4.2"] },
    { "id": 7, "tasks": ["3.4", "4.3"] },
    { "id": 8, "tasks": ["3.5", "4.4"] },
    { "id": 9, "tasks": ["3.6", "4.5"] },
    { "id": 10, "tasks": ["3.7", "4.6"] },
    { "id": 11, "tasks": ["3.8", "4.7"] },
    { "id": 12, "tasks": ["4.8"] },
    { "id": 13, "tasks": ["4.9"] },
    { "id": 14, "tasks": ["4.10"] },
    { "id": 15, "tasks": ["5"] },
    { "id": 16, "tasks": ["6", "7.1"] },
    { "id": 17, "tasks": ["7.2", "7.4"] },
    { "id": 18, "tasks": ["7.3", "8.1"] },
    { "id": 19, "tasks": ["8.2"] },
    { "id": 20, "tasks": ["8.3"] },
    { "id": 21, "tasks": ["9.1"] },
    { "id": 22, "tasks": ["9.2"] },
    { "id": 23, "tasks": ["9.3"] },
    { "id": 24, "tasks": ["10.1"] },
    { "id": 25, "tasks": ["10.2"] },
    { "id": 26, "tasks": ["10.3"] },
    { "id": 27, "tasks": ["11"] }
  ]
}
```
