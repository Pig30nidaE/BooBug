# 비교 결과: codemirror-spike

기간: 2026-11-24 ~ 2026-11-25. 코드는 Kiro(에이전트)가 썼고, 사람이 결과를 읽고 판단한다.
비교 대상(Existing_Direction)은 CodeEditor 방향(VSCodium/Electron + clang/LLDB)이다.

> 주의: Hour_Log의 시간은 **에이전트가 실제로 쓴 시간**이다. 사람이 같은 일을 하는 시간이 아니다.
> 기준 5의 추정은 사람 기준 시간(design.md 예산)을 쓰고, 에이전트 시간은 참고로만 적는다.

## 결론 요약

| 기준 | 결론 | 한 줄 이유 |
|---|---|---|
| 1. 되감기가 다시 실행 없이 바로 되는가 | 충족 | 저장된 Snapshot을 읽기만 한다. 되감기 중 `step` 호출 0회, 화면까지 2–4 ms |
| 2. 코드 변경 후 이어서 실행되는가 | 충족 (한계 있음) | 바뀐 문장 앞까지 유지하고 이어서 실행한다. 줄이 밀리는 편집은 처음부터 다시 실행한다 |
| 3. 브라우저에서 바로 열리는가 | 충족 | Node + pnpm만 필요. 설치 3.3초, dev 서버 61 ms, 첫 화면 약 0.8초 |
| 4. 해석기 C 기능 목록과 작업량 | 범위가 매우 좁음 | `int`, 식, `if`/`while`, 호출, `malloc`/`free` 흉내만. 포인터·배열·구조체·문자열·fork·스레드 없음 |
| 5. 2026-12-04 전체 완성 추정 | 어려움 | 웹 방향 전체 범위는 약 110–150시간. 남은 9일에 2명이 하루 6–8시간을 써야 한다. 기존 방향은 약 35–50시간 |

## 기준 1: 되감기

**충족.** 되감기는 해석기를 다시 돌리지 않는다.

- **근거 테스트:** `src/session.test.ts`
  - `rewind with select never calls the step function`: 호출 횟수를 세는 `stepFn`을 넣었다. 끝까지 실행한 뒤(30회) `select`를 9번 불러도 횟수가 30에서 늘지 않는다. 고른 Snapshot은 `log[n]`과 같은 참조다. 통과.
  - `Property 6`: 무작위 소스 100개와 무작위 선택 순서에서 같은 결과. 통과.
- **크기:** 예제는 30 Step, Snapshot 31개다. `JSON.stringify` 기준으로 하나 평균 494 B, 최대 683 B, 전체 15 KB다. 설계 추정(1–3 KB, 전체 100 KB 미만)보다 작다. 10,000 Step 한도까지 가도 수 MB다.
- **측정 (Chrome, 2026-11-24, `pnpm dev`):**

| 측정 | 값 |
|---|---|
| `Run 100 rewinds`: `select` + `MapScene.showSnapshot` (React 렌더 제외) | 중앙값 0.5 ms, 최소 0.3 ms, 최대 1.0–1.1 ms, 합계 47.6–49.8 ms (100회) |
| 시간 막대 한 번 (`select` → React 렌더 → Map 그리기 요청 → CodeMirror 강조) | 2.1–3.7 ms (7회) |

  브라우저 타이머 해상도는 약 0.1 ms다. 값은 "그리기 요청까지"이고, 실제 화면은 다음 프레임에 칠해진다.
- **기존 방향과 비교:** 기존 방향도 다시 실행하지 않는다. `native/trace.c`가 남긴 실행 기록(최대 20,000 이벤트)을 앞뒤로 읽는다. 차이는 기록에 담기는 것이다.
  - 기존 방향은 호출·스레드·힙 **이벤트**만 기록한다. 변수 값은 LLDB가 멈췄던 곳에서 잡은 값만 보인다.
  - 이 실험은 매 Step의 **전체 상태**(호출 스택, 모든 변수, 힙)를 갖고 있어서, 어느 Step으로 가도 모든 변수가 보인다.
  - 대신 이 실험은 해석기가 아는 작은 C만 돌릴 수 있다. 기존 방향은 실제 프로그램(philo 등)을 그대로 돌린다.

