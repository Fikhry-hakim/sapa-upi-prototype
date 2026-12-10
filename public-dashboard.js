/**
 * Dashboard publik SAPA UPI (dashboard.html): ringkasan agregat tanpa login.
 *
 * Datanya dari GET /public/dashboard, yang hanya berisi hitungan: tidak ada teks pertanyaan, log
 * per interaksi, atau identitas pengguna. Halaman ini sengaja tidak memuat kode aplikasi (app.js)
 * maupun pengelola (owner.js), jadi tidak ada jalan ke fitur yang butuh masuk.
 */

import { API_URL } from "./config.js";
import { failureStageCard, feedbackCard, responseTimeCard, stackedOutcomeCard, topicsCard } from "./lib/charts.js";

const nf = new Intl.NumberFormat("id-ID");
const pf = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const formatPercent = (value) => `${pf.format(value)}%`;

const RANGES = [["harian", "Harian"], ["mingguan", "Mingguan"], ["bulanan", "Bulanan"]];
const RANGE_WORD = { harian: "harian", mingguan: "mingguan", bulanan: "bulanan" };
const REFRESH_MS = 60_000;

const OUTCOME = {
  berbasis_sumber: { label: "Berbasis Sumber", color: "#b91c2c" },
  klarifikasi: { label: "Klarifikasi Info", color: "#1f2a44" },
  bukti_terbatas: { label: "Bukti Terbatas", color: "#6b7a99" },
  di_luar_cakupan: { label: "Di Luar Cakupan", color: "#e08a2c" },
  gangguan_teknis: { label: "Gangguan Teknis", color: "#e8788a" },
};

const SOURCE_STATE = [
  { key: "ready", label: "Siap Digunakan", color: "#2e9e6b", note: "Tervalidasi dan aktif untuk RAG" },
  { key: "validating", label: "Menunggu Validasi", color: "#e8a33a", note: "Menunggu persetujuan pengelola" },
  { key: "parse_failed", label: "Gagal Parsing", color: "#d6455a", note: "Teks tidak terbaca, mis. hasil pindai" },
  { key: "inactive", label: "Nonaktif", color: "#6b7a99", note: "Disimpan, tetapi tidak dipakai menjawab" },
  { key: "expired", label: "Tidak Berlaku", color: "#1f2a44", note: "Pedoman yang sudah diganti" },
];

const ICONS = {
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H8l-4 4Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',
  question: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 17h.01"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="M14 3.5V8h5M10 13h6M10 16.5h4"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19Z"/><path d="M12 10v4.5M12 17.5h.01"/></svg>',
  docCheck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="m9.5 14 2 2 3.5-4"/></svg>',
  trend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 5-5 4 4 7-8M15 6h5v5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/></svg>',
};

