---
inclusion: always
---

# Tech

기술, 버전, 명령은 README.ko.md `## 기술`, `## 소스에서 빌드하기`가 기준이다. 결정과 이유는 `decisions.md`에 있다. 새 라이브러리나 ESLint·Prettier 설정은 더하기 전에 사람에게 묻는다.

## 버전

| 도구 | 버전 |
|---|---|
| Node | 24 LTS |
| pnpm | 12.23.0 (corepack, `package.json`의 `packageManager`) |
| TypeScript | 7.0.2 (strict) |
| Vite | 8.3.8 (`@vitejs/plugin-react` 6.3.0) |
| React / react-dom | 19.3.1 |
| Phaser | 4.2.1 |
| CodeMirror | `codemirror` 6.0.2, `@codemirror/view` 6.43.15, `@codemirror/state` 6.7.6, `@codemirror/language` 6.13.1, `@codemirror/lang-cpp` 6.0.3 |
| fast-check | 4.11.0 (속성 테스트) |
| Biome | 2.6.8 |

clang, LLDB, Xcode Command Line Tools, Electron, VSCodium은 쓰지 않는다.

## 도구 검사 현황

| 도구 | 상태 |
|---|---|
| Biome | `biome.json` 아직 없음. 2칸 들여쓰기·작은따옴표·`noConsole`·파일 이름 규칙·A1–A3 import 제한을 적어야 동작 |
| tsc | `tsconfig.json` (strict, `noEmit`). `pnpm exec tsc --noEmit` |
| PRoof 모델 | 도구로 안 되는 규칙 담당 (README.ko.md `### 도구 검사`) |

## 빌드

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm dev          # http://127.0.0.1:5173/
pnpm test         # node --test, 감시 모드 없음
pnpm exec tsc --noEmit
pnpm build        # dist/
```

