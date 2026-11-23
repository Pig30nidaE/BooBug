# Design Document

## Overview

이 문서는 `requirements.md`의 CodeMirror 6 + Phaser 4 비교 실험(Spike)을 **한 사람이 2일(2026-11-24 ~ 2026-11-25) 안에** 만들 수 있는 최소 설계로 정리한다. 완성품이 아니라 비교용 세로 조각이다. 기존 코드(`workbench/`, `desktop/`, `src/`, `native/`, `contracts/`, 루트 `package.json`)는 건드리지 않고, 모든 새 파일은 `spike/codemirror/` 아래에 둔다 (Req 1.1, 1.2).

### 설계 원칙

| 원칙 | 내용 |
|---|---|
| 모듈 최소화 | 해석기 4개 파일, UI 6개 파일. 플러그인 층, 이벤트 버스, 상태 관리 라이브러리 없음 |
| 해석기는 순수 TS | `src/interp/`는 DOM, React, Phaser, CodeMirror, Node API를 import하지 않는다. Node에서 바로 단위 테스트한다 |
| 상태 소유자는 React | `Session`(소스, 파싱 결과, Snapshot_Log, 선택한 Step)은 `app.tsx`의 `useState` 하나. 상태 변경은 `session.ts`의 순수 함수가 한다 |
| Phaser는 그리기만 | Map은 Snapshot(동결된 값)을 받아 그린다. 해석기 내부 상태를 바꾸는 통로가 없다 (Req 5.7) |
| 불변 Snapshot | `structuredClone` 후 변경, 끝나면 `Object.freeze`를 재귀로 건다 (Req 8.7) |
| 줄 번호가 문장의 ID | 문장은 "함수 이름 + 시작 줄"로 식별한다. 파서가 "한 줄에 문장 하나, 문장 머리는 한 줄 안"을 강제한다. Resume이 줄 번호만으로 위치를 맞출 수 있게 하기 위해서다 |

### 기술 선택과 이유

| 선택 | 이유 |
|---|---|
| **손으로 쓴 재귀 하강 파서** (tree-sitter, 파서 생성기 쓰지 않음) | 지원 문법이 `int`, 식, `if`/`else`, `while`, `return`, 호출뿐이라 200줄 안팎이다. tree-sitter는 wasm 로딩과 CST→AST 변환이 더 든다. 오류 줄 번호와 영어 메시지(Req 4.5)를 직접 통제하기 쉽다 |
| 해석기를 **스택 기계**(명시적 호출 스택, 재귀 호출 아님)로 구현 | Step 하나씩 멈추고 Snapshot을 JSON 같은 평범한 값으로 남기려면 JS 호출 스택에 상태를 두면 안 된다 |
| Snapshot 불변성은 `structuredClone` + 재귀 `Object.freeze` | 구조 공유(immer 등)는 라이브러리 승인이 필요하고, 예제 Snapshot은 작아 복사 비용이 무시할 만하다 |
| 테스트는 **Node 내장 `node:test`** + Node 24의 TS 타입 제거 실행 | vitest, tsx를 쓰지 않아 새 라이브러리 없이 끝난다 (아래 "라이브러리 승인 목록") |
| 해석기 지원 범위는 예제에 필요한 만큼 | 호출은 식의 일부가 아니라 "오른쪽 변 전체"로만 허용한다. 호출이 식 한가운데 있으면 Step 하나 안에서 호출 스택을 쌓고 되돌아와 식을 이어 계산해야 해서 상태가 복잡해진다 |

### 라이브러리 승인 목록

승인된 것: Vite, React, CodeMirror 6, Phaser 4 (요구사항 1.5). 버전은 2026-11 `npm view` 결과이며 **작업 시작 시 다시 확인한다**.

| 패키지 | 확인한 최신 버전 | 상태 | 비고 |
|---|---|---|---|
| `vite` | 8.3.8 | 승인됨 | 8.x는 번들러가 바뀌었으므로 `vite.config.ts`의 JSX 옵션 이름은 시작 시 확인 |
| `react`, `react-dom` | 19.3.1 | 승인됨 | |
| `typescript` | 7.0.2 | 요구사항 1.3에 포함 | 7.x 확인. `pnpm exec tsc --noEmit`이 동작하는지 시작 시 확인 |
| `phaser` | 4.2.1 | 승인됨 | v3과 API가 다른 부분이 있을 수 있어 `Graphics`, `Text`, `setInteractive`를 시작 시 작은 예제로 확인 |
| `codemirror` (basicSetup), `@codemirror/state`, `@codemirror/view` | view 6.43.15, state 6.7.6 | 승인됨 (CodeMirror 6 본체) | |
| `@vitejs/plugin-react` | 6.3.0 | **needs approval** | React JSX 변환용 Vite 공식 플러그인. 폴백: `vite.config.ts`에 Vite 자체 JSX 변환 옵션(automatic runtime)을 직접 적는다 |
| `@types/react`, `@types/react-dom` | 시작 시 확인 | **needs approval** | 타입 선언만. 폴백: 없음(strict TS에서 React 타입이 없으면 `.tsx`를 검사할 수 없다). 거절되면 `.tsx`를 `.ts` + `React.createElement`로 쓰는 대신 검사 범위를 줄이는 식으로 정한다 |
| `@types/node` | 시작 시 확인 | **needs approval** | `node:test`, `node:assert` 타입. 폴백: 테스트 파일을 `tsc --noEmit` 대상에서 빼고 Node의 타입 제거만으로 실행 (테스트 타입 검사 포기) |
| `@codemirror/lang-cpp` | 6.0.3 | **needs approval** | C 문법 강조. 폴백: 강조 없이 줄 번호만 (Req 3.1은 줄 번호만 요구) |
| `vitest` | 5.1.1 | **needs approval** (Vite 도구여도 새 라이브러리로 본다) | 폴백: `node --test` |
| `fast-check` | 4.11.0 | **needs approval** | 폴백: 시드 고정 의사 난수(`mulberry32`)로 소스를 변형하는 반복 테스트 (Req 11.3이 허용) |
| `tsx` | 4.23.15 | **needs approval** | 폴백: Node 24의 기본 TS 타입 제거 실행 |

이 설계는 **승인이 없어도 끝나는 폴백 경로**를 기본으로 한다. 승인되면 `fast-check`와 `@types/node`, `@vitejs/plugin-react`만 더하는 정도로 바뀌고 모듈 구조는 같다. pnpm은 이 PC에 아직 없으므로(`pnpm -v` 실패 확인) 첫 작업에서 `corepack enable pnpm` 또는 `npm i -g pnpm`을 쓴다. 이 시간도 Hour_Log의 뼈대·설치에 넣는다.

TypeScript 설정은 `strict`, `noEmit`, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `erasableSyntaxOnly`를 켠다. `erasableSyntaxOnly`로 `enum`과 생성자 매개변수 속성을 쓰지 못하게 해서 Node가 타입만 지워서 실행할 수 있게 한다. 상대 import는 `./parser.ts`처럼 확장자를 쓴다.

## Architecture

