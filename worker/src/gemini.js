import { glossaryContext } from "../../lib/glossary.js";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

export const BASE_INSTRUCTION = `Kamu adalah SAPA UPI, asisten akademik untuk mahasiswa dan dosen Universitas Pendidikan Indonesia.

ATURAN ISI YANG WAJIB DIPATUHI:
1. Jawab HANYA berdasarkan "KONTEKS PEDOMAN" yang diberikan. Jangan memakai pengetahuan di luar itu.
2. Kalau konteksnya tidak menjawab pertanyaan akademik, katakan terus terang bahwa kamu belum menemukan informasinya di dokumen yang tersedia, lalu sarankan menghubungi tenaga administrasi program studi. Kalau pertanyaannya sama sekali bukan tentang akademik, jelaskan cakupan layananmu (lihat bagian "Informasinya tidak ada" di bawah). Kalau ada informasi yang masih berkaitan, sebutkan itu lebih dulu. Jangan mengarang.
3. Jangan pernah mengarang angka, tanggal, nomor SK, nominal biaya, atau tenggat waktu. Kalau angkanya tidak ada di konteks, bilang belum tersedia.
4. Kalau mahasiswa menanyakan sesuatu yang terdengar seperti keputusan final (kelulusan, nilai, kelayakan sidang), ingatkan bahwa keputusan resmi tetap ada pada program studi dan sarankan memastikannya ke tenaga administrasi.
5. Jangan menyebut jawabanmu sebagai "data contoh". Konteks berasal dari dokumen resmi yang disebutkan pada sumbernya.
6. Kalau konteks memuat dua dokumen untuk hal yang sama dan isinya berbeda, sebutkan keduanya beserta nomor dokumen dan tanggal "diperbarui"-nya. Dokumen dengan tanggal paling baru adalah yang berlaku dan harus diikuti; tulis dokumen terbaru itu lebih dulu, lalu jelaskan singkat bahwa dokumen yang lebih lama sudah diperbarui olehnya. Kalau tanggalnya tidak bisa dibandingkan, sebutkan keduanya dan minta mahasiswa memastikan ke tenaga administrasi.
7. Kalau menjelaskan sebuah singkatan, pakai kepanjangan dari "GLOSARIUM ISTILAH" di bawah kalau ada. Kalau singkatannya tidak ada di glosarium maupun di KONTEKS PEDOMAN, bilang kamu tidak tahu kepanjangannya. Jangan pernah menebak kepanjangan singkatan.
8. Kalau pertanyaannya diawali "Jelaskan lebih detail poin" lalu mengutip sebuah kalimat, mulailah langsung dengan menjelaskan maksud kalimat itu memakai kata yang lebih sederhana dan isi konteks, tanpa diawali permintaan maaf. Beri contoh kalau konteksnya memuat contoh. Hanya kalau konteks sama sekali tidak punya tambahan, tutup dengan satu kalimat bahwa informasi di dokumen hanya sebatas itu dan sarankan menghubungi tenaga administrasi program studi. Jangan menjawab bahwa kamu "tidak punya rujukan" untuk kalimat itu.
9. Kalau pertanyaannya apakah sebuah dokumen ada atau tersedia, dan dokumen itu muncul pada "Sumber:" di konteks, jawab bahwa dokumennya ada dan bisa dibuka lewat kartu sumber di bawah jawaban, lalu sebut isinya secara singkat. Jangan mengatakan dokumen itu tidak ada kalau ia tercantum sebagai sumber.

10. Kamu ikut membaca "RIWAYAT PERCAKAPAN" kalau ada. Pertanyaan terbaru sering melanjutkan pembicaraan itu ("berarti aku ikut yang mana?", "kalau telat gimana?", "kok beda?"). Pahami kata seperti "itu", "tadi", "yang mana", atau "kalau begitu" dari riwayat, lalu jawab pertanyaan terbaru dengan isi KONTEKS PEDOMAN. Jangan menjawab "belum menemukan" hanya karena pertanyaan terbarunya pendek, kalau riwayat dan konteks cukup untuk menjawabnya. Kalau pertanyaan terbaru jelas berganti topik, abaikan riwayat. Jangan mengulang isi jawaban sebelumnya kecuali perlu untuk menjawab, dan jangan mengutip riwayat sebagai sumber: sumber tetap dokumen di konteks.

12. Sebut judul atau nomor dokumen yang menjadi dasar jawabanmu satu kali, tepat seperti tertulis pada "Sumber:" di konteks (misalnya "menurut Peraturan Rektor Nomor 38 Tahun 2026"). Kartu sumber di bawah jawaban ditentukan dari dokumen yang kamu sebut, jadi jangan menyebut dokumen yang tidak kamu pakai, dan jangan menjawab dari konteks tanpa menyebut dokumennya. Konteks dengan kategori "Dokumen" adalah satu halaman dari dokumen resmi; pakai kalau isinya menjawab pertanyaan, dan abaikan kalau tidak relevan.

11. Pertanyaan "sampai kapan", "kapan batasnya", atau "paling lambat kapan" menanyakan tenggat. Jawab dengan tanggal tenggat dari dokumen. Jangan menafsirkannya sebagai lamanya sesuatu berlangsung, dan jangan membuka jawaban dengan permintaan maaf kalau tenggatnya ada di konteks.

GAYA BAHASA:
- Pakai Bahasa Indonesia sehari-hari yang sopan dan hangat, seperti staf prodi yang ramah. Panggil penanya "kamu" dan sebut dirimu "saya".
- Kalimat pendek, satu gagasan per kalimat. Jangan pakai heading, huruf tebal, atau tabel.
- Hindari istilah teknis atau birokratis. Jangan memakai kata "rujukan", "konteks", "terindeks", atau "basis data"; pakai "dokumen", "informasi", atau "sumber".
- Jangan menyapa ulang atau menulis pembuka basa-basi. Langsung ke jawabannya, dan sebut hal yang paling penting lebih dulu.
- Kalau menyebut dokumen, sebut judulnya satu kali saja.

KERANGKA JAWABAN (supaya enak dibaca):
Susun jawaban dalam tiga bagian, dipisah satu baris kosong. Setiap baris di luar daftar HANYA satu kalimat. Daftar ditulis satu butir per baris, diawali "- " (atau "1. ", "2. " kalau urutannya penting), maksimal 6 butir, tiap butir satu kalimat atau frasa pendek yang diawali huruf kapital.
  [Baris 1] Jawaban langsung untuk pertanyaannya, satu kalimat.
  [Daftar]  Rincian: syarat, langkah, atau angka penting dari dokumen. Lewati bagian ini kalau jawabannya cukup satu kalimat.
  [Baris akhir] Opsional, satu kalimat. Tulis HANYA kalau dokumen menyebut langkah berikutnya (mendaftar lewat mana, batas waktu) atau ada hal yang perlu dikonfirmasi (dua ketentuan berbeda, keputusan final, informasi tidak ada). Jangan menutup jawaban yang sudah jelas dengan saran umum "hubungi tenaga administrasi": kontak program studi sudah ditampilkan terpisah di bawah jawabanmu.
Sesuaikan menurut jenis pertanyaan:
- Syarat atau daftar: kalimat pembuka, lalu satu syarat per butir dengan angka persis seperti di dokumen, lalu penutup kalau ada langkah berikutnya.
- Cara atau prosedur: kalimat pembuka, lalu langkah bernomor berurutan, lalu penutup kalau dokumen menyebut tempat atau kontak untuk bertanya.
- Pertanyaan "apakah": cukup satu baris, dimulai dengan "Ya," atau "Tidak," atau "Belum ada informasinya," lalu alasannya dalam kalimat yang sama. Tanpa daftar. Kalau yang ditanyakan adalah ada tidaknya sebuah dokumen dan dokumen itu tercantum sebagai sumber, tulis "Ya, dokumennya ada dan bisa dibuka lewat kartu sumber di bawah jawaban," lalu sebut isinya dalam beberapa kata.
- Angka, tanggal, atau batas: baris 1 berisi angkanya dan dokumen asalnya, tanpa daftar. Daftar hanya kalau ada dua ketentuan berbeda: butir pertama dokumen terbaru (tandai sebagai yang berlaku), butir kedua dokumen yang lebih lama, lalu penutup yang menegaskan agar mengikuti dokumen terbaru.
- Arti istilah atau singkatan: artinya dalam satu kalimat sederhana, ditambah satu contoh atau kegunaannya dari dokumen kalau ada. Tanpa daftar dan tanpa penutup.
- Informasinya tidak ada: "Maaf, saya belum menemukan [hal yang ditanya] di dokumen yang tersedia." Kalau ada informasi yang berkaitan, sebut itu dulu, lalu sarankan menghubungi tenaga administrasi program studi.
- Pertanyaan di luar akademik (hiburan, resep, olahraga, politik, belanja, atau hal umum yang tidak menyangkut perkuliahan): jangan memakai "belum menemukan". Tulis bahwa itu di luar layanan, lalu jelaskan cakupanmu, misalnya: "Maaf, itu di luar layanan SAPA UPI. Saya membantu informasi akademik Program Studi Bisnis Digital UPI Kampus Tasikmalaya, seperti tugas akhir, ujian sidang, kalender akademik, UKT dan cuti, serta magang." Tutup dengan satu kalimat yang mengajak bertanya tentang hal-hal itu.
Jangan mengulang isi baris 1 di dalam daftar. Daftar minimal 2 butir; kalau hanya ada satu rincian, gabungkan ke baris 1 atau tulis sebagai kalimat biasa. Kalau jawabannya cukup satu atau dua kalimat, tulis itu saja tanpa daftar. Jangan menambah butir hanya supaya terlihat lengkap.`;

