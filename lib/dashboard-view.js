/**
 * Tampilan Dashboard yang dipakai bersama oleh halaman pengelola (owner.js) dan dashboard publik
 * (dashboard.html, public-dashboard.js).
 *
 * Satu sumber supaya keduanya tidak pernah berbeda: kartu angka, tren, distribusi, grafik tambahan,
 * pertanyaan teratas, dan kondisi sumber digambar oleh kode yang sama. Yang berbeda hanya data yang
 * boleh diberikan (halaman publik tidak menerima teks pertanyaan, log interaksi, atau aksi pengelola).
 */

import { evaluationCard, failureStageCard, feedbackCard, responseTimeCard, stackedOutcomeCard, topicsCard } from "./charts.js";
import { attachColumns, attachTip } from "./chart-tip.js";
import { buildDashboardWorkbook, buildRecapCsv } from "./report.js";

/* ------------------------------------------------------------ primitif */

export function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const svgNs = "http://www.w3.org/2000/svg";

export function svg(tag, attrs = {}) {
  const node = document.createElementNS(svgNs, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** Ikon yang dipakai kartu Dashboard. */
export const DASHBOARD_ICONS = {
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H8l-4 4Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',
  question: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 17h.01"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="M14 3.5V8h5M10 13h6M10 16.5h4"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19Z"/><path d="M12 10v4.5M12 17.5h.01"/></svg>',
  docCheck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="m9.5 14 2 2 3.5-4"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  trend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 5-5 4 4 7-8M15 6h5v5"/></svg>',
};
const ICONS = { ...DASHBOARD_ICONS, export: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5-5 5 5M5 20h14"/></svg>' };

function icon(name) {
  const span = make("span", "icon");
  span.innerHTML = ICONS[name];
  return span;
}

export const nf = new Intl.NumberFormat("id-ID");
export const pf = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatPercent = (value) => `${pf.format(value)}%`;

export const OUTCOME = {
  berbasis_sumber: { label: "Berbasis Sumber", color: "#b91c2c", chip: "Berbasis Sumber" },
  klarifikasi: { label: "Klarifikasi Info", color: "#1f2a44", chip: "Klarifikasi" },
  bukti_terbatas: { label: "Bukti Terbatas", color: "#6b7a99", chip: "Bukti Terbatas" },
  di_luar_cakupan: { label: "Di Luar Cakupan", color: "#e08a2c", chip: "Di Luar Cakupan" },
  gangguan_teknis: { label: "Gangguan Teknis", color: "#e8788a", chip: "Gangguan" },
};

export const RANGE_WORD = { harian: "harian", mingguan: "mingguan", bulanan: "bulanan", rentang: "periode ini" };
export const RANGES = [["harian", "Harian"], ["mingguan", "Mingguan"], ["bulanan", "Bulanan"], ["rentang", "Rentang"]];

export const SOURCE_STATE = [
  { key: "ready", label: "Siap Digunakan", color: "#2e9e6b", note: "Tervalidasi dan aktif untuk RAG" },
  { key: "validating", label: "Menunggu Validasi", color: "#e8a33a", note: "Menunggu persetujuan pengelola" },
  { key: "parse_failed", label: "Gagal Parsing", color: "#d6455a", note: "Teks tidak terbaca, mis. hasil pindai" },
  { key: "inactive", label: "Nonaktif", color: "#6b7a99", note: "Disimpan, tetapi tidak dipakai menjawab" },
  { key: "expired", label: "Tidak Berlaku", color: "#1f2a44", note: "Pedoman yang sudah diganti" },
];

/**
 * Tiap sel mendapat label kolomnya (data-label). Di layar sempit tabel berubah menjadi kartu bertumpuk
 * dan label itulah yang menjelaskan nilai di dalamnya; di layar lebar label tidak terlihat.
 * Sel nama (dokumen atau KPI) tidak diberi label: ia sudah menjadi judul kartunya.
 */
export function stackLabels(thead, tbody) {
  const headers = [...thead.querySelectorAll("th")].map((th) => th.textContent.trim());
  for (const row of tbody.querySelectorAll("tr")) {
    [...row.children].forEach((cell, index) => {
      if (cell.classList.contains("doc-name") || cell.classList.contains("metric-name")) cell.dataset.label = "";
      else if (headers[index]) cell.dataset.label = headers[index];
    });
  }
}

/* ------------------------------------------------------------ kartu angka */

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

export function kpiGrid(s, documents) {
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

/** Enam grafik analitik tambahan (Lampiran A, Tabel A.7). */
export function analyticsGrid(s, feedback) {
  const grid = make("div", "chart-grid");
  grid.append(stackedOutcomeCard(s, OUTCOME), responseTimeCard(s), topicsCard(s), failureStageCard(s), feedbackCard(feedback), evaluationCard());
  return grid;
}

/** Tren dan distribusi, berdampingan. */
export function chartRow(s) {
  const row = make("div", "chart-row");
  row.append(trendCard(s), donutCard(s));
  return row;
}

/** Pemilih rentang tanggal untuk periode "Rentang". */
export function rangePick(range, onApply, notify = () => {}) {
  const pick = make("div", "range-pick");
  const from = make("input");
  from.type = "date";
  from.value = range.from;
  from.setAttribute("aria-label", "Dari tanggal");
  const to = make("input");
  to.type = "date";
  to.value = range.to;
  to.setAttribute("aria-label", "Sampai tanggal");
  const apply = make("button", "btn", "Terapkan");
  apply.type = "button";
  apply.addEventListener("click", () => {
    if (!from.value || !to.value) return notify("Pilih tanggal awal dan akhir.");
    onApply(from.value, to.value);
  });
  pick.append(make("span", "", "Dari"), from, make("span", "", "sampai"), to, apply);
  return pick;
}

/* ------------------------------------------------------------ kartu besar */

export function trendCard(s) {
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

  const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "trend", role: "group", "aria-label": `Tren interaksi: ${s.series.map((p) => `${p.label} ${p.total}`).join(", ")}` });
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
    // Puncak dikenali dari label periodenya: setelah JSON diurai, objeknya bukan lagi objek yang sama dengan s.peak.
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
    if (!skip) {
      chart.append(Object.assign(svg("text", { x: px, y: H - 8, class: "axis-text", "text-anchor": "middle" }), { textContent: p.label }));
    }
  });
  // Label harian/mingguan diambil dari s.series; rincian per hasil dari seriesByOutcome pada indeks yang sama.
  attachColumns(
    chart,
    s.series.map((p, i) => ({
      x: points[i][0],
      y: points[i][1],
      data: {
        title: p.label,
        rows: [
          { label: "Interaksi", value: nf.format(p.total), color: "#b91c2c" },
          ...Object.entries(OUTCOME)
            .filter(([key]) => s.seriesByOutcome?.[i]?.counts[key])
            .map(([key, meta]) => ({ label: meta.label, value: nf.format(s.seriesByOutcome[i].counts[key]), color: meta.color })),
        ],
      },
    })),
    { top: pad.t, bottom: H - pad.b, left: pad.l, right: W - pad.r },
  );
  wrap.append(chart);

  const foot = make("div", "chart-foot");
  foot.append(
    make("span", "", s.total ? `Puncak: ${s.peak.label} (${nf.format(s.peak.total)} interaksi)` : "Belum ada interaksi pada periode ini."),
    make("span", "", `Rata-rata: ${pf.format(s.averagePerBucket)} interaksi/${s.range === "harian" || s.range === "rentang" ? "hari" : s.range === "bulanan" ? "bulan" : "minggu"}`),
  );
  wrap.append(foot);
  return wrap;
}


