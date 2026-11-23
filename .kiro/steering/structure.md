---
inclusion: always
---

# Structure

폴더와 경계는 README.ko.md `### 폴더 구조`, `### 경계 규칙`이 기준이다.

## 폴더 구조 요약

```
workbench/   A 확장 (VSCodium에 들어감)
               확장 호스트: extension.cjs, layout.cjs, model.cjs, source-host.cjs, trace.cjs
               webview: map.js(입구), shell.js, source-editor.js(Monaco), explorer.js, replay.js, transport.js
               묶기·실행: package.mjs, start.mjs, mac-main.mjs, package.json, themes/
desktop/     던전 렌더러(A·B 공유): dungeon.js, room-layout.js, room-design.js, graveyard.js, night-backdrop.js
             B 호스트: main.cjs, ui.js, index.html, studio.css, preload.cjs, build.mjs, package.mjs
src/         코어 (A·B 공유): analyze.cjs, project.cjs, build.cjs, leaks.cjs, session.cjs, dap.cjs
native/      실행 파일에 링크하는 추적 코드: trace.c, hooks.h, line_table.py
media/       lantern-crypt.png, lantern-crypt.atlas.json
art/         픽셀 그림 만들기 (npm run art → media/)
scripts/     workbench-acceptance.cjs (A 확인), acceptance.cjs (B 확인, 확인 중)
examples/    lantern.c, get_next_line/, haunted_dungeon/
contracts/   계약 파일 (아직 없음, 제안)
.kiro/
  specs/<기능>/requirements.md, design.md, tasks.md
  steering/    이 파일들
  hooks/       Kiro hook
```

## 실행 위치

| 실행 위치 | 파일 |
|---|---|
| webview (A) | `workbench/{map,shell,source-editor,explorer,replay,transport}.js`, 던전 렌더러 |
| 확장 호스트 (A) | `workbench/*.cjs`, `src/*.cjs` |
| Electron 메인 (B) | `desktop/main.cjs`, `src/*.cjs` |
| Electron 렌더러 (B) | `desktop/ui.js`, 던전 렌더러 |

## 주요 경계 규칙

- webview·렌더러는 `vscode`, `electron`, `node:*`, `src/`를 직접 import하지 않는다. 메시지(A: postMessage, B: IPC)로만 통신한다 (A1)
- 코어(`src/`)는 `vscode`, `electron`, `workbench/`, `desktop/`을 import하지 않는다 (A3)
- `workbench/`와 `desktop/main.cjs`는 서로 import하지 않는다 (A4)
- 메시지·수정 요청 형식은 `contracts/*.d.ts` 한 곳에만 정의한다 (A2, 제안)

## Spec

- spec은 세 파일이다: `requirements.md`, `design.md`, `tasks.md`
- 새 모듈이나 큰 기능은 `.kiro/specs/<기능>/`에 이 세 파일을 먼저 만든다 (K1)
- 작업을 끝내면 같은 PR에서 `tasks.md`의 상태를 바꾼다 (K2)
- 지금 있는 spec: `.kiro/specs/live-sync/` (전제가 바뀌어 다시 쓸 예정. 근거로 쓰지 않는다)

## 확인 중 파일

`## 확인 중`의 파일은 규칙 검사에서 제외한다.

#[[file:CONTRIBUTING.md]]
