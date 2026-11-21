# BooBug

코드를 따라 움직이는 게임. 첫 언어는 **C**다.

- 코드가 곧 게임 맵이다. 함수는 **방**, 프로세스와 스레드는 **주민**이 된다.
- 코드를 실행하면 주민이 방을 오가고, `malloc`, `fork`, `lock` 같은 문장에서 무언가가 생긴다.
- 코드 에디터와 게임 맵은 **양방향으로** 맞춰진다.

## 양방향 반영

| 방향 | 무엇을 하면 | 무엇이 바뀌나 |
|---|---|---|
| 에디터 → 게임 | 에디터에서 C 코드 수정 | 맵(방·주민)과 실행 흐름이 바로 바뀜 |
| 게임 → 에디터 | 맵에서 코드를 바꾸는 행동 | 에디터의 C 코드가 바뀜 (미리보기 → 확정) |
| 게임 → 실행 | 맵에서 지금 상태만 바꾸는 행동 | 실행 상태만 바뀜, 코드는 그대로 |

어느 쪽에서 고쳐도 기준은 **소스 코드 하나**다. 게임은 소스를 고치고, 맵은 소스에서 다시 만든다.

```mermaid
flowchart LR
  ED[코드 에디터] -- 코드 수정 --> SRC[(C 소스)]
  MAP[게임 맵] -- 패치 확정 --> SRC
  SRC -- 파싱 --> MODEL[프로그램 모델]
  MODEL -- 재시뮬레이션 --> MAP
  MODEL -- 실행 줄·미리보기 --> ED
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
  ED[코드 에디터<br/>CodeMirror 6] <--> SYNC[Live Sync]
  SYNC --> SIM[시뮬레이션 엔진]
  SIM --> GAME[게임 화면]
  GAME -- 게임 행동 --> SYNC
```

| 부분 | 하는 일 |
|---|---|
| 코드 에디터 | C 소스 편집, 실행 줄과 미리보기 표시 |
| Live Sync | 소스 ↔ 프로그램 모델 ↔ 게임을 맞춤 |
| 시뮬레이션 엔진 | 프로그램 모델을 틱 단위로 결정적으로 실행 |
| 게임 화면 | 방과 주민을 2D 탑뷰로 그림 |

### 게임 행동 두 가지

| 행동 | 예 | 소스 코드 | 실행 상태 |
|---|---|---|---|
| **패치** | 주문서 붙이기 | 미리보기 → 확정하면 바뀜 | 바로 바뀜 |
| **런타임 행동** | free, kill, reap, close | 안 바뀜 | 지금만 바뀜 |

## 핵심 원칙

1. **진실은 소스 텍스트 하나.** 프로그램 모델은 늘 "소스 + 미리보기 패치"에서 계산한다.
2. **패치와 런타임 행동을 나눈다.** 코드를 바꾸는 일과 지금만 바꾸는 일은 길이 다르다.
3. **결정적 재시뮬레이션.** 모델이 바뀌면 같은 시드로 처음부터 지금 틱까지 다시 돌린다.
4. **안정 ID.** 편집해도 같은 함수·문장은 같은 ID를 유지해 화면이 깜빡이지 않는다.

## 기술

TypeScript 웹 앱 하나. 화면은 왼쪽 코드 에디터, 오른쪽 2D 탑뷰 게임.

| 영역 | 선택 | 이유 |
|---|---|---|
| 앱 | Vite + React + TypeScript | 에디터와 게임을 한 페이지에. 언어는 TS 하나 |
| 게임 | **Phaser 4** (2D 탑뷰, 픽셀 아트) | 타일맵, 카메라, 캐릭터 이동, 트윈 기본 제공. `pixelArt: true` |
| 에디터 | CodeMirror 6 (`@codemirror/view`, `@codemirror/lang-cpp`) | 작고 첫 로딩 빠름. 줄 강조, 여백 아이콘, 미리보기 위젯, undo |
| 파서 | `web-tree-sitter` + `tree-sitter-c` | 브라우저에서 빠른 증분 파싱 |
| 실행 | TS로 만든 C 해석기 (C 일부) | 메모리·변수·fork를 다 보고, 다시 돌려도 결과가 같음 |
| 백그라운드 | Web Worker + Comlink | 파싱·실행 중에도 게임 60fps |
| 상태 | Zustand | React와 Phaser 둘 다 구독 |
| 테스트 | Vitest + fast-check | 해석기·ID 유지·패치 위치 |
| 포맷·린트 | Biome | 도구 하나로 포맷과 린트 |
| 패키지 | pnpm | 빠르고 잠금 파일이 엄격함 |

