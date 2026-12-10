import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PUBLIC_RANGES, handlePublicDashboard, publicDocuments, publicFeedback, publicSummary } from "../worker/src/public-dashboard.js";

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

test("only the three public ranges are accepted", () => {
  assert.deepEqual(PUBLIC_RANGES, ["harian", "mingguan", "bulanan"]);
});

test("the page is standalone: it loads no app or admin code and keeps the strict CSP", async () => {
  const html = await readFile(new URL("../dashboard.html", import.meta.url), "utf8");
  const code = await readFile(new URL("../public-dashboard.js", import.meta.url), "utf8");
  assert.ok(!/app\.js|owner\.js|settings\.js/.test(html), "no application scripts");
  assert.match(html, /script-src 'self'(?![^"]*cdnjs)/);
  assert.match(html, /form-action 'none'/);
  assert.ok(!/from "\.\/(app|owner|settings|viewer)\.js"/.test(code), "no application imports");
  assert.match(code, /\/public\/dashboard\?range=/);
  assert.ok(!/authHeaders|Authorization|localStorage\.getItem\("sapa-upi/.test(code), "never sends a session token");
});