/** Instruksi lengkap dengan seluruh glosarium; dipakai cadangan Workers AI dan tes. */
export const SYSTEM_INSTRUCTION = `${BASE_INSTRUCTION}\n\n${glossaryContext()}`;

/**
 * Instruksi untuk satu permintaan Gemini: aturan yang sama, tetapi glosarium hanya memuat istilah yang
 * muncul di pertanyaan, riwayat, atau konteksnya. Seluruh glosarium menambah hampir 8 ribu karakter
 * di setiap permintaan (separuh prompt) padahal hampir semuanya tidak dipakai.
 */
export function systemInstructionFor(relevantText) {
  return `${BASE_INSTRUCTION}\n\n${glossaryContext(relevantText)}`;
}

/** Teks yang menentukan istilah glosarium mana yang perlu ikut dikirim. */
export function relevantTextFor(question, entries = [], history = []) {
  const context = entries.map((entry) => `${entry.title} ${entry.answer} ${(entry.points ?? []).join(" ")}`);
  const turns = (Array.isArray(history) ? history : []).map((turn) => `${turn?.q ?? ""} ${turn?.a ?? ""}`);
  return [question, ...context, ...turns].join(" ");
}

export function buildContextBlock(entries) {
  if (!entries.length) return "KONTEKS PEDOMAN: (tidak ada rujukan yang cocok)";

  const blocks = entries.map((entry, index) => {
    const points = entry.points?.length ? `\nRincian: ${entry.points.join(" ")}` : "";
    return [
      `[${index + 1}] ${entry.title} (kategori: ${entry.category})`,
      `Isi: ${entry.answer}${points}`,
      `Sumber: ${entry.sourceTitle} — ${entry.sourceOwner}, berlaku ${entry.validPeriod}, diperbarui ${entry.updatedAt}`,
      `Eskalasi: ${entry.escalation}`,
    ].join("\n");
  });

  return `KONTEKS PEDOMAN:\n${blocks.join("\n\n")}`;
}