진짜 gcc 빌드와 디버거 연결은 하지 않는다. 실행은 모두 해석기가 맡는다.
해석기는 TS로 만든다. 재어 보고 느리면 그 부분만 wasm으로 옮긴다.
패키지는 하나다. 모노레포는 쓰지 않는다. 폴더 경계는 협업 규칙 A1-A4로 지킨다.

### 버전

| 도구 | 버전 |
|---|---|
| Node | 24 LTS |
| pnpm | 10 (`corepack enable`) |
| Phaser | 4.x |
| CodeMirror | 6.x |

## 언어

| 언어 | 상태 |
|---|---|
| C | 첫 목표 |
| 그 밖 | 나중에. tree-sitter 문법을 더하는 식으로 넓힌다 |

## 작업 범위

| 번호 | 작업 | 상태 |
|---|---|---|
| 1 | 코드 에디터: 텍스트 편집 (컴파일 없음. 실행은 C 해석기) | 예정 |
| 2.1 | 코드 기반 맵: 게임 움직임, 디버깅 | 예정 |
| 2.2 | 게임 내 수정을 에디터와 실행에 반영 | **진행 중** |

## 문서

- `.kiro/specs/live-sync/requirements.md` — Live Sync 요구사항 (R1–R12)
- `.kiro/specs/live-sync/design.md` — Live Sync 설계
- `.kiro/specs/live-sync/tasks.md` — 2.2 작업 목록
- `CONTRIBUTING.md` — 부품별 폴더, 담당, 로컬 환경. 규칙은 README의 협업 규칙을 따른다
- `.kiro/steering/` — Kiro가 읽는 안내. 늘: 제품, 기술, 구조, 결정, 팀 규칙. Live Sync spec 안내는 다시 쓸 때까지 꺼 둠(manual)
- `.kiro/hooks/` — Kiro hook. G1 main 보호, G7 force push 금지, 저장한 파일 Biome 검사, tsc 타입 검사(T1까지 꺼 둠)

## 협업 규칙

모든 PR에 적용한다. 자동 수정 '예'인 규칙은 작성자에게 묻지 않고 고칠 수 있다.

### 폴더 구조

```
src/
  editor/      코드 에디터 (CodeMirror 6)
  game/        게임 화면 (Phaser, 2D 탑뷰)
  live-sync/   소스 <-> 프로그램 모델 <-> 게임 맞추기
  sim/         시뮬레이션 엔진 (C 해석기)
  parser/      tree-sitter Worker, 프로그램 모델 추출
  shared/      두 폴더 이상이 쓰는 타입
  stages/      스테이지 C 소스와 목표
```

### 구조 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| A1 | editor/와 game/은 서로 import하지 않는다. 연결은 live-sync/로만 한다 | `src/editor/**`, `src/game/**` | 아니요 |
| A2 | editor/와 game/은 live-sync/index.ts에서 내보낸 것만 import한다. live-sync/ 안쪽 파일 직접 import는 위반 | `src/editor/**`, `src/game/**` | 예 (import를 live-sync로 바꾸고, 없으면 index.ts에서 내보내기) |
| A3 | sim/과 parser/는 editor/, game/을 import하지 않는다 | `src/sim/**`, `src/parser/**` | 아니요 |
| A4 | 두 폴더 이상이 쓰는 타입은 shared/에 둔다. 같은 타입을 두 곳에 선언하지 않는다 | `src/**` | 예 (shared/로 옮기고 import 수정) |

위반:

```ts
// src/game/zombieSprite.ts
import { selectFromGame } from "../editor/decorations"; // A1
import { usePatches } from "../live-sync/patchStore"; // A2
```

수정:

```ts
// src/game/zombieSprite.ts
import { selectFromGame, usePatches } from "../live-sync";
```