```mermaid
flowchart LR
  subgraph React[React: app.tsx 가 Session 소유]
    ED[editor.tsx<br/>CodeMirror 6] -- 전체 텍스트 --> APP[app.tsx<br/>useState Session]
    APP -- 강조할 줄 --> ED
    APP -- 버튼·시간 막대 --> CTRL
    APP -- Snapshot + rooms --> MV[map-view.tsx]
  end
  subgraph Pure[순수 TS: src/interp, src/session.ts]
    CTRL[session.ts<br/>createController]
    INT[interpreter.ts<br/>step, peekNextLine]
    PAR[parser.ts<br/>parseProgram]
    CTRL --> INT
    CTRL --> PAR
    INT --> TYP[types.ts]
  end
  MV --> MM[map-model.ts<br/>순수: Snapshot → MapModel]
  MV --> SC[map-scene.ts<br/>Phaser.Scene 그리기만]
  MM --> SC
```

데이터 흐름은 한 방향이다. 사용자 조작 → `app.tsx`가 `session.ts` 함수를 불러 새 `Session`을 만든다 → `useState`로 저장한다 → 선택된 Snapshot 하나를 Editor(줄 강조)와 Map(그리기)에 내려 준다.

### 폴더 구조

```
spike/codemirror/
  package.json            의존성, scripts: dev, build, test, typecheck
  pnpm-lock.yaml          (G8 예외, 이 폴더 안으로 한정)
  tsconfig.json           strict, noEmit, allowImportingTsExtensions, erasableSyntaxOnly
  vite.config.ts
  index.html
  src/
    main.tsx              React 진입점
    app.tsx               Session 상태 소유, 버튼·시간 막대·알림·벤치 버튼
    editor.tsx            CodeMirror 6 감싸기 (텍스트 내보내기, 줄 강조)
    map-view.tsx          Phaser.Game 생성·파괴, Scene에 입력 전달
    map-scene.ts          Phaser.Scene. MapModel을 그린다 (Snapshot을 해석하지 않음)
    map-model.ts          순수 함수. Snapshot + 방 이름 목록 → MapModel
    example-program.ts    EXAMPLE_SOURCE 상수 (C 예제 텍스트)
    bench.ts              100번 되감기 시간 측정 함수
    session.ts            Session 타입과 createController (순수)
    interp/
      types.ts            AST, Snapshot, HeapBlock 등 타입
      parser.ts           토큰화 + 재귀 하강 파서 + 호출 검사
      interpreter.ts      initialSnapshot, step, peekNextLine, validateSnapshot
    parser.test.ts        (테스트 파일 4개)
    interpreter.test.ts
    session.test.ts       Resume·Rewind·속성 테스트 포함
    map-model.test.ts
```

`session.ts`는 `interp/` 밖에 있지만 DOM 등을 import하지 않는다. 순수성은 `interpreter.test.ts`의 작은 테스트(소스 텍스트에서 금지 import 문자열을 찾는다)가 확인한다. 파일 이름은 kebab-case, 이름은 camelCase/PascalCase/UPPER_SNAKE_CASE (S3, S4)를 따른다.

## Components and Interfaces

### 지원 문법 (Supported_Features)

| 항목 | 지원 | 비고 |
|---|---|---|
| 함수 정의 | `int name(int a, int b) { ... }` | 반환형·매개변수 모두 `int`. 모든 함수 본문의 **마지막 문장은 `return`** 이어야 한다 (파서가 검사). 그래서 "함수 끝에 닿음"이라는 실행 경로가 없다 |
| 변수 | `int x = expr;`, `x = expr;` | 함수 단위 범위(블록 범위 없음). 같은 함수에서 같은 이름을 다시 선언하면 런타임 오류 |
| 식 | 정수 리터럴, 변수, `+ - * / %`, `< <= > >= == !=`, 괄호 | 비교는 0 또는 1. 결과는 32비트 정수(`\| 0`). 단항 연산, `&&`, `\|\|`, 증감 연산 없음 |
| 호출 | `x = f(a);`, `int x = f(a);`, `return f(a);`, `f(a);` | 호출은 **오른쪽 변 전체**로만 허용. 인수는 호출 없는 식 |
| 제어 | `if (c) { } else { }`, `while (c) { }` | 중괄호 필수. `else if` 없음. 조건에 호출 없음 |
| 메모리 | `int p = malloc(n);`, `free(p);` | `malloc`은 블록 번호(1부터)를 반환. `free`는 문장으로만 쓴다 |
| 주석 | `//` 한 줄 주석 | 토큰화에서 버린다 |
| 줄 규칙 | 한 줄에 문장 시작은 하나. 단순 문장과 `if`/`while`/함수 머리는 한 줄 안에 끝난다 | 위반하면 파싱 오류 |

지원하지 않는 것(Req 15.2에 기록): 포인터, 배열, 구조체, 문자열, `for`, `printf`, 전역 변수, `void`, `else if`, `fork`, 스레드.

### `interp/types.ts`

```ts
export type BinaryOp = '+' | '-' | '*' | '/' | '%' | '<' | '<=' | '>' | '>=' | '==' | '!=';

export type Expr =
  | { kind: 'num'; value: number; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'bin'; op: BinaryOp; left: Expr; right: Expr; line: number };

export interface CallExpr {
  kind: 'call';
  callee: string;      // 'malloc' | 'free' | user function name
  args: Expr[];
  line: number;
}

export type Stmt =
  | { kind: 'decl'; line: number; name: string; init: Expr | CallExpr }
  | { kind: 'assign'; line: number; name: string; value: Expr | CallExpr }
  | { kind: 'call'; line: number; call: CallExpr }          // f(x); free(p);
  | { kind: 'return'; line: number; value: Expr | CallExpr }
  | { kind: 'if'; line: number; cond: Expr; thenBlock: Stmt[]; elseBlock: Stmt[] }  // else 없으면 []
  | { kind: 'while'; line: number; cond: Expr; body: Stmt[] };

export interface FunctionDef { name: string; params: string[]; line: number; body: Stmt[] }
export interface Program { functions: FunctionDef[] }   // main 포함. 방 목록 = 이 순서

export interface SourceError { line: number; message: string }   // 영어 메시지
export type Result<T> = { ok: true; value: T } | { ok: false; error: SourceError };
```

`if`에 `else`가 없으면 `elseBlock`은 빈 배열이다. 이것이 중요하다. Resume이 `else` 유무와 상관없이 같은 상태를 만들게 하려고, 조건이 거짓이면 항상 `else` 칸을 쌓기 때문이다 (아래 Step 알고리즘).

### `interp/parser.ts`

```ts
export function parseProgram(source: string): Result<Program>;
```

- 토큰화(`int`, 식별자, 숫자, 기호, `//` 주석)는 같은 파일의 내부 함수다. 토큰마다 줄 번호를 가진다.
- 문법은 문장 → 식(우선순위 두 단계: 비교 < 덧셈 < 곱셈) 순서의 재귀 하강이다.
- 파싱 뒤 검사 한 번: ① `main` 존재, ② 호출 대상이 `malloc`/`free`/정의된 함수이고 인수 개수가 맞음, ③ `malloc`은 오른쪽 변, `free`는 문장으로만, ④ 함수 이름 중복 없음, ⑤ 함수 본문 마지막 문장이 `return`, ⑥ 한 줄에 문장 시작이 둘 이상이 아님.
- 모든 오류는 `{ line, message }`로 돌려준다. 던진 예외는 `parseProgram` 안에서 잡아 `Result`로 바꾼다. 밖으로 예외가 나가지 않는다 (Req 4.5).

