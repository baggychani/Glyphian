# Glyphian 작업 인수인계

## 현재 상태

싱할라 독립 모음 18자와 자음 41자 전부에 시범 경로가 있다. 32자는 FSI 도해를 확인했고 26자는 Hela Nomad의 방향을 참고했다. ඥ(U+0DA5)는 자형만 확인되어 순서가 추정이다. 다음 검토는 이 글자와 FSI 도해가 없는 글자부터 한다. 방향을 확인하는 자료와 학교 표준 획순 검증을 구분한다.

직접 쓴 버전은 기본 데이터와 분리한다. `WritingBoard.tsx`에서 기록하고 `src/engine/ink.ts`에서 경로를 만든다. 원본 좌표와 시간은 보정 전 상태로 저장한다. `src/engine/takes.ts`는 브라우저 로컬 저장, `src/engine/score.ts`는 실제 필기 리듬과 자동 생성 리듬을 처리한다.

문자 체계는 `src/data/scripts.ts`에 등록한다. `document.ts`의 `prepare`는 기존 SVG와 개인 필기 경로를 직접 사용한다. 글꼴 정합 코드 `prepareFont`는 실험용으로 분리했다. UI에는 기본 드롭다운을 쓰지 않는다. 펜을 떼는 지점, 학습 경계, 운동 감속점은 독립적이다. 수동 편집과 검토는 `Editor.tsx`에서 한다. `src/sdk.ts`와 스튜디오는 `render.ts`와 재생 시계를 공유한다. `public/sdk`는 `npm run build:sdk`로 생성하므로 직접 편집하지 않는다. v2 JSON은 편집 이력과 글꼴 윤곽을 포함하고 v1 읽기도 유지한다.

### 단계(phase) 기준

- FSI 단계도의 누적 프레임 수를 단계 수로 삼는다. 보통 3~4단계다.
- FSI가 없는 글자는 머리 고리 끝, 펜 방향이 크게 바뀌는 곳에서 나누며 글자당 최대 4단계다.
- NIE 쓰기 교재의 「글자 위로 손가락을 따라가요」 화살표와 지도서의 방향 번호는 진행 방향 표시다. 화살표 개수를 단계 수로 옮기지 않는다.

### 자형 제작 원칙

- 기존 16자의 SVG 자형을 기준으로 삼는다. 몸통 y=100~300, 보조선 y=150, 머리 고리 높이 약 44를 지킨다.
- 인쇄용 글꼴에서 중심선을 자동 추출하지 않는다. Hela Nomad 좌표는 방향과 순서 대조에만 쓰고 최종 좌표에 넣지 않는다.
- 같은 구조는 공통 구성 요소(loop, head, cap, aBase, ring)를 재사용한다. ර는 ඊ의 ring을 그대로 쓴다. 고리는 아래에서 시작해 오른쪽으로 올라가는 기존 방향을 따른다.
- 3~4자씩 만들고 `node --experimental-strip-types scripts/sheet.mjs 글자들`로 기존 글자와 나란히 그려 비교한다. 결과는 `.references/sheet.png`에 저장되고, 터미널에 명령별 길이 비율이 나와 phaseEnds를 정할 때 쓴다.

## 자료 위치

[문자별 대조표](docs/sinhala-strokes.md)에 59자의 코드, 교재 페이지, 도해 번호, 공개 원문 링크가 있다. [디자인 기준](DESIGN.md)과 [실행 방법](README.md)도 참고한다.

- 같은 PC에서는 프로젝트의 `.references/` 폴더에 FSI 교재, NIE 쓰기 교재와 지도서, 문자별 JSON 58개가 있다. Git에서 제외한 로컬 자료다.
- 다른 PC에서는 Node.js 24로 `node scripts/references.mjs`를 실행하면 누락 자료를 받는다. 네트워크가 필요하다. 원격 사이트가 막히면 대조표의 원문 링크로 확인하거나 기존 PC에서 해당 폴더를 직접 옮길 수 있다.
- FSI는 `FSI-ED192569.pdf`의 PDF 쪽수, NIE는 `NIE-Akuru-Nuwana-2.pdf`의 인쇄 쪽수가 기준이다. NIE의 해당 PDF 위치는 인쇄 쪽수에 4를 더한다. 스캔본을 이미지로 열어 화살표의 시작과 진행 방향을 본다.
- 외부 좌표열은 방향과 순서 대조용이다. Glyphian의 SVG 중심선은 직접 그린다. 교재의 진행 단계 수와 펜을 실제로 떼는 횟수를 구분한다.

## 구현과 확인

1. `src/data/sinhala.ts`의 `drafts`에 문자 키, 출처(`fsiPage` 또는 `page`), 획별 SVG `paths`를 추가한다. 좌표는 500×400, 본체의 기본 높이는 y=100~300이다. 새 출처는 내보내기 메타데이터도 함께 확장한다.
2. 같은 파일의 `phaseEnds`에 획별 구간 끝을 경로 길이에 대한 누적 비율로 기록한다. 각 행은 증가하며 1로 끝난다. 여러 획이 같은 누적 도해에 속할 때는 이어지는 획 사이의 경계를 `joinAfter`에 0부터 시작하는 획 인덱스로 기록한다. 획이 둘 이상이어도 화면에 표시하는 단계 번호는 연속이다. 전체 문자 시간축과 구간 재생은 `src/engine/motion.ts`, `src/Transport.tsx`에서 처리한다.
3. `npm ci` 후 `npm test`와 `npm run build`를 실행한다. Windows에서 업데이트 완료 시 `npm run update`가 검사, 빌드, 로컬 서버 재시작을 함께 수행한다. `npm run dev` 기본 주소는 http://127.0.0.1:5178 이다.
4. 브라우저에서 새 문자마다 완성 자형, 전체 재생, 단계 선택, 고정 시간축, 반복 대기, 작은 창의 잘림을 확인한다. README와 이 문서의 남은 목록을 갱신한다.

로마자 표기는 [Noto Sans](https://github.com/google/fonts/tree/main/ofl/notosans)의 라틴 확장 및 결합 부호를 포함한 로컬 서브셋 `src/fonts/noto-roman.woff2`를 쓴다. 라이선스는 같은 폴더의 Noto-OFL.txt에 있다.
