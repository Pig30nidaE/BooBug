---
inclusion: always
---

# Product

제품 소개, 핵심 원칙, 실행 조건은 README가 기준이다. 여기에 요약하지 않는다.

## 현재 작업 범위

| spec | 내용 | 상태 |
|---|---|---|
| `codemirror-spike` | Phaser + CodeMirror + TS 해석기 비교 시제품 | 끝남. `feat/codemirror-spike`에 비교 기록으로 남김 |
| `workspace-tools` | 게임 화면을 뺀 도구: 패널, 파일, 에디터, 실행 툴바, 콘솔, 수첩, 타임라인, 단축키, 도움말. 게임이 붙을 연결 지점 | 다음 |
| `interpreter-pointers` | 해석기 확장: 포인터, NULL, 배열, `++`/`--`, `printf`, 오류 감지 | 다음 |

## 규칙 검사에서 빼는 파일

옛 코드(VSCodium·Electron·clang·LLDB 방향)는 2026-11-24에 지웠다. 아직 정리하지 않은 옛 파일은 규칙 검사에서 뺀다.

| 묶음 | 파일 |
|---|---|
| 정리 예정 | `examples/`의 옛 예제와 화면 캡처, `.vscode/tasks.json`, `THIRD_PARTY_NOTICES.md` |
