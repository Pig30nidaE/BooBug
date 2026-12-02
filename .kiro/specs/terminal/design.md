# Design Document
## Overview
```mermaid
flowchart LR
  TP[panels/terminal<br/>TerminalPanel · xterm] -- connect / input --> TC[platform/terminal-client.ts<br/>fetch ndjson stream · POST]
  TC --> PL[server/bridge/plugin.ts<br/>/bridge/terminal/*]
  PL --> LV[LiveLldbManager<br/>program hub · stdin FIFO]
  PL --> SH[ShellManager<br/>node-pty login shell]
```
- 아래 패널 위의 탭(`app.tsx`의 `bottomTab`)이 Console과 Terminal을 바꾼다. 두 탭은 같은 `layout.console` 플래그로 켜고 끈다.
- `TerminalPanel`은 fetch를 모른다. `app.tsx`가 `TERMINAL_BRIDGE`(`connectTerminal` + `terminalBridge`)를 넘긴다.

## 서버 (`server/bridge/terminal.ts`)
- `TerminalHub`: 최근 출력 64 KB를 지니고, 새 구독자에게 먼저 보낸 뒤 `data`/`reset`/`exit`를 퍼뜨린다.
- `ShellManager`: `$SHELL -l`을 `node-pty`로 저장소 폴더(`server.config.root`)에서 띄운다. `TERM=xterm-256color`. 처음 `open`할 때 띄우고 서버가 닫힐 때 끈다. 띄우기 전에 node-pty prebuild의 `spawn-helper` 실행 권한을 고친다.
- `shellEnabled()`: `BOOBUG_SHELL === '1'`. `isLocalHost()`: Host가 `127.0.0.1`/`localhost`/`[::1]`.

## 프로그램 stdin (`server/bridge/live-session.ts`)
- live 세션의 `stdin.txt`는 FIFO(`mkfifo -m 600`)다. 브리지가 `r+`로 열어 쥐고 있어 프로그램이 읽으려고 열 때 막히지 않는다. Args / Stdin의 stdin을 먼저 쓴다.
- `input(data)`는 LLDB 명령 큐(`running`)를 거치지 않는다. Continue가 바로 그 입력을 기다리고 있을 수 있다. `endInput()`은 FIFO를 닫아 EOF를 준다.
- DAP `output` 이벤트를 `program` 허브로도 보낸다. 새 세션은 허브를 비운다(`reset`).
- 발견: 이 lldb-dap(LLVM 21, Xcode)은 launch의 `stdio`를 무시해서 녹화 실행의 stdin도 프로그램에 가지 않고 `scanf`에서 멈췄다. 두 곳 모두 `settings set target.input-path`로 stdin을 준다.

## 경로 (`plugin.ts`)
| 경로 | 하는 일 |
|---|---|
| `GET /bridge/terminal/stream?channel=program\|shell` | ndjson 이벤트, 25초마다 빈 줄 |
| `POST /bridge/terminal/input` `{channel, data}` | 64 KB 이하 |
| `POST /bridge/terminal/eof` `{channel:'program'}` | Ctrl+D |
| `POST /bridge/terminal/open`, `/resize` `{cols, rows}` | 셸 |
| `GET /bridge/health` | `shell` 플래그를 더함 |

## 화면 (`panels/terminal/terminal-panel.tsx`)
- Program: 디버그 중이면 live 스트림을 보인다(끝난 뒤에도). 입력은 live 세션이 열려 있을 때만, 줄 편집(Backspace, Enter, Ctrl+D)을 패널이 한다(FIFO는 tty가 아니라 에코가 없다). flow와 녹화 실행은 선택한 단계의 `snapshot.stdout`을 다시 그린다.
- Shell: 키를 그대로 보내고, 크기가 바뀌면 `resize`.

## Testing Strategy
- `server/bridge/terminal.test.ts`: 허브 재생, Host·셸 플래그, 셸에서 명령 실행, live 프로그램이 터미널 입력을 읽음.
- `server/bridge/bridge.test.ts`: 녹화 실행이 launch stdin을 읽음(회귀).
- 브라우저(2026-12-02, `BOOBUG_SHELL=1 pnpm dev`): Shell에서 `echo hello-$((40+2))` → `hello-42`. Program에서 `scanf` 프로그램에 `21` 입력 → `twice 42`, `[program exited with 0]`.