## 기준 2: 코드 변경 후 이어서 실행

**충족, 단 줄이 밀리는 편집은 처음부터 다시 실행한다.**

사례별 결과 (예제 소스를 끝까지 실행한 31개 Snapshot 기준, `src/session.test.ts`):

| 사례 | 편집 | 유지 | 버림 | 처음부터 다시 | 테스트 |
|---|---|---|---|---|---|
| 현재 지점 뒤 줄 수정 | Step 9에서 멈춘 상태, 24줄 `total - 1` → `total - 2` | 10 | 0 | 아니요 | `resume after editing a line past the current point keeps all snapshots` |
| 이미 실행한 줄 수정 | 13줄 `sum + sq` → `sum + sq + 1` | 10 | 21 | 아니요 | `resume after editing an executed line keeps the prefix before it (9.3)` |
| 한 번도 실행되지 않은 함수 수정 | 파일 끝 `unused()`의 `return` 수정 | 31 | 0 | 아니요 | `... a function that never ran keeps everything (9.4)` |
| 파싱 실패 | 13줄 `sum = sum +;` | 변화 없음 | 변화 없음 | — | `resume with a parse error leaves the session unchanged (9.6)` |
| 호출 스택 함수 삭제 | `square` 삭제 | 0 | 31 | 예 | `validateSnapshot names a function on the stack that was deleted (9.7)`. `resume`의 사유는 함수가 없어서가 아니라 줄이 밀려서(`Line 20 in "main" ...`)로 나온다 |
| (추가) 첫 문장 수정 | 21줄 `fill(3)` → `fill(2)` | 0 | 31 | 예 | `... the first statement restarts at step 0 (9.5)` |
| (추가) 반복문 끝에 줄 추가 | `while` 본문 끝에 `i = i + 2;` | 4 | 6 | 아니요 | `resume after a line added at the end of a loop body matches a fresh run` |

- 이어서 실행한 결과는 항상 새 소스를 처음부터 실행한 결과와 같다. `Property 10`이 무작위 편집 300개로 확인했다.
- 브라우저에서도 같다. 13줄을 고치고 `Resume with edits`를 누르면 `Kept 10 snapshots, dropped 21 (first changed line 13).`가 뜬다. 문법 오류를 넣으면 오류 띠만 뜨고 Step 표시는 그대로다.
- 무작위 편집 1,000개 중 파싱되는 편집 423개를 나누면 이렇다.
  - 일부 유지 196개 (46%)
  - 전체 유지 87개 (21%)
  - 처음부터 다시 140개 (33%)

**한계 (Req 9.10).** 문장 위치를 줄 번호로 기억한다. 그래서 줄을 끼우거나 지우면 그 아래 함수와 블록의 줄 번호가 모두 밀린다. 그 줄을 가리키는 호출 스택이 있으면 `validateSnapshot`이 실패하고 처음부터 다시 실행한다.

예제에서는 `main`이 파일 맨 아래에 있다. 그래서 `fill` 안에 줄을 하나 추가해도 `main`의 위치가 밀려 Step 0부터 다시 실행된다(테스트 `resume restarts when a frame on the call stack no longer resolves (9.7)`). 이것을 고치려면 문장에 안정 ID(README 핵심 원칙 4)를 붙여 줄 번호 대신 쓰면 된다. 예상 작업량은 4–8시간이다.

**설계 변경.** Req 9.2의 기준은 "줄이 L 이상인 문장을 처음 실행하는 Step"이었다. 이대로 하면 예제는 Step 0의 다음 줄(21)이 대부분의 수정 줄보다 커서 늘 처음부터 다시 실행된다. 그래서 "다음에 실행할 문장이 이전·새 소스에서 다른 첫 Step"으로 바꿨다. 근거는 design.md에 적었다.