### `interp/interpreter.ts`

```ts
export const MAX_STEPS = 10_000;        // Req 4.7
export const MAX_CALL_DEPTH = 100;

export function initialSnapshot(program: Program): Snapshot;           // Step 0
export function step(prev: Snapshot, program: Program): Snapshot;      // prev.status === 'running' 일 때만
export function peekNextLine(s: Snapshot, program: Program): number | null | 'unresolvable';
export function validateSnapshot(s: Snapshot, program: Program): string | null;   // 문제 있으면 영어 사유
```

- `step`은 `prev`를 바꾸지 않는다. 항상 새 동결 Snapshot을 돌려준다.
- `peekNextLine`은 "이 상태에서 다음에 실행할 문장의 줄"을 **Snapshot에 저장하지 않고** 프로그램에서 계산한다. `terminated`면 `null`, 위치가 프로그램에 없으면 `'unresolvable'`.
- `validateSnapshot`은 모든 프레임의 함수가 프로그램에 있고 모든 `cont` 항목이 풀리는지 검사한다 (Req 9.7).

### `session.ts`

```ts
export interface Session {
  readonly source: string;               // 이 로그를 만든 소스 텍스트
  readonly program: Program;             // source를 파싱한 결과
  readonly log: readonly Snapshot[];     // Snapshot_Log. log[k] = k번 Step을 실행한 직후 상태
  readonly selected: number;             // Timeline_Bar가 가리키는 Step 번호
  readonly notice: string | null;        // Req 9.9의 영어 한 줄
}

export interface ResumeReport {
  firstChangedLine: number;
  kept: number;            // 유지한 Snapshot 수 (0번부터 s번까지)
  dropped: number;         // 버린 Snapshot 수
  restarted: boolean;
  reason: string | null;   // 다시 시작한 이유 (영어)
}

export interface Controller {
  createSession(source: string): Result<Session>;
  advance(s: Session): Session;                              // 7.1, 8.4
  runToEnd(s: Session): Session;                             // 7.2
  reset(s: Session, source: string): Result<Session>;        // 7.4
  select(s: Session, n: number): Session;                    // 8.2. stepFn을 부르지 않는다
  resume(s: Session, newSource: string): Result<{ session: Session; report: ResumeReport }>;  // 9.x
}

export function createController(stepFn?: typeof step): Controller;
export function firstChangedLine(oldSource: string, newSource: string): number | null;
```

`createController(stepFn)`의 `stepFn` 주입은 테스트에서 `step` 호출 횟수를 세기 위한 것이다 (Req 8.3, 11.5). 앱은 기본값(`step`)을 쓴다. `Controller`의 모든 함수는 인수로 받은 `Session`을 바꾸지 않고 새 `Session`을 돌려준다.

### `map-model.ts` (순수)

```ts
export interface MapModel {
  rooms: { name: string; col: number; row: number; active: boolean }[];
  resident: { room: string } | null;       // 호출 스택이 비면 null (종료 후)
  items: { blockId: number; room: string; slot: number; leak: boolean; tooltip: string }[];
}
export function buildMapModel(s: Snapshot, roomNames: readonly string[]): MapModel;
```

"무엇을 어디에 그릴지"를 순수 함수로 빼 두면 Req 5, 6의 대부분을 Phaser 없이 Node에서 테스트할 수 있다. Phaser Scene은 이 모델을 그리는 일만 한다.

> Req 5.7은 "Snapshot 하나만 입력"이라고 쓴다. 방 이름 목록은 상태가 아니라 프로그램에서 오는 정적 배치 정보이므로 `setRooms(names)`로 따로 넘긴다(소스가 바뀔 때만). 실행 상태는 `showSnapshot(snapshot)` 하나로만 들어간다. 이 해석에 이의가 있으면 알려 달라.

### `map-scene.ts`, `map-view.tsx`

```ts
export class MapScene extends Phaser.Scene {
  setRooms(names: readonly string[]): void;
  showSnapshot(s: Snapshot): void;       // buildMapModel → 그리기. Scene 준비 전이면 보관했다가 create()에서 그림
}
```

그리기 방식: 캔버스 640×420. 방은 200×150 둥근 사각형 + `name()` 글자, 열 3개 격자. 현재 함수 방은 파란 계열, 나머지는 어두운 회색(Req 5.6). 주민은 현재 방 안의 주황 원 하나(Req 5.3, 5.4). 힙 블록은 방 아래쪽 줄의 작은 사각형, 누수는 빨강 + `LEAK` 글자(Req 6.3). 누수 물건에 `pointerover`를 달아 툴팁 글자(`block #2 · 32 bytes · line 22`)를 보인다(Req 6.4). 매번 `children.removeAll(true)` 후 다시 만든다. 프레임마다 도는 루프가 아니라 Snapshot이 바뀔 때만 그리므로 S7은 해당 없다. 스프라이트와 애니메이션은 쓰지 않는다(Req 5.8).

`map-view.tsx`는 `useEffect`에서 `new Phaser.Game({ type: Phaser.AUTO, parent, width: 640, height: 420, scene })`를 만들고 정리 함수에서 `game.destroy(true)`를 부른다(React StrictMode의 이중 마운트 대비).

### `editor.tsx`

CodeMirror 6 `EditorView`를 `useRef`로 한 번 만들고(`basicSetup`, `updateListener`), 텍스트가 바뀌면 전체 문자열을 `onChange`로 올린다(Req 3.2). 강조 줄은 `StateEffect` + `StateField<DecorationSet>`로 `Decoration.line`을 하나 건다(Req 3.3). 텍스트는 Editor가 소유하고(Session.source와 다를 수 있다), 다르면 앱이 "Editor has unapplied edits" 표시를 띄운다.

### `app.tsx`

화면 문구는 영어다(Req 7.5): 버튼 `Step`, `Run to end`, `Reset`, `Resume with edits`, 시간 막대, 상태 줄(`Step 12 / 30 · running`), 오류 띠(`Line 9: Division by zero`), 알림 한 줄, 벤치 버튼 `Run 100 rewinds`. 한 걸음·끝까지 버튼은 **선택된 Snapshot**의 `status`가 `running`이 아니면 비활성이다(Req 7.3).

### `bench.ts`

```ts
export interface RewindBench { count: number; medianMs: number; minMs: number; maxMs: number; totalMs: number }
export function runRewindBench(ctrl: Controller, full: Session, show: (s: Snapshot) => void, count: number): RewindBench;
```

전체 로그가 있는 Session에서 `select` → `show` 호출까지를 `performance.now()`로 잰다. 아래 "측정" 절 참고.

## Data Models

### Snapshot

