// Original interface studies. Coordinates describe a 500 × 400 artboard.
// Educational arrows inform the route, but pen lifts have not been certified.
const loop =
  "M 193 144 C 217 144 221 102 192 102 C 163 102 166 144 193 144 C 232 144 211 103 193 102 C 225 102 243 119 249 144";
const head =
  "M 193 145 C 221 145 222 103 193 103 C 164 103 163 145 193 145 C 223 145 224 103 193 103 C 225 103 244 125 249 144 C 196 144 155 167 155 221";
const cap = "C 265 91 326 91 350 146 L 164 146";
// Round body with its rising flick, shared by ර and ඊ.
const ring =
  "M 207 153 C 270 120 337 161 337 224 C 337 267 299 301 249 301 C 164 301 128 197 207 153 L 302 92";
// The base shifts left to make room for a vowel mark.
const aBase = [
  "M 159 101 C 187 101 188 143 159 143 C 131 143 131 101 159 101 C 203 101 229 121 249 151 C 175 123 97 153 97 216 C 97 307 216 332 279 249",
  "M 249 346 L 249 100 C 297 132 307 175 249 179",
];
const drafts: Record<
  string,
  { page?: number; fsiPage?: number; paths: string[] }
> = {
  අ: {
    fsiPage: 30,
    paths: [
      "M 213 101 C 241 101 242 143 213 143 C 185 143 185 101 213 101 C 257 101 283 121 303 151 C 229 123 151 153 151 216 C 151 307 270 332 333 249",
      "M 303 346 L 303 100 C 351 132 361 175 303 179",
    ],
  },
  ආ: {
    fsiPage: 37,
    paths: [
      ...aBase,
      "M 324 164 C 387 126 427 183 398 238 C 381 270 352 277 319 269",
    ],
  },
  ඇ: {
    fsiPage: 37,
    paths: [
      ...aBase,
      "M 324 166 L 401 166 C 340 196 328 252 356 282 C 369 297 390 301 413 291",
    ],
  },
  ඈ: {
    fsiPage: 40,
    paths: [
      ...aBase,
      "M 324 151 L 397 151 L 326 207 L 395 207 C 333 243 344 315 416 294",
    ],
  },
  ඉ: {
    fsiPage: 34,
    paths: [
      "M 252 151 C 282 151 282 193 252 193 C 222 193 222 151 252 151 C 284 151 279 210 221 210 C 144 210 162 101 249 101 C 337 101 354 247 237 247 C 324 228 319 302 246 302 C 222 302 199 292 188 273",
    ],
  },
  ඊ: {
    fsiPage: 40,
    paths: [
      ring,
      "M 355 113 C 355 138 315 138 315 113 C 315 87 355 87 355 113",
      "M 225 95 C 225 120 185 120 185 95 C 185 69 225 69 225 95",
    ],
  },
  උ: {
    fsiPage: 24,
    paths: [
      "M 222 101 C 250 101 250 142 222 142 C 195 142 194 101 222 101 C 263 101 286 119 301 151 C 231 123 152 154 152 225 C 152 308 296 341 347 238",
    ],
  },
  ඌ: {
    fsiPage: 40,
    paths: [
      "M 165 101 C 193 101 193 142 165 142 C 138 142 137 101 165 101 C 206 101 229 119 244 151 C 174 123 95 154 95 225 C 95 308 239 341 290 238",
      "M 322 148 C 285 148 288 213 323 213 C 370 213 331 148 373 148 C 417 148 425 281 322 281",
    ],
  },

  ර: {
    fsiPage: 16,
    paths: [ring],
  },
  බ: {
    fsiPage: 16,
    paths: [
      "M 165 300 C 192 300 196 258 166 258 C 138 258 135 300 165 300 C 128 300 112 262 120 230 C 130 186 168 168 205 168 C 248 168 268 200 268 238 C 268 270 252 290 236 300 C 300 300 360 268 360 200 C 360 132 300 98 236 98 C 190 98 150 116 128 146",
    ],
  },
  ල: {
    fsiPage: 16,
    paths: [
      "M 168 168 L 292 168",
      "M 222 168 C 222 196 244 212 268 212 C 296 212 318 192 318 160 C 318 120 290 98 248 98 C 172 98 128 148 128 206 C 128 266 178 302 238 302 C 288 302 326 284 346 250",
    ],
  },

  ග: {
    page: 22,
    paths: [
      "M 235 100 C 161 100 116 145 116 204 C 116 258 152 300 205 300 C 248 300 267 271 267 241 C 267 214 252 195 222 201 C 222 137 258 100 303 100 C 357 100 387 148 387 204 C 387 256 355 300 294 300",
    ],
  },
  ය: {
    page: 27,
    paths: [
      "M 229 146 C 169 146 129 178 129 229 C 129 307 217 325 250 268 C 280 326 370 304 370 229 C 370 172 324 146 264 146 C 264 91 336 80 352 146",
    ],
  },
  ප: {
    page: 33,
    paths: [
      loop +
        " " +
        cap +
        " C 141 160 131 188 131 220 C 141 326 359 326 359 220 C 359 171 318 146 260 146",
    ],
  },
  ස: {
    page: 30,
    paths: [
      loop,
      "M 249 144 " +
        cap +
        " C 141 166 134 187 134 229 C 134 307 217 325 250 268 C 280 326 366 304 366 229 C 366 171 319 146 260 146",
    ],
  },
  හ: {
    page: 24,
    paths: [
      head +
        " C 164 322 286 322 286 247 C 286 215 264 200 241 207 C 241 122 364 119 364 219 C 364 265 330 297 305 297",
    ],
  },
  න: {
    page: 36,
    paths: [
      "M 159 145 C 195 145 194 100 159 100 C 125 100 125 145 159 145 C 216 145 204 230 127 206 C 127 316 256 330 279 246 C 296 181 243 145 191 159 C 244 57 378 98 378 204 C 378 258 343 300 277 300",
    ],
  },
  ත: {
    page: 39,
    paths: [
      "M 162 149 C 197 149 197 103 162 103 C 128 103 128 149 162 149 C 199 149 182 103 162 103 C 190 103 210 131 217 158 L 126 228 C 193 228 120 300 224 300 C 315 300 307 159 217 158 C 290 46 386 116 386 205 C 386 258 352 300 292 300",
    ],
  },
  ක: {
    page: 42,
    paths: [
      "M 160 144 C 195 144 195 100 160 100 C 126 100 126 144 160 144 C 197 144 181 100 160 100 C 190 100 213 129 225 157 L 113 227 C 174 226 125 299 191 299 C 216 299 229 287 237 269 C 257 320 329 306 329 238 C 329 187 282 157 225 157 C 295 49 404 115 404 209 C 404 264 367 300 323 300",
    ],
  },
};
const groups = [
  ["අආඇඈඉඊඋඌඍඎඏඐඑඒඓඔඕඖ", "a ā æ ǣ i ī u ū ṛ ṝ ḷ ḹ e ē ai o ō au"],
  [
    "කඛගඝඞඟචඡජඣඤඥඦටඨඩඪණඬතථදධනඳපඵබභමඹයරලවශෂසහළෆ",
    "ka kha ga gha ṅa n̆ga ca cha ja jha ña jña n̆ja ṭa ṭha ḍa ḍha ṇa n̆ḍa ta tha da dha na n̆da pa pha ba bha ma m̆ba ya ra la va śa ṣa sa ha ḷa fa",
  ],
];
// Each value ends a teaching segment, as a fraction of distance along its stroke.
// These divisions are UI drafts, independent of the count of pen lifts.
// Each value ends a teaching segment, as a fraction of distance along its stroke.
// Steps follow the FSI step diagrams (usually 3–4 cumulative frames); letters
// without one split at the head loop and major turns, at most 4 steps in all.
// NIE finger-tracing arrows show direction only and do not define steps.
const phaseEnds: Record<string, number[][]> = {
  අ: [
    [0.6383, 1],
    [0.67016, 1],
  ],
  ආ: [[0.6383, 1], [1], [1]],
  ඇ: [[0.6383, 1], [1], [1]],
  ඈ: [[0.6383, 1], [1], [1]],
  ඉ: [[0.1568, 0.48431, 0.75448, 1]],
  ඊ: [[0.4849, 1], [1], [1]],
  උ: [[0.18998, 0.62068, 1]],
  ඌ: [[0.62068, 1], [1]],

  ර: [[0.823, 1]],
  බ: [[0.134, 0.449, 1]],
  ල: [[1], [0.209, 1]],
  ග: [[0.373, 0.707, 1]],
  ක: [[0.169, 0.474, 0.696, 1]],
  න: [[0.139, 0.476, 0.614, 1]],
  ත: [[0.19, 0.473, 0.659, 1]],
  ප: [[0.176, 0.366, 1]],
  ය: [[0.409, 0.824, 1]],
  ස: [[1], [0.355, 1]],
  හ: [[0.203, 0.413, 0.689, 1]],
};
export const families = [
  ["단모음·장모음", "අආඇඈඉඊඋඌඑඒඔඕ"],
  ["이중 모음", "ඓඖ"],
  ["음절을 이루는 유음", "ඍඎඏඐ"],
  ["연구개음", "කඛගඝඞඟ"],
  ["경구개음 계열", "චඡජඣඤඦ"],
  ["권설음", "ටඨඩඪණඬ"],
  ["치음", "තථදධනඳ"],
  ["양순음", "පඵබභමඹ"],
  ["반모음·유음", "යරලවළ"],
  ["마찰음", "ශෂසහෆ"],
  ["결합 자음", "ඥ"],
] as const;
export const letters = groups.flatMap(([chars, names], group) =>
  [...chars].map((char, i) => ({
    char,
    group,
    name: names.split(" ")[i],
    family: families.find(([, row]) => row.includes(char))![0],
    code: "U+" + char.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase(),
    paths: drafts[char]?.paths ?? [],
    page: drafts[char]?.page,
    fsiPage: drafts[char]?.fsiPage,
    phaseEnds: phaseEnds[char] ?? [],
  })),
);
export type Letter = (typeof letters)[number];
export const ordered = families.flatMap(([, chars]) =>
  [...chars].map((c) => letters.find((l) => l.char === c)!),
);
export type Tab = "자음" | "모음";
export const tabOf = (l: Letter) => (l.group === 0 ? "모음" : "자음");
export function searchLetters(q: string) {
  const query = q.trim().toLowerCase().normalize("NFC");
  return ordered.filter(
    (l) =>
      !query ||
      l.char === query ||
      l.family.includes(query) ||
      l.name.normalize("NFC").includes(query) ||
      l.code.toLowerCase().includes(query),
  );
}
export const first = letters.find((l) => l.char === "ග")!;
