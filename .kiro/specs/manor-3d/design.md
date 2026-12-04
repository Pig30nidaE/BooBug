# 3D 저택 설계

> 2026-12-04 (#50): the heap graveyard (garden stairs, graves, ghosts) was removed from geometry, navigation and HUD. Heap blocks, including leaks at exit, are shown in Inspect.

기존 저택이 들어간 웹 앱 `c0639ba`에서 시작한다. CodeMirror, C 해석기와 실행 스냅샷은 현재 상태를 공유한다.

기존 Phaser 맵은 호출 관계를 한눈에 보여 준다. Three.js는 glTF 골격과 실시간 조명을 처리한다. 탐험 화면에 3D를 두고 기존 맵을 `Call map`으로 제공한다.

중앙 복도에 함수 작업실을 연결한다. 끝에는 정원과 아래층 묘지를 둔다. 통행 영역과 문 상태로 충돌을 검사한다. 플레이어는 탐험 위치를 가진다. 실행 주민과 묘지의 할당은 선택한 스냅샷을 따른다.

작업대를 조사하면 편집기에서 함수 선언을 표시한다. 무덤은 할당 함수, 줄, 크기와 상태를 표시한다.