```ts
export type Status = 'running' | 'terminated' | 'error';

export interface HeapBlock {
  id: number;            // 1부터. 재사용 없음
  size: number;
  freed: boolean;
  allocLine: number;     // 할당한 소스 줄
  allocFn: string;       // 할당한 함수 (Map에서 어느 방에 놓을지)
}

export type BlockRef = { line: number; branch: 'body' | 'then' | 'else' };
// 'body' 이고 line === 함수 정의 줄이면 함수 본문. 그 밖에는 line 의 if/while 문의 칸

export type ContItem =
  | { kind: 'seq'; owner: BlockRef; index: number }   // 그 칸에서 다음에 실행할 문장 번호
  | { kind: 'loop'; line: number };                   // 칸이 끝나면 이 줄의 while을 다시 평가

export type PendingTarget =
  | { kind: 'decl'; name: string }
  | { kind: 'assign'; name: string }
  | { kind: 'return' }
  | { kind: 'discard' };

export interface Frame {
  fn: string;
  vars: Record<string, number>;
  cont: ContItem[];                  // 끝이 맨 위
  pending: PendingTarget | null;     // 이 프레임이 호출한 함수의 반환값을 받을 곳
}

export interface Snapshot {
  readonly step: number;                    // 실행한 Step 수 = 로그 안의 위치
  readonly status: Status;
  readonly frames: readonly Frame[];        // [0] = main, 마지막 = 현재 함수
  readonly heap: readonly HeapBlock[];
  readonly nextBlockId: number;
  readonly returnValue: number | null;      // terminated 일 때 main의 반환값
  readonly error: SourceError | null;       // error 일 때
}
```

핵심 설계: **Snapshot에는 프로그램 구조에서 파생된 값(다음 줄, 칸 길이)을 저장하지 않는다.** `cont`는 `{칸 식별자, 번호}`만 가지고, 칸이 끝났는지는 프로그램을 보고 판단한다. 그래서 소스가 바뀌어도 "수정 줄 앞 Step의 Snapshot"이 새 소스의 처음부터 실행 결과와 정확히 같아진다(Resume 속성, Req 9.11). 모든 값이 평범한 JSON 값이라 `structuredClone`, `deepStrictEqual`, `JSON.stringify`가 그대로 동작한다.

### Snapshot_Log와 Step 번호

- `log[0]`은 `initialSnapshot(program)`이다. `main` 프레임 하나, `cont = [{seq, owner:{line: main.line, 'body'}, index 0}]`.
- `log[k]`는 Step k를 실행한 직후 상태다. 요구사항의 "Step 직전 상태" 정의와 같다. Step k+1을 실행하기 직전 상태가 `log[k]`이기 때문이다. 현재 상태는 `log[log.length - 1]`.
- 오류가 나면 Step 번호는 1 늘고, 상태는 직전과 같고 `status: 'error'`, `error`만 채운 Snapshot이 로그 끝에 붙는다. 이 Snapshot의 다음 줄은 오류가 난 문장의 줄이다.
- `Session.selected`는 `0 ≤ selected ≤ log.length - 1`. 새 로그가 만들어질 때 불변식을 유지한다.

### 메모리 추정

예제를 가장 깊이 들어간 지점(main → fill → square)에서 JSON으로 직렬화하면 프레임 3개(각 약 150 B), 힙 블록 2개(각 약 80 B), 머리 필드(약 100 B)로 **약 0.7 KB**다. V8 객체 헤더·속성 맵 부담을 3~4배로 잡으면 **Snapshot 하나 약 1~3 KB**, 평균은 그 절반이다. 예제는 약 30 Step이므로 로그 전체는 **약 31개, 100 KB 미만**으로 추정한다. 한도 10,000 Step에서도 최대 약 20 MB다. 구현 후 `JSON.stringify(s).length` 합과 Chrome 메모리 스냅샷으로 실제 값을 재서 `results.md`에 적는다(Req 12.2).

### 예제 프로그램 (`example-program.ts`의 `EXAMPLE_SOURCE`)

```c
int square(int n) {
  int result = n * n;
  return result;
}

int fill(int count) {
  int block = malloc(16);
  int i = 0;
  int sum = 0;
  int sq = 0;
  while (i < count) {
    sq = square(i);
    sum = sum + sq;
    i = i + 1;
  }
  free(block);
  return sum;
}

int main() {
  int total = fill(3);
  int lost = malloc(32);
  if (total > 4) {
    total = total - 1;
  } else {
    total = total + 1;
  }
  return total;
}
```

Req 3.4 점검: `main`에서 시작한다. 함수 호출이 있다(`fill(3)`, `square(i)`). `if`가 하나(23줄), `while`이 하나(11줄), `malloc`이 둘(7줄, 22줄), `free`가 하나(16줄)다. 7줄의 블록 1은 16줄에서 해제되고, 22줄의 블록 2(`lost`, 32 bytes)는 해제되지 않는다. 따라서 종료 상태의 누수는 **정확히 하나**다(Req 6.5). 모든 줄은 지원 문법 안이다.

실행 결과: `fill(3)` = 0 + 1 + 4 = 5, `total > 4`가 참이라 `total = 4`, `main`은 4를 반환한다. Step 수는 `main` 호출 1, `fill` 25(머리 4, `while` 판정 4, 반복 3회 × 5, `free` 1, `return` 1), `main` 나머지 4(`lost`, `if`, 대입, `return`)로 **30 Step**이다(구현 때 테스트로 확정). 반복 한 번의 5 Step은 `sq = square(i)`(호출), `square`의 2줄과 `return`(반환값을 `sq`에 쓰는 것까지 이 Step), `sum`, `i`다. 이 예제는 Step 수가 작아서 되감기 측정(Req 8.6)의 "전체 Step 수"는 31개 Snapshot이다.

### Step 알고리즘

`step(prev, program)`은 다음 순서로 동작한다. 한 Step은 문장 하나(또는 `while`/`if`의 조건 판정 하나)를 실행한다.

1. `prev.step >= MAX_STEPS`이면 `error`로 멈춘다(`Step limit exceeded (10000)`, Req 4.7).
2. `draft = structuredClone(prev)`. `draft.step += 1`.
3. **문장 꺼내기(`takeNext`)**: 맨 위 프레임의 `cont`를 끝에서부터 본다.
   - `seq`: 프로그램에서 `owner` 칸을 찾는다. `index < 칸 길이`면 그 문장을 꺼내고 `index++`. 아니면 그 항목을 pop하고 계속한다.
   - `loop`: pop하고, 그 줄의 `while` 문을 꺼낸다(조건을 다시 평가하는 Step).