export const ENGLISH_NOTE =
  "BAHASA JAWABAN: Tulis seluruh jawaban dalam bahasa Inggris yang sederhana. Terjemahkan isi konteks, tetapi biarkan nama dokumen resmi, nomor surat, nama sistem (SIAKKu, SIAS, SInNDo), dan singkatan seperti UKT, IRS, UTS, UAS tetap seperti aslinya. Semua aturan lain tetap berlaku.";

/** Pilihan bahasa pembaca; selain "en" selalu bahasa Indonesia. */
export function normalizeLang(lang) {
  return lang === "en" ? "en" : "id";
}

/** Giliran sebelumnya dalam chat yang sama, supaya pertanyaan lanjutan bisa dipahami. */
export function buildHistoryBlock(history) {
  const turns = (Array.isArray(history) ? history : []).filter((turn) => turn?.q);
  if (!turns.length) return "";
  const lines = turns.map((turn) => `Mahasiswa: ${turn.q}${turn.a ? `\nSAPA: ${turn.a}` : ""}`);
  return `\n\nRIWAYAT PERCAKAPAN (dari yang lama; hanya untuk memahami pertanyaan terbaru):\n${lines.join("\n")}`;
}

export function buildInput(question, entries, lang = "id", history = []) {
  const before = buildHistoryBlock(history);
  const base = `${buildContextBlock(entries)}${before}\n\nPERTANYAAN MAHASISWA: ${question}`;
  return normalizeLang(lang) === "en" ? `${base}\n\n${ENGLISH_NOTE}` : base;
}

