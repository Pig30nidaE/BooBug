---
inclusion: always
---

# Product

제품 소개, 핵심 원칙, 실행 조건은 README가 기준이다. 여기에 요약하지 않는다.

## 현재 작업 범위

| spec | 내용 | 상태 |
|---|---|---|
| `codemirror-spike` | Phaser + CodeMirror + TS 해석기 비교 시제품 | 끝남. `feat/codemirror-spike`에 비교 기록으로 남김 |
| `workspace-tools` | 게임 화면을 뺀 도구: 패널, 파일, 에디터, 실행 툴바, 콘솔, 수첩, 타임라인, 단축키, 도움말. 게임이 붙을 연결 지점 | 진행 중. 작업 1–10, 12, 13 끝남. 11(겹친 점 쌓기), 14 체크포인트, 선택 속성 테스트 남음 |
| `interpreter-pointers` | 해석기 확장: 포인터, NULL, 배열, `++`/`--`, `printf`, 오류 감지 | 다음. spec 폴더 아직 없음 |
| `manor-3d` | Three.js 3D 저택: 함수는 작업실, 복도·지하실·묘지, 실행 상태 연결 | 끝남 |
| `manor-flow` | 3D 저택의 방을 제어 흐름 모양(갈림길, 고리 복도, 꺾인 복도)으로, 방 크기는 흐름에서, 방 순서는 호출 순서로 | 끝남(작업 1–7). if는 Y자 갈림길로 보인다 |
| `manor-integration` | 저택 에셋을 웹 앱에 옮기고 세션과 연결 | 9번(배열 다리, 포인터 밧줄)만 남음. 실행 기록이 포인터를 지원해야 함 |
| `native-bridge` | clang + lldb-dap 기록 실행, live LLDB, 테이프에서 다시 들어가기 | 작업 1, 2 끝남(이미 있는 코드). 3 신뢰 경계 보강, 4 테스트, 5 live 제어를 `state/`로 옮기기 남음. 열린 항목 N1–N4 |
