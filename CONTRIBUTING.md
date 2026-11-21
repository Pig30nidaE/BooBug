# BooBug 협업 가이드

README.ko.md의 협업 규칙을 따른다. 규칙은 README.ko.md `## 협업 규칙`에만 있고, 이 문서에는 규칙이 없다.

## 부품이 사는 폴더

A(지금 제품)만 적는다. B, C는 README.ko.md `## 확인 중`을 본다.

| 부품 | 폴더 |
|---|---|
| BooBug 확장 (배치 전환, 문서·디버그 연결, 수정 요청, `applyRoomEdit`) | `workbench/extension.cjs`, `layout.cjs`, `source-host.cjs` |
| 맵 모델, 기록 읽기 | `workbench/model.cjs`, `trace.cjs` |
| webview (맵, Monaco, 파일 트리, 리플레이, 메시지) | `workbench/map.js`, `shell.js`, `source-editor.js`, `explorer.js`, `replay.js`, `transport.js` |
| 던전 렌더러 (webview 쪽으로 옮길 예정) | `desktop/dungeon.js`, `room-layout.js`, `room-design.js`, `graveyard.js`, `night-backdrop.js` |
| 코어: 분석, 프로젝트, 빌드, 누수 검사 | `src/analyze.cjs`, `project.cjs`, `build.cjs`, `leaks.cjs` |
| 추적 코드 | `native/trace.c`, `hooks.h`, `line_table.py` |
| 스프라이트, 픽셀 그림 만들기 | `media/lantern-crypt.*`, `art/` |
| 앱 묶기, 실행 | `workbench/package.mjs`, `start.mjs`, `mac-main.mjs` |
| 확인 테스트 | `scripts/workbench-acceptance.cjs` |
| 예제 | `examples/lantern.c`, `get_next_line/`, `haunted_dungeon/` |
| 계약 | `contracts/` (제안, 아직 없음) |

## 담당 영역

| 영역 | 폴더 | 담당 |
|---|---|---|
| Task 1 코드 에디터 | `workbench/` | (정해야 함) |
| Task 2.1 게임 움직임, 디버깅 | 던전 렌더러, `src/`, `native/`, `workbench/replay.js` | (정해야 함) |
| Task 2.2 게임 ↔ 에디터 반영 | `workbench/extension.cjs`의 수정 요청·적용, `contracts/` | (정해야 함) |

## 로컬 환경

명령과 실행 조건은 `.kiro/steering/tech.md`의 `## 빌드`를 본다.
