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
import { summarize, topQuestions, windowFor } from "./events.js";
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

/**
 * Pembagian sisi masalah (terjawab, pengguna, AI dan data) dari pertanyaan yang teksnya tercatat. Hanya jumlahnya:
 * daftar pertanyaan, yang memuat teks, tidak ikut keluar dari fungsi ini.
 */
export function publicQuestionSides(result) {
  if (!result) return null;
  return { recorded: number(result.recorded), sides: counts(result.sides, ["terjawab", "pengguna", "ai_data"]) };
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

  const [summary, docs, feedback, questions] = await Promise.all([
    summarize(db, window),
    listDocuments(db),
    feedbackSummary(db, window).catch(() => null),
    // Kolom question baru ada setelah migrasi schema-question.sql; sebelum itu bagian ini kosong.
    topQuestions(db, window).catch(() => null),
  ]);

  return json(
    {
      generatedAt: new Date().toISOString(),
      summary: publicSummary(summary),
      documents: publicDocuments(documentStats(docs)),
      feedback: publicFeedback(feedback),
      questions: publicQuestionSides(questions),
    },
    // Boleh disimpan sebentar oleh browser dan Cloudflare: angka agregat, dan melindungi D1 dari muat ulang berulang.
    { headers: { ...cors, "Cache-Control": "public, max-age=60" } },
  );
}
