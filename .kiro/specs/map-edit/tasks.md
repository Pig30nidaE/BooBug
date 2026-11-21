# Tasks: 맵 편집 → 코드 반영

- [x] M1 계약: `contracts/map-edit.d.ts` (R4.1)
- [x] M2 코어: `src/map-edit.cjs`의 `planMapEdit` — addRoom, removeRoom (R1, R2.1–R2.3, R4.3)
- [x] M3 코어 테스트: `src/__tests__/map-edit.test.cjs`, `npm test` (Q1)
- [x] M4 A 호스트: `mapEdit` 메시지 처리, revision·version 확인, 확인 모달, `WorkspaceEdit` (R1.3, R2.3–R2.4, R3)
- [x] M5 임시 버튼: `+ Room`, `Remove room` (R4.2)
- [x] M6 묶기: `workbench/package.mjs` 복사 목록에 `src/map-edit.cjs` 추가
- [x] M7 앱에서 확인: `npm run package:mac` → `npm start`, 방 추가·지우기 후 Monaco와 맵 갱신
- [x] M9 코어: `addStatement`, `planNewFile`, 분석 결과에 본문 `{` `}` 위치 추가 (R5, R6)
- [x] M10 A 호스트와 임시 버튼: `+ Statement`, `+ File` (R5, R6)
- [ ] M11 앱에서 확인: 문장 추가(끝·시작), 파일 추가 후 맵과 Monaco 갱신
- [ ] M8 B 호스트: `desktop/main.cjs`에서 같은 코어로 `doc.text` 반영 (다음 단계)
