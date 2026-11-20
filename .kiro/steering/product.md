---
inclusion: always
---

# Product

제품 소개, 양방향 반영, 핵심 원칙, 실행 조건은 README가 기준이다. 여기에 요약하지 않는다.

## 현재 작업 범위

| 번호 | 작업 | 상태 |
|---|---|---|
| 1 | 코드 에디터: VSCodium + Monaco, clang 빌드 | CodeEditor 브랜치에 있음 (main에 아직 안 합침) |
| 2.1 | 코드 기반 맵: 게임 움직임, 디버깅 (LLDB, 리플레이) | CodeEditor 브랜치에 있음 (main에 아직 안 합침) |
| 2.2 | 게임 내 수정을 에디터와 실행에 반영 | **진행 중**. 시작점은 `applyRoomEdit` |

## 확인 중 파일

아래 파일은 지금 제품이 아니다. 협업 규칙 검사에서 제외한다.

| 묶음 | 파일 |
|---|---|
| B | `desktop/main.cjs`, `desktop/ui.js`, `desktop/index.html`, `desktop/studio.css`, `desktop/preload.cjs`, `desktop/build.mjs`, `desktop/package.mjs`, `src/session.cjs`, `src/dap.cjs` |
| C | `src/extension.cjs`, `src/run.cjs`, `native/debug_world.py`, `media/map.js`, `media/world.*` |

#[[file:README.ko.md]]