export function donutCard(s) {
  const wrap = make("section", "panel-card");
  const text = make("div", "panel-card-head");
  const inner = make("div");
  inner.append(make("h2", "", "Distribusi Hasil Respons"), make("p", "", `Pengelompokan ${nf.format(s.total)} interaksi berdasarkan tipe respons mesin`));
  text.append(inner);
  wrap.append(text);

  const body = make("div", "donut-body");
  const R = 62;
  const C = 2 * Math.PI * R;
  const chart = svg("svg", { viewBox: "0 0 160 160", class: "donut", role: "group", "aria-label": "Distribusi hasil respons" });
  chart.append(svg("circle", { cx: 80, cy: 80, r: R, fill: "none", stroke: "#eef0f3", "stroke-width": 20 }));

  const tipFor = (key) => ({
    title: OUTCOME[key].label,
    rows: [
      { label: "Jumlah", value: nf.format(s.counts[key]), color: OUTCOME[key].color },
      { label: "Porsi", value: formatPercent(s.percents[key]) },
    ],
  });
  const segments = {};
  const highlight = (key) => () => {
    segments[key]?.classList.add("is-on");
    return () => segments[key]?.classList.remove("is-on");
  };
  let offset = 0;
  for (const key of Object.keys(OUTCOME)) {
    const share = s.total ? s.counts[key] / s.total : 0;
    if (!share) continue;
    segments[key] = svg("circle", {
      cx: 80, cy: 80, r: R, fill: "none", stroke: OUTCOME[key].color, "stroke-width": 20,
      "stroke-dasharray": `${Math.max(0, share * C - 1.5)} ${C}`,
      "stroke-dashoffset": -offset,
      transform: "rotate(-90 80 80)",
      class: "donut-segment",
    });
    attachTip(segments[key], tipFor(key), { onShow: highlight(key) });
    chart.append(segments[key]);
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
    attachTip(item, tipFor(key), { onShow: highlight(key) });
    legend.append(item);
  }
  body.append(chart, legend);
  wrap.append(body, make("p", "donut-note", `Akurasi grounded retrieval: ${formatPercent(s.groundedAccuracy)} (termasuk klarifikasi terarah)`));
  return wrap;
}


