# Requirements Document
## 배경
아래 패널의 Console은 LLDB 명령 콘솔이다. 프로그램 출력은 그 줄에 섞여 나오고, stdin은 실행 전에 Args / Stdin에 적은 글자를 파일(`stdin.txt`)로 넘길 뿐이다. 실행 중에 키보드로 입력하거나, 개발 컴퓨터의 셸을 쓸 곳이 없다.

## 결정된 항목
| # | 결정할 것 | 결정 |
|---|---|---|
| T1 | 터미널 종류 | 프로그램 터미널과 셸 터미널 둘 다 |
| T2 | Console | 그대로 두고 아래 패널을 Console / Terminal 탭으로 나눈다 |
| T3 | 라이브러리 | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0(화면), `node-pty` 1.1.0(셸, 개발 서버 전용 devDependency). 2026-12-02 승인 |
| T4 | 셸을 켜는 방법 | `BOOBUG_SHELL=1 pnpm dev`일 때만. Host 검사를 더한다 |
| T5 | 전송 | 새 WebSocket 없이 `fetch` 스트림(ndjson)으로 출력을 받고 POST로 입력을 보낸다. 기존 `X-BooBug` 헤더·같은 출처 검사를 쓴다 |

## Glossary
- **Program_Terminal**: 디버그 중인 C 프로그램의 stdout을 보여 주고 키 입력을 stdin으로 보내는 화면.
- **Shell_Terminal**: 개발 서버가 저장소 폴더에서 띄운 로그인 셸(`$SHELL`, 없으면 zsh)의 화면.
- **Terminal_Stream**: `/bridge/terminal/stream`의 줄 단위 JSON 응답. `data`, `reset`, `exit` 이벤트를 보낸다.

## Requirements
### Requirement 1: 탭
1. 아래 패널 위에 Console / Terminal 탭이 있다. Console은 지금과 같다.
2. Terminal 안에서 Shell이 먼저(기본)이다. Program 탭은 live LLDB 디버그 중에만 보인다. 셸이 꺼져 있으면 켜는 법을 보여 준다.

### Requirement 2: Program_Terminal
1. live LLDB 세션(START DEBUG)이 열리면 프로그램의 stdin은 FIFO이고, 터미널에서 친 줄이 Enter로 프로그램에 간다. 입력한 글자는 터미널에 그대로 보인다(줄 편집: 글자, Backspace, Enter, Ctrl+D는 입력 끝).
2. 프로그램 출력은 LLDB가 보내는 대로 바로 터미널에 나온다. 세션이 다시 시작되면 화면을 비운다.
3. Args / Stdin에 적은 stdin은 세션을 시작할 때 먼저 FIFO에 쓴다.
4. live 세션이 아니면(flow, 녹화 실행) Program 탭은 없다. 기록된 출력은 Console에서 본다(2026-12-02 변경).
5. 녹화 실행(`/bridge/run`)의 stdin은 지금처럼 파일이다.

### Requirement 3: Shell_Terminal
1. `BOOBUG_SHELL=1`이 아니면 셸 경로는 403이고 화면에 켜는 법을 알린다.
2. 셸은 앱에서 연 프로젝트 폴더에서 뜬다. 브라우저가 경로를 주지 않으므로 폴더 이름과 파일 12개의 크기로 Spotlight(`mdfind`)에서 찾는다(파일이 모두 있고 60% 이상 크기가 같을 때). 다른 폴더를 열면 `cd`한다. 못 찾으면 개발 서버 폴더에서 뜨고 그렇게 알린다.
3. 셸은 처음 열 때 띄우고, 탭을 닫아도 살아 있다. 다시 열면 최근 출력(최대 64 KB)을 다시 보여 준다. 셸이 끝나면 다시 열 때 새로 띄운다.
4. 화면 크기가 바뀌면 pty 크기도 바꾼다.
5. 개발 서버가 닫히면 셸도 끝난다.
6. 새로고침할 때 "사이트에서 나갈까요?" 경고를 띄우지 않는다. 디스크에 안 쓴 편집도 브라우저 저장소에 남아 새로고침 뒤 돌아온다(2026-12-02).

### Requirement 4: 신뢰 경계
1. 모든 터미널 경로는 `X-BooBug: 1`, 같은 출처, `Host`가 `127.0.0.1` 또는 `localhost`여야 한다.
2. 입력 한 번은 64 KB 이하다.

## 열린 항목
- Linux에서 node-pty와 FIFO 동작은 확인하지 않았다. Windows는 브리지 자체가 지원하지 않는다.
- 프로그램이 `scanf`에서 기다리는 동안 Step/Continue 응답도 기다린다. "입력 대기" 표시는 하지 않는다.
- node-pty 1.1.0의 macOS prebuild는 `spawn-helper` 실행 권한이 빠져 있어서 셸을 띄우기 전에 권한을 고친다.