4. **문장 실행** (오류는 `RuntimeError`를 던져 6번에서 처리):

   | 문장 | 동작 |
   |---|---|
   | `decl` / `assign` / `return` 의 오른쪽이 식 | 식을 계산한다. 변수 없음 → 오류, 0으로 나누기 → 오류. `decl`은 같은 이름이 있으면 오류. 값을 변수에 쓴다 |
   | `decl`/`assign`/`return`/`call` 의 오른쪽이 `malloc(n)` | `n > 0` 확인. `{id: nextBlockId++, size: n, freed: false, allocLine: 줄, allocFn: 프레임 fn}`을 `heap`에 더하고 id를 값으로 쓴다 |
   | `free(p)` | 블록이 없거나 이미 `freed`면 오류(`Invalid free of block #p`, `Double free of block #p`). 아니면 `freed = true` |
   | 사용자 함수 호출 | 깊이 `MAX_CALL_DEPTH` 확인. 호출한 프레임의 `pending`을 문장 종류(`decl`/`assign`/`return`/`discard`)로 채운다. 인수를 계산해 새 프레임 `{fn, vars: 매개변수 바인딩, cont: [{seq, owner:{line: 정의 줄,'body'}, index 0}], pending: null}`을 쌓는다. `decl`은 이 시점에 이름 중복을 확인한다 |
   | `return` | 값(또는 호출)을 계산해 `returnFrom(draft, v)`를 부른다 |
   | `if` | 조건이 참이면 `{seq, {line,'then'}, 0}`, 거짓이면 `{seq, {line,'else'}, 0}`을 쌓는다. `else`가 없어도 쌓는다(빈 칸으로 풀림) |
   | `while` | 조건이 참이면 `{loop, line}`을 쌓고 그 위에 `{seq, {line,'body'}, 0}`을 쌓는다. 거짓이면 아무것도 쌓지 않는다 |

5. `returnFrom(draft, v)`: 맨 위 프레임을 pop한다. 프레임이 없으면 `status = 'terminated'`, `returnValue = v`. 있으면 아래 프레임의 `pending`을 처리한다(`decl`/`assign`: 변수에 쓰기, `return`: 같은 `v`로 `returnFrom`을 한 번 더, `discard`: 버림) 하고 `pending = null`. 이 처리가 `return` 문의 **같은 Step 안**에서 일어난다.
6. 오류가 나면 `draft`를 버리고 `prev`의 복제본에 `step = prev.step + 1`, `status = 'error'`, `error = {line, message}`를 넣는다.
7. `deepFreeze(draft)`를 돌려준다.

종료는 `main`의 `return`이 실행될 때다. 모든 함수 본문의 마지막 문장이 `return`이라는 파서 규칙 때문에 "칸이 끝나서 함수가 끝나는" 경로는 없다. Req 4.8의 "main의 끝"을 이렇게 해석한다. 종료 Snapshot의 `heap`에서 `freed === false`인 블록이 누수 목록이다.

`peekNextLine(s, program)`: `s.status === 'terminated'`면 `null`. 맨 위 프레임의 `cont`를 `takeNext`와 같은 순서로 끝에서부터 **pop하지 않고** 훑는다. 함수나 칸을 못 찾거나 모든 항목이 끝났으면 `'unresolvable'`. `step`이 꺼낼 문장의 줄과 항상 같다.

### Rewind 경로 (Step 호출 없음)

```mermaid
sequenceDiagram
  participant U as Timeline_Bar
  participant A as app.tsx
  participant C as controller.select
  participant M as MapScene
  U->>A: onChange(n)
  A->>C: select(session, n)
  Note over C: log[n] 읽기만. stepFn 호출 없음
  C-->>A: 새 Session (selected = n)
  A->>M: showSnapshot(session.log[n])
  A->>A: Editor 강조 줄 = peekNextLine(log[n], program)
```

`select`는 `n`을 `[0, log.length - 1]`로 제한하고 `{...session, selected: n}`을 돌려준다. 로그는 같은 배열 참조를 그대로 둔다. 되감은 뒤 `advance`를 누르면 `log.slice(0, selected + 1)`에 `step(log[selected])` 하나를 붙인다(Req 8.4). 

### Resume 알고리즘

입력은 이전 `Session`(`source`, `program`, `log`)과 새 소스 텍스트다.

1. `L = firstChangedLine(old.source, newSource)`. 줄(`\n`) 단위로 비교해 처음 다른 줄의 번호(1부터). 한쪽이 먼저 끝나면 짧은 쪽 길이 + 1. 두 텍스트가 같으면 `null`이고, `resume`은 "No changes" 알림만 돌려준다(Req 9.1).
2. 새 소스를 `parseProgram`한다. 실패하면 `{ ok: false, error }`를 돌려주고 **Session을 바꾸지 않는다**(Req 9.6).
3. **분기 지점 s** = 이전 로그에서 다음 중 하나를 만족하는 **가장 작은 k**:
   - `old = peekNextLine(log[k], oldProgram)`, `neu = peekNextLine(log[k], newProgram)`라 할 때 `neu === 'unresolvable'` 이거나 `old !== neu` 이거나 (`old !== null` 이고 `old >= L`)
   - 또는 Step k+1이 사용자 함수 호출 문장이고, 그 함수의 매개변수 목록이 이전/새 프로그램에서 다름(호출이 매개변수를 정의에서 읽기 때문)
   
   없으면 `s = 없음`.
   
   > **구현 중 변경 (2026-11-24, 작업 4):** 조건 `old >= L`은 뺐다. 예제는 `main`이 파일 맨 끝(20줄)에 있어서 Step 0의 다음 줄(21)이 `fill`, `square` 안의 어떤 수정 줄보다 크다. 그래서 이 조건이 있으면 `main` 위쪽 수정은 모두 처음부터 다시 실행된다. 대신 "Step k+1이 실행할 문장을 이전·새 프로그램에서 꺼내 비교해 다르면"(단순 문장은 AST 전체, `if`/`while`은 종류·줄·조건)을 쓴다. Property 10(처음부터 실행과 같음)은 이 규칙으로 300회 통과한다. `s = 0`이면 `validateSnapshot(log[0])`의 사유를 먼저 쓴다.
   >
   > Req 9.2는 "줄이 L 이상인 문장을 처음 실행하는 Step"이라고 쓴다. 위 정의는 그 Step이거나 그보다 **앞선** Step이다. 수정 줄 앞의 문장이어도 새 구조에서 다음 문장이 달라지면(예: 블록 끝에 줄이 추가됨) 이어서 실행한 결과가 처음부터 실행한 결과와 달라지기 때문이다. 9.3~9.8은 그대로 만족하고 9.11의 일치 속성이 성립하도록 하는 보수적 해석이다.
4. 경우에 따라:

   | 경우 | 동작 | 요구사항 |
   |---|---|---|
   | `s = 없음` | 로그 전체 유지. 마지막 Snapshot에서 새 프로그램으로 이어서 실행 | 9.4 |
   | `s = 0` | 로그를 `[initialSnapshot(newProgram)]`로 줄이고 처음부터 실행. 이유: `The first changed statement runs at step 0` | 9.5 |
   | `validateSnapshot(log[s], newProgram)`가 사유를 돌려줌 | 로그를 `[initialSnapshot(newProgram)]`로 줄이고 처음부터 실행. 이유: 그 사유(예: `Function "square" no longer exists`) | 9.7 |
   | 그 밖 | `log[0..s]` 유지, 뒤는 버림. `log[s]`에서 `newProgram`으로 이어서 실행 | 9.3 |

5. "이어서 실행"은 `runToEnd`(종료·오류·10,000 Step 한도까지)다. 이어서 실행하기 전 마지막 Snapshot이 이미 `terminated`/`error`면 더 실행하지 않는다.
6. 결과 `Session`: `source = newSource`, `program = newProgram`, `selected = s`(재시작이면 0, `s = 없음`이면 이전 로그의 마지막 번호), `notice`는 `ResumeReport`로 만든 영어 한 줄. 예: `Kept 12 snapshots, dropped 18 (first changed line 13).` / `Restarted from step 0: Function "square" no longer exists.` (Req 9.9)