export function sourceCard(stats, { onManage = null } = {}) {
  const wrap = make("section", "panel-card");
  const head = make("div", "panel-card-head");
  const text = make("div");
  text.append(make("h2", "", "Kondisi Sumber Informasi Akademik"), make("p", "", `Status distribusi ${stats.total} versi dokumen terdaftar pada basis pengetahuan RAG SAPA UPI.`));
  head.append(text);
  if (onManage) {
    const link = make("button", "link-arrow");
    link.type = "button";
    link.append("Kelola Basis Pengetahuan", icon("arrow"));
    link.addEventListener("click", onManage);
    head.append(link);
  }
  wrap.append(head);

  const bar = make("div", "stack-bar");
  bar.setAttribute("role", "group");
  for (const state of SOURCE_STATE) {
    const count = stats[state.key];
    if (!count) continue;
    const seg = make("span");
    seg.style.flex = String(count);
    seg.style.background = state.color;
    attachTip(seg, {
      title: state.label,
      rows: [
        { label: "Dokumen", value: nf.format(count), color: state.color },
        { label: "Porsi", value: formatPercent((count / stats.total) * 100) },
      ],
    });
    bar.append(seg);
  }
  wrap.append(bar);

  const row = make("div", "source-row");
  for (const state of SOURCE_STATE) {
    const count = stats[state.key];
    const cell = make("div", "source-cell");
    cell.style.setProperty("--tone", state.color);
    const title = make("div", "source-cell-title");
    title.append(make("i"), state.label);
    const value = make("div", "source-cell-value");
    value.append(make("strong", "", String(count)), make("small", "", `(${stats.total ? formatPercent((count / stats.total) * 100) : "0,0%"})`));
    cell.append(title, value, make("p", "", state.note));
    row.append(cell);
  }
  wrap.append(row);
  return wrap;
}


