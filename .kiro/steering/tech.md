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
| clang, lldb-dap | 설치된 버전 (실제 C 실행, `pnpm dev`·`pnpm start`에서만) |

Electron, VSCodium은 쓰지 않는다.

clang과 lldb-dap은 실제 C 실행에 쓴다(2026-11-29 결정). `server/bridge/`가 `pnpm dev`와 `pnpm start`에서 `clang`과 `xcrun -f lldb-dap` 또는 `PATH`의 `lldb-dap`을 찾는다. 없으면 C를 돌리지 않는다(해석기는 C 실행에 쓰지 않는다). macOS는 Xcode Command Line Tools를 설치한다. Linux는 확인 안 함, Windows는 지원 안 함(`native-bridge` N3).

## 도구 검사 현황

| 도구 | 상태 |
|---|---|
| tsc | `tsconfig.json` (strict, `noEmit`). `pnpm exec tsc --noEmit`. S11, S5(`verbatimModuleSyntax`) |
| PRoof 모델 | 도구로 안 되는 규칙 담당 (README.ko.md `### 도구 검사`) |

## 빌드

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

| 명령 | 하는 일 |
|---|---|
| `pnpm start` | `dist/`를 브리지와 함께 `http://127.0.0.1:5173/`에서 띄움 (vite preview, 핫 리로드 없음) |
| `pnpm dev` | 개발 서버와 브리지, `http://127.0.0.1:5173/`, 핫 리로드 |
| `pnpm build` | `dist/`. 정적 파일만으로는 브리지 없음 |
| `pnpm dev:demo` | 데모 개발 서버, 브리지 없음, 기본 `http://127.0.0.1:5173/` |
| `pnpm build:demo` | `dist-demo/` |
| `pnpm preview:demo` | `dist-demo/`를 `http://127.0.0.1:4173/`에서 띄움 |
| `pnpm test` | `node --test` (src/, server/), 감시 모드 없음 |
| `pnpm typecheck` (`pnpm exec tsc --noEmit`) | `tsc --noEmit` |
| `pnpm test:e2e` | `scripts/e2e.sh`. 두 빌드 뒤 `pnpm start`(5173)와 `pnpm preview:demo`(4173)를 `--strictPort`로 띄워 ego-browser로 검사. 두 포트가 비어야 함. ego-browser 기본 프로필의 두 출처 저장소를 지움. ego-browser·clang·lldb-dap이 없으면 건너뜀, `REQUIRE_E2E=1`이면 실패 |
| `pnpm hooks:install` | `.githooks/`를 훅 폴더로. `git push`가 `pnpm typecheck`와 `pnpm test:e2e`를 돌림, `SKIP_E2E=1`로 건너뜀 |

포트: `pnpm start`, `pnpm dev`, `pnpm dev:demo`는 모두 5173이라 하나만 띄운다. `pnpm preview:demo`는 4173(Vite 기본값). `--strictPort`가 없으면 포트가 찰 때 Vite가 다음 빈 포트로 옮기고 주소를 출력한다.

