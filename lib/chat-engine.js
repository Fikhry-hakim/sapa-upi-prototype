import { clarifiedSentence, prioritizeTopic } from "./clarify.js";
import { searchByContent, searchKnowledgeBase } from "./search.js";
import { toIndonesianQuery } from "./en-terms.js";

// Saat tidak bisa menjawab, pembaca diarahkan ke tenaga administrasi dan sumber resmi, bukan ke dosen tertentu.
const escalationOptions = [
  "Tenaga Administrasi Program Studi",
  "Situs atau pengumuman resmi UPI",
];

/** Jawaban yang menjelaskan bahwa pertanyaannya di luar cakupan layanan (bukan sekadar tidak ditemukan di dokumen). */
export function isOutOfScopeAnswer(text) {
  return /\bdi luar (layanan|cakupan layanan)\b/i.test(String(text ?? "")) && /\bSAPA UPI\b/.test(String(text ?? ""));
}

/** Apakah jawaban ini berisi pengakuan bahwa informasinya tidak ditemukan di dokumen. */
export function isNotFoundAnswer(text) {
  return /\b(belum|tidak)\s+(dapat\s+|bisa\s+)?menemukan\b/i.test(String(text ?? "")) || /\bbelum\s+ada\s+informasi/i.test(String(text ?? ""));
}

function toSuggestion({ entry, score }) {
  return {
    id: entry.id,
    title: entry.title,
    category: entry.category,
    sampleQuestion: entry.questions[0],
    score,
  };
}

function toAnswer(entry, score) {
  return {
    type: "answer",
    message: entry.answer,
    entry,
    followUpQuestions: entry.followUps,
    verificationLabel: "Berdasarkan pedoman akademik",
    confidenceLabel: score >= 80 ? "Kecocokan tinggi" : "Kecocokan relevan",
  };
}

/**
 * `topic` adalah topik jawaban yang sedang dibaca; hanya dipakai untuk pertanyaan klik-angka
 * ("Jelaskan lebih detail poin N: ..."), supaya penjelasannya tetap dari topik yang sama.
 */
export function createChatResponse(query, entries, { topic = null, lang = "id" } = {}) {
  const clicked = clarifiedSentence(query);
  if (clicked) {
    const [best] = prioritizeTopic(searchByContent(clicked, entries), entries, topic);
    if (best) return toAnswer(best, 0);
  }

  const result = searchKnowledgeBase(clicked ?? (lang === "en" ? toIndonesianQuery(query) : query), entries);

  if (result.status === "empty") {
    return {
      type: "empty",
      message: "Tuliskan pertanyaan terlebih dahulu.",
    };
  }

  if (result.status === "match") {
    return {
      type: "answer",
      message: result.best.entry.answer,
      entry: result.best.entry,
      followUpQuestions: result.best.entry.followUps,
      verificationLabel: "Berdasarkan pedoman akademik",
      confidenceLabel:
        result.best.score >= 80 ? "Kecocokan tinggi" : "Kecocokan relevan",
    };
  }

  if (result.status === "ambiguous") {
    return {
      type: "suggestions",
      message:
        "Pertanyaanmu cocok dengan beberapa topik. Pilih yang paling kamu maksud:",
      suggestions: result.alternatives.map(toSuggestion),
    };
  }

  return {
    type: "fallback",
    message:
      "Maaf, saya belum menemukan jawabannya di dokumen yang tersedia. Kamu bisa menghubungi:",
    reason: "Informasi ini belum ada di dokumen yang tersedia.",
    escalationOptions,
  };
}