**기존 방향과 비교.** README `핵심 원칙` 3에 따라 기존 방향은 소스가 바뀌면 기록이 무효가 된다. 그래서 다시 빌드하고 처음부터 다시 실행한다. 지금 `feat/lldb-reach`의 도달 검사 기준으로 빌드 약 0.5초, 실행 약 1.4초가 든다. 이어서 실행은 원리상 안 된다. 실제 프로세스의 메모리와 스레드 상태를 코드 변경 뒤로 옮길 수 없기 때문이다.

## 기준 3: 브라우저에서 바로 열기

**충족.**

| 단계 | 명령 | 걸린 시간 |
|---|---|---|
| pnpm 켜기 | `corepack enable pnpm` (pnpm 12.23.0 내려받기 포함) | 약 10초 |
| 첫 의존성 설치 (네트워크) | `pnpm add ...` 두 번 (17개 패키지) | 3.3초 |
| 다시 설치 (store 캐시 있음) | `rm -rf node_modules && pnpm install --frozen-lockfile` | 0.17초 |
| dev 서버 | `pnpm dev` | `ready in 61 ms` |
| 첫 화면 (Editor + Map) | Playwright로 `goto`부터 `.cm-content`와 `canvas`가 뜨고 300 ms 기다릴 때까지 | 809 ms |

- **필요한 로컬 도구:** Node 24, corepack(pnpm), 브라우저. clang, LLDB, Xcode Command Line Tools, Electron은 쓰지 않는다. `pnpm build`의 결과는 정적 파일이라 웹 서버에 올리기만 하면 된다. 배포는 해 보지 않았다(범위 밖).
- pnpm 12는 `phaser`의 설치 스크립트를 승인 대기로 두었다(`pnpm approve`). 승인하지 않아도 빌드와 실행에 문제가 없어 그대로 두었다.
- **기존 방향과 비교:** README `실행 조건`은 macOS Apple Silicon 전용이고, Xcode Command Line Tools(`clang`, `lldb`, `lldb-dap`)가 필요하다. `npm run package:mac`은 VSCodium zip을 받아 앱을 만든다. 실험은 OS를 가리지 않는다. 대신 실제 C 컴파일러와 디버거가 없다.

## 기준 4: 해석기 C 기능과 작업량

**범위가 매우 좁다.** 예제 하나를 돌리는 데 필요한 것만 있다.

| 기능 | 지원 | 단위 테스트 |
|---|---|---|
| 함수 정의, `int` 매개변수, 호출, `return` | 예 | `example program parses into square, fill and main`, `peekNextLine follows the example through the first call` |
| `int` 변수 선언·대입 (함수 단위 범위) | 예 | `runtime error ...: unknown variable` |
| 정수 리터럴, `+ - * / %`, 비교 연산, 괄호 | 예 (32비트) | `operator precedence: ...`, `runtime error ...: division by zero` |
| `if` / `else` | 예 (`else if` 없음) | `if without else gets an empty else block`, `reports unsupported syntax: else if` |
| `while` | 예 (10,000 Step 한도) | `runtime error ...: step limit` |
| `malloc(n)` / `free(p)` 흉내 | 예 (블록 번호를 정수로 돌려줌) | `example leaves exactly one unfreed block ...`, `runtime error ...: double free` |
| `//` 주석 | 예 | (예제 변형 테스트에서만) |
| 결정적 실행, 불변 Snapshot | 예 | `Property 1`, `Property 4` |

**만들지 못한 C 기능** (예제에 필요하지 않아 뺐다):
- 문법 제한
  - 호출은 대입·`return`의 오른쪽 전체로만 쓸 수 있다.
  - `else if`가 없다.
  - 한 줄에 문장 하나만 쓸 수 있다.
  - 모든 함수는 `return`으로 끝나야 한다.
- 없는 기능
  - 포인터, 배열, 구조체, 문자열
  - `for`, `break`/`continue`, `&&`/`||`, 단항 연산, 증감 연산
  - 전역 변수, `void`, `#include`, `printf`/`write`/`read` 같은 라이브러리 함수
  - `fork`, 스레드
