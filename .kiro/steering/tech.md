---
inclusion: always
---

# Tech

기술, 버전, 명령은 README `## 기술`, `## 소스에서 빌드하기`가 기준이다. 결정과 이유는 `decisions.md`에 있다. 새 라이브러리나 ESLint·Prettier 설정은 더하기 전에 사람에게 묻는다.

## 버전

| 도구 | 버전 |
|---|---|
| macOS | Apple Silicon (arm64) |
| Node | 24 LTS |
| VSCodium | 1.143.17232 (darwin-arm64, 고정) |
| VS Code 엔진 | `^1.99.0` |
| Electron | 45.4.1 |
| monaco-editor | 0.52.2 |
| `web-tree-sitter` / `tree-sitter-c` | 0.26.3 / 0.24.1 |
| esbuild | 0.28.2 |
| Biome | 2.6.8 |
| Xcode Command Line Tools | `clang`, `lldb`, `lldb-dap` |

## 도구 검사 현황

| 도구 | 상태 |
|---|---|
| Biome | `biome.json` 아직 없음. 2칸 들여쓰기·작은따옴표·`noConsole`·파일 이름 규칙을 적어야 동작 |
| tsc | tsconfig 아직 없음. `allowJs` + `checkJs`, webview·확장 호스트 tsconfig 분리 필요 |
| PRoof 모델 | A2, A4, S1, S2(JSDoc any), S3(모듈 상수), S7, S9, Q1–Q4, C1–C3, G1–G8, K1–K4 담당 |

## 빌드

```sh
npm ci
npm run package:mac
npm start
```

- `npm run verify:desktop` — A: 묶인 앱에서 이동, 브레이크포인트, LLDB 변수, 한 걸음, 종료, 리플레이 확인
- `npm run art` — 픽셀 프로젝트를 로컬 Pixelbolt MCP로 보내 PNG와 프레임 아틀라스 생성

#[[file:README.ko.md]]
