# 중심선 추적 초안 생성기

FSI·NIE 교재 확인 전 단계의 획 경로 초안을 만든다. 생성 결과는 `src/data/sinhala.ts`에 `traced: true`로 들어간다.

1. Noto Serif Sinhala(OFL)를 wght 400, wdth 100으로 고정해 `scripts/trace/serif400.ttf`로 저장한다. 원본은 google/fonts 저장소의 `ofl/notoserifsinhala`에 있다.
2. `.references/`의 Hela Nomad 좌표열은 **획 순서와 방향**에만 쓴다. 각 점을 세리프 글꼴의 골격선(skeleton)으로 옮기고, 작은 머리 고리는 같은 방향의 원으로 새로 만든다. 외부 좌표 자체는 결과에 남지 않는다.
3. `python3 gen.py "<문자들>" paths.json cuts.json` 후 `python3 chk.py paths.json out.png`로 대조 그림을 본다. 필요 패키지: numpy, scipy, scikit-image, Pillow.

단계(`cuts.json`)는 머리 고리 끝, 큰 방향 전환, 가장 긴 구간의 최저점에서 나누며 글자당 최대 4단계다. FSI 단계도가 있는 글자는 화면에서 교재 프레임과 대조해 손으로 고친다.