const SIDE_INFO = {
  terjawab: { label: "Terjawab", note: "Dijawab dari dokumen resmi." },
  pengguna: { label: "Sisi pengguna", note: "Di luar dokumen yang tersedia, atau pertanyaannya kurang jelas." },
  ai_data: { label: "Sisi AI & data", note: "Bukti lemah di knowledge base, atau model dan sistem gagal." },
};

/** Pertanyaan yang paling sering diajukan, dengan dugaan sisi masalahnya (pengguna atau AI dan data). */
export function topQuestionsCard(data, { detail = true } = {}) {
  const wrap = make("section", "panel-card");
  const head = make("div", "panel-card-head");
  const text = make("div");
  text.append(
    make("h2", "", "Pertanyaan Teratas"),
    make("p", "", "Pertanyaan yang paling sering diajukan, untuk memeriksa apakah masalahnya ada di pengguna atau di AI dan data."),
  );
  head.append(text);
  wrap.append(head);

  if (!data) {
    wrap.append(make("p", "owner-note", "Data pertanyaan belum tersedia."));
    return wrap;
  }
  if (!data.recorded) {
    wrap.append(make("p", "owner-note", "Belum ada pertanyaan tercatat pada periode ini. Teks pertanyaan hanya dicatat bila pengguna mengaktifkan Improve SAPA UPI, tanpa identitas."));
    return wrap;
  }

  const split = make("div", "side-split");
  for (const key of ["terjawab", "pengguna", "ai_data"]) {
    const item = make("div", `side-card side-${key}`);
    item.append(
      make("strong", "", `${nf.format(data.sides[key])} (${formatPercent((data.sides[key] / data.recorded) * 100)})`),
      make("span", "", SIDE_INFO[key].label),
      make("small", "", SIDE_INFO[key].note),
    );
    split.append(item);
  }
  wrap.append(split);
  if (!detail) {
    wrap.append(make("p", "owner-note", `${nf.format(data.recorded)} interaksi dengan teks tercatat. Hanya angka agregat yang ditampilkan di sini; daftar pertanyaannya hanya untuk pengelola.`));
    return wrap;
  }

  const table = make("table", "owner-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const column of ["#", "Pertanyaan", "Jumlah", "Rincian Hasil", "Dugaan Sisi Masalah"]) headRow.append(make("th", "", column));
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  data.questions.forEach((item, index) => {
    const tr = document.createElement("tr");
    const breakdown = make("td", "breakdown-cell");
    const pills = make("div", "breakdown-list");
    for (const [outcome, count] of Object.entries(item.counts)) {
      if (count) pills.append(make("span", `outcome-pill outcome-${outcome}`, `${OUTCOME[outcome]?.label ?? outcome} ${count}`));
    }
    breakdown.append(pills);
    const side = make("td");
    side.append(make("span", `side-pill side-${item.side}`, SIDE_INFO[item.side].label));
    tr.append(make("td", "", String(index + 1)), make("td", "question-cell", item.question), make("td", "", nf.format(item.total)), breakdown, side);
    tbody.append(tr);
  });
  stackLabels(thead, tbody);
  table.append(thead, tbody);
  const scroll = make("div", "table-scroll");
  scroll.append(table);
  wrap.append(scroll);
  wrap.append(
    make(
      "p",
      "owner-note",
      `${nf.format(data.recorded)} interaksi dengan teks tercatat dari ${nf.format(data.unique)} pertanyaan berbeda. Hanya dari pengguna yang mengaktifkan Improve SAPA UPI; teks dipotong 200 karakter, tanpa identitas, email dan angka panjang disamarkan.`,
    ),
  );
  return wrap;
}

/* ------------------------------------------------------------ waktu */

/** Waktu WIB dari kolom `at` (UTC, 'YYYY-MM-DD HH:MM:SS'). */
export function wibParts(value) {
  const date = new Date(`${String(value).replace(" ", "T")}Z`);
  const zone = { timeZone: "Asia/Jakarta" };
  const day = (d) => d.toLocaleDateString("en-CA", zone);
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86_400_000);

  let label;
  if (day(date) === day(now)) label = "Hari ini";
  else if (day(date) === day(yesterday)) label = "Kemarin";
  else label = date.toLocaleDateString("id-ID", { ...zone, day: "numeric", month: "short" });

  const time = date.toLocaleTimeString("id-ID", { ...zone, hour: "2-digit", minute: "2-digit", hour12: false });
  return { time: `${time.replace(".", ":")} WIB`, label };
}