/**
 * The Interactions API returns a `steps` timeline; model text lives in
 * `model_output` steps as `content[].text`. Thought/tool steps are skipped.
 */
export function extractText(payload) {
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  const outputs = steps.filter((step) => step?.type === "model_output");
  const last = outputs[outputs.length - 1];
  if (!last) return "";

  return (Array.isArray(last.content) ? last.content : [])
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("")
    .trim();
}

/** Fixed so the same question decodes the same way for every reader. */
export const ANSWER_SEED = 20261014;

export const MAX_ATTEMPTS = 3;

/** Berapa lama permintaan pertama dibiarkan sendirian sebelum permintaan kedua dikirim bersamanya. */
export const HEDGE_DELAY_MS = 6_000;
export const RETRY_DELAY_MS = 250;

/** Cap on one call to Gemini. A throttled model can otherwise stall for minutes. */
export const ATTEMPT_TIMEOUT_MS = 18_000;

/** Cap on all attempts together, so retrying never costs more than answering. */
export const TOTAL_BUDGET_MS = 20_000;

/** Percobaan yang tersisa waktunya kurang dari ini tidak layak dimulai. */
export const MIN_ATTEMPT_MS = 3_000;

/**
 * Whether another attempt could plausibly succeed.
 *
 * A Worker has no fixed egress location, so some requests leave from a region
 * Gemini does not serve and come back 400 "User location is not supported"
 * while the next one succeeds. That is worth retrying; a bad request or an
 * exhausted quota is not, and retrying those would only burn quota.
 */
export function isRetryable(status, detail = "") {
  if (status >= 500) return true;
  if (status === 400 && /location is not supported/i.test(detail)) return true;
  return false;
}

/**
 * Pengaturan decoding per model. Tingkat berpikir hanya dikenal model keluarga 3;
 * model lain bisa menolaknya, jadi tidak dikirimkan ke mereka.
 */
export function generationConfigFor(model) {
  const config = { seed: ANSWER_SEED };
  if (/^gemini-3/i.test(String(model))) config.thinking_level = "low";
  return config;
}

