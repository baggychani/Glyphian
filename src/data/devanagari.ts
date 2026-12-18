// Central Hindi Directorate, section 2.1, p. 10.
// https://chd.education.gov.in/sites/default/files/devanagari-lipi.pdf#page=10
// Keep each grapheme intact, including nukta letters and conjuncts.
const rows: [number, string, string, string][] = [
  [0, "모음", "अ आ इ ई उ ऊ ऋ ए ऐ ओ औ", "a ā i ī u ū ṛ e ai o au"],
  [0, "부호", "अं अः", "aṃ aḥ"],
  [1, "연구개음", "क ख ग घ ङ", "ka kha ga gha ṅa"],
  [1, "경구개음", "च छ ज झ ञ", "ca cha ja jha ña"],
  [1, "권설음", "ट ठ ड ढ ण", "ṭa ṭha ḍa ḍha ṇa"],
  [1, "치음", "त थ द ध न", "ta tha da dha na"],
  [1, "양순음", "प फ ब भ म", "pa pha ba bha ma"],
  [1, "반모음", "य र ल व", "ya ra la va"],
  [1, "마찰음", "श ष स ह", "śa ṣa sa ha"],
  [1, "결합 자음", "क्ष त्र ज्ञ श्र", "kṣa tra jña śra"],
  [1, "탄설음", "ड़ ढ़", "ṛa ṛha"],
  [1, "추가 자음", "ळ", "ḷa"],
];

export const devanagari = rows.flatMap(([group, family, letters, roman]) => {
  const names = roman.split(" ");
  return letters.split(" ").map((char, i) => ({
    char,
    name: names[i],
    group,
    family,
  }));
});
