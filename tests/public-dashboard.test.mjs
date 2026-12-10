import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MAX_PUBLIC_SPAN_MS, PUBLIC_RANGES, handlePublicDashboard, publicDocuments, publicFeedback, publicInteractions, publicSummary, publicTopQuestions, publicTotals, publicWindow } from "../worker/src/public-dashboard.js";

const KEYS = ["berbasis_sumber", "klarifikasi", "bukti_terbatas", "di_luar_cakupan", "gangguan_teknis"];
const zero = () => Object.fromEntries(KEYS.map((key) => [key, 0]));

/** Hasil summarize() yang sengaja dikotori dengan kolom yang tidak boleh keluar. */
function dirtySummary() {
  return {
    range: "mingguan",
    label: "4 Minggu Terakhir",
    truncated: false,
    total: 10,
    previousTotal: 4,
    change: 150,
    counts: { ...zero(), berbasis_sumber: 7, email: "rahasia@upi.edu" },
    percents: { ...zero(), berbasis_sumber: 70 },
    groundedAccuracy: 70,
    series: [{ label: "Minggu 1", total: 10, userIds: ["u1"] }],
    seriesByOutcome: [{ label: "Minggu 1", counts: zero(), question: "apa nim saya" }],
    durationSeries: [{ label: "Minggu 1", averageMs: 5000 }],
    topics: [{ category: "Sidang", count: 3, questions: ["rahasia"] }],
    peak: { label: "Minggu 1", total: 10, ip: "1.2.3.4" },
    averagePerBucket: 2.5,
    durationMs: { average: 5000, median: 4000, p95: 9000, raw: [1, 2, 3] },
    interactions: [{ code: "INT-1", question: "rahasia" }],
    questions: ["rahasia"],
  };
}

test("only the chosen aggregate fields leave, whatever else the summary holds", () => {
  const out = publicSummary(dirtySummary());
  const text = JSON.stringify(out);
  for (const leaked of ["rahasia", "email", "userIds", "question", "1.2.3.4", "interactions", "INT-1", "raw"]) assert.ok(!text.includes(leaked), `leaked: ${leaked}`);
  assert.equal(out.total, 10);
  assert.deepEqual(Object.keys(out.counts), KEYS);
  assert.equal(out.counts.berbasis_sumber, 7);
  assert.equal(out.topics[0].category, "Sidang");
  assert.deepEqual(Object.keys(out.durationMs), ["average", "median", "p95"]);
});

test("documents and feedback are counts only", () => {
  const docs = publicDocuments({ total: 33, ready: 33, validating: 0, parse_failed: 0, inactive: 0, expired: 0, readiness: 100, uploadedBy: "a@upi.edu" });
  assert.equal(JSON.stringify(docs).includes("@"), false);
  assert.equal(docs.readiness, 100);
  assert.equal(publicFeedback(null), null);
  const feedback = publicFeedback({ total: 17, counts: { baik: 15, cukup: 2, buruk: 0, note: "x" }, goodShare: 88.2, comments: ["x"] });
  assert.deepEqual(feedback, { total: 17, counts: { baik: 15, cukup: 2, buruk: 0 }, goodShare: 88.2 });
});

