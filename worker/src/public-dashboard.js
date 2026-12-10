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
import { summarize, windowFor } from "./events.js";
import { clientKey, hit } from "./rate-limit.js";

export const PUBLIC_RANGES = ["harian", "mingguan", "bulanan"];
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

export async function handlePublicDashboard(request, env, cors, json) {
  if (env.PUBLIC_DASHBOARD_ENABLED === "false") {
    return json({ error: "Dashboard publik dimatikan" }, { status: 404, headers: cors });
  }
  const db = env.sapa_upi_kb;
  const limited = await hit(db, `pubdash:${await clientKey(request)}`, { limit: PER_MINUTE, windowMs: 60_000 });
  if (!limited.allowed) {
    return json({ error: "Terlalu banyak permintaan." }, { status: 429, headers: { ...cors, "Retry-After": String(limited.retryAfter) } });
  }

  const asked = new URL(request.url).searchParams.get("range");
  const range = PUBLIC_RANGES.includes(asked) ? asked : "mingguan";
  const window = windowFor(range, Date.now());

  const [summary, docs, feedback] = await Promise.all([
    summarize(db, window),
    listDocuments(db),
    feedbackSummary(db, window).catch(() => null),
  ]);

  return json(
    {
      generatedAt: new Date().toISOString(),
      summary: publicSummary(summary),
      documents: publicDocuments(documentStats(docs)),
      feedback: publicFeedback(feedback),
    },
    // Boleh disimpan sebentar oleh browser dan Cloudflare: angka agregat, dan melindungi D1 dari muat ulang berulang.
    { headers: { ...cors, "Cache-Control": "public, max-age=60" } },
  );
}
