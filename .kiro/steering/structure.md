---
inclusion: always
---

# Structure

## 폴더

```
src/
  editor/      코드 에디터 (CodeMirror 6)
  game/        게임 화면 (Phaser 4, 2D 탑뷰)
  live-sync/   소스 <-> 프로그램 모델 <-> 게임 맞추기
  sim/         시뮬레이션 엔진 (C 해석기)
  parser/      tree-sitter Worker, 프로그램 모델 추출
  shared/      두 폴더 이상이 쓰는 타입
  stages/      스테이지 C 소스와 목표
.kiro/
  specs/<기능>/requirements.md, design.md, tasks.md
  steering/    이 파일들
  hooks/       Kiro hook
```

설계 부품이 어느 폴더에 사는지는 #[[file:CONTRIBUTING.md]] 를 본다.

## Spec

- spec은 세 파일이다: `requirements.md`(사용자 스토리·수용 기준), `design.md`(설계), `tasks.md`(작업 목록).
- 새 모듈이나 큰 기능은 `.kiro/specs/<기능>/`에 이 세 파일을 먼저 만든다 (README K1).
- `requirements.md`의 요구사항 번호(R1, R1.1 …)로 작업과 요구사항을 연결한다.
- 작업을 끝내면 같은 PR에서 `tasks.md`의 체크박스를 바꾼다 (README K2).
- 지금 있는 spec: `.kiro/specs/live-sync/` (Task 2.2)
