---
inclusion: always
---

# 결정 기록

이미 정한 기술 결정이다. 근거는 README에 있다.
아래와 다른 방향을 제안하려면, 먼저 그 결정의 "이유"를 반박할 근거를 댄다. 근거 없이 다른 방향으로 코드를 쓰지 않는다.

2026-11-20: A와 B를 둘 다 쓰기로 결정했다. C(레거시)는 쓰지 않는다. 이전 결정은 "버린 대안"에 남겼다.
README.ko.md `## 확인 중`의 C 묶음은 결정에 들어가지 않는다.

## 현재 진행 상태

- **작업 2.2 진행 중**: 게임 내 수정을 에디터와 실행에 반영. 시작점은 `applyRoomEdit`.
- 작업 1, 2.1은 CodeEditor 브랜치에 구현되어 있고 main에 아직 합치지 않았다.
- `contracts/` 폴더는 제안 단계다. 아직 없다.
- `biome.json`, `tsconfig`는 아직 없다. Biome·tsc 자동 검사는 준비 중이다.
- `desktop/` 렌더러는 webview 쪽 폴더로 옮길 예정이다. 아직 이동하지 않았다.

## 바뀐 결정

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 실행은 clang 컴파일 + LLDB(`lldb-dap`) 실제 디버깅. 리플레이는 실행 기록으로 한다 | 이미 동작하는 구현이 있고 실제 실행을 보여 준다 | TS로 만든 C 해석기 + 같은 시드 결정적 재시뮬레이션, 해석기가 느리면 wasm |
| 앱은 VSCodium(Code-OSS) 기반 macOS Apple Silicon 앱 + BooBug 확장(`workbench/`) | 에디터, 파일 트리, 디버그 화면, 테마를 그대로 쓴다 | Vite + React 웹 앱 |
| B는 `desktop/main.cjs`로 실행하는 단독 Electron 앱. 원본은 `main.cjs`가 보관하는 `doc.text`. `src/` 코어와 던전 렌더러를 A와 공유한다. 레이아웃 전환 없이 Monaco + 던전이 한 화면에 고정된다. 단독 실행 명령은 확인 중 | A 없이 Electron 하나로 같은 C IDE 경험을 제공한다 | — |
| 에디터는 Monaco. BooBug IDE에서는 게임 화면 webview에 직접 넣는다 | 맵과 코드를 한 화면에 둔다. 원본은 확장 호스트의 VS Code 문서 하나다 | CodeMirror 6 |
| 게임 화면은 2.5D 던전 렌더러 (webview) | 이미 방·변수·스레드·힙을 던전으로 그린다 | Phaser 4 2D 탑뷰 |
| 언어는 JavaScript + `checkJs`. 새 파일과 계약은 TypeScript 또는 `.d.ts` | 지금 코드가 JavaScript다. 옮기는 비용 없이 타입 검사를 건다 | 처음부터 전부 TypeScript |
| 패키지는 npm | CodeEditor가 `package-lock.json`을 쓴다 | pnpm |

## 유지되는 결정

| 결정 | 이유 | 버린 대안 |
|---|---|---|
| 패키지는 하나다. 모노레포는 쓰지 않는다 | 폴더 경계는 협업 규칙 A1-A4로 지킨다 | 폴더별 패키지(workspaces) |
| 진실은 소스 텍스트 하나 | 게임이 모델을 직접 고치지 않으므로 에디터와 게임이 어긋나지 않는다 | 게임이 프로그램 모델을 직접 고치기 |
| 게임 행동은 패치(코드 변경)와 런타임 행동(지금 상태만 변경)으로 나눈다 | 코드를 바꾸는 일과 지금만 바꾸는 일은 길이 다르다 | 한 길로 처리 |
| 편집해도 같은 함수·문장은 같은 ID | 화면이 깜빡이지 않는다 | 매번 새 ID |
| 포맷·린트는 Biome, 타입 검사는 tsc, 나머지 팀 규칙은 PRoof 모델 검사기 | 기계로 잡히는 규칙은 도구로, 맥락이 필요한 규칙은 모델로 나눈다 | ESLint + Prettier |

## 미결 사항

| 항목 | 상태 |
|---|---|
| 런타임 행동(free, kill, reap, close)을 LLDB 세션에 실제로 적용하는 방법 | 검토 중 (작업 2.2) |
| `contracts/` 폴더 도입 (A2, A4 제안) | 합의 전. `(제안)` 표시 붙은 규칙은 확정 아님 |
| `biome.json` 작성 | 준비 중 |
| tsconfig 작성 (webview·확장 호스트 분리) | 준비 중 |
| `desktop/` 렌더러 webview 쪽으로 이동 | 예정 |