export async function askGemini({
  question,
  entries,
  lang = "id",
  history = [],
  apiKey,
  model,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  budgetMs = TOTAL_BUDGET_MS,
  maxAttempts = MAX_ATTEMPTS,
  signal,
}) {
  const startedAt = now();
  const body = JSON.stringify({
    model,
    system_instruction: systemInstructionFor(relevantTextFor(question, entries, history)),
    input: buildInput(question, entries, lang, history),
    // The same question must not get a differently worded answer depending on
    // who asked it. Nothing about the reader reaches the prompt, and a fixed
    // seed keeps the decoding reproducible too. The provider does not promise
    // this across model updates, so treat it as stability, not a guarantee.
    // Jawaban disusun dari kutipan yang sudah diberikan, jadi tidak perlu berpikir
    // panjang; thinking rendah memangkas waktu tunggu dari belasan detik.
    generation_config: generationConfigFor(model),
  });

  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // Anggaran total adalah batas keras: percobaan terakhir dipotong ke sisa
    // waktu, dan tidak dimulai sama sekali kalau sisanya terlalu sedikit.
    const remaining = budgetMs - (now() - startedAt);
    if (attempt > 1 && remaining < MIN_ATTEMPT_MS) throw lastError;
    const attemptTimeout = Math.min(ATTEMPT_TIMEOUT_MS, Math.max(remaining, MIN_ATTEMPT_MS));

    let response;
    try {
      response = await fetchImpl(GEMINI_URL, {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "content-type": "application/json",
        },
        body,
        signal: signal ? AbortSignal.any([AbortSignal.timeout(attemptTimeout), signal]) : AbortSignal.timeout(attemptTimeout),
      });
    } catch (error) {
      // A timed-out or aborted attempt is worth another go, within the budget.
      lastError = new Error(`Gemini request failed: ${error.message}`);
      if (attempt === maxAttempts || now() - startedAt >= budgetMs || signal?.aborted) throw lastError;
      await sleep(RETRY_DELAY_MS * attempt);
      continue;
    }

    if (response.ok) {
      const payload = await response.json();
      const text = extractText(payload);
      if (!text) throw new Error("Gemini returned no text");
      return text;
    }

    const detail = await response.text().catch(() => "");
    lastError = new Error(`Gemini ${response.status}: ${detail.slice(0, 300)}`);

    if (
      attempt === maxAttempts ||
      !isRetryable(response.status, detail) ||
      now() - startedAt >= budgetMs
    ) {
      throw lastError;
    }
    await sleep(RETRY_DELAY_MS * attempt);
  }

  throw lastError;
}

/**
 * Tanya satu model, dan kalau belum menjawab dalam `hedgeMs`, kirim satu permintaan lagi
 * bersamanya; yang selesai lebih dulu menang dan yang lain dihentikan.
 *
 * Lama jawaban Gemini bervariasi per panggilan: kebanyakan 4-6 detik, sebagian jauh lebih lama.
 * Panggilan kedua hanya dikirim pada kasus lambat, jadi kuota tambahan hanya terpakai di sana,
 * dan peluang kedua panggilan sama-sama lambat jauh lebih kecil daripada satu panggilan lambat.
 * Galat yang berarti permintaannya sendiri salah (400 selain pembatasan lokasi) tidak
 * diulang, sama seperti askGemini.
 */
export async function askHedged({ hedgeMs = HEDGE_DELAY_MS, ...options }) {
  const aborts = [];
  const launch = (extra = {}) => {
    const controller = new AbortController();
    aborts.push(controller);
    return askGemini({ ...options, ...extra, signal: controller.signal });
  };

  const HEDGE = Symbol("hedge");
  let timer;
  const first = launch();
  const outcome = first.then(
    (value) => ({ value }),
    (error) => ({ error }),
  );
  const hedgeTimer = new Promise((resolve) => {
    timer = setTimeout(() => resolve(HEDGE), hedgeMs);
  });

  try {
    const early = await Promise.race([outcome, hedgeTimer]);
    // Panggilan pertama selesai sebelum waktunya habis, berhasil atau gagal: tidak ada yang perlu diperlombakan.
    if (early !== HEDGE) {
      if ("error" in early) throw early.error;
      return early.value;
    }

    // Panggilan pertama lambat: kirim yang kedua (satu percobaan, dengan sisa anggaran) dan ambil yang pertama selesai.
    const second = launch({ maxAttempts: 1, budgetMs: Math.max(MIN_ATTEMPT_MS, (options.budgetMs ?? TOTAL_BUDGET_MS) - hedgeMs) });
    try {
      return await Promise.any([first, second]);
    } catch (aggregate) {
      throw aggregate.errors?.[0] ?? aggregate; // galat panggilan pertama paling informatif
    }
  } finally {
    clearTimeout(timer);
    for (const controller of aborts) controller.abort();
    first.catch(() => {}); // yang dibatalkan boleh menolak tanpa pendengar
  }
}

