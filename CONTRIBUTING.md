# BooBug 협업 가이드

README의 협업 규칙을 따른다. 규칙은 README `## 협업 규칙`에만 있고, 이 문서에는 규칙이 없다.

## 설계 부품이 사는 폴더

| 부품 (설계 2장) | 폴더 |
|---|---|
| EditorPane, DecorationController | `src/editor/` |
| 게임 씬, 스프라이트, 맵 만들기 | `src/game/` |
| SyncStore, PatchManager, RuntimeActionLog, SimAdapter, StableIdResolver | `src/live-sync/` |
| SimEngine (C 해석기), StubSimEngine | `src/sim/` |
| Parser, ModelExtractor (Worker) | `src/parser/` |
| `ProgramModel`, `Patch`, `SimSnapshot` 같은 공용 타입 | `src/shared/` |
| 스테이지 C 소스와 목표 | `src/stages/` |

## 담당 영역

| 영역 | 폴더 | 담당 |
|---|---|---|
| Task 1 코드 에디터 | `src/editor/` | (정해야 함) |
| Task 2.1 게임 움직임, 디버깅 | `src/sim/`, `src/game/` | (정해야 함) |
| Task 2.2 게임 ↔ 에디터 반영 | `src/live-sync/`, `src/parser/` | (정해야 함) |

## 로컬 환경

```sh
corepack enable          # pnpm 켜기
pnpm install
pnpm dev                 # 웹 앱 실행
pnpm check               # 타입 검사 + Biome + 테스트
```

명령 이름은 T1(프로젝트 뼈대)에서 `package.json`에 맞춰 만든다.
