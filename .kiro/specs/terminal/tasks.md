# Implementation Plan: terminal
## 시작 전 메모
- 새 라이브러리 `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0, `node-pty` 1.1.0(devDependency)는 2026-12-02 승인. `pnpm-workspace.yaml`의 `allowBuilds`로 node-pty의 설치 스크립트를 허용한다(패키지는 여전히 하나).
- 계약 변경: `src/state/native/protocol.ts`에 `TerminalEvent`, `TerminalChannel`, `NativeHealth.shell`을 더했다(`[계약]`).
## Tasks
- [x] 1. spec
- [x] 2. 서버 허브·셸·Host 검사 (`terminal.ts`)
  - _Requirements: 3, 4_
- [x] 3. live 세션 stdin FIFO와 program 허브, `target.input-path` 고침
  - _Requirements: 2_
- [x] 4. 경로 (`plugin.ts`)와 클라이언트 (`terminal-client.ts`)
  - _Requirements: 3, 4_
- [x] 5. Console / Terminal 탭과 `TerminalPanel`
  - _Requirements: 1, 2, 3_
- [x] 6. 테스트와 브라우저 확인
- [ ] 7. Linux에서 node-pty·FIFO 확인
- [ ] 8. 캡처를 붙인 PR (G5)
