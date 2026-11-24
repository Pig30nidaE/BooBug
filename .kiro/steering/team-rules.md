---
inclusion: always
---

# Team rules

규칙은 README.ko.md `## 협업 규칙`에만 있다. 이 파일은 규칙을 다시 적지 않는다.
코드를 쓰거나 고치거나 커밋·PR을 만들 때 그 섹션의 규칙 ID(A, S, C, Q, G, K)를 모두 따른다.

## 규칙 검사 담당

| 담당 | 규칙 |
|---|---|
| Biome (자동) | S6, S8, S10, S4(파일 이름), A1, A2, A3 |
| tsc (자동, `pnpm typecheck`) | S2, S5, S11 |
| PRoof 모델 | A4, S1, S3(모듈 상수), S7, S9, Q1–Q4, C1–C3, G1–G8, K1–K4 |

tsc는 `tsconfig.json`(strict)으로 `pnpm typecheck`에서 돈다. `biome.json`은 아직 없어서 Biome 검사는 준비 중이다.
준비되기 전까지는 Biome 담당 규칙도 PRoof 모델이 검사한다.

## Kiro가 일할 때

- 규칙과 이 steering이 다르면 README가 맞다.
- 코드를 바꾼 뒤 어긴 규칙이 있으면 ID와 함께 알린다. 예: "S8: console.log 남음".
- 자동 수정이 '예'인 규칙만 묻지 않고 고친다. '아니요'는 고치기 전에 알린다.
- PR 설명은 `.github/pull_request_template.md`를 채운다 (G5).
- 사람이 읽고 이해한 뒤 PR을 올린다 (K3). Kiro가 혼자 merge하지 않는다.
- `## 확인 중` 파일은 규칙 검사에서 제외한다.
- `examples/`는 포맷 검사에서 제외한다.

#[[file:README.ko.md]]
