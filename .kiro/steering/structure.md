---
inclusion: always
---

# Structure

폴더와 경계는 README.ko.md `### 폴더 구조`, `### 경계 규칙`이 기준이다.

## 폴더 구조 요약

workspace-tools 작업 1에서 이 구조로 나눴다. `shell/`, `platform/`, `test-support/`, `server/bridge/`(clang + lldb-dap 브리지, 2026-11-29 결정)는 그 뒤에 더해졌다.

```
package.json, pnpm-lock.yaml, tsconfig.json, vite.config.ts, vite.demo.config.ts, index.html
examples/        c/(내장 C 예제), native/(clang + LLDB 예제), interp/(해석기 예제와 기대 결과)
public/assets/   manor-3d/ 에셋 (모델, 동작, audio/)
media/           음원 생성 원본과 보존된 2D 아트 제작 자료
scripts/         examples-regression.ts, e2e.sh, prepare-manor-assets.py,
                 verify-manor-*.mjs, record-manor-*.mjs(저택 브라우저 확인·녹화)
server/bridge/   Vite 서버 플러그인(dev·preview): clang + lldb-dap 실행·녹화, live LLDB 세션 (Node)
.github/workflows/  정적 브라우저 데모 배포
src/
  interp/        해석기: 파서, 실행, 타입 (순수 TS)
  state/         공통 상태: 소스, 실행 기록, 선택, 브레이크포인트, 출력, 파일(files/),
                 native/(브리지 결과를 Session으로), game-api.ts(게임 연결 지점)
  panels/        editor/(CodeMirror), explorer, console, notebook, timeline, toolbar, help (React)
  game/          Three.js 3D 저택(manor-*), 흐름 방, 코드 패치
  shell/         상단 바, 왼쪽 아이콘 바, 크기 조절, 레이아웃 저장 (React)
  platform/      브라우저 디스크 접근(File System Access), 브리지 클라이언트. DOM은 여기서만
  demo/          시뮬레이션 실행 기록, 메모리 작업 공간과 플랫폼 어댑터 (정적 데모 전용)
  test-support/  테스트 도우미
  main.tsx, app.tsx
.kiro/
  specs/<기능>/requirements.md, design.md, tasks.md
  steering/    이 파일들
  hooks/       Kiro hook
```

## 주요 경계 규칙

- `interp/`와 `state/`는 `react`, `three`, `@codemirror/*`, DOM을 import하지 않는다 (A1)
- `game/`과 `panels/`는 서로 import하지 않는다. 둘 다 `state/`로만 읽고 바꾼다 (A2)
- `three`는 `game/`에서만, `@codemirror/*`는 `panels/editor/`에서만 import한다 (A3)
- 두 폴더 이상이 쓰는 타입은 `state/`와 `interp/types.ts`에만 둔다 (A4)

## Spec

- spec은 세 파일이다: `requirements.md`, `design.md`, `tasks.md`
- 새 모듈이나 큰 기능은 `.kiro/specs/<기능>/`에 이 세 파일을 먼저 만든다 (K1)
- 작업을 끝내면 같은 PR에서 `tasks.md`의 상태를 바꾼다 (K2)
- spec 목록과 상태는 `product.md`의 `## 현재 작업 범위`가 기준이다. `interpreter-pointers`는 만들지 않는다(2026-11-29)
- 현재 저택 설계는 `manor-3d`, `manor-integration`, `manor-playability`, `manor-execution`, `manor-hazards`, `manor-readability`, `manor-flow`, `manor-edit-flow`, `manor-function-create`, `manor-coding-loop`, `first-person-debug`(시점은 조감도로 바뀜)다.
- 옛 데스크톱 설계는 삭제했다. 과거 내용은 Git 이력에서만 확인한다.