function fakeEnv(extra = {}) {
  const db = {
    prepare(sql) {
      return {
        bind: () => ({
          all: async () => ({ results: [] }),
          first: async () => (/rate_limits|COUNT/.test(sql) ? { n: 0, hits: 1, window_start: Date.now() } : null),
          run: async () => ({ meta: { changes: 1 } }),
        }),
        all: async () => ({ results: [] }),
        first: async () => ({ n: 0 }),
      };
    },
    batch: async () => [],
  };
  return { sapa_upi_kb: db, ...extra };
}
const json = (body, { status = 200, headers = {} } = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

test("the public dashboard can be switched off without a deploy of code", async () => {
  const response = await handlePublicDashboard(new Request("https://x/public/dashboard"), fakeEnv({ PUBLIC_DASHBOARD_ENABLED: "false" }), {}, json);
  assert.equal(response.status, 404);
});

test("the public ranges match the ones on the account dashboard", () => {
  assert.deepEqual(PUBLIC_RANGES, ["harian", "mingguan", "bulanan", "rentang"]);
});

test("a custom date range is honoured when valid and short, and falls back to a week otherwise", () => {
  const now = Date.parse("2026-12-10T05:00:00Z");
  const ok = publicWindow(new URLSearchParams("range=rentang&from=2026-11-01&to=2026-11-15"), now);
  assert.equal(ok.range, "rentang");
  assert.ok(ok.end - ok.start <= MAX_PUBLIC_SPAN_MS);
  assert.equal(publicWindow(new URLSearchParams("range=rentang&from=bukan&to=tanggal"), now).range, "mingguan");
  assert.equal(publicWindow(new URLSearchParams("range=rentang&from=2026-12-10&to=2026-11-01"), now).range, "mingguan");
  assert.equal(publicWindow(new URLSearchParams("range=tidak-ada"), now).range, "mingguan");
});

test("top questions keep only the chosen fields: the sanitized text and counts, never an identity", () => {
  const out = publicTopQuestions({
    recorded: 60,
    unique: 5,
    sides: { terjawab: 34, pengguna: 14, ai_data: 12, rahasia: 99 },
    questions: [{ question: "apa syarat sidang", total: 3, counts: { ...zero(), berbasis_sumber: 3 }, side: "terjawab", userId: "u1", email: "a@upi.edu", ip: "1.2.3.4" }],
  });
  assert.deepEqual(out.sides, { terjawab: 34, pengguna: 14, ai_data: 12 });
  assert.deepEqual(Object.keys(out.questions[0]).sort(), ["counts", "question", "side", "total"]);
  const text = JSON.stringify(out);
  for (const leaked of ["u1", "a@upi.edu", "1.2.3.4", "rahasia"]) assert.ok(!text.includes(leaked), `leaked: ${leaked}`);
  assert.equal(publicTopQuestions(null), null);
  assert.equal(publicTopQuestions({ recorded: 1, questions: [{ question: "x", total: 1, counts: zero(), side: "bukan-sisi" }] }).questions[0].side, "terjawab");
});

test("an interaction row leaves with the chosen columns only", () => {
  const out = publicInteractions({
    total: 604,
    page: 1,
    size: 5,
    rows: [{ code: "INT-2026-0626", at: "2026-12-10 09:39:00", outcome: "di_luar_cakupan", category: null, documentId: null, page: null, durationMs: 5300, question: "Bagaimana cara membuat paspor", ok: true, source: "llm", signedIn: 1, userId: "u1", ip: "1.2.3.4", entry_id: "x" }],
  });
  assert.deepEqual(Object.keys(out.rows[0]).sort(), ["at", "category", "code", "documentId", "durationMs", "ok", "outcome", "page", "question"]);
  const text = JSON.stringify(out);
  for (const leaked of ["llm", "signedIn", "u1", "1.2.3.4", "entry_id"]) assert.ok(!text.includes(leaked), `leaked: ${leaked}`);
  assert.equal(out.total, 604);
  assert.equal(publicInteractions({ rows: [{ code: "x", outcome: "tidak-dikenal" }] }).rows[0].outcome, "gangguan_teknis");
});

test("the outcome totals on the filter chips are plain counts", () => {
  assert.deepEqual(publicTotals({ all: 604, berbasis_sumber: 342, klarifikasi: 107, bukti_terbatas: 40, di_luar_cakupan: 68, gangguan_teknis: 47, email: "a@upi.edu" }), {
    all: 604, berbasis_sumber: 342, klarifikasi: 107, bukti_terbatas: 40, di_luar_cakupan: 68, gangguan_teknis: 47,
  });
});

test("the page is standalone: it loads no app or admin code and keeps the strict CSP", async () => {
  const html = await readFile(new URL("../dashboard.html", import.meta.url), "utf8");
  const code = await readFile(new URL("../public-dashboard.js", import.meta.url), "utf8");
  assert.ok(!/app\.js|owner\.js|settings\.js/.test(html), "no application scripts");
  assert.match(html, /script-src 'self'(?![^"]*cdnjs)/);
  assert.match(html, /form-action 'none'/);
  assert.ok(!/from "\.\/(app|owner|settings|viewer)\.js"/.test(code), "no application imports");
  assert.match(code, /\/public\/dashboard\?\$\{periodQuery\(\)\}/);
  assert.match(code, /new URLSearchParams\(\{ range: state\.range \}\)/);
  assert.ok(!/authHeaders|Authorization|localStorage\.getItem\("sapa-upi/.test(code), "never sends a session token");
});

test("the public page and the account dashboard draw the whole page from one module", async () => {
  const shared = await readFile(new URL("../lib/dashboard-view.js", import.meta.url), "utf8");
  const owner = await readFile(new URL("../owner.js", import.meta.url), "utf8");
  const publicPage = await readFile(new URL("../public-dashboard.js", import.meta.url), "utf8");
  for (const fn of ["dashboardControls", "dashboardBody", "kpiGrid", "chartRow", "analyticsGrid", "sourceCard", "topQuestionsCard", "activityCard", "exportMenu", "trendCard", "donutCard", "rangePick"]) {
    assert.match(shared, new RegExp(`export function ${fn}\\(`), `shared module exports ${fn}`);
  }
  for (const [name, code] of [["owner.js", owner], ["public-dashboard.js", publicPage]]) {
    assert.match(code, /from "\.\/lib\/dashboard-view\.js"/, `${name} imports the shared module`);
    for (const fn of ["trendCard", "donutCard", "kpiGrid", "statCard", "activityCard", "exportReport", "exportCsv", "exportPdf"]) {
      assert.ok(!new RegExp(`function ${fn}\\(`).test(code), `${name} must not redefine ${fn}`);
    }
    assert.ok(code.includes("dashboardControls(") && code.includes("dashboardBody("), `${name} draws through dashboardControls and dashboardBody`);
  }
});

test("the public page never reaches an admin route and sends no token", async () => {
  const publicPage = await readFile(new URL("../public-dashboard.js", import.meta.url), "utf8");
  assert.ok(!/\/admin\//.test(publicPage), "no admin routes");
  assert.ok(/\/public\/interactions/.test(publicPage) && /\/public\/dashboard/.test(publicPage));
});