/* ------------------------------------------------------------ aktivitas interaksi */

export function activityCard(overview, interactions, state, onChange) {
  const wrap = make("section", "panel-card");
  const head = make("div", "panel-card-head");
  const text = make("div");
  text.append(make("h2", "", "Aktivitas Interaksi Terakhir"), make("p", "", "Log penanganan percakapan mahasiswa. Teks pertanyaan hanya tercatat bila pengguna mengaktifkan Improve SAPA UPI, tanpa identitas."));
  head.append(text);

  const chips = make("div", "chips");
  const totals = overview.totals;
  for (const [value, label, count] of [
    [null, "Semua", totals.all],
    ["berbasis_sumber", "Berbasis Sumber", totals.berbasis_sumber],
    ["klarifikasi", "Klarifikasi", totals.klarifikasi],
    ["bukti_terbatas", "Bukti Terbatas", totals.bukti_terbatas],
    ["di_luar_cakupan", "Di Luar Cakupan", totals.di_luar_cakupan],
    ["gangguan_teknis", "Gangguan", totals.gangguan_teknis],
  ]) {
    const chip = make("button", `chip${state.outcome === value ? " is-active" : ""}`, `${label} (${nf.format(count)})`);
    chip.type = "button";
    chip.addEventListener("click", () => {
      onChange({ outcome: value, page: 1 });
    });
    chips.append(chip);
  }
  head.append(chips);

  // Filter "Kategori Pertanyaan": topik yang tercatat pada periode ini.
  const topics = overview.summary.topics ?? [];
  if (topics.length || state.category) {
    const category = make("select", "select");
    category.setAttribute("aria-label", "Filter kategori pertanyaan");
    const names = [...new Set([...topics.map((t) => t.category), ...(state.category ? [state.category] : [])])];
    for (const [value, label] of [["", "Semua Kategori"], ...names.map((n) => [n, n])]) {
      const option = make("option", "", label);
      option.value = value;
      option.selected = value === state.category;
      category.append(option);
    }
    category.addEventListener("change", () => {
      onChange({ category: category.value, page: 1 });
    });
    head.append(category);
  }
  wrap.append(head);

  if (!interactions.rows.length) {
    wrap.append(make("p", "owner-empty", totals.all ? "Tidak ada interaksi untuk filter ini." : "Belum ada interaksi tercatat. Angka akan muncul setelah mahasiswa mulai bertanya."));
    return wrap;
  }

  const table = make("table", "owner-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const column of ["ID Interaksi", "Waktu", "Kategori Pertanyaan", "Hasil Respons", "Ketersediaan Referensi", "Durasi", "Status"]) {
    headRow.append(make("th", "", column));
  }
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  for (const row of interactions.rows) {
    const tr = document.createElement("tr");
    const when = wibParts(row.at);
    const timeCell = make("td");
    timeCell.append(make("span", "", when.time), make("small", "", when.label));
    const outcomeCell = make("td");
    const pill = make("span", `outcome-pill outcome-${row.outcome}`, OUTCOME[row.outcome]?.label ?? row.outcome);
    outcomeCell.append(pill);

    const categoryCell = make("td");
    categoryCell.append(make("span", "", row.category ?? "—"));
    if (row.question) categoryCell.append(make("small", "row-question", row.question));

    const referenceCell = make("td", "reference-cell");
    referenceCell.textContent = row.documentId ? `${row.documentId.replaceAll("-", " ")}${row.page ? ` • hal. ${row.page}` : ""}` : "—";

    const statusCell = make("td");
    statusCell.append(make("span", `status-pill ${row.ok ? "ok" : "bad"}`, row.ok ? "Berhasil" : "Gagal RAG"));

    tr.append(
      make("td", "interaction-id", row.code),
      timeCell,
      categoryCell,
      outcomeCell,
      referenceCell,
      make("td", "", row.durationMs ? `${(row.durationMs / 1000).toFixed(1)}s` : "—"),
      statusCell,
    );
    tbody.append(tr);
  }
  stackLabels(thead, tbody);
  table.append(thead, tbody);
  const scroll = make("div", "table-scroll");
  scroll.append(table);
  wrap.append(scroll);

  const pages = Math.max(1, Math.ceil(interactions.total / interactions.size));
  const foot = make("div", "table-foot");
  foot.append(make("span", "", `Menampilkan ${interactions.rows.length} dari ${nf.format(interactions.total)} interaksi`));
  const pager = make("div", "pager");
  const go = (label, page, disabled, active) => {
    const button = make("button", active ? "is-active" : "", label);
    button.type = "button";
    button.disabled = disabled;
    button.addEventListener("click", () => {
      onChange({ page });
    });
    pager.append(button);
  };
  go("Sebelumnya", Math.max(1, interactions.page - 1), interactions.page <= 1);
  for (let p = Math.max(1, interactions.page - 1); p <= Math.min(pages, Math.max(3, interactions.page + 1)); p += 1) {
    go(String(p), p, false, p === interactions.page);
  }
  go("Selanjutnya", Math.min(pages, interactions.page + 1), interactions.page >= pages);
  foot.append(pager);
  wrap.append(foot);
  return wrap;
}

