# 데바나가리 자형 연구 01 · न·ग·म·भ의 공통 부품과 연결 높이

2026-12-16 · 현대 힌디어 독립 자형을 대상으로 한다. 기존 표준 1.0과 SVG는 유지하고 다음 교정에서 비교할 수치를 제안한다.

## 첫 번째 결정

न의 가로획을 म·भ와 함께 y=198에 맞추려던 판단을 수정한다. 세 자료에서 न의 가로획은 모두 म보다 높았다. 현재 SVG의 y=188은 이 관계를 이미 지킨다. 첫 시안에서는 y=188을 유지하고 매듭만 64.5×64에서 48×48로 줄인다. 상단 접점이 (188, 188)이면 새 중심은 (188, 212)다. 두 번째 시안에서만 y=180을 시험한다. 48은 끝부분의 무게를 줄이려는 설계 선택이며 교재가 정한 지름은 아니다.

## 한 글자는 여러 묶음에 속한다

[Naik 1권 표 35](https://ia600605.us.archive.org/21/items/typography-of-dev-nagari-vol.-1-final/Typography%20of%20DevNagari%20Vol.%201_Final.pdf#page=260)는 세로 기둥의 위치와 접합 방식에 따라 다섯 부류로 나눈다. 같은 책 [표 50](https://ia600605.us.archive.org/21/items/typography-of-dev-nagari-vol.-1-final/Typography%20of%20DevNagari%20Vol.%201_Final.pdf#page=340)은 쓰기 연습에서 공유하는 부품으로 ग·म·भ·न을 묶고, व·ब·क·ख를 다른 묶음에 둔다. 두 표를 함께 적용하면 기존 53자의 아홉 구조군은 유지하면서, 서로 다른 군의 글자를 같은 부품으로 대조할 수 있다.

[Lambert 7쪽](https://ignca.gov.in/Asi_data/3374.pdf#page=26)과 [Churad의 부품 도판](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fidc-piyush-vinod-churad-p3-report.pdf#page=83)도 이 네 글자를 함께 싣는다. ग에는 오른쪽 온기둥까지 이어지는 가로획이 없다. 세 글자와 매듭을 대조하되 가로획 높이 측정에서는 제외했다. [Naik 그림 57](https://ia600605.us.archive.org/21/items/typography-of-dev-nagari-vol.-1-final/Typography%20of%20DevNagari%20Vol.%201_Final.pdf#page=342)의 두 중간선도 모든 글자의 접점을 한 높이로 정하라는 근거가 되지 않는다.

## 가로획 위치를 직접 비교한 결과

머리선 중심을 0%, 오른쪽 온기둥 끝을 100%로 잡았다. 값이 작을수록 가로획이 위에 있다. 자료마다 글자당 한 도형을 비교한 탐색 결과다.

| 자료 | न | म | भ |
|---|---|---|---|
| 중앙힌디어국 점선 연습서 | 37% | 50% | 62% |
| Lambert 인쇄 본보기 | 36% | 55% | 51% |
| Churad 부품 도판 | 46% | 51% | 50% |
| 현재 Glyphian | 44% | 49% | 49% |
| 표준 1.0 목표 | 49% | 49% | 49% |

점선 연습서의 [न](https://www.eoiparis.gov.in/content/Deskbook-on-Orthography-of-Devanagari-Script-2-_compressed_3.pdf#page=47)·[म](https://www.eoiparis.gov.in/content/Deskbook-on-Orthography-of-Devanagari-Script-2-_compressed_3.pdf#page=52)·[भ](https://www.eoiparis.gov.in/content/Deskbook-on-Orthography-of-Devanagari-Script-2-_compressed_3.pdf#page=51)에서 마지막 완성 칸의 점 중심을 사용했다. 216dpi 회색조에서 위쪽 37%를 버린 영역의 머리선·가로획·온기둥 끝 y는 각각 (135.5, 194, 294.5), (135.5, 212, 290), (135.5, 228.5, 285.5)다. 각 가로획과 머리선의 수평 점열 중앙값을 썼다. 나머지 두 도판은 오른쪽 기둥 직전의 가로획 중심과 실제 기둥 끝을 측정했다. 원형 펜 끝과 인쇄된 끝에는 차이가 있다.

재검산은 (가로획−머리선)÷(기둥 끝−머리선)으로 한다. Lambert의 세 쌍은 (65,91,138), (49,89.5,122), (41.5,79.5,116)이고 Churad는 (60,106,160), (60,111,160), (60,111,161)이다. Lambert는 긴 변 2520, Churad는 2360으로 렌더링한 뒤 각각 y=500, 545를 뺀 값이다. 측정 단면을 좌우 3픽셀, 명암 문턱을 ±20만큼 바꾼 9조건에서도 두 도판의 न은 म보다 위였다. म과 भ의 상대 순서는 자료에 따라 달라 고정하지 않는다.

간격이 성긴 점선에서는 매듭의 정확한 지름을 알 수 없다. 실제로 점들의 세로 범위는 न이 기둥 높이의 약 30%, म이 약 26%다. 인쇄된 매듭이 작아 보인다는 이유로 교재의 필기 궤적까지 작다고 단정했던 해석은 철회한다.

## 판면과 펜의 관계

[Kaul 23쪽](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fkanika-kaul-p2-report.pdf#page=23)과 [Gohad 21쪽](https://www.dsource.in/sites/default/files/resource/history-devanagari-letterforms/downloads/file/70_122_history_devanagari_letterforms_New.pdf#page=21)은 위 기호·몸통·아래 기호의 높이를 Naik 6·12·6, Gokhale 4·8·4로 설명한다. [아동 수업 도판](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fkanika-kaul-p2-report.pdf#page=46)은 3·6·3이다. 세 비례 모두 현재 세로 100·200·100과 맞는다. [Gharat의 납작펜 연습](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fkailash-gharat-p1-report.pdf#page=12)은 2.5·6·2.5다. 1대2대1은 유지하되 납작펜의 폭을 원형 단선 펜의 굵기로 바꾸지 않는다. [고칼레 도판 재수록본](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fkailash-gharat-p2-report.pdf#page=27)은 부위 명칭을 확인할 수 있다.

## 힌디어 수업에서의 검토

- [Naik의 지역 변이 설명](https://ia600605.us.archive.org/21/items/typography-of-dev-nagari-vol.-1-final/Typography%20of%20DevNagari%20Vol.%201_Final.pdf#page=269)과 [Mangas의 지역별 설문](https://www.typotheque.com/research/regional-forms-of-devanagari-survey-report)을 함께 본다. 분석에 사용한 387건 중 힌디어 제1언어 집단의 ल 제1형 선호는 90.4%, 제2형은 2.4%다. 마라티어 집단의 제2형은 35.8%다. 이 조사는 뉴델리의 대표 표본이 아니다. ल·श의 기본형은 힌디어 교재를 우선한다.
- [Gupta의 북인도 3개교 예비 관찰](https://knowledge.uchicago.edu/records/w80a8-qrx88/files/20-136-1-PB.pdf?download=1#page=4)에는 아이들이 획을 반대로 올려 쓰면서 थ·य·भ·म·घ의 식별이 어려워진 사례가 있다. 이 다섯 자는 학습자가 직접 쓴 결과도 서로 구별되는지 평가한다.
- [Lambert 6쪽](https://ignca.gov.in/Asi_data/3374.pdf#page=25)과 [Naik 215쪽](https://ia600605.us.archive.org/21/items/typography-of-dev-nagari-vol.-1-final/Typography%20of%20DevNagari%20Vol.%201_Final.pdf#page=343)의 기본 순서는 특징부, 기둥, 머리선이다. 부호와 문자별 예외를 따로 대조한다. [Churad](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fidc-piyush-vinod-churad-p3-report.pdf#page=83)의 부품 개수를 획수로 옮기지 않는다.
- [Jaini 사례](https://www.typoday.in/2017/spk_papers/maithili-shingre-typoday-2017.pdf#page=14)에서 न्द의 매듭은 독립 न보다 작다. 단독 자모의 크기를 결합자에 그대로 강제하지 않는다.

## 출처 범위

[Naik 전 3권 공개 안내](https://rmvs.marathi.gov.in/3093)와 [IIT Bombay 서지](https://www.dsource.in/tool/devft/en/books.php)를 대조했다. [2권 부록 C](https://ia600509.us.archive.org/15/items/typography-of-dev-nagari-vol.-2-final/Typography%20of%20DevNagari%20Vol.%202_Final.pdf#page=321)는 Bhagwat의 연구를 다루며 [3권](https://ia600506.us.archive.org/7/items/typography-of-dev-nagari-vol.-3-final/Typography%20of%20DevNagari%20Vol.%203_Final.pdf#page=7)은 인쇄 표본집이다. Bhagwat 1961과 Gokhale 1983 논문은 재인용 부분, Dalvi 박사학위 연구는 [공식 초록](https://dsource.in/dcontent/idc-archive/collection/view-pdf.php?file=doc%2Fidc-girish-pdh-abstract.pdf#page=1)까지 확인했다. 원전의 해당 대목과 도판을 중심으로 검토했다.
