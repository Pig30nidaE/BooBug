# Tasks: 방 상태 추론

> 이 spec은 `.kiro/specs/execution-state/`로 대체되었다(그 spec의 D4). 이 문서를 근거로 새 코드를 짜지 않는다. `src/room-state.cjs`는 추론 엔진으로 그대로 쓴다.

- [x] S1 계약: `contracts/room-state.d.ts` (R1, R6)
- [x] S2 코어: 함수·문장·의존성 추출, 캐시 키 (R1, R2)
- [x] S3 코어: 불리는 쪽부터 처리, early cutoff, 재귀 묶음 (R3)
- [x] S4 코어: 앞부분 재사용 (R4)
- [x] S5 코어: 프롬프트 블록, 응답 검사 (R5, R6)
- [x] S6 테스트: 가짜 모델로 호출 횟수와 재사용 확인 (Q1)
- [ ] S7 API 제공자 어댑터, 키는 SecretStorage 또는 환경 변수 (제공자 결정 필요)
- [ ] S8 A 호스트·webview 연결: `roomEnter` → `roomState`, 지금은 방 클릭으로 대신
- [ ] S9 캐시 저장 (globalStorage)
- [ ] S10 B 호스트 연결