- 이유: 2일 안에 끝내기 위해 범위를 줄였다. `malloc`은 진짜 메모리가 아니라 번호표다. 포인터 산술이 없으면 BooBug가 다루는 실제 버그 대부분(누수 경로, use-after-free, 버퍼)을 보여 줄 수 없다.

**코드 줄 수:**

| 부분 | 줄 수 |
|---|---|
| 해석기 (`src/interp/*.ts`: parser 482, interpreter 368, types 82) | 932 |
| 세션 (`src/session.ts`: 되감기, 이어서 실행) | 216 |
| UI (`app.tsx`, `editor.tsx`, `map-*.ts(x)`, `bench.ts`, `example-program.ts`, `main.tsx`) | 626 |
| 테스트 (`src/*.test.ts` + `src/test-support/`) | 833 (테스트 50개, 속성 12개) |

**작업 시간 (Hour_Log 요약):**

| 작업 | 계획 (사람 기준) | 실제 (에이전트) |
|---|---|---|
| 뼈대·설치 | 1.0h | 0.07h |
| 파서 | 1.5h | 0.05h |
| 실행기 + Snapshot | 3.0h | 0.08h |
| 되감기·이어서 실행 (Resume) | 2.0h | 0.08h |
| Editor 연결 | 1.0h | 0.02h |
| Map | 2.0h | 0.03h |
| 앱 조립 | 1.5h | 0.07h |
| 측정·브라우저 확인·결과 문서 | 2.5h | 0.4h |
| **합계** | **14.5h** | **약 0.8h** |

**기존 방향과 비교:**

| 항목 | 기존 방향 (clang + LLDB) | 실험 (TS 해석기) |
|---|---|---|
| 컴파일 | 실제 clang | 없음 (손으로 쓴 파서) |
| 포인터, 배열, 구조체, 문자열 | 모두 | 없음 |
| 라이브러리 함수 (`printf`, `write`, `read` 등) | 모두 | 없음 |
| `fork` | 있음 | 없음 |
| pthread, mutex | 있음 (`native/trace.c` 훅) | 없음 |
| 실제 프로젝트 (philo, get_next_line) | 실행됨 | 실행 안 됨 |
| 매 Step 전체 상태 | 없음 (LLDB가 멈춘 곳만) | 있음 |
| 코드 변경 후 이어서 실행 | 원리상 불가 | 됨 |

**BooBug 목표에 비해:** README `무엇을 배우나`의 버그 세 가지(좀비 프로세스, 메모리 누수, 교착 상태) 중 실험이 보여 주는 것은 단순한 메모리 누수 하나뿐이다. 좀비 프로세스에는 `fork`/`waitpid`가, 교착 상태에는 스레드·mutex와 결정적 스케줄러가 필요하다. 둘 다 해석기에 없다. 실제 학생 코드(42 과제 같은 philo, get_next_line)를 돌리려면 포인터, 배열, 문자열, 구조체, 라이브러리 함수, 헤더 처리가 모두 필요하다. 이 부분이 웹 방향에서 가장 큰 남은 일이다.

## 기준 5: 2026-12-04 전체 완성 추정

**어려움.**

가정:
- 인원은 2명이다 (README 공통 계약 규칙의 "두 사람").
- 하루 작업 시간은 6시간이다.
- 기간은 2026-11-26부터 12-04까지 9일이다. 실험 끝(11-25) 다음 날부터 센다.
  - 쓸 수 있는 시간: 2명 × 6시간 × 9일 = 108시간
- 속도는 사람 기준 design.md 예산(14.5시간)으로 잡았다. 같은 크기의 일이 이 정도 걸린다고 본다.
  - 에이전트 실제 시간(약 0.8시간)은 쓰지 않았다. 사람이 코드를 읽고 이해하는 시간(K3)이 빠져 있기 때문이다.
- 해석기 기능은 문법 하나가 늘 때마다 파서, 실행기, Snapshot, Resume, 테스트가 같이 늘어난다. 이 실험에서 그 비율은 파서·실행기 4.5시간 : 세션 2시간이었다.

