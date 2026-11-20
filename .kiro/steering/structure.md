---
inclusion: always
---

# Structure

폴더와 경계는 README `### 폴더 구조`, `### 구조 규칙`이 기준이다.

## 폴더 구조 요약

```
workbench/   BooBug 확장 (VSCodium에 들어감)
               확장 호스트: extension.cjs, layout.cjs, model.cjs, source-host.cjs, trace.cjs
               webview: map.js(입구), shell.js, source-editor.js(Monaco), explorer.js, replay.js, transport.js,
                        map.html, map.css, arcane.css, portal.png
               묶기·실행: package.mjs, start.mjs, mac-main.mjs, package.json(확장 정보), themes/
desktop/     던전 렌더러: dungeon.js, room-layout.js, room-design.js, graveyard.js, night-backdrop.js
             (지금은 desktop/에 있고, webview 쪽 폴더로 옮길 예정)
src/         코어 (확장 호스트에서 돎): analyze.cjs, project.cjs, build.cjs, leaks.cjs
native/      실행 파일에 링크하는 추적 코드: trace.c, hooks.h. LLDB가 읽는 line_table.py
media/       lantern-crypt.png, lantern-crypt.atlas.json
art/         픽셀 그림 만들기 (npm run art → media/)
scripts/     workbench-acceptance.cjs (묶인 앱 확인)
examples/    lantern.c, get_next_line/, haunted_dungeon/
contracts/   계약 파일 (아직 없음, 제안)
```

## 실행 위치

| 실행 위치 | 파일 |
|---|---|
| webview | `workbench/{map,shell,source-editor,explorer,replay,transport}.js`, 던전 렌더러 |
| 확장 호스트 | `workbench/*.cjs`, `src/*.cjs` |

## 주요 경계 규칙

- webview ↔ 확장 호스트는 메시지로만 통신한다 (A1)
- 메시지와 수정 요청 packet은 `contracts/`에 정의한 모양만 쓴다 (A2, 제안)
- 코어(`src/`)는 `vscode`, `workbench/`, 던전 렌더러를 import하지 않는다 (A3, 제안)
- 두 실행 위치가 같이 쓰는 타입은 `contracts/`에 둔다 (A4, 제안)

## 확인 중 파일

`## 확인 중`의 파일은 지금 제품이 아니다. 규칙 검사에서 제외한다.
spec은 `.kiro/specs/<기능>/`의 requirements.md, design.md, tasks.md 세 파일이다 (README K1, K2).

#[[file:README.ko.md]]
