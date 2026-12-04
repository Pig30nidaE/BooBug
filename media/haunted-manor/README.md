# BooBug 저택 에셋 제작 원본

이 폴더는 이전 2D/Phaser 저택의 제작 원본과 현재 앱에서 사용하는 효과음의 생성 원본을 보존한다.
현재 앱은 Three.js 3D 모델을 사용하며, 이 폴더의 2D 아틀라스·갤러리·미리보기는 배포하지 않는다.

## 현재 앱의 에셋

- [3D 모델·애니메이션·음원](../../public/assets/manor-3d/)
- [에셋 선택·라이선스 및 3D 모델 재생성](../../THIRD_PARTY_LICENSES.md)
- `soundkit.py` — 효과음 합성 원본 (Python 표준 라이브러리, 모노 PCM 22,050 Hz)

### 효과음 재생성

저장소 루트에서 다음 명령으로 원본 효과음을 `release/` 안에 생성한다.

```sh
python3 -B -c 'import sys; from pathlib import Path; sys.path.insert(0, "media/haunted-manor"); from soundkit import write_sounds; write_sounds(Path("release/haunted-manor/audio"))'
```

현재 앱에서 사용하는 11개 WAV만 `public/assets/manor-3d/audio/`에 복사한다.
나머지 과거 효과음과 미리보기 결과물은 배포하거나 커밋하지 않는다.

## 보존된 2D 제작 자료

| 파일 | 용도 |
|---|---|
| `draw.py`, `expansion.py`, `worldkit.py` | 캐릭터·저택·값·함정 원본과 내보내기 |
| `toolkit.py`, `motionkit.py`, `soundkit.py` | UI·도구·효과·음원 원본 |
| `preview.template` | 독립 미리보기 원본 |
| [아트 고도화 계획](art-upgrade-plan.md) | 이전 제작 과정과 설계 근거 |

이전 아틀라스는 [Git 이력](https://github.com/Pig30nidaE/BooBug/tree/c0639ba/public/assets/haunted-manor)에서 확인할 수 있다.
재현이 필요한 경우에만 Pillow가 있는 Python 3.10 이상으로 다음 명령을 실행한다.

```sh
python3 -B media/haunted-manor/draw.py --preview release/haunted-manor/full-kit.html
```

이 명령은 이전 형식의 PNG·JSON·WAV를 `release/haunted-manor/atlas/`에 만든다.
현재 앱의 배포 폴더 `public/`에는 쓰지 않으며, 생성 결과물은 Git에서 제외된다.