"전체 완성"에 넣은 범위와 예상 시간:

| 범위 | 포함 | 웹 방향 예상 | 기존 방향 예상 | 근거 |
|---|---|---|---|---|
| 실제 학생 코드 수준의 C (포인터, 배열, 문자열, 구조체, `for`, 전역, `#include`, `printf`/`write`/`malloc` 진짜 메모리 모델) | 예 | 40–55h | 0h (clang) | 파서·실행기 4.5h가 기능 6개였다. 필요한 기능은 대략 그 6–8배이고, 메모리 모델은 따로 든다 |
| `fork`, `waitpid` (좀비) | 예 | 10–14h | 3–5h (맵 표시만) | 해석기에 프로세스 여러 개와 결정적 순서 |
| 스레드, mutex, 결정적 스케줄러 | 예 | 14–18h | 0–2h (이미 있음) | Snapshot에 스레드 여러 개, Resume 규칙 다시 짜기 |
| 교착 상태 감지와 표시 | 예 | 4–6h | 4–6h | 둘 다 비슷 |
| 게임→에디터 패치 (미리보기 → 확정) | 예 | 6–8h | 8–10h | 기존 방향은 `applyRoomEdit`부터 시작, A·B 두 길 |
| 런타임 행동 (free, kill, reap, close) | 예 | 4–6h | 10–14h | 해석기는 상태를 바로 바꾼다. LLDB는 방법을 아직 찾는 중이다 |
| 줄 번호 대신 안정 ID (Resume 한계 해결) | 예 | 4–8h | — | 기준 2 한계 |
| 디자인 (던전 렌더러를 Phaser로 옮기거나 새로 그림) | 예 | 16–24h | 0–4h | 기존 방향은 2.5D 던전이 이미 있다 |
| 배포 | 예 | 2h (정적 호스팅) | 4–6h (mac 앱 서명·묶기) | |
| 통합·버그 수정 여유 | 예 | 10–15h | 6–8h | |
| **합계** | | **110–156h** | **35–55h** | |

- **필요한 하루 작업 시간:** 웹 방향 110–156시간 ÷ 9일 ÷ 2명 = 하루 **6.1–8.7시간**이다. 하한이 가정한 6시간과 같고, 여유가 없다. 기존 방향은 35–55시간 ÷ 9일 ÷ 2명 = 하루 약 2–3시간이다.

가장 불확실한 항목:
1. **포인터와 메모리 모델.** 바이트 단위 메모리, 포인터 산술, 구조체 배치, 문자열을 만들면 Snapshot이 커진다. 지금 Snapshot은 평균 494 B이고 전체를 매 Step 복사한다. 그래서 구조 공유가 필요해지고, Resume의 일치 속성(Property 10)도 다시 맞춰야 한다. 예상이 2배까지 늘 수 있다.
2. **라이브러리 함수 범위.** 학생 코드가 쓰는 `printf`, `write`, `read`, `usleep`, `gettimeofday`, `pthread_*`를 얼마나 흉내 내야 하는지 정하지 않았다. 실제 과제 하나(philo)를 돌리려면 이 목록이 필요하다.
3. **스레드와 Resume.** 스레드가 여러 개면 "다음 문장"이 스레드마다 있다. 이어서 실행의 기준(첫 다른 Step)과 스케줄 순서를 같이 맞춰야 한다. 실험에서 이 부분은 전혀 시험하지 않았다.
4. **디자인 이전.** 기존 2.5D 던전 렌더러(`desktop/dungeon.js`)를 Phaser로 옮길지, Phaser 위에 새로 그릴지 정하지 않았다.

## 결정 영향

`decisions.md`의 다음 결정이 이 결과로 영향을 받을 수 있다. **변경 여부는 사람이 정한다.**

