/**
 * Dashboard publik: angka agregat layanan untuk halaman dashboard.html, tanpa masuk.
 *
 * Yang keluar hanya hitungan (jumlah interaksi per hasil, tren, waktu respons, kondisi dokumen, penilaian,
 * dan jumlah per topik). Tidak ada teks pertanyaan, log interaksi per baris, email, nama, atau id akun:
 * jawabannya disusun dari daftar kolom yang dipilih satu per satu (bukan hasil kueri apa adanya), jadi kolom
 * baru yang kelak ditambahkan ke ringkasan admin tidak ikut bocor. Bisa dimatikan dengan
 * PUBLIC_DASHBOARD_ENABLED = "false" di wrangler.toml.
 */

import { documentStats, listDocuments } from "./documents.js";
import { feedbackSummary } from "./feedback.js";
import { listInteractions, outcomeTotals, summarize, topQuestions, windowFor } from "./events.js";
import { clientKey, hit } from "./rate-limit.js";

export const PUBLIC_RANGES = ["harian", "mingguan", "bulanan", "rentang"];
/** Rentang tanggal yang boleh diminta publik; lebih panjang dari ini dianggap tidak sah. */
export const MAX_PUBLIC_SPAN_MS = 400 * 86_400_000;
const PER_MINUTE = 60;

const number = (value) => (Number.isFinite(value) ? value : 0);
const counts = (source, keys) => Object.fromEntries(keys.map((key) => [key, number(source?.[key])]));

/** Ringkasan yang aman dipublikasikan, dari hasil summarize(). Hanya kolom yang dipilih di sini yang keluar. */
export function publicSummary(s) {
  const keys = ["berbasis_sumber", "klarifikasi", "bukti_terbatas", "di_luar_cakupan", "gangguan_teknis"];
  return {
    range: String(s.range),
    label: String(s.label),
    truncated: Boolean(s.truncated),
    total: number(s.total),
    previousTotal: number(s.previousTotal),
    change: s.change === null ? null : number(s.change),
    counts: counts(s.counts, keys),
    percents: counts(s.percents, keys),
    groundedAccuracy: number(s.groundedAccuracy),
    series: (s.series ?? []).map((p) => ({ label: String(p.label), total: number(p.total) })),
    seriesByOutcome: (s.seriesByOutcome ?? []).map((p) => ({ label: String(p.label), counts: counts(p.counts, keys) })),
    durationSeries: (s.durationSeries ?? []).map((p) => ({ label: String(p.label), averageMs: p.averageMs === null ? null : number(p.averageMs) })),
    // Judul topik kurasi sudah publik (tampil di jawaban); yang dihitung hanya jumlahnya.
    topics: (s.topics ?? []).map((t) => ({ category: String(t.category), count: number(t.count) })),
    peak: s.peak ? { label: String(s.peak.label), total: number(s.peak.total) } : null,
    averagePerBucket: number(s.averagePerBucket),
    durationMs: { average: s.durationMs?.average ?? null, median: s.durationMs?.median ?? null, p95: s.durationMs?.p95 ?? null },
  };
}

export function publicDocuments(stats) {
  return counts(stats, ["total", "ready", "validating", "parse_failed", "inactive", "expired", "readiness"]);
}

export function publicFeedback(feedback) {
  if (!feedback) return null;
  return {
    total: number(feedback.total),
    counts: counts(feedback.counts, ["baik", "cukup", "buruk"]),
    goodShare: feedback.goodShare === null || feedback.goodShare === undefined ? null : number(feedback.goodShare),
  };
}

const OUTCOME_KEYS = ["berbasis_sumber", "klarifikasi", "bukti_terbatas", "di_luar_cakupan", "gangguan_teknis"];
const SIDE_KEYS = ["terjawab", "pengguna", "ai_data"];

/** Jumlah semua interaksi per hasil (angka pada tombol filter). */
export function publicTotals(totals) {
  return { all: number(totals?.all), ...counts(totals, OUTCOME_KEYS) };
}

/**
 * Pertanyaan teratas: teks pertanyaan, jumlah, rincian hasil, dan dugaan sisi masalahnya, ditambah pembagian sisi.
 * Teks yang tercatat sudah dirapikan, dipotong 200 karakter, dan email serta angka panjangnya disamarkan saat disimpan
 * (sanitizeQuestion), dan hanya berasal dari pengguna yang mengaktifkan "Improve SAPA UPI". Tidak ada id akun atau alamat.
 */