### 스타일 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| S1 | TypeScript `strict: true` | `tsconfig.json` | 아니요 |
| S2 | `any` 금지. `unknown`으로 받고 좁혀서 쓴다 | `src/**/*.{ts,tsx}` | 아니요 |
| S3 | 이름: 변수·함수 camelCase, 타입·인터페이스·클래스·React 컴포넌트 PascalCase, 모듈 상수 UPPER_SNAKE_CASE | `src/**/*.{ts,tsx}` | 예 |
| S4 | 파일 이름: React 컴포넌트 `PascalCase.tsx`, 클래스 하나를 내보내는 파일은 `PascalCase.ts`도 허용, 나머지 `camelCase.ts` | `src/**` | 예 (이름 바꾸고 import 수정) |
| S5 | 타입만 쓰는 import는 `import type` | `src/**/*.{ts,tsx}` | 예 |
| S6 | `==` 대신 `===`, `!=` 대신 `!==` | `src/**/*.{ts,tsx}` | 예 |
| S7 | 프레임마다 도는 코드(게임 씬 `update()`, 시뮬레이션 틱 루프)에서 새 객체·배열을 만들지 않는다 | `src/game/**`, `src/sim/**` | 아니요 |
| S8 | `console.log`를 커밋하지 않는다. `console.warn`, `console.error`는 허용 | `src/**` | 예 (호출 삭제) |
| S9 | 코드 이름과 주석은 영어. 플레이어에게 보이는 문구는 한국어로 `src/shared/strings.ts`에 둔다 | `src/**` | 아니요 |
| S10 | 포맷: 들여쓰기 2칸, 큰따옴표, 세미콜론, 끝 쉼표, 한 줄 100자, LF. stages/의 C 파일은 들여쓰기 4칸 | 모든 파일 | 예 |
| S11 | 타입 오류가 있으면 위반. `pnpm exec tsc --noEmit`이 통과해야 한다. TODO(T1): T1에서 tsconfig 구조를 정한 뒤 tsc -b 또는 tsc --noEmit -p tsconfig.app.json 중 하나로 맞춘다 | `src/**/*.{ts,tsx}` | 아니요 |

### 도구 검사

Biome과 tsc로 바로 잡는 규칙이다. 표에 없는 규칙은 PRoof 모델이 검사기를 만든다. 확인은 Biome 2.6.8로 했다.
Biome 설정은 `biome.json`에 있다(T1에서 만든다). 아래 "켜야 함", "overrides", "error로 올림", S10 포맷은 이 설정이 있어야 동작한다.

| ID | 도구 규칙 | 기본 상태 | 확인 결과 |
|---|---|---|---|
| S11 | `pnpm exec tsc --noEmit` | — | Vite는 타입 오류를 안 잡으므로 따로 돌림. TODO(T1): T1에서 tsconfig 구조를 정한 뒤 tsc -b 또는 tsc --noEmit -p tsconfig.app.json 중 하나로 맞춘다 |
| S2 | `suspicious/noExplicitAny` | 켜짐 (warn) | 잡힘. PR을 막으려면 error로 올림 |
| S5 | `style/useImportType` | 켜짐 (warn), 안전 수정 | 잡힘 |
| S6 | `suspicious/noDoubleEquals` | 켜짐 (error) | 잡힘 |
| S8 | `suspicious/noConsole` | **꺼짐** | 켜야 함. `allow: ["warn", "error"]`를 안 주면 warn도 잡음 |
| S3 | `style/useNamingConvention` | 꺼짐 | 켜면 잡힘. 모듈 상수는 camelCase도 통과 → UPPER_SNAKE_CASE 강제는 안 됨 |
| S4 | `style/useFilenamingConvention` | 꺼짐, 자동 수정 없음 | 켜면 잡힘. `*.tsx`는 overrides로 PascalCase. `*.ts`는 camelCase·PascalCase 둘 다 허용. PascalCase `.ts`가 클래스를 내보내는지는 못 봄 |
| S10 | formatter | 켜짐 (기본 들여쓰기는 탭) | `biome.json`에 2칸 등을 꼭 적어야 함. TS 쪽 옵션 있음(실행 확인 안 함). `stages/`의 C 파일은 Biome 밖 |
| A1 | `style/noRestrictedImports` + overrides | 꺼짐 | 잡힘. editor ↔ game import 모두 |
| A2 | `style/noRestrictedImports` + overrides | 꺼짐 | 잡힘. `../live-sync/patchStore`, `@/live-sync/patchStore` 막고 `../live-sync`, `../live-sync/index`는 통과 |
| A3 | `style/noRestrictedImports` + overrides | 꺼짐 | 잡힘. sim/, parser/ → editor/, game/ |

