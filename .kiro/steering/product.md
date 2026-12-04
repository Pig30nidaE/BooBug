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
| `interpreter-pointers` | 해석기 확장 | 하지 않음(2026-11-29). C는 clang + lldb-dap으로만 돈다 |
| `manor-3d` | Three.js 3D 저택: 함수는 작업실, 복도·지하실·묘지, 실행 상태 연결 | 끝남. 힙 묘지는 #50(2026-12-04)에서 지우고 힙은 Inspect에서 본다 |
| `manor-flow` | 방 안을 코드 흐름(갈림길, 막다른 갈래, 반복 복도)으로 짜는 순수 모듈 | 작업 8.1–8.3(PR #14 저택에 흐름 방 연결), 9(커서 = 관리인), 10(저택에서 코드 고치기) 코드 끝남. 8.4 브라우저 확인, 10.6 미리보기 여부 남음 |
| `manor-integration` | 저택 에셋을 웹 앱에 옮기고 세션과 연결 | 9번(배열 다리, 포인터 밧줄)만 남음. 실행 기록이 포인터를 지원해야 함 |
| `manor-edit-flow` | 저택 블록 범위 선택(W/S, 빈 블록, 7번 `{ }`)과 flow 모드(START로 천천히 따라가기, STOP 뒤 이어 가기·디버깅). 계약 변경(`WorkspaceMode`에 `'flow'`) | 1–9 끝남. 10.3 캡처 PR 남음. 반복문 헤더에서 멈춘 뒤 START DEBUG는 재진입이 어긋남(기존 `onReenter`) |
| `manor-function-create` | 저택 핫바 8 새 함수, 5 호출 함수 검색, 9 include 넣기·지우기(시스템 헤더 검색), return에 E로 반환값 고치기 | 1–4, 6–7은 #47, 8 include는 #48로 main에 들어감. 5.3 디버그 중 Apply 확인 남음 |
| `first-person-debug` | 디버깅 시점, 호출 경로, 실행 설명(Trace details), 실행 초점 | 끝남. 1인칭 시점은 #46(2026-12-04)에서 조감도로 바꿈. 1인칭 카메라·실내 껍데기 코드는 지움 |
| `manor-playability`, `manor-execution`, `manor-hazards`, `manor-readability` | 저택 조작, 실행 연출, NULL 구덩이, 읽기 쉬운 값 표시 | 끝남. `manor-readability`는 사람 이해도 시험만 남음 |
| `manor-coding-loop` | 저택에서 코드 고치기 초안·적용·취소, 재생 속도, 좁은 화면 | 끝남. 사람 이해도 시험(9)만 남음 |
| `manor-character`, `manor-customization` | 캐릭터 11종과 옷장 | 끝남 |
| `terminal` | xterm 셸과 프로그램 입출력 | 1–6 끝남. 7 Linux 확인, 8 캡처 PR 남음 |
| `inspector-value-edit` | 인스펙터에서 live LLDB 값·메모리 고치기, `I` 키 | 필수 작업 끝남. 선택 속성 테스트와 브리지 통합 테스트 남음 |
| `native-bridge` | clang + lldb-dap 기록 실행, live LLDB, 테이프에서 다시 들어가기 | 작업 1, 2 끝남(이미 있는 코드). 3 신뢰 경계 보강, 4 테스트, 5 live 제어를 `state/`로 옮기기 남음. 열린 항목 N1–N4 |
| `project-folder-lock` | 작업 공간을 프로젝트 폴더 하나로 고정: 파일 열기·내 파일 제거, 폴더 바꾸기, 저장 상태 정리 | PR 1–4 코드 끝남. 선택 속성 테스트 1.7, 1.8, 3.6–3.8, 5.5–5.8, 7.4, 7.5 남음. 브라우저 확인 대기 |
