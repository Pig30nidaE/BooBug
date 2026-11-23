# 비교 결과: codemirror-spike

기간: 2026-11-24 ~ 2026-11-25. 작업은 Kiro(에이전트)가 했고, 사람이 결과를 읽고 판단한다.

## 결론 요약

| 기준 | 결론 | 한 줄 이유 |
|---|---|---|
| 1. 되감기가 다시 실행 없이 바로 되는가 | (작성 전) | |
| 2. 코드 변경 후 이어서 실행되는가 | (작성 전) | |
| 3. 브라우저에서 바로 열리는가 | (작성 전) | |
| 4. 해석기 C 기능 목록과 작업량 | (작성 전) | |
| 5. 2026-12-04 전체 완성 추정 | (작성 전) | |

## 기준 1: 되감기

(작성 전)

## 기준 2: 코드 변경 후 이어서 실행

(작성 전)

## 기준 3: 브라우저에서 바로 열기

설치와 첫 화면 측정 (작업 1, 2026-11-24):

| 단계 | 명령 | 걸린 시간 |
|---|---|---|
| pnpm 켜기 | `corepack enable pnpm` (pnpm 12.23.0 내려받기 포함) | 약 10초 |
| 첫 의존성 설치 (네트워크) | `pnpm add ...` 두 번 | 3.3초 |
| 다시 설치 (store 캐시 있음) | `rm -rf node_modules && pnpm install --frozen-lockfile` | 0.17초 |
| dev 서버 | `pnpm dev` | `ready in 61 ms` |

- pnpm 12는 `phaser`의 설치 스크립트를 승인 대기로 두었다(`pnpm approve`). 승인하지 않아도 빌드와 실행에 문제가 없어 그대로 두었다.
- 브라우저 첫 화면까지의 스톱워치 값은 작업 9에서 Editor와 Map이 다 붙은 뒤 잰다.

## 기준 4: 해석기 C 기능과 작업량

(작성 전)

## 기준 5: 2026-12-04 전체 완성 추정

(작성 전)

## 결정 영향

(작성 전)

## 결정된 항목 처리

| 항목 | 처리 |
|---|---|
| pnpm, `pnpm-lock.yaml` | `corepack enable pnpm`으로 pnpm 12.23.0을 켰다. `package.json`의 `packageManager`로 버전을 고정했다. lockfile은 `spike/codemirror/pnpm-lock.yaml`에만 있다 |
| 승인된 라이브러리 | vite 8.3.8, react·react-dom 19.3.1, phaser 4.2.1, codemirror 6.0.2, @codemirror/state 6.7.6, @codemirror/view 6.43.15 |
| 추가 승인 라이브러리 (2026-11-24 "전부 승인") | @vitejs/plugin-react 6.3.0, @types/react·@types/react-dom 19.3.0, @types/node 26.6.6, @codemirror/lang-cpp 6.0.3, fast-check 4.11.0. 폴백은 쓰지 않았다 |
| TypeScript | typescript 7.0.2. `pnpm exec tsc --noEmit` 동작 확인 |
| 폴더 | `spike/codemirror/` |
| main 병합, G4 | 병합하지 않는다. G4 적용 안 함 |

## 끝내지 못한 요구사항

(없음, 작성 중)

## Hour_Log

시간은 실제 시각(KST) 기준이다. 계획 시간은 design.md의 예산이다.

| 작업 | 시작 | 끝 | 걸린 시간 | 계획 | 비고 |
|---|---|---|---|---|---|
| 1 뼈대·설치 | 11-24 00:22 | 11-24 00:26 | 0.07h | 1.0h | 캐시된 store 덕에 설치가 빠름 |
| 2 타입과 파서 (+ 변형 생성기) | 11-24 00:26 | 11-24 00:29 | 0.05h | 1.5h | fast-check 승인으로 `mulberry32` 대신 `fc.Arbitrary` |
| 3 해석기 (+ 속성 1–5) | 11-24 00:26 | 11-24 00:31 | 0.08h | 3.0h | 예제 30 Step 확정 (설계 계산과 같음). 한도 오류 줄은 `while` 줄 |
| 4 세션 (+ 속성 6–11), 5 체크포인트 | 11-24 00:31 | 11-24 00:36 | 0.08h | 2.0h | Req 9.2의 줄 기준이 예제에서 늘 재시작을 만들어 "다음 문장 비교"로 바꿈 (design.md에 기록) |
| 6 에디터 | 11-24 00:36 | 11-24 00:37 | 0.02h | 1.0h | 눈으로 보는 확인은 작업 9.1 브라우저 스모크로 미룸 |
| 7 맵 (+ 속성 12) | 11-24 00:37 | 11-24 00:38 | 0.03h | 2.0h | Phaser 4.2.1 타입에 `fillRoundedRect`, `add.circle`, `children.removeAll` 있음. 그리기 확인은 작업 9.1 |
