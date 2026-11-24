---
inclusion: always
---

# Structure

폴더와 경계는 README.ko.md `### 폴더 구조`, `### 경계 규칙`이 기준이다.

## 폴더 구조 요약 (목표)

지금 `src/`는 시제품 그대로 평평하다. workspace-tools 작업에서 이 구조로 나눈다.

```
package.json, pnpm-lock.yaml, tsconfig.json, vite.config.ts, index.html
examples/        C 예제 (*.c)
public/assets/   Pixelbolt 스프라이트 아틀라스
media/           스프라이트 원본 (lantern-crypt.*)
src/
  interp/        해석기: 파서, 실행, 타입 (순수 TS)
  state/         공통 상태: 소스, 실행 기록, 선택, 브레이크포인트, 출력. 게임 연결 지점
  panels/        에디터(CodeMirror), 콘솔, 수첩, 타임라인, 툴바, 도움말 (React)
  game/          맵 (Phaser)
  main.tsx, app.tsx
.kiro/
  specs/<기능>/requirements.md, design.md, tasks.md
  steering/    이 파일들
  hooks/       Kiro hook
```

## 주요 경계 규칙

- `interp/`와 `state/`는 `react`, `phaser`, `@codemirror/*`, DOM을 import하지 않는다 (A1)
- `game/`과 `panels/`는 서로 import하지 않는다. 둘 다 `state/`로만 읽고 바꾼다 (A2)
- `phaser`는 `game/`에서만, `@codemirror/*`는 `panels/editor/`에서만 import한다 (A3)
- 두 폴더 이상이 쓰는 타입은 `state/`와 `interp/types.ts`에만 둔다 (A4)

## Spec

- spec은 세 파일이다: `requirements.md`, `design.md`, `tasks.md`
- 새 모듈이나 큰 기능은 `.kiro/specs/<기능>/`에 이 세 파일을 먼저 만든다 (K1)
- 작업을 끝내면 같은 PR에서 `tasks.md`의 상태를 바꾼다 (K2)
- 지금 있는 spec 중 `live-sync`, `execution-state`, `map-edit`, `room-state`, `replay-limit-notice`는 옛 방향 기준이다. 근거로 쓰지 않는다

## 규칙 검사에서 빼는 파일

옛 코드는 2026-11-24에 지웠다. 정리하지 않은 옛 파일(`examples/`의 옛 예제와 캡처, `.vscode/tasks.json`, `THIRD_PARTY_NOTICES.md`)은 규칙 검사에서 뺀다.
