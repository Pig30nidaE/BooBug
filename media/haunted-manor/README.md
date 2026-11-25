# BooBug 저택 에셋

낮·밤 저택, 관리인, 편집 동작, 메모리 표식, 함정과 소리를 담은 웹 데모용 에셋이다. 미리보기는 코드 실행 없이 에셋을 보여 준다.

## 브라우저 검증

- 웹앱에서 **Asset gallery**를 누른다. 그림·동작·소리를 검색하고 재생할 수 있다.
- **Open C verification example**을 누른 뒤 **Step**으로 이동·할당·해제 효과를 확인한다.
- 예제의 `mode`는 0이면 정상 종료, 1이면 누수와 실패 종료, 2이면 실행 오류를 보여 준다. 값을 바꾼 뒤 **Reset** 또는 **Resume with edits**를 누른다.
- 소리는 게임에서 **Sound off**를 눌러 켠다. 갤러리에서는 선택한 음원의 재생 버튼을 누른다.
- 예제에서 **Step** 두 번이면 `main`에서 `workshop`으로 들어간다. 여섯 번째 Step에서 `main`으로 돌아온다. 갤러리의 `passage-open`은 문짝 다섯 장을 따로 보여 준다.
- 세 번째와 다섯 번째 **Step**은 같은 칸에서 판자를 올리고 걷는다. 갤러리에서 `memory-lift`와 `memory-clear`를 프레임별로 볼 수 있다.
- 열린 출구는 종료 코드 0, 막힌 출구는 0 이외의 코드를 표시한다. 끝까지 남은 블록에는 종료 코드와 별도로 `!`를 붙인다. 실행 오류는 해당 방에 줄 번호를 남긴다.
- **Resume with edits**는 유효한 함수 추가·삭제를 지도에 반영한다. 다른 방은 같은 자리에 남는다. 문법 오류는 초안에 거절 표시를 남긴다.
- 편집기 위 **Breakpoint**에 줄 번호를 입력하고 **Continue to breakpoint**를 누른다. 실행이 그 줄 앞에서 멈추면 방 바닥에 소금 선이 보인다. 코드 변경을 적용하면 줄 번호를 다시 지정한다.
- 검사창에서 변수 이름을 눌러 감시한다. **Step**으로 값이 바뀌면 리본이 반응하고, 되감으면 그때의 값으로 돌아간다.
- 갤러리의 **Arrays**, **Pointers**, **Hazards**, **Threads**는 해석기가 아직 지원하지 않는 기능의 그림과 동작 모음이다. 이중 해제와 호출 깊이 초과는 실제 실행에서 따로 표시된다.

| 파일 | 사용 |
|---|---|
| [웹앱용 파일](../../public/assets/haunted-manor/) | Phaser 아틀라스 PNG·JSON, 동작 JSON, WAV |
| `draw.py`, `expansion.py`, `worldkit.py` | 캐릭터·저택·값·함정 원본과 내보내기 |
| `toolkit.py`, `motionkit.py`, `soundkit.py` | UI·도구·효과·음원 원본 |
| `preview.template` | 독립 미리보기 원본 |

## 적용