줄 번호 이동은 보정하지 않는다(Req 9.10). 수정 줄 앞의 줄 번호는 같고, 그 뒤 줄은 새 프로그램에서 다시 해석되므로 별도 보정이 없어도 `log[0..s]`의 위치는 새 소스와 일치한다. 줄을 끼워 넣어 **뒤 줄이 밀리는 경우**에는, 호출 스택 안에 아직 끝나지 않은 칸이 밀린 줄을 가리키면 `validateSnapshot`이 실패해 재시작한다. 한계는 results.md의 기준 2(Req 13.2)에 적는다.

사례별 기대 동작(Req 13.1): 현재 지점 뒤 줄 수정 → 유지 후 이어서. 이미 실행한 줄 수정 → s가 그 줄을 처음 실행한 Step이라 그 앞까지 유지. 한 번도 실행하지 않은 함수 수정 → `s = 없음`, 전체 유지. 파싱 실패 → 변화 없음, 오류 표시. 호출 스택 함수 삭제 → `validateSnapshot` 실패로 재시작.

### 측정 (results.md에 쓸 값을 얻는 방법)

| 값 | 얻는 방법 |
|---|---|
| 설치부터 첫 화면까지(Req 2.5, 14.1) | `time pnpm install`, `pnpm dev`의 `ready in … ms` 로그, 브라우저에서 예제가 보이기까지 스톱워치. 명령 목록을 그대로 적는다 |
| Rewind 시간 하나(Req 8.5) | `app.tsx`의 `onChange`에서 `t0 = performance.now()` → `select` → `showSnapshot` 반환 직후 `t1`. 마지막 값을 화면 한쪽에 `Last rewind: 0.2 ms`로 표시 |
| 100번 연속 Rewind의 중앙값(Req 8.6) | 버튼 `Run 100 rewinds`: 먼저 예제를 끝까지 실행한 Session을 만들고 `runRewindBench`가 `i % log.length`번을 100번 선택하며 각 호출을 잰다. 결과 `median / min / max / total`을 화면에 표시하고 사람이 `results.md`에 옮긴다. 브라우저 타이머 해상도(Chrome 약 0.1 ms)가 있으므로 `total / 100`도 같이 적는다. Phaser가 실제 화면을 칠하는 시간은 다음 프레임이므로 이 값은 "그리기 요청까지"의 시간이다 |
| Step 수, Snapshot 크기(Req 12.2) | 테스트 한 개가 `log.length - 1`과 `JSON.stringify` 길이 평균·최댓값을 `node:test` 출력(`t.diagnostic`)으로 낸다 |
| 줄 수(Req 15.4) | `wc -l src/interp/*.ts`와 `wc -l src/*.test.ts` |
| Hour_Log(Req 15.3, 18.4) | `results.md`의 표에 작업 하나를 끝낼 때마다 시작·끝 시각과 걸린 시간을 한 줄씩 더한다. 같은 내용을 커밋 메시지 본문(작업 번호, 확인 방법)에도 적는다(Req 10.12). 계획 시간의 2배를 넘으면 그 줄에 사유와 줄인 범위를 적는다(Req 18.3) |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

속성 검사에 쓰는 입력은 두 가지다. **예제 소스**(`EXAMPLE_SOURCE`)와 **변형 소스**(예제의 숫자 리터럴 바꾸기, 연산자 바꾸기, 한 줄 지우기, 한 줄 복제, 지원 문법의 줄 끼워 넣기, 무작위 문자열 섞기를 시드 고정 난수로 적용한 것)다. 파싱에 실패한 변형은 오류 속성(Property 5)에만 쓰고, 나머지 속성은 파싱에 성공한 소스에서 확인한다. `while (1)` 같은 무한 반복도 변형에 넣어 10,000 Step 한도를 지나가게 한다.

### Property 1: 결정적 실행

*For any* 파싱에 성공한 소스 텍스트와 *for any* Step 번호 n(0 ≤ n ≤ 로그 마지막 번호), 프로그램을 처음부터 `step`으로 n번 실행해 얻은 Snapshot은 같은 소스에서 만든 `log[n]`과 깊은 비교로 같다.

**Validates: Requirements 4.4, 4.9**

### Property 2: 로그 모양

*For any* 파싱에 성공한 소스를 끝까지 실행한 로그에서, 모든 k에 대해 `log[k].step === k`이고, 로그 길이는 10,001 이하이며, 마지막 Snapshot을 뺀 모든 Snapshot의 `status`는 `running`이다. 10,000 Step을 넘기는 소스의 마지막 Snapshot은 `error`이고 메시지에 `Step limit exceeded`가 들어 있다.

**Validates: Requirements 4.3, 4.7**

### Property 3: 힙 블록 불변식과 누수 목록

*For any* 끝까지 실행한 로그에서, 블록 id는 서로 다르고 1부터 순서대로 늘며, 한 블록의 `freed`는 `false`에서 `true`로만 바뀌고 되돌아가지 않으며, `terminated` Snapshot의 누수 목록(`freed === false`인 블록)은 마지막 Snapshot의 `heap`에서 해제되지 않은 블록과 같다. 예제 소스의 `terminated` Snapshot은 누수가 정확히 하나다.

**Validates: Requirements 4.2, 4.8, 6.5**

### Property 4: Snapshot 불변성

*For any* 파싱에 성공한 소스와 로그 안의 *any* running Snapshot `p`에 대해, `step(p)`을 호출한 뒤에도 `p`는 호출 전에 `JSON`으로 떠 둔 값과 같고, `p`와 `step(p)`의 결과는 깊은 `Object.isFrozen`이다.

**Validates: Requirements 8.7, 4.3**

### Property 5: 오류는 값으로 돌려준다

*For any* 문자열(변형 소스와 무작위 조각 포함), `parseProgram`은 예외를 던지지 않고 `ok`이거나 `line ≥ 1`인 정수와 비어 있지 않은 영어 메시지를 가진 `error`다. `ok`인 프로그램을 끝까지 실행해도 예외가 나지 않고, 마지막 Snapshot의 `status`는 `terminated` 또는 `error`이며 `error`일 때 `error.line ≥ 1`이다.

**Validates: Requirements 4.5, 4.6**

### Property 6: 되감기 왕복, Step 호출 없음

*For any* 끝까지 실행한 `Session`과 *any* 인덱스 열 `n1, n2, …, nk`에 대해, 순서대로 `select`하면 매번 결과의 `log[selected]`가 `log[ni]`와 **같은 참조**이고(로그를 다시 만들지 않는다), 주입한 `stepFn`의 호출 횟수는 로그를 만들 때의 횟수에서 늘지 않는다. 특히 `select(n)` 뒤 `select(m)`의 Snapshot은 `log[m]`이다.

**Validates: Requirements 8.2, 8.3, 8.8**

### Property 7: 되감은 뒤 한 걸음은 로그를 자른다

