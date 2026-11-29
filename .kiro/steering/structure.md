---
inclusion: always
---

# Structure

폴더와 경계는 README.ko.md `### 폴더 구조`, `### 경계 규칙`이 기준이다.

## 폴더 구조 요약 (목표)

지금 `src/`는 시제품 그대로 평평하다. workspace-tools 작업에서 이 구조로 나눈다.

```
package.json, pnpm-lock.yaml, tsconfig.json, vite.config.ts, index.html
examples/        interp/(해석기로 도는 예제와 기대 결과)
public/assets/   Pixelbolt 스프라이트 아틀라스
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
- 현재 저택 설계는 `manor-3d`, `manor-integration`, `manor-playability`, `manor-execution`, `manor-hazards`, `manor-readability`다.
- 옛 데스크톱 설계는 삭제했다. 과거 내용은 Git 이력에서만 확인한다.
