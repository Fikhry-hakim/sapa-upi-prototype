import { citationFor } from "../data/sources.js";

/**
 * Himpunan sumber untuk satu jawaban.
 *
 * Kalau jawaban bersandar pada lebih dari satu dokumen (mis. surat edaran
 * lama dan surat edaran pembaruannya), semuanya ditampilkan, dan yang tanggalnya
 * paling baru ditandai sebagai yang berlaku.
 */

const MONTHS = {
  januari: 0, februari: 1, maret: 2, april: 3, mei: 4, juni: 5, juli: 6,
  agustus: 7, september: 8, oktober: 9, november: 10, desember: 11,
};

/** "26 Agustus 2026" → waktu; "Oktober 2026" atau "2024" juga dikenali. Selain itu null. */
export function parseIdDate(text) {
  const raw = String(text ?? "").toLowerCase();
  const year = raw.match(/\b(20\d{2})\b/)?.[1];
  if (!year) return null;
  const monthName = Object.keys(MONTHS).find((name) => raw.includes(name));
  const day = raw.match(/\b(\d{1,2})\s+[a-z]+\s+20\d{2}\b/)?.[1];
  return Date.UTC(Number(year), monthName ? MONTHS[monthName] : 0, day ? Number(day) : 1);
}

/** Bagian nomor surat yang cukup khas untuk dicari di teks jawaban. */
function referenceTokens(ref) {
  const text = String(ref ?? "");
  const tokens = [text];
  const number = text.match(/\b(?:Nomor|No\.?)\s*([A-Za-z0-9\-]+)/i)?.[1];
  if (number) {
    // "T-150/UN40…" → "T-150"; "48" butuh kata "Nomor" di depannya supaya tidak ambigu.
    tokens.push(/\D/.test(number) ? number : `Nomor ${number}`);
  }
  return tokens.filter(Boolean);
}

const normalize = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Awalan judul sampai ±40 karakter, dipotong di batas kata: tanda kurung dan tanda baca tidak menghalangi kecocokan. */
function titlePrefix(title) {
  let prefix = "";
  for (const word of normalize(title).split(" ")) {
    const next = prefix ? `${prefix} ${word}` : word;
    if (next.length > 40) break;
    prefix = next;
  }
  return prefix;
}

/** Apakah teks jawaban menyebut dokumen milik entri ini. */
export function mentions(answer, entry) {
  const haystack = String(answer ?? "").toLowerCase();
  if (referenceTokens(entry.sourceRef).some((token) => haystack.includes(token.toLowerCase()))) return true;
  // AI kadang menyebut judulnya saja, tanpa nomor, dan tidak selalu dengan tanda kurung atau tanda baca yang sama.
  const prefix = titlePrefix(entry.sourceTitle);
  return prefix.length >= 25 && ` ${normalize(answer)} `.includes(` ${prefix} `);
}

const words = (text) =>
  String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3);

/**
 * Entri lain yang membahas hal yang sama dengan entri teratas: keduanya punya kata kunci
 * yang sama persis, dan salah satu katanya ada di pertanyaan. Satu kata umum yang kebetulan
 * sama di dua kata kunci yang berbeda ("pengajuan") tidak cukup; yang dihitung adalah kata kunci utuh.
 * Jawaban AI belum tentu menyebut nomor dokumennya, jadi ini jaring pengaman.
 */
const GENERIC = new Set(["semester ganjil", "semester genap", "mahasiswa lama", "mahasiswa baru", "kalender akademik"]);

export function sameMatter(top, other, question) {
  const asked = new Set(words(question));
  const topKeys = new Set((top.keywords ?? []).map((key) => String(key).toLowerCase()));
  return (other.keywords ?? []).some((key) => {
    const phrase = String(key).toLowerCase();
    const parts = words(phrase);
    // Hanya frasa khas (lebih dari satu kata, bukan istilah umum): "ukt" saja ada di banyak topik.
    return topKeys.has(phrase) && parts.length >= 2 && !GENERIC.has(phrase) && parts.some((part) => asked.has(part));
  });
}

/**
 * @param entries entri konteks, urut paling relevan lebih dulu
 * @param answer  teks jawaban; dokumen yang disebut di dalamnya ikut ditampilkan
 * @param question pertanyaan; entri yang sama pokoknya dengan entri teratas ikut ditampilkan
 * @returns       sumber terurut dari yang terbaru; `newest` hanya bila ada pembanding yang lebih lama
 */