- 맵은 400 × 224 픽셀이다. 정수 배율과 최근접 보간을 사용한다.
- `map/day` 또는 `map/night`를 그린 뒤 `map/structure`를 겹친다.
- 관리인은 호박색 모자와 청록 허리띠를 유지한다. 낮에는 망치, 밤에는 손전등을 든다.
- 관리인 프레임은 50 × 48 픽셀이다. 발 기준점은 `[22, 42]`다.
- 좌향은 프레임을 뒤집는다. 손전등도 같은 방향으로 뒤집는다.
- `torchTips`는 각 프레임 안에서 빛이 시작하는 픽셀을 담는다.
- 호출과 반환에서 손전등은 관리인의 손 위치와 방향을 따라간다. 도착할 방의 문은 손이 닿을 때 열린다.
- 판자는 망치가 닿는 170ms에 바뀐다. 착지 먼지는 점프 시작 405ms에 나온다.
- 미호출 방은 판자로 막힌 문을 쓴다. 열린 문 프레임은 별도로 제공한다.
- 연결된 미해제 할당과 줄 없는 판자 더미는 별개 상태다. 누수 판정은 앱에서 전달한다.
- 할당·해제 클립은 원래 메모리 그림과 같은 칸을 쓴다. 48 × 46 프레임의 기준점은 `[24, 39]`다.
- 벽, 기둥, 계단, 난간, 판자 다리와 마루 끝으로 방을 조립할 수 있다.
- 갈림길, 반복 길, 잠긴 문과 출구는 각각 독립 프레임이다.
- 중단점, 복귀 지점, 사고 묘비는 발밑 기준점 `[18, 38]`을 쓴다.
- 배열 끝, 끊긴 밧줄, 무너진 판자, 지하실 더미는 서로 다른 프레임이다.
- `explorer-run`은 제자리 반복 재생이다. 이동 거리와 방향은 Phaser가 정한다.
- `motion.json`의 `cues`는 급정지, 값 탐지, 추락, 할당, 수정 후 복귀를 연결한다.
- `contactMs`는 동작 시작부터 효과가 시작되기까지의 시간이다.
- `cues`는 앱 이벤트에 붙일 그림과 시간을 담는다. 중단·할당·실패 판정은 앱이 한다.

## 에셋 참조

| 장면 | 키와 표시 |
|---|---|
| 줄·함수 편집 | `installPlank`, `replacePlank`, `removePlank`, `assembleFunction`, `removeFunction` 동작과 접촉 시간 |
| 수정 미리보기와 반영 | `seal/proposed`, `confirmPatch`, `cancelPatch`, `rejectPatch`, `resumeAfterPatch` |
| 밤 실행과 탐색 | `ui/breakpoint` 소금 선, `ui/start` 시작 깃발, `tool/body-lantern` 몸 위치, `ui/watch-*` 감시 |
| 코드 구조 | `room/`, `door/`, `tile/`, `value/`, `pointer/`. 이름·값·인덱스는 앱 텍스트로 겹친다. |
| 함정과 실패 | `memory/`, `hazard/`, `door/failed-exit`. 확정 판정과 누수 수치는 앱에서 받는다. |
| 일행·프로세스 | `crew-wait`, `crew-walk`, `crew-possessed`, `hazard/house-*`. 스레드 및 프로세스 수는 앱이 정한다. |
| 수첩·도감·테이프 | `ui/notebook`, `ui/bestiary`, `ui/undiscovered`, `ui/tool-*`, `ui/tape`, `ui/play`, `ui/pause`, `ui/rewind` |
| 오디오 | `sound`의 파일과 반복 여부를 읽는다. `soundCues`에서 효과 키에 대응하는 음원을 찾는다. |

`kitFx` 기준점은 `[48, 43]`이다. `contactMs`에 효과를 시작하고 프레임별 `durationMs`로 재생한다. 연속 탐색과 되감기는 현재 상태 그림을 복원한다. 사용자 소리 설정과 동작 줄이기는 앱에서 연결한다.

```js
this.load.atlas('manor', 'assets/haunted-manor/manor.png', 'assets/haunted-manor/manor.json');
this.load.json('manor-motion', 'assets/haunted-manor/motion.json');
```

저장소 루트에서 Pillow가 있는 Python 3.10 이상으로 실행한다. PNG, JSON, WAV가 웹앱용 폴더에 만들어진다. 미리보기 HTML에는 이미지와 소리가 포함된다.

```sh
python3 -B media/haunted-manor/draw.py --preview release/haunted-manor/full-kit.html
```

이미지와 WAV는 저장소의 원본 코드로 생성한다. 효과음은 모노 PCM 22,050 Hz다. 외부 이미지·폰트·음원 의존성은 없다.