| 도구로 안 되는 규칙 | 맡는 곳 |
|---|---|
| A4, S1, S3의 모듈 상수, S4의 PascalCase `.ts` 클래스 확인, S7, S10의 C 파일, S9, Q1–Q4, C1–C3, G1–G7, K1–K3 | PRoof 모델 검사기 |

### 공통 계약 규칙

`src/shared/**`와 `src/live-sync/index.ts`는 두 사람이 같이 쓰는 계약이다.

| ID | 규칙 | 자동 수정 |
|---|---|---|
| C1 | 계약 파일을 바꾸는 PR은 제목 앞에 `[계약]`을 붙인다 | 예 (제목에 붙이기) |
| C2 | 계약의 필드나 export를 지우거나 이름을 바꾸면 같은 PR에서 쓰는 곳을 모두 고친다 | 아니요 |
| C3 | 계약 PR 설명에 무엇이 바뀌고 누가 영향을 받는지 적는다 | 아니요 |

### 테스트 규칙

| ID | 규칙 | 적용 범위 | 자동 수정 |
|---|---|---|---|
| Q1 | parser/를 바꾸면 `src/parser/__tests__/`의 고정 테스트가 통과해야 한다. 새 문장 종류에는 새 고정 테스트를 더한다 | `src/parser/**` | 아니요 |
| Q2 | 해석기는 결정적이다. 같은 모델·시드·행동이면 같은 결과. sim/을 바꾸면 결정성 테스트가 통과해야 한다 | `src/sim/**` | 아니요 |
| Q3 | live-sync/의 안정 ID와 패치 위치 계산은 속성 기반 테스트(fast-check)가 통과해야 한다 | `src/live-sync/**` | 아니요 |
| Q4 | 테스트는 동작을 확인해야 한다. 단언이 없거나 반환값에 `toBeDefined()`만 하는 테스트는 위반 | `**/__tests__/**`, `**/*.test.ts` | 아니요 |

### 브랜치·커밋 규칙

| ID | 규칙 | 자동 수정 |
|---|---|---|
| G1 | main에 직접 커밋하지 않는다 | 아니요 |
| G2 | 브랜치 이름: `종류/짧은-설명`. 종류는 feat, fix, refactor, test, docs, chore. 예: `feat/patch-preview` | 아니요 |
| G3 | 커밋 메시지는 Conventional Commits: `종류(범위): 요약`. 요약은 명령형, 50자 이하. 예: `feat(live-sync): add patch commit` | 아니요 |
| G7 | force push는 어떤 경우에도 하지 않는다(`-f`, `--force`, `--force-with-lease`, `+` refspec 모두). 이미 push한 커밋은 새 커밋이나 `git revert`로 바로잡는다 | 아니요 |

### PR 규칙

| ID | 규칙 | 자동 수정 |
|---|---|---|
| G4 | PR은 작게. 바뀐 줄이 대략 400줄을 넘으면(`pnpm-lock.yaml`·생성 파일 제외) 나눈다 | 아니요 |
| G5 | PR 설명에 무엇을, 왜(`.kiro/specs/*/tasks.md`의 작업 번호), 어떻게 확인하는지 적는다. 화면 변경은 캡처나 짧은 녹화를 붙인다 | 아니요 |
| G6 | 상대방이 승인한 뒤 squash merge로 합친다 | 아니요 |

### Kiro 규칙

| ID | 규칙 |
|---|---|
| K1 | 새 모듈이나 큰 기능은 설계(`.kiro/specs/*/design.md`)와 작업 목록(`.kiro/specs/*/tasks.md`)을 먼저 만든다 |
| K2 | 작업을 끝낸 PR에서 `.kiro/specs/*/tasks.md`의 해당 작업 상태도 같이 바꾼다 |
| K3 | Kiro가 만든 코드도 같은 규칙을 따른다. 작성자가 직접 읽고 이해한 뒤 PR을 올린다 |

## 시작하기

아직 코드가 없다. 첫 작업(T1 프로젝트 뼈대)이 끝나면 여기에 실행 방법을 적는다.
