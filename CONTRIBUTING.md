# BooBug 협업 가이드

README.ko.md의 협업 규칙을 따른다. 규칙은 README.ko.md `## 협업 규칙`에만 있고, 이 문서에는 규칙이 없다.

## 부품이 사는 폴더

지금 구조다. workspace-tools 작업 1에서 나눴다.

| 부품 | 폴더 |
|---|---|
| 해석기 (파서, 한 단계 실행, 상태 타입) | `src/interp/` |
| 공통 상태 (소스, 실행 기록, 되감기, 이어서 실행, 브레이크포인트, 출력, 게임 연결 지점) | `src/state/` |
| 에디터 (CodeMirror 6) | `src/panels/editor/` |
| 그 밖의 패널 (툴바, 콘솔, 수첩, 타임라인, 도움말) | `src/panels/` |
| 3D 저택 (Three.js) | `src/game/` |
| 화면 틀 (상단 바, 아이콘 바, 크기 조절) | `src/shell/` |
| 브라우저 디스크 접근, 브리지 클라이언트 | `src/platform/` |
| clang + lldb-dap 브리지 (개발 서버) | `server/bridge/` |
| 브라우저 데모(시뮬레이션 전용 어댑터) | `src/demo/`, `vite.demo.config.ts` |
| 브리지 결과를 세션으로 | `src/state/native/` |
| 화면 조립 | `src/app.tsx`, `src/main.tsx` |
| C 예제 | `examples/` |
| 3D 모델, 애니메이션, 음원 | `public/assets/manor-3d/` |
| 에셋 제작 원본 | `media/haunted-manor/` |
| 테스트 | `src/**/*.test.ts`, `server/**/*.test.ts` |
| 계약 | `src/state/`, `src/interp/types.ts` |

## 담당 영역

| 영역 | spec | 폴더 | 담당 |
|---|---|---|---|
| 작업 도구 (패널, 파일, 에디터, 툴바, 콘솔, 수첩, 타임라인, 단축키, 도움말) | `workspace-tools` | `src/panels/`, `src/state/` | (정해야 함) |
| 해석기 확장 (포인터, 배열, `printf`, 오류 감지) | `interpreter-pointers` | `src/interp/` | (정해야 함) |
| 게임 (맵) | (아직 없음) | `src/game/` | (정해야 함) |

## 로컬 환경

명령과 실행 조건은 `.kiro/steering/tech.md`의 `## 빌드`를 본다.