export function publicTopQuestions(result) {
  if (!result) return null;
  return {
    recorded: number(result.recorded),
    unique: number(result.unique),
    sides: counts(result.sides, SIDE_KEYS),
    questions: (result.questions ?? []).map((item) => ({
      question: String(item.question ?? ""),
      total: number(item.total),
      counts: counts(item.counts, OUTCOME_KEYS),
      side: SIDE_KEYS.includes(item.side) ? item.side : "terjawab",
    })),
  };
}

/** Satu halaman log interaksi, kolomnya dipilih satu per satu (tanpa id akun, alamat, atau kolom internal). */
export function publicInteractions(result) {
  return {
    total: number(result?.total),
    page: number(result?.page),
    size: number(result?.size),
    rows: (result?.rows ?? []).map((row) => ({
      code: String(row.code ?? ""),
      at: String(row.at ?? ""),
      outcome: OUTCOME_KEYS.includes(row.outcome) ? row.outcome : "gangguan_teknis",
      category: row.category === null || row.category === undefined ? null : String(row.category),
      documentId: row.documentId === null || row.documentId === undefined ? null : String(row.documentId),
      page: row.page === null || row.page === undefined ? null : number(row.page),
      durationMs: row.durationMs === null || row.durationMs === undefined ? null : number(row.durationMs),
      question: row.question === null || row.question === undefined ? null : String(row.question),
      ok: Boolean(row.ok),
    })),
  };
}

/** Periode yang diminta: rentang tanggal dipakai bila sah dan tidak terlalu panjang, selain itu satu minggu. */
export function publicWindow(searchParams, now = Date.now()) {
  const asked = searchParams.get("range");
  const range = PUBLIC_RANGES.includes(asked) ? asked : "mingguan";
  if (range !== "rentang") return windowFor(range, now);
  const window = windowFor("rentang", now, searchParams.get("from"), searchParams.get("to"));
  return window.range === "rentang" && window.end - window.start <= MAX_PUBLIC_SPAN_MS ? window : windowFor("mingguan", now);
}

export async function handlePublicDashboard(request, env, cors, json) {
  if (env.PUBLIC_DASHBOARD_ENABLED === "false") {
    return json({ error: "Dashboard publik dimatikan" }, { status: 404, headers: cors });
  }
  const db = env.sapa_upi_kb;
  const limited = await hit(db, `pubdash:${await clientKey(request)}`, { limit: PER_MINUTE, windowMs: 60_000 });
  if (!limited.allowed) {
    return json({ error: "Terlalu banyak permintaan." }, { status: 429, headers: { ...cors, "Retry-After": String(limited.retryAfter) } });
  }

  const window = publicWindow(new URL(request.url).searchParams);

  const [summary, docs, feedback, questions, totals] = await Promise.all([
    summarize(db, window),
    listDocuments(db),
    feedbackSummary(db, window).catch(() => null),
    // Kolom question baru ada setelah migrasi schema-question.sql; sebelum itu bagian ini kosong.
    topQuestions(db, window).catch(() => null),
    outcomeTotals(db),
  ]);

  return json(
    {
      generatedAt: new Date().toISOString(),
      summary: publicSummary(summary),
      documents: publicDocuments(documentStats(docs)),
      feedback: publicFeedback(feedback),
      totals: publicTotals(totals),
      topQuestions: publicTopQuestions(questions),
    },
    // Boleh disimpan sebentar oleh browser dan Cloudflare: angka agregat, dan melindungi D1 dari muat ulang berulang.
    { headers: { ...cors, "Cache-Control": "public, max-age=60" } },
  );
}

const INTERACTIONS_PER_MINUTE = 120;

/** GET /public/interactions: satu halaman log interaksi (tanpa masuk), dengan filter hasil dan kategori seperti di akun. */
export async function handlePublicInteractions(request, env, cors, json) {
  if (env.PUBLIC_DASHBOARD_ENABLED === "false") {
    return json({ error: "Dashboard publik dimatikan" }, { status: 404, headers: cors });
  }
  const db = env.sapa_upi_kb;
  const limited = await hit(db, `pubint:${await clientKey(request)}`, { limit: INTERACTIONS_PER_MINUTE, windowMs: 60_000 });
  if (!limited.allowed) {
    return json({ error: "Terlalu banyak permintaan." }, { status: 429, headers: { ...cors, "Retry-After": String(limited.retryAfter) } });
  }
  const params = new URL(request.url).searchParams;
  const result = await listInteractions(db, {
    outcome: params.get("outcome") || null,
    category: params.get("category") || null,
    page: Number(params.get("page")) || 1,
    size: Number(params.get("size")) || undefined,
  });
  return json(publicInteractions(result), { headers: { ...cors, "Cache-Control": "public, max-age=30" } });
}