| 결정 | 실험이 보여 준 것 |
|---|---|
| 실행은 clang + LLDB, 리플레이는 실행 기록 (버린 대안: TS C 해석기 + 결정적 재시뮬레이션) | 해석기는 되감기(기준 1)와 이어서 실행(기준 2)이 된다. 대신 C 범위가 매우 좁다(기준 4). 두 방식을 섞는 길도 있다: 실제 실행은 LLDB, 학습용 작은 예제만 해석기 |
| 앱은 VSCodium 기반 macOS 앱 (버린 대안: Vite + React 웹 앱) | 웹은 도구 없이 바로 열린다(기준 3). 대신 파일 트리, 디버그 화면, 테마를 새로 만들어야 한다 |
| 에디터는 Monaco (버린 대안: CodeMirror 6) | CodeMirror 6 연결(줄 강조, 텍스트 올리기)은 작업 1개로 끝났다(`editor.tsx` 79줄). 이 실험만으로 어느 쪽이 낫다고 할 근거는 없다 |
| 게임 화면은 2.5D 던전 렌더러 (버린 대안: Phaser 4 2D 탑뷰) | Phaser 4.2.1로 방, 주민, 물건, 툴팁을 그리는 것은 쉬웠다(평면 94줄). 사용자 요청으로 아이소메트릭 2.5D(바닥 타일, 높이 있는 방, 걸어가는 주민)로 바꾸는 데 207줄이 더 들었다. 스프라이트를 쓰는 기존 던전 수준의 그림은 아니다 |
| 패키지는 npm (버린 대안: pnpm) | `spike/codemirror/` 안에서만 pnpm을 썼다. 문제는 없었다. 루트는 그대로 npm이다 |
| 언어는 JavaScript + `checkJs` | 실험은 처음부터 TypeScript strict로 썼고 문제없었다 |

## 결정된 항목 처리

| 항목 | 처리 |
|---|---|
| pnpm, `pnpm-lock.yaml` | `corepack enable pnpm`으로 pnpm 12.23.0을 켰다. `package.json`의 `packageManager`로 버전을 고정했다. lockfile은 `spike/codemirror/pnpm-lock.yaml`에만 있다 |
| 승인된 라이브러리 | vite 8.3.8, react·react-dom 19.3.1, phaser 4.2.1, codemirror 6.0.2, @codemirror/state 6.7.6, @codemirror/view 6.43.15 |
| 추가 승인 라이브러리 (2026-11-24 "전부 승인") | @vitejs/plugin-react 6.3.0, @types/react·@types/react-dom 19.3.0, @types/node 26.6.6, @codemirror/lang-cpp 6.0.3, fast-check 4.11.0. 폴백은 쓰지 않았다 |
| TypeScript | typescript 7.0.2. `pnpm exec tsc --noEmit` 통과 |
| 폴더 | `spike/codemirror/`. 그 밖에는 `.kiro/specs/codemirror-spike/`만 바꿨다 |
| main 병합, G4 | 병합하지 않는다. G4 적용 안 함 |

## 수동 스모크 목록 (작업 9.1)

Playwright(`playwright-core` 1.65.1, 로컬 Chrome, headless)로 `pnpm dev` 화면을 확인했다. 스크립트와 화면 캡처는 저장소 밖(`/tmp`)에 두었다.

| 항목 | 결과 |
|---|---|
| 첫 화면에 Editor와 Map이 같이 보임 | 통과. 21줄 강조, `main` 방에 주민 |
| 한 걸음마다 강조 줄과 주민이 같이 움직임 | 통과. 8걸음 뒤 `return result;` 강조, 주민은 `square` 방, 스택 `main → fill → square` |
| 시간 막대를 끌면 즉시 바뀜 | 통과. Step 10으로 가면 `i = i + 1;` 강조, 2.1–3.7 ms |
| 누수 물건 툴팁 | 통과. `main` 방에 빨간 물건과 `LEAK`, 올리면 `block #2 · 32 bytes · line 22` |
| `Resume with edits` 알림 | 통과. `Kept 10 snapshots, dropped 21 (first changed line 13).` |
| 문법 오류 시 오류 띠만 뜨고 상태 유지 | 통과. `Line 13: Only one statement per line is supported`, Step 표시 그대로 |
| 종료 후 `Step`, `Run to end` 비활성 | 통과. `Step 30 / 30 · terminated · returned 4` |
| `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build` | 통과 (테스트 50개) |