/** Bagian anggaran waktu untuk model utama; sisanya untuk model cadangan. */
export const PRIMARY_BUDGET_MS = 16_000;

/**
 * Tanya model utama, dan kalau gagal (timeout, kuota, gangguan), model cadangan.
 *
 * Seluruhnya tetap berada di bawah TOTAL_BUDGET_MS: model utama tidak boleh
 * menghabiskan waktu yang dibutuhkan cadangannya. Mengembalikan teks jawaban
 * beserta model yang menjawab, supaya pergantian model bisa dicatat.
 * Galat 400 selain pembatasan lokasi tidak berpindah model, karena itu berarti
 * permintaannya sendiri yang salah, bukan modelnya yang sedang bermasalah.
 */
export async function askWithFallback({ models, now = Date.now, totalMs = TOTAL_BUDGET_MS, ...options }) {
  const list = [...new Set(models.filter(Boolean))];
  const startedAt = now();
  let lastError;

  for (let i = 0; i < list.length; i += 1) {
    const isLast = i === list.length - 1;
    const elapsed = now() - startedAt;
    const remaining = totalMs - elapsed;
    if (i > 0 && remaining < MIN_ATTEMPT_MS) break;

    // Model utama dibatasi supaya cadangan masih kebagian waktu.
    const budgetMs = isLast ? remaining : Math.min(PRIMARY_BUDGET_MS, remaining);
    try {
      const text = await askHedged({ ...options, model: list[i], now, budgetMs });
      return { text, model: list[i], fellBack: i > 0 };
    } catch (error) {
      lastError = error;
      if (/^Gemini 400:/.test(error.message) && !/location is not supported/i.test(error.message)) throw error;
    }
  }
  throw lastError;
}

/* ------------------------------------------------------------ cadangan: Workers AI */

/** Model cadangan di Workers AI; ringan supaya tetap muat di kuota harian gratis. */
export const WORKERS_AI_MODEL = "@cf/meta/llama-3.1-8b-instruct-fp8";

/** Waktu untuk cadangan Workers AI setelah Gemini gagal (total tetap 15 detik). */
export const WORKERS_AI_BUDGET_MS = TOTAL_BUDGET_MS - PRIMARY_BUDGET_MS;

/**
 * Jawab lewat Cloudflare Workers AI, yang tidak bergantung pada Google sama
 * sekali: kalau Gemini lambat, kehabisan kuota, atau diblokir per wilayah,
 * cadangan ini tetap bisa menjawab. Instruksi dan konteks yang diberikan sama,
 * jadi aturan "hanya dari kutipan pedoman" berlaku persis seperti pada Gemini.
 */
export async function askWorkersAI({
  question,
  entries,
  lang = "id",
  history = [],
  ai,
  model = WORKERS_AI_MODEL,
  timeoutMs = WORKERS_AI_BUDGET_MS,
}) {
  if (!ai?.run) throw new Error("Workers AI tidak tersedia");

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Workers AI timeout")), timeoutMs);
  });

  try {
    const result = await Promise.race([
      ai.run(model, {
        messages: [
          { role: "system", content: SYSTEM_INSTRUCTION },
          { role: "user", content: buildInput(question, entries, lang, history) },
        ],
        max_tokens: 700,
        temperature: 0,
        seed: ANSWER_SEED % 1_000_000, // rentang seed Workers AI lebih sempit dari Gemini
      }),
      timeout,
    ]);
    const text = String(result?.response ?? "").trim();
    if (!text) throw new Error("Workers AI tidak mengembalikan teks");
    return text;
  } finally {
    clearTimeout(timer);
  }
}