const svgNs = "http://www.w3.org/2000/svg";

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(tag, attrs = {}) {
  const node = document.createElementNS(svgNs, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

const root = document.getElementById("public-root");
const state = { range: "mingguan", timer: null, loading: false };

/* ------------------------------------------------------------ kartu */

function statCard(title, value, suffix, caption, iconName, tone, delta) {
  const el = make("div", `stat-card tone-${tone}`);
  const top = make("div", "stat-top");
  top.append(make("span", "stat-label", title));
  const badge = make("span", "stat-badge");
  badge.innerHTML = ICONS[iconName];
  top.append(badge);
  const line = make("div", "stat-value");
  line.append(make("strong", "", value));
  if (suffix) line.append(make("small", "", suffix));
  if (delta) line.append(delta);
  el.append(top, line, make("p", "stat-caption", caption));
  return el;
}

function kpiGrid(s, documents) {
  let delta = null;
  if (s.change !== null) {
    delta = make("span", `delta ${s.change >= 0 ? "up" : "down"}`);
    delta.innerHTML = ICONS.trend;
    delta.append(`${s.change >= 0 ? "+" : ""}${pf.format(s.change)}% ${s.range === "harian" ? "d/d" : s.range === "bulanan" ? "m/m" : "w/w"}`);
  }
  const grid = make("div", "stat-grid");
  grid.append(
    statCard("Total Interaksi", nf.format(s.total), "", "Jumlah pertanyaan yang dikirim pengguna ke SAPA UPI.", "chat", "blue", delta),
    statCard("Jawaban Berbasis Sumber", nf.format(s.counts.berbasis_sumber), `(${formatPercent(s.percents.berbasis_sumber)})`, "Jawaban yang didukung oleh dokumen resmi akademik UPI.", "check", "red"),
    statCard("Tingkat Klarifikasi", formatPercent(s.percents.klarifikasi), `(${nf.format(s.counts.klarifikasi)} interaksi)`, "Pertanyaan yang membutuhkan penjelasan tambahan dari pengguna.", "question", "blue"),
    statCard("Keterbatasan Bukti", formatPercent(s.percents.bukti_terbatas), `(${nf.format(s.counts.bukti_terbatas)} interaksi)`, "Jawaban dengan sumber rujukan yang belum cukup lengkap.", "doc", "violet"),
    statCard("Kegagalan Teknis", formatPercent(s.percents.gangguan_teknis), `(${nf.format(s.counts.gangguan_teknis)} interaksi)`, "Pertanyaan yang gagal diproses karena kendala teknis sistem.", "warn", "red"),
    statCard("Kesiapan Sumber", formatPercent(documents.readiness), `(${documents.ready} dari ${documents.total} dokumen)`, "Dokumen yang siap digunakan sebagai sumber jawaban chatbot.", "docCheck", "violet"),
  );
  return grid;
}

function trendCard(s) {
  const wrap = make("section", "panel-card");
  const head = make("div", "panel-card-head");
  const text = make("div");
  text.append(
    make("h2", "", "Tren Penggunaan Chatbot"),
    make("p", "", `Tren ${RANGE_WORD[s.range] ?? "periode ini"} interaksi mahasiswa Program Studi Bisnis Digital (Total: ${nf.format(s.total)})`),
  );
  head.append(text, make("span", "pill-soft", s.label));
  wrap.append(head, make("p", "chart-axis-title", "Volume Interaksi"));

  const W = 600;
  const H = 210;
  const pad = { l: 34, r: 34, t: 26, b: 28 };
  const peak = Math.max(1, ...s.series.map((p) => p.total));
  const max = Math.max(4, Math.ceil(peak / 4) * 4 + (peak % 4 === 0 ? 4 : 0));
  const x = (i) => pad.l + (s.series.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (s.series.length - 1));
  const y = (v) => H - pad.b - (v / max) * (H - pad.t - pad.b);

  const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "trend", role: "img", "aria-label": `Tren interaksi: ${s.series.map((p) => `${p.label} ${p.total}`).join(", ")}` });
  const defs = svg("defs");
  const gradient = svg("linearGradient", { id: "trend-fill", x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient.append(svg("stop", { offset: "0%", "stop-color": "#b91c2c", "stop-opacity": 0.28 }), svg("stop", { offset: "100%", "stop-color": "#b91c2c", "stop-opacity": 0.02 }));
  defs.append(gradient);
  chart.append(defs);

  for (let step = 0; step <= 4; step += 1) {
    const value = (max / 4) * step;
    chart.append(
      svg("line", { x1: pad.l, x2: W - pad.r, y1: y(value), y2: y(value), class: "grid-line" }),
      Object.assign(svg("text", { x: pad.l - 8, y: y(value) + 3, class: "axis-text", "text-anchor": "end" }), { textContent: Math.round(value) }),
    );
  }

  const points = s.series.map((p, i) => [x(i), y(p.total)]);
  if (points.length > 1) {
    const line = points.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join(" ");
    chart.append(
      svg("path", { d: `${line} L${points.at(-1)[0]},${H - pad.b} L${points[0][0]},${H - pad.b} Z`, fill: "url(#trend-fill)" }),
      svg("path", { d: line, class: "trend-line" }),
    );
  }

  s.series.forEach((p, i) => {
    const [px, py] = points[i];
    chart.append(svg("circle", { cx: px, cy: py, r: 3.6, class: "trend-dot" }));
    const isPeak = Boolean(s.peak) && p.label === s.peak.label && p.total === s.peak.total;
    if (s.series.length <= 8 || isPeak) {
      const tag = svg("g", { class: `trend-tag${isPeak ? " is-peak" : ""}` });
      tag.append(
        svg("rect", { x: px - 22, y: py - 24, width: 44, height: 16, rx: 5 }),
        Object.assign(svg("text", { x: px, y: py - 13, "text-anchor": "middle" }), { textContent: `${p.total} req` }),
      );
      chart.append(tag);
    }
    const skip = s.series.length > 8 && i % Math.ceil(s.series.length / 8) !== 0;
    if (!skip) chart.append(Object.assign(svg("text", { x: px, y: H - 8, class: "axis-text", "text-anchor": "middle" }), { textContent: p.label }));
  });
  wrap.append(chart);

  const foot = make("div", "chart-foot");
  foot.append(
    make("span", "", s.total && s.peak ? `Puncak: ${s.peak.label} (${nf.format(s.peak.total)} interaksi)` : "Belum ada interaksi pada periode ini."),
    make("span", "", `Rata-rata: ${pf.format(s.averagePerBucket)} interaksi/${s.range === "harian" ? "hari" : s.range === "bulanan" ? "bulan" : "minggu"}`),
  );
  wrap.append(foot);
  return wrap;
}

function donutCard(s) {
  const wrap = make("section", "panel-card");
  const text = make("div", "panel-card-head");
  const inner = make("div");
  inner.append(make("h2", "", "Distribusi Hasil Respons"), make("p", "", `Pengelompokan ${nf.format(s.total)} interaksi berdasarkan tipe respons mesin`));
  text.append(inner);
  wrap.append(text);

  const body = make("div", "donut-body");
  const R = 62;
  const C = 2 * Math.PI * R;
  const chart = svg("svg", { viewBox: "0 0 160 160", class: "donut", role: "img", "aria-label": "Distribusi hasil respons" });
  chart.append(svg("circle", { cx: 80, cy: 80, r: R, fill: "none", stroke: "#eef0f3", "stroke-width": 20 }));
  let offset = 0;
  for (const key of Object.keys(OUTCOME)) {
    const share = s.total ? s.counts[key] / s.total : 0;
    if (!share) continue;
    chart.append(
      svg("circle", {
        cx: 80, cy: 80, r: R, fill: "none", stroke: OUTCOME[key].color, "stroke-width": 20,
        "stroke-dasharray": `${Math.max(0, share * C - 1.5)} ${C}`,
        "stroke-dashoffset": -offset,
        transform: "rotate(-90 80 80)",
      }),
    );
    offset += share * C;
  }
  chart.append(
    Object.assign(svg("text", { x: 80, y: 82, "text-anchor": "middle", class: "donut-total" }), { textContent: nf.format(s.total) }),
    Object.assign(svg("text", { x: 80, y: 98, "text-anchor": "middle", class: "axis-text" }), { textContent: "Total Respons" }),
  );

  const legend = make("ul", "legend");
  for (const [key, meta] of Object.entries(OUTCOME)) {
    const item = make("li");
    const dot = make("i");
    dot.style.background = meta.color;
    item.append(dot, make("span", "", meta.label), make("strong", "", `${nf.format(s.counts[key])} (${formatPercent(s.percents[key])})`));
    legend.append(item);
  }
  body.append(chart, legend);
  wrap.append(body, make("p", "donut-note", `Akurasi grounded retrieval: ${formatPercent(s.groundedAccuracy)} (termasuk klarifikasi terarah)`));
  return wrap;
}

function sourceCard(stats) {
  const wrap = make("section", "panel-card");
  const head = make("div", "panel-card-head");
  const text = make("div");
  text.append(make("h2", "", "Kondisi Sumber Informasi Akademik"), make("p", "", `Status distribusi ${stats.total} versi dokumen terdaftar pada basis pengetahuan RAG SAPA UPI.`));
  head.append(text);
  wrap.append(head);

  const bar = make("div", "stack-bar");
  bar.setAttribute("role", "img");
  for (const item of SOURCE_STATE) {
    const count = stats[item.key];
    if (!count) continue;
    const seg = make("span");
    seg.style.flex = String(count);
    seg.style.background = item.color;
    bar.append(seg);
  }
  wrap.append(bar);

  const row = make("div", "source-row");
  for (const item of SOURCE_STATE) {
    const count = stats[item.key];
    const cell = make("div", "source-cell");
    cell.style.setProperty("--tone", item.color);
    const title = make("div", "source-cell-title");
    title.append(make("i"), item.label);
    const value = make("div", "source-cell-value");
    value.append(make("strong", "", String(count)), make("small", "", `(${stats.total ? formatPercent((count / stats.total) * 100) : "0,0%"})`));
    cell.append(title, value, make("p", "", item.note));
    row.append(cell);
  }
  wrap.append(row);
  return wrap;
}

/* ------------------------------------------------------------ halaman */

function header(data) {
  const head = make("div", "public-head");
  const brand = make("div", "public-brand");
  const logo = document.createElement("img");
  logo.src = "./assets/mascot-sapa.png";
  logo.alt = "";
  const names = make("div");
  const when = new Date(data.generatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  names.append(make("h1", "", "Dashboard SAPA UPI"), make("p", "", `Ringkasan publik layanan • diperbarui ${when} WIB`));
  brand.append(logo, names);

  const actions = make("div", "public-actions");
  const segmented = make("div", "segmented");
  segmented.setAttribute("role", "group");
  segmented.setAttribute("aria-label", "Rentang waktu");
  for (const [id, label] of RANGES) {
    const button = make("button", id === state.range ? "is-active" : "", label);
    button.type = "button";
    button.addEventListener("click", () => {
      state.range = id;
      load();
    });
    segmented.append(button);
  }
  const refresh = make("button", "icon-btn");
  refresh.type = "button";
  refresh.setAttribute("aria-label", "Muat ulang data");
  refresh.innerHTML = ICONS.refresh;
  refresh.addEventListener("click", () => load());
  const theme = make("button", "icon-btn");
  theme.type = "button";
  theme.setAttribute("aria-label", "Ganti mode terang atau gelap");
  theme.innerHTML = ICONS.moon;
  theme.addEventListener("click", toggleTheme);
  const open = make("a", "public-link", "Buka SAPA UPI");
  open.href = "./";
  actions.append(refresh, segmented, theme, open);
  head.append(brand, actions);
  return head;
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("sapa-theme", next);
  } catch {
    /* tema tetap berganti untuk halaman ini */
  }
}

function render(data) {
  const s = data.summary;
  root.replaceChildren(header(data));
  if (s.truncated) {
    root.append(make("p", "owner-note", "Periode ini memuat lebih dari 20.000 interaksi; angka dihitung dari 20.000 interaksi paling awal."));
  }
  root.append(kpiGrid(s, data.documents));

  const charts = make("div", "chart-row");
  charts.append(trendCard(s), donutCard(s));
  root.append(charts);

  const more = make("div", "chart-grid");
  more.append(stackedOutcomeCard(s, OUTCOME), responseTimeCard(s), topicsCard(s), failureStageCard(s), feedbackCard(data.feedback));
  root.append(more);
  root.append(sourceCard(data.documents));

  root.append(
    make(
      "p",
      "public-foot",
      "Halaman ini hanya menampilkan angka agregat. Teks pertanyaan, riwayat percakapan, dan identitas pengguna tidak ditampilkan di sini. Data diperbarui otomatis setiap menit. SAPA UPI adalah prototipe asisten informasi akademik Program Studi Bisnis Digital, UPI Kampus Tasikmalaya; jawabannya belum melalui peninjauan tenaga akademik dan bukan keputusan resmi.",
    ),
  );
}

function fail(message) {
  root.replaceChildren(make("p", "public-error", message));
}

async function load() {
  if (state.loading) return;
  state.loading = true;
  clearTimeout(state.timer);
  try {
    if (!API_URL) throw new Error("API belum dikonfigurasi");
    const response = await fetch(`${API_URL}/public/dashboard?range=${state.range}`, { signal: AbortSignal.timeout(15_000) });
    if (response.status === 404) return fail("Dashboard publik sedang dimatikan oleh pengelola.");
    if (response.status === 429) return fail("Terlalu banyak permintaan. Coba lagi sebentar lagi.");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    render(await response.json());
  } catch (error) {
    console.warn("Dashboard publik gagal dimuat:", error);
    fail("Data belum bisa dimuat. Coba muat ulang beberapa saat lagi.");
  } finally {
    state.loading = false;
    state.timer = setTimeout(load, REFRESH_MS);
  }
}

load();