콘솔 오류는 `favicon.ico` 404 하나뿐이다.

## 끝내지 못한 요구사항

없다. 요구사항 3–9는 모두 구현했고 테스트와 브라우저에서 확인했다.

## Hour_Log

시간은 실제 시각(KST)이다. 계획 시간은 design.md의 사람 기준 예산이다.

| 작업 | 시작 | 끝 | 걸린 시간 | 계획 | 비고 |
|---|---|---|---|---|---|
| 1 뼈대·설치 | 11-24 00:22 | 11-24 00:26 | 0.07h | 1.0h | 캐시된 store 덕에 설치가 빠름 |
| 2 타입과 파서 (+ 변형 생성기) | 11-24 00:26 | 11-24 00:29 | 0.05h | 1.5h | fast-check 승인으로 `mulberry32` 대신 `fc.Arbitrary` |
| 3 해석기 (+ 속성 1–5) | 11-24 00:29 | 11-24 00:31 | 0.03h | 3.0h | 예제 30 Step 확정 (설계 계산과 같음). 한도 오류 줄은 `while` 줄 |
| 4 세션 (+ 속성 6–11), 5 체크포인트 | 11-24 00:31 | 11-24 00:36 | 0.08h | 2.0h | Req 9.2의 줄 기준이 예제에서 늘 재시작을 만들어 "다음 문장 비교"로 바꿈 (design.md에 기록) |
| 6 에디터 | 11-24 00:36 | 11-24 00:37 | 0.02h | 1.0h | 눈으로 보는 확인은 작업 9.1 브라우저 스모크로 미룸 |
| 7 맵 (+ 속성 12) | 11-24 00:37 | 11-24 00:38 | 0.03h | 2.0h | Phaser 4.2.1 타입에 `fillRoundedRect`, `add.circle`, `children.removeAll` 있음 |
| 8 앱 조립 | 11-24 00:38 | 11-24 00:42 | 0.07h | 1.5h | 00:42–02:09는 도구 중단으로 멈춰 있던 시간이라 뺐다 |
| 9 브라우저 확인과 측정 | 11-24 02:09 | 11-24 02:15 | 0.1h | 1.0h | 첫 스크립트는 포커스와 마우스 이동 문제로 다시 씀 |
| 10 결과 문서 | 11-24 02:15 | 11-24 02:35 | 0.33h | 1.5h | |
| 추가: 2.5D 맵, 맵 왼쪽·에디터 오른쪽 (사용자 요청, 범위 밖 "디자인 다듬기") | 11-24 02:28 | 11-24 02:35 | 0.12h | — | 아이소메트릭 바닥과 방, 그림자 있는 주민이 방 사이를 걸어감(320 ms), 물건은 정육면체. `map-scene.ts` 94줄 → 301줄. Phaser Graphics만 쓰고 스프라이트는 없음 |
| 추가: 기존 Pixelbolt 에셋으로 맵 (사용자 요청) | 11-24 02:40 | 11-24 02:50 | 0.17h | — | `media/lantern-crypt.*`를 `public/assets/`로 복사. 바닥·벽·테두리·횃불, 복도 따라 걷는 스레드, 블록은 무덤, 누수는 유령. 원본은 그대로 |
| 추가: 받은 디자인으로 화면 재구성 (사용자 요청) | 11-24 02:55 | 11-24 03:20 | 0.4h | — | 상단 바, 왼쪽 아이콘 바, 맵 무대·인스펙터·범례, 오른쪽 코드 패널, 아래 타임라인(마커, 이벤트 로그). 시간 막대 되감기는 React 화면이 커져 7–10 ms로 늘었다(전: 2–4 ms). `select` + 맵 그리기만은 그대로 중앙값 0.6 ms |
| **합계** | | | **약 0.8h** | **14.5h** | |