export function sourceSet(entries, answer, question = "") {
  const picked = [];
  const seen = new Set();
  entries.forEach((entry, index) => {
    if (!entry?.sourceUrl || seen.has(entry.sourceUrl)) return;
    if (index > 0 && !mentions(answer, entry) && !sameMatter(entries[0], entry, question)) return;
    const citation = citationFor(entry);
    if (!citation) return;
    seen.add(entry.sourceUrl);
    picked.push({ entry, citation, updatedAt: entry.updatedAt ?? "", time: parseIdDate(entry.updatedAt), order: index });
  });

  picked.sort((a, b) => (b.time ?? -Infinity) - (a.time ?? -Infinity) || a.order - b.order);

  const [first, ...rest] = picked;
  const newest = Boolean(first && first.time != null && rest.some((other) => other.time != null && other.time < first.time));
  return picked.map((item, index) => ({ ...item, newest: newest && index === 0 }));
}

/** Kata utama yang membuat dua topik "serupa": kata kunci dan judul topik teratas yang juga disebut penanya. */
const COMMON_WORDS = new Set([
  "kriteria", "syarat", "persyaratan", "ketentuan", "penilaian", "aturan", "prosedur", "proses", "panduan", "pedoman",
  "mahasiswa", "program", "dokumen", "berkas", "apakah", "bagaimana", "berapa", "kapan", "tentang", "informasi",
  "pengajuan", "pendaftaran", "format", "template",
]);

function sharedSubject(top, other, question) {
  const asked = new Set(words(question).filter((word) => word.length >= 5 && !COMMON_WORDS.has(word)));
  const own = new Set(words(`${top.title ?? ""} ${(top.keywords ?? []).join(" ")}`));
  const theirs = new Set(words(`${other.title ?? ""} ${(other.keywords ?? []).join(" ")}`));
  return [...asked].some((word) => own.has(word) && theirs.has(word));
}

/**
 * Dokumen lain yang serupa dengan sumber utama: topik berperingkat sedekat itu (separuh skor teratas)
 * atau yang membahas pokok yang sama dengan yang ditanyakan, dari dokumen berbeda. Ditampilkan sebagai
 * "Dokumen terkait", bukan sumber jawaban, jadi tidak ikut menentukan mana yang terbaru.
 *
 * @param ranked   [{ entry, score }] urut dari paling cocok
 * @param picked   hasil sourceSet (dokumen yang sudah jadi sumber)
 */
export function relatedSources(ranked, picked, question = "", { max = 2, minScore = 25, ratio = 0.5 } = {}) {
  const top = ranked?.[0];
  if (!top?.entry) return [];
  const have = new Set(picked.map((item) => item.entry.sourceUrl));
  const out = [];
  for (const { entry, score } of ranked.slice(1)) {
    if (out.length >= max) break;
    if (!entry?.sourceUrl || have.has(entry.sourceUrl) || score < minScore) continue;
    if (score < top.score * ratio && !sharedSubject(top.entry, entry, question)) continue;
    const citation = citationFor(entry);
    if (!citation) continue;
    have.add(entry.sourceUrl);
    out.push({ entry, citation, updatedAt: entry.updatedAt ?? "", time: parseIdDate(entry.updatedAt), order: 99, newest: false, related: true });
  }
  return out;
}

/**
 * Konteks gabungan: topik kurasi (yang cocoknya lemah) ditambah halaman PDF terbaik. Setelah jawaban dibuat,
 * dasar jawabannya ditentukan dari dokumen yang benar-benar disebut di dalamnya:
 *  - "curated": tidak ada halaman PDF yang disebut; sumber tetap dari topik kurasi seperti biasa.
 *  - "passage": hanya halaman PDF yang disebut; topik kurasi yang tadi cocok lemah tidak ditampilkan.
 *  - "both":    keduanya disebut; kedua jenis sumber ditampilkan.
 *
 * @param curated  entri topik kurasi dalam konteks
 * @param passages entri halaman PDF dalam konteks (hasil searchPassages)
 * @param answer   teks jawaban
 */
export function settleContext(curated, passages, answer) {
  const hits = (passages ?? []).filter((entry) => mentions(answer, entry));
  if (!hits.length) return { kind: "curated", curated: curated ?? [], passages: [] };
  // Topik kurasi yang tidak disebut jawaban bukan dasar jawabannya, walau tadi cocok paling atas.
  const used = (curated ?? []).filter((entry) => mentions(answer, entry));
  return { kind: used.length ? "both" : "passage", curated: used, passages: hits };
}

/** Skor topik kurasi yang dianggap cukup meyakinkan untuk tidak perlu ditambah halaman PDF. */
export const STRONG_CURATED_SCORE = 120;

/** Apakah hasil pencarian topik kurasi cukup kuat: satu topik yang jelas (bukan ambigu) dengan skor tinggi. */
export function isStrongCurated(status, score) {
  return status === "match" && typeof score === "number" && score >= STRONG_CURATED_SCORE;
}
