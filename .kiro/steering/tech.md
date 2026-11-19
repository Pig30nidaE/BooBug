---
inclusion: always
---

# Tech

스택과 버전은 README `## 기술`이 기준이다. 요약:

| 영역 | 선택 |
|---|---|
| 앱 | Vite + React + TypeScript 웹 앱 |
| 게임 | Phaser 4 (2D 탑뷰, `pixelArt: true`) |
| 에디터 | CodeMirror 6 |
| 파서 | `web-tree-sitter` + `tree-sitter-c` (Web Worker) |
| 실행 | TS로 만든 C 해석기 (컴파일 없음) |
| 상태 | Zustand |
| 테스트 | Vitest + fast-check |
| 포맷·린트 | Biome (`biome.json`) |
| 타입 검사 | `pnpm exec tsc --noEmit` |
| 패키지 | pnpm |

## 명령

```sh
pnpm dev                 # 웹 앱 실행
pnpm check               # 타입 검사 + Biome + 테스트
pnpm exec biome check --write src
pnpm exec tsc --noEmit
```

명령은 T1(프로젝트 뼈대)에서 `package.json`에 만든다. 그 전에는 없다.

TODO(T1): T1에서 tsconfig 구조를 정한 뒤 tsc -b 또는 tsc --noEmit -p tsconfig.app.json 중 하나로 맞춘다

## 하지 않는 것

- 새 라이브러리를 더하기 전에 README `## 기술`에 없는 것인지 확인하고, 없으면 사람에게 먼저 묻는다.
- ESLint, Prettier 설정을 만들지 않는다. 포맷·린트는 Biome 하나다.