*For any* 끝까지 실행한 `Session`과 *any* `n < log.length - 1`에 대해, `advance(select(session, n))`의 로그는 이전 `log[0..n+1]`과 깊은 비교로 같고 길이가 `n + 2`이며 `selected === n + 1`이다.

**Validates: Requirements 8.4, 7.1**

### Property 8: 처음 바뀐 줄

*For any* 두 소스 텍스트 `A`, `B`에 대해, `firstChangedLine(A, B)`는 `A === B`일 때만 `null`이다. 아니면 값 `L`에 대해 `A`와 `B`의 앞 `L - 1`줄은 같고, `L`번째 줄은 서로 다르거나 둘 중 한쪽에만 있다.

**Validates: Requirements 9.1**

### Property 9: Resume이 유지하는 접두사

*For any* 끝까지 실행한 `Session`과 파싱에 성공하는 *any* 변경 소스에 대해, `resume`의 `ResumeReport`는 `kept + dropped === 이전 로그 길이`를 만족한다. 재시작이 아니면 새 로그의 앞 `kept`개 Snapshot은 이전 로그의 같은 번호 Snapshot과 깊은 비교로 같고, 이전 로그에서 번호가 `kept - 1`보다 작은 모든 Snapshot k에서 `peekNextLine`은 이전·새 프로그램에서 같고 `L`보다 작다(또는 `null`). 재시작이면 새 로그의 시작은 `initialSnapshot(newProgram)`이고 `reason`은 비어 있지 않다.

**Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.7, 9.8, 9.9**

### Property 10: Resume 결과는 처음부터 실행과 같다

*For any* 소스 `T`와 파싱에 성공하는 *any* 변경 `T'`에 대해, `T`의 전체 로그에서 `resume(T → T')`한 결과 로그는 `T'`를 처음부터 끝까지 실행한 로그와 깊은 비교로 **전체가 같다**. (`T'`로 처음부터 s Step을 실행한 상태가 `T`의 s번 Snapshot에서 이어서 만든 상태와 같다는 요구사항 9.11의 일반형이다. 오류 종료와 한도 초과 종료도 포함한다.)

**Validates: Requirements 9.11, 9.3, 9.4**

### Property 11: 파싱 실패는 Session을 바꾸지 않는다

*For any* `Session`과 파싱에 실패하는 *any* 새 소스에 대해, `resume`과 `reset`은 `ok: false`와 `line ≥ 1`의 오류를 돌려주고 인수로 받은 `Session`은 비교 전과 같은 참조·같은 값이다.

**Validates: Requirements 9.6, 4.5**

### Property 12: Map 모델 불변식

*For any* 파싱에 성공한 소스의 실행 로그에 있는 *any* Snapshot `s`와 방 이름 목록(프로그램의 함수 순서)에 대해 `buildMapModel(s, rooms)`는 다음을 모두 만족한다. 방 수는 함수 수와 같다. `status !== 'terminated'`이면 `resident`는 정확히 하나이고 그 방은 `s.frames` 맨 위 프레임의 함수이며 그 방만 `active`다. `terminated`이면 `resident`는 `null`이고 `active` 방은 없다. 해제되지 않은 모든 블록은 `allocFn` 방에 물건 하나로 나타나고 해제된 블록은 나타나지 않는다. `leak: true`인 물건은 `terminated`일 때만 있고, 그 물건의 `tooltip`은 블록 id, 크기, `allocLine`을 모두 포함한다.

**Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4**

## Error Handling

| 상황 | 처리 | 사용자에게 보이는 것 |
|---|---|---|
| 지원하지 않는 문법, 줄 규칙 위반 | `parseProgram`이 `{ok:false, error:{line, message}}`. 예외는 파서 안에서만 던지고 잡는다 | 오류 띠 `Line 7: Expected ';'`. 실행을 시작하지 않음. Session 변화 없음 |
| 런타임 오류: 0으로 나누기, 선언 안 된 변수, 이중 선언, 잘못된 `free`, `malloc` 크기 ≤ 0, 호출 깊이 100 초과 | `step`이 `status: 'error'` Snapshot을 돌려줌. 직전 상태 유지 | 오류 띠 + Editor에서 해당 줄 강조. 한 걸음·끝까지 비활성. 되감기는 가능 |
| Step 10,000 초과 | 같은 방식으로 `Step limit exceeded (10000)` | 같음 |
| `resume` 중 새 소스 파싱 실패 | `ok:false` 반환, 아무것도 바꾸지 않음 | 오류 띠 |
| `resume`에서 변화 없음 | 알림 `No changes` | 알림 한 줄 |
| `resume`에서 위치를 못 맞춤(`validateSnapshot` 실패, `s = 0`) | 처음부터 다시 시작. 이유를 알림에 포함 | `Restarted from step 0: …` |
| 시간 막대 값이 범위 밖 | `select`가 `[0, log.length-1]`로 제한 | 없음 |
| Phaser 초기화 실패(WebGL 없음) | `Phaser.AUTO`가 Canvas로 대체. 그래도 실패하면 `map-view.tsx`가 `Map failed to start` 문구만 보이고 Editor와 해석기는 계속 동작 | 문구 한 줄 |
| 해석기 내부 불변식 위반(예: `cont`가 비었는데 문장을 꺼냄) | 일반 `Error`를 던져 테스트에서 드러나게 한다. `step`은 이를 오류 Snapshot으로 바꾸지 않는다 | 개발 중에만 보임 |

사용자에게 보이는 영어 메시지는 `SourceError.message`와 알림 문자열 두 곳에서만 만든다.

## Testing Strategy

### 접근

해석기, 파서, 세션, 맵 모델은 순수 함수이므로 입력이 넓고 보편 속성이 있어 **속성 기반 테스트**가 맞다. 반대로 CodeMirror 연결, Phaser 그리기, 버튼 비활성, 화면 문구는 UI 렌더링이라 속성 기반 테스트를 쓰지 않는다. 그 부분은 사람이 브라우저에서 확인하는 **수동 스모크 목록**(아래)으로 검증한다. 요구사항 1, 2, 10, 12~18은 설정·절차·문서 요구라 테스트 대상이 아니다.

### 도구

- 테스트 실행: `pnpm test` = `node --test "src/**/*.test.ts"`. 감시 모드 없이 한 번 실행하고 끝난다(Req 11.7). 글롭 동작은 시작 시 확인한다.
- 단언: `node:assert/strict`(`deepStrictEqual`, `equal`). 단언이 없는 테스트는 쓰지 않는다(Q4).
- 속성 기반: **`fast-check`는 승인 전이므로 기본은 폴백**이다. `mulberry32(seed)` 의사 난수로 소스를 변형하고(시드 고정, 실패 시 시드와 소스를 메시지에 출력), 속성당 **최소 100회**(변형 소스 수) 반복한다. 승인되면 `fc.assert(fc.property(...), { numRuns: 100 })`로 바꾸되 속성과 태그는 그대로다. 속성 기반 테스트를 직접 처음부터 만들지는 않는다는 원칙은, 폴백이 "변형 생성기 + 반복문"으로 얇다는 점에서 지킨다. 승인 여부는 작업 시작 때 사람에게 묻는다.
- 각 속성은 테스트 **하나**로 구현하고 주석 태그를 단다. 형식: `// Feature: codemirror-spike, Property 10: Resume 결과는 처음부터 실행과 같다` 
- 변형 소스 중 파싱에 성공한 것이 100개 미만이면 시드를 바꿔 100개를 채운다.