/* ------------------------------------------------------------ ekspor laporan */

const exportedAtLabel = () =>
  new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

const today = () => new Date().toISOString().slice(0, 10);

function exportCsv(overview, notify) {
  const csv = buildRecapCsv({
    summary: overview.summary,
    documents: overview.documents,
    outcomes: OUTCOME,
    exportedAt: exportedAtLabel(),
  });
  download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `rekapitulasi-sapa-upi-${today()}.csv`);
  notify("Rekapitulasi CSV diunduh.");
}

/** Ringkasan kinerja untuk dicetak atau disimpan sebagai PDF lewat dialog cetak. */
function exportPdf(overview, notify) {
  const win = window.open("", "_blank");
  if (!win) return notify("Browser memblokir jendela cetak. Izinkan pop-up untuk situs ini.");
  const s = overview.summary;
  const docs = overview.documents;
  const d = win.document;
  d.title = `Ringkasan Kinerja Layanan SAPA UPI - ${today()}`;

  const style = d.createElement("style");
  style.textContent = `
    body{font:12px/1.5 "Plus Jakarta Sans",system-ui,sans-serif;color:#111827;margin:28px}
    h1{font-size:20px;margin:0 0 4px} h2{font-size:13px;margin:22px 0 8px}
    .sub{color:#6b7280;margin:0 0 16px}
    table{width:100%;border-collapse:collapse} th,td{padding:6px 8px;border-bottom:1px solid #e5e7eb;text-align:left;vertical-align:top}
    th{background:#b91c2c;color:#fff;font-size:10px;letter-spacing:.04em}
    .bar{height:8px;border-radius:4px;display:inline-block;vertical-align:middle}
    .note{color:#6b7280;font-size:11px;margin-top:18px}
    @media print{@page{margin:14mm}}`;
  d.head.append(style);

  const el = (tag, text, className) => {
    const node = d.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const table = (head, rows) => {
    const t = d.createElement("table");
    const tr = d.createElement("tr");
    for (const h of head) tr.append(el("th", h));
    const thead = d.createElement("thead");
    thead.append(tr);
    const tbody = d.createElement("tbody");
    for (const cells of rows) {
      const row = d.createElement("tr");
      for (const cell of cells) {
        const td = d.createElement("td");
        if (cell instanceof win.Node) td.append(cell);
        else td.textContent = cell;
        row.append(td);
      }
      tbody.append(row);
    }
    t.append(thead, tbody);
    return t;
  };

  const seconds = (ms) => (ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(1).replace(".", ",")} detik`);
  d.body.append(
    el("h1", "Ringkasan Kinerja Layanan SAPA UPI"),
    el("p", `${s.label} • diekspor ${exportedAtLabel()} • Program Studi Bisnis Digital, UPI Kampus Tasikmalaya`, "sub"),
    el("h2", "Indikator utama"),
    table(
      ["INDIKATOR", "NILAI"],
      [
        ["Total interaksi", nf.format(s.total)],
        ["Proporsi jawaban berbasis sumber", formatPercent(s.percents.berbasis_sumber)],
        ["Tingkat keterbatasan bukti", formatPercent(s.percents.bukti_terbatas)],
        ["Tingkat klarifikasi", formatPercent(s.percents.klarifikasi)],
        ["Tingkat kegagalan teknis", formatPercent(s.percents.gangguan_teknis)],
        ["Rata-rata waktu penyelesaian", seconds(s.durationMs.average)],
        ["Tingkat kesiapan sumber", `${formatPercent(docs.readiness)} (${docs.ready} dari ${docs.total} dokumen)`],
      ],
    ),
    el("h2", "Distribusi hasil respons"),
    table(
      ["HASIL", "JUMLAH", "PROPORSI"],
      Object.keys(OUTCOME).map((key) => {
        const bar = el("span", "", "bar");
        bar.style.width = `${Math.max(2, s.percents[key])}px`;
        bar.style.background = OUTCOME[key].color;
        const cell = d.createElement("span");
        cell.append(bar, ` ${formatPercent(s.percents[key])}`);
        return [OUTCOME[key].label, nf.format(s.counts[key]), cell];
      }),
    ),
    el("h2", "Tren per periode"),
    table(["PERIODE", "INTERAKSI"], s.series.map((p) => [p.label, nf.format(p.total)])),
    el("h2", "Kondisi sumber informasi"),
    table(
      ["STATUS", "JUMLAH VERSI"],
      SOURCE_STATE.map((source) => [source.label, nf.format(docs[source.key] ?? 0)]),
    ),
    el(
      "p",
      "Laporan agregat ini tidak memuat identitas pengguna maupun isi pertanyaan. Kesesuaian jawaban dan ketepatan referensi belum dievaluasi dan tidak ditampilkan sebagai hasil.",
      "note",
    ),
  );
  win.focus();
  // Beri waktu font dan tata letak selesai sebelum dialog cetak muncul.
  setTimeout(() => win.print(), 300);
}

const EXPORT_PAGE = 50;
const EXPORT_MAX_PAGES = 20; // 1.000 interaksi terbaru sudah cukup untuk satu laporan

async function allInteractions(fetchInteractions) {
  const rows = [];
  for (let page = 1; page <= EXPORT_MAX_PAGES; page += 1) {
    const chunk = await fetchInteractions(page, EXPORT_PAGE);
    rows.push(...chunk.rows);
    if (rows.length >= chunk.total || !chunk.rows.length) break;
  }
  return rows;
}

async function exportReport(overview, fetchInteractions, notify) {
  notify("Menyiapkan laporan Excel...");
  let rows = [];
  try {
    rows = await allInteractions(fetchInteractions);
  } catch (error) {
    notify("Rincian aktivitas gagal diambil; laporan hanya memuat ringkasan.");
  }

  const bytes = buildDashboardWorkbook({
    summary: overview.summary,
    documents: overview.documents,
    interactions: rows,
    outcomes: OUTCOME,
    sources: SOURCE_STATE,
    exportedAt: new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }),
    wib: wibParts,
  });

  download(
    new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `laporan-sapa-upi-${today()}.xlsx`,
  );
  notify("Laporan Excel diunduh.");
}

/* ------------------------------------------------------------ halaman Dashboard */

/** Tombol "Export Laporan" beserta menu Excel, CSV, dan PDF. */
export function exportMenu({ overview, fetchInteractions, notify }) {
  const exportWrap = make("div", "menu-anchor export-anchor");
  const exportButton = make("button", "btn-primary");
  exportButton.type = "button";
  exportButton.setAttribute("aria-haspopup", "menu");
  exportButton.setAttribute("aria-expanded", "false");
  exportButton.append(icon("export"), "Export Laporan");
  const menu = make("div", "pop-menu export-menu");
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  for (const [label, hint, run] of [
    ["Excel (.xlsx)", "Dashboard, grafik, dan seluruh aktivitas", () => exportReport(overview, fetchInteractions, notify)],
    ["CSV", "Data rekapitulasi agregat per periode", () => exportCsv(overview, notify)],
    ["PDF", "Ringkasan kinerja layanan (dialog cetak)", () => exportPdf(overview, notify)],
  ]) {
    const item = make("button", "export-item");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.append(make("strong", "", label), make("small", "", hint));
    item.addEventListener("click", () => {
      menu.hidden = true;
      exportButton.setAttribute("aria-expanded", "false");
      run();
    });
    menu.append(item);
  }
  exportButton.addEventListener("click", (event) => {
    event.stopPropagation();
    menu.hidden = !menu.hidden;
    exportButton.setAttribute("aria-expanded", String(!menu.hidden));
  });
  document.addEventListener(
    "click",
    () => {
      menu.hidden = true;
      exportButton.setAttribute("aria-expanded", "false");
    },
    { once: true },
  );
  exportWrap.append(exportButton, menu);
  return exportWrap;
}

/** Baris kontrol di kanan judul: muat ulang, pilihan periode, dan ekspor. */
export function dashboardControls({ state, overview, onRange, onRefresh, fetchInteractions, notify }) {
  const controls = make("div", "owner-controls");

  const refresh = make("button", "icon-btn");
  refresh.type = "button";
  refresh.setAttribute("aria-label", "Muat ulang data");
  refresh.append(icon("refresh"));
  refresh.addEventListener("click", onRefresh);

  const segmented = make("div", "segmented");
  segmented.setAttribute("role", "group");
  segmented.setAttribute("aria-label", "Rentang waktu");
  for (const [id, label] of RANGES) {
    const button = make("button", id === state.range ? "is-active" : "", label);
    button.type = "button";
    button.addEventListener("click", () => onRange(id));
    segmented.append(button);
  }

  controls.append(refresh, segmented, exportMenu({ overview, fetchInteractions, notify }));
  return controls;
}

/**
 * Isi halaman di bawah judul, dari atas ke bawah: pemilih rentang, kartu angka, grafik, pertanyaan teratas,
 * kondisi sumber, dan aktivitas interaksi. Dipakai persis sama oleh akun pengelola dan dashboard publik.
 */
export function dashboardBody({ overview, interactions, topQuestions, state, onChange, onManage, notify }) {
  const s = overview.summary;
  const nodes = [];
  if (state.range === "rentang") {
    nodes.push(rangePick(state, (from, to) => onChange({ from, to }), notify));
  }
  if (s.truncated) {
    nodes.push(make("p", "owner-note", "Periode ini memuat lebih dari 20.000 interaksi; angka dihitung dari 20.000 interaksi paling awal. Persempit rentang waktu untuk hasil yang utuh."));
  }
  nodes.push(
    kpiGrid(s, overview.documents),
    chartRow(s),
    analyticsGrid(s, overview.feedback),
    topQuestionsCard(topQuestions),
    sourceCard(overview.documents, { onManage }),
    activityCard(overview, interactions, state, onChange),
  );
  return nodes;
}
