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
| Three.js | `three` 0.187.0, `@types/three` 0.187.0 (3D 저택) |
| CodeMirror | `codemirror` 6.0.2, `@codemirror/view` 6.43.15, `@codemirror/state` 6.7.6, `@codemirror/language` 6.13.1, `@codemirror/lang-cpp` 6.0.3, `@lezer/highlight` 1.2.5 |
| fast-check | 4.11.0 (속성 테스트) |
| xterm | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0 (터미널 화면) |
| node-pty | 1.1.0 (devDependency, `BOOBUG_SHELL=1`일 때 셸 터미널) |
| Biome | 2.6.8 (아직 `package.json`에 없음) |
| clang, lldb-dap | 설치된 버전 (실제 C 실행, 개발 서버에서만) |

Electron, VSCodium은 쓰지 않는다.

clang과 lldb-dap은 실제 C 실행에 쓴다(2026-11-29 결정). `server/bridge/`가 `pnpm dev`와 `pnpm start`에서 `clang`과 `xcrun -f lldb-dap` 또는 `PATH`의 `lldb-dap`을 찾는다. 없으면 C를 돌리지 않는다(해석기는 C 실행에 쓰지 않는다). macOS는 Xcode Command Line Tools를 설치한다. Linux는 확인 안 함, Windows는 지원 안 함(`native-bridge` N3).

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
pnpm dev          # http://127.0.0.1:5173/, 핫 리로드
pnpm test         # node --test (src/, server/), 감시 모드 없음
pnpm typecheck    # tsc --noEmit
pnpm test:e2e     # scripts/e2e.sh, .githooks/pre-push에서도 돈다 (pnpm hooks:install)
pnpm exec tsc --noEmit
pnpm build        # dist/
pnpm start        # dist/를 브리지와 함께 띄움 (vite preview, 핫 리로드 없음)
```