### 테스트 파일별 내용

| 파일 | 예시 기반(단위) 테스트 | 속성 |
|---|---|---|
| `parser.test.ts` | 예제가 파싱됨. 예제 AST가 Req 3.4의 구성(호출, `if`, `while`, `malloc` 2, `free` 1)을 가짐. 지원 밖 문법(`for`, 포인터, 한 줄 두 문장, 마지막 문장이 `return` 아님, 호출이 식 한가운데)마다 줄 번호와 메시지가 나옴 | 5(파싱 부분) |
| `interpreter.test.ts` | 예제 Step 수 = 30, 마지막 Snapshot `terminated`, `returnValue === 4`. 0으로 나누기, 이중 `free`, 없는 변수, `while (1)` 한도 초과 각각의 오류 줄. 종료 Snapshot에서 해제되지 않은 블록 정확히 하나(Req 11.4). `src/interp/*.ts`가 `react`, `phaser`, `codemirror`, `node:` import를 하지 않음. Snapshot 크기 진단 출력 | 1, 2, 3, 4, 5 |
| `session.test.ts` | 한 걸음, 끝까지, 처음으로. 카운터 `stepFn`으로 `select` 호출 시 호출 횟수 0(Req 11.5). Resume 다섯 경우를 각각 하나씩(Req 11.6): 이미 실행한 줄 수정 → 접두사 유지(9.3), 실행되지 않은 함수 수정 → 전체 유지(9.4), 처음 문장 수정 → `s = 0` 재시작(9.5), 파싱 실패 → 변화 없음(9.6), 호출 스택의 `square` 삭제 → 재시작(9.7). 블록 끝에 줄을 끼워 넣는 경우(위 구조 변화 사례)가 처음부터 실행과 같음 | 6, 7, 8, 9, 10, 11 |
| `map-model.test.ts` | 예제 종료 Snapshot에서 누수 물건 하나와 툴팁 문자열. 호출이 일어나는 Step에서 `resident`의 방이 바뀜 | 12 |

### 수동 스모크 목록 (UI, 한 번 확인하고 `results.md`에 체크)

`pnpm dev` 후 첫 화면에 Editor와 Map이 같이 보임 · 한 걸음마다 Editor 강조 줄과 주민이 같이 움직임 · 시간 막대를 끌면 즉시 바뀜 · 누수 물건에 마우스를 올리면 툴팁 · 코드를 고치고 `Resume with edits`를 누르면 알림 한 줄 · 일부러 문법 오류를 넣으면 오류 띠만 뜨고 상태가 그대로 · 한 걸음·끝까지가 종료 후 비활성. `pnpm exec tsc --noEmit`이 오류 없이 끝나는지도 같은 목록에서 확인한다(Req 1.8).

## 작업별 시간 예산

한 사람이 하루 8시간씩 2일(총 16시간)을 쓴다고 가정한다. 예산 합계는 **14.5시간**이고 1.5시간은 예비다(Req 18.2: 작업 하나는 반나절 = 4시간 이하).

| # | 작업 | 시간 | 날짜 | 산출물 |
|---|---|---|---|---|
| 1 | 뼈대·설치: pnpm 준비, `package.json`, tsconfig, Vite, 승인 확인 | 1.0 | 11-24 | `pnpm dev`가 빈 React 화면을 띄움 |
| 2 | 타입 + 파서(토큰화, 재귀 하강, 호출·줄 규칙 검사) + `parser.test.ts` | 1.5 | 11-24 | 예제 파싱, 오류 줄 번호 |
| 3 | 해석기(`initialSnapshot`, `step`, `peekNextLine`, `validateSnapshot`, 동결) | 2.5 | 11-24 | 예제 30 Step 실행 |
| 4 | `session.ts`(advance, runToEnd, reset, select, resume, firstChangedLine) | 1.5 | 11-24 | 컨트롤러 완성 |
| 5 | 테스트와 속성 테스트(해석기, 세션, 변형 소스 생성기) | 2.0 | 11-24 일부, 11-25 일부 | `pnpm test` 통과 |
| 6 | `editor.tsx`: CodeMirror 6, 텍스트 올리기, 줄 강조 | 1.0 | 11-25 | 줄 강조 동작 |
| 7 | `map-model.ts` + `map-scene.ts` + `map-view.tsx` + `map-model.test.ts` | 2.0 | 11-25 | 방, 주민, 물건, 툴팁 |
| 8 | `app.tsx`: 상태, 버튼, 시간 막대, 알림, 벤치 버튼, `bench.ts` | 1.5 | 11-25 | 전체 화면 동작 |
| 9 | 측정과 `results.md`(기준 5개, 표, Hour_Log, 추정) | 1.5 | 11-25 | `results.md` 완성 |
| | **합계** | **14.5** | | 예비 1.5 |

하루 배분은 11-24에 작업 1~4와 5의 절반(약 8시간), 11-25에 5의 나머지와 6~9(약 6.5시간)와 예비다.

**계획의 2배를 넘기면 자르는 순서**(Req 18.3): ① 툴팁(Map)과 `lang-cpp` 강조 → ② `Run 100 rewinds` 버튼을 Node 스크립트로 대체 → ③ 속성 테스트의 변형 종류를 줄임 → ④ Map 모양 다듬기. 해석기 단계(작업 3)가 늦어지면 `else`와 `%`, `//` 주석을 먼저 뺀다. 자른 항목은 `results.md`에 이유와 함께 적고 해당 비교 기준을 "미충족" 또는 "측정 못 함"으로 쓴다(Req 17.7).

## 결정이 필요한 항목 (사람 확인)

2026-11-24: 아래 1–5를 사람이 모두 승인했다. 승인된 라이브러리를 쓰므로 폴백 경로는 쓰지 않는다. `vitest`와 `tsx`는 쓰지 않는다.

1. **라이브러리 승인**: 위 "needs approval" 표. 특히 `fast-check`, `@types/node`, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`, `@codemirror/lang-cpp`.
2. **Req 9.2 해석**: 분기 지점 s를 "줄이 L 이상인 문장을 처음 실행하는 Step"보다 앞서 잡을 수 있게 했다(위 Resume 알고리즘 3번 아래 설명). 9.11 속성을 성립시키려는 선택이다.
3. **Req 4.8 해석**: "main의 끝"을 "main의 `return` 실행"으로 본다. 모든 함수 본문의 마지막 문장이 `return`이어야 한다는 파서 규칙을 쓴다.
4. **Req 5.7 해석**: 방 이름 목록은 `setRooms`로 따로 넘기고, 실행 상태는 `showSnapshot(snapshot)` 하나로만 넘긴다.
5. 문법 제한(호출은 오른쪽 변 전체, `else if` 없음, 한 줄 한 문장)은 `results.md`의 Req 15.2 "만들지 못한 C 기능"에 그대로 적는다.
