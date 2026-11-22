/**
 * Halaman pengelola: Dashboard, Metrics, dan Knowledge Base (termasuk unggah).
 *
 * Semua angka berasal dari Worker. Halaman ini tidak punya data contoh:
 * kalau belum ada interaksi, yang tampil adalah nol dan keadaan kosong,
 * bukan angka yang terlihat meyakinkan tetapi tidak nyata.
 */

import { evaluationCard, failureStageCard, feedbackCard, responseTimeCard, stackedOutcomeCard, topicsCard } from "./lib/charts.js";
import { buildDashboardWorkbook, buildRecapCsv } from "./lib/report.js";
import { matchesLoosely } from "./lib/search.js";
import { versionInfo, versionLabel } from "./lib/versions.js";
import { loadPdfJs } from "./viewer.js";

/* ============================================================
   PRIMITIF
============================================================ */

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const svgNs = "http://www.w3.org/2000/svg";

function svg(tag, attrs = {}) {
  const node = document.createElementNS(svgNs, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

const ICONS = {
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H8l-4 4Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',
  question: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 17h.01"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="M14 3.5V8h5M10 13h6M10 16.5h4"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19Z"/><path d="M12 10v4.5M12 17.5h.01"/></svg>',
  docCheck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="m9.5 14 2 2 3.5-4"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  export: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5-5 5 5M5 20h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M7 10l5-5 5 5M5 20h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  trend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 5-5 4 4 7-8M15 6h5v5"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1 0 8"/><path d="M12 12v8M9 14.5l3-3 3 3"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="M14 3.5V8h5"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7l-1 1M14.5 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 1 0 5.7 5.7l1-1"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

function icon(name) {
  const span = make("span", "icon");
  span.innerHTML = ICONS[name];
  return span;
}

const nf = new Intl.NumberFormat("id-ID");
const pf = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const formatPercent = (value) => `${pf.format(value)}%`;

/** Waktu WIB dari kolom `at` (UTC, 'YYYY-MM-DD HH:MM:SS'). */
function wibParts(value) {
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

const OUTCOME = {
  berbasis_sumber: { label: "Berbasis Sumber", color: "#b91c2c", chip: "Berbasis Sumber" },
  klarifikasi: { label: "Klarifikasi Info", color: "#1f2a44", chip: "Klarifikasi" },
  bukti_terbatas: { label: "Bukti Terbatas", color: "#6b7a99", chip: "Bukti Terbatas" },
  di_luar_cakupan: { label: "Di Luar Cakupan", color: "#e08a2c", chip: "Di Luar Cakupan" },
  gangguan_teknis: { label: "Gangguan Teknis", color: "#e8788a", chip: "Gangguan" },
};

const RANGE_WORD = { harian: "harian", mingguan: "mingguan", bulanan: "bulanan", rentang: "periode ini" };

const SOURCE_STATE = [
  { key: "ready", label: "Siap Digunakan", color: "#2e9e6b", note: "Tervalidasi dan aktif untuk RAG" },
  { key: "validating", label: "Menunggu Validasi", color: "#e8a33a", note: "Menunggu persetujuan pengelola" },
  { key: "parse_failed", label: "Gagal Parsing", color: "#d6455a", note: "Teks tidak terbaca, mis. hasil pindai" },
  { key: "inactive", label: "Nonaktif", color: "#6b7a99", note: "Disimpan, tetapi tidak dipakai menjawab" },
  { key: "expired", label: "Tidak Berlaku", color: "#1f2a44", note: "Pedoman yang sudah diganti" },
];

/**
 * Dropdown yang bisa diketik sambil mencari, pengganti <select> biasa untuk
 * daftar yang bisa panjang (dokumen, kategori). API-nya sengaja mirip elemen
 * form biasa — `.value` dan `addEventListener("input"/"change", ...)` — jadi
 * kode yang memakainya tidak perlu tahu ini bukan <select> asli. Pencarian
 * pilihannya memakai matchesLoosely yang sama dengan pencarian Knowledge Base,
 * jadi mengetik "sidang" tetap menemukan "Seminar Hasil" kalau relevan.
 */
function createCombobox({ placeholder = "Pilih...", emptyLabel = "Tidak ada pilihan yang cocok" } = {}) {
  const root = make("div", "combobox");
  const input = make("input", "combobox-input");
  input.type = "text";
  input.autocomplete = "off";
  input.placeholder = placeholder;
  const list = make("ul", "combobox-list");
  list.hidden = true;
  list.setAttribute("role", "listbox");
  root.append(input, list);

  let options = [];
  let selectedValue = "";
  let activeIndex = -1;

  const labelFor = (value) => options.find((o) => o.value === value)?.label ?? "";
  const fire = (type) => root.dispatchEvent(new Event(type));
  const visibleOptions = () => [...list.querySelectorAll('li[role="option"]:not(.is-disabled)')];

  function setActive(index) {
    const items = visibleOptions();
    activeIndex = Math.max(0, Math.min(items.length - 1, index));
    items.forEach((el, i) => el.classList.toggle("is-active", i === activeIndex));
    items[activeIndex]?.scrollIntoView({ block: "nearest" });
  }

  function choose(option) {
    selectedValue = option.value;
    input.value = option.label;
    list.hidden = true;
    fire("input");
    fire("change");
  }

  function renderList(filterText) {
    const matches = !filterText ? options : options.filter((o) => matchesLoosely(o.label, filterText));
    list.replaceChildren();
    if (!matches.length) {
      list.append(make("li", "combobox-empty", emptyLabel));
    } else {
      for (const option of matches) {
        const li = make("li", `combobox-option${option.disabled ? " is-disabled" : ""}`, option.label);
        li.setAttribute("role", "option");
        li.dataset.value = option.value;
        if (!option.disabled) {
          // mousedown (bukan click) supaya terjadi sebelum blur menutup daftarnya.
          li.addEventListener("mousedown", (event) => {
            event.preventDefault();
            choose(option);
          });
        }
        list.append(li);
      }
    }
    activeIndex = -1;
  }

  function open() {
    renderList(input.value === labelFor(selectedValue) ? "" : input.value);
    list.hidden = false;
  }

  input.addEventListener("focus", open);
  input.addEventListener("click", open);
  input.addEventListener("input", () => {
    // Mengetik membatalkan pilihan sampai salah satu opsi dipilih lagi secara eksplisit.
    if (input.value !== labelFor(selectedValue)) selectedValue = "";
    renderList(input.value);
    list.hidden = false;
    fire("input");
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (list.hidden) return open();
      setActive(activeIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (event.key === "Enter") {
      const items = visibleOptions();
      if (!list.hidden && activeIndex >= 0 && items[activeIndex]) {
        event.preventDefault();
        choose(options.find((o) => o.value === items[activeIndex].dataset.value));
      }
    } else if (event.key === "Escape") {
      list.hidden = true;
    }
  });
  input.addEventListener("blur", () => {
    // Beri waktu event mousedown pada opsi selesai lebih dulu daripada blur menutup daftarnya.
    setTimeout(() => {
      list.hidden = true;
      // Ketikan bebas yang tidak berujung pada pilihan tidak boleh terlihat seperti sudah terpilih.
      input.value = labelFor(selectedValue);
    }, 150);
  });
  // Lepas listener dokumen ini lewat root.destroy() saat combobox dibuang —
  // kalau tidak, setiap combobox yang pernah dibuat (mis. tiap kali modal
  // upload dibuka) menumpuk selamanya di document, karena tidak ada <select>
  // asli yang otomatis berhenti mendengarkan saat elemennya dilepas dari DOM.
  const closeOnOutsideClick = new AbortController();
  document.addEventListener(
    "click",
    (event) => {
      if (!root.contains(event.target)) list.hidden = true;
    },
    { signal: closeOnOutsideClick.signal },
  );
  root.destroy = () => closeOnOutsideClick.abort();

  Object.defineProperty(root, "value", {
    get: () => selectedValue,
    set(value) {
      selectedValue = value ?? "";
      input.value = labelFor(selectedValue);
    },
  });

  root.setOptions = (nextOptions) => {
    options = nextOptions;
    if (selectedValue && !options.some((o) => o.value === selectedValue)) selectedValue = "";
    input.value = labelFor(selectedValue);
  };
  root.disable = (disabled) => {
    input.disabled = disabled;
  };

  return root;
}

/* ============================================================
   FABRIK
============================================================ */

/**
 * Tiap sel mendapat label kolomnya (data-label). Di layar sempit tabel berubah menjadi kartu bertumpuk
 * dan label itulah yang menjelaskan nilai di dalamnya; di layar lebar label tidak terlihat.
 * Sel nama (dokumen atau KPI) tidak diberi label: ia sudah menjadi judul kartunya.
 */
function stackLabels(thead, tbody) {
  const headers = [...thead.querySelectorAll("th")].map((th) => th.textContent.trim());
  for (const row of tbody.querySelectorAll("tr")) {
    [...row.children].forEach((cell, index) => {
      if (cell.classList.contains("doc-name") || cell.classList.contains("metric-name")) cell.dataset.label = "";
      else if (headers[index]) cell.dataset.label = headers[index];
    });
  }
}

export function createOwner({ api, getAccount, showToast, openViewer, authHeaders }) {
  const roleOf = () => getAccount()?.role ?? null;
  const canUpload = () => ["upload", "admin"].includes(roleOf());
  const canReview = () => ["review", "admin"].includes(roleOf());
  const isAdmin = () => roleOf() === "admin";

  function pageHeader(root, title, id) {
    const head = make("div", "owner-head");
    const heading = make("h1", "", title);
    heading.id = id;
    head.append(heading);
    root.append(head);
    return head;
  }

  function emptyState(message) {
    return make("p", "owner-empty", message);
  }

  async function guarded(root, task) {
    try {
      await task();
    } catch (error) {
      console.warn("Halaman pengelola gagal dimuat:", error);
      root.replaceChildren(
        emptyState(
          error.status === 403
            ? "Akun ini belum ditugaskan sebagai pengelola."
            : error.status === 401
              ? error.message || "Sesi berakhir. Masuk lagi untuk melanjutkan."
              : "Data belum bisa dimuat. Coba lagi sebentar lagi.",
        ),
      );
    }
  }

  /* ============================================================
     DASHBOARD
  ============================================================ */

  const dashboard = { range: "mingguan", from: "", to: "", outcome: null, category: "", page: 1, data: null };

  /** Elemen terdekat yang benar-benar menggulung halaman (bisa window, bisa panel utama). */
  function scroller(el) {
    for (let node = el?.parentElement; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
    }
    return document.scrollingElement;
  }

  /** Muat ulang dashboard tanpa melempar layar ke atas: dipakai filter dan halaman tabel. */
  async function refreshInPlace(root) {
    const box = scroller(root);
    const top = box?.scrollTop ?? 0;
    root.style.minHeight = `${root.offsetHeight}px`; // cegah halaman memendek sesaat dan memaksa gulungan naik
    await renderDashboard(root);
    root.style.minHeight = "";
    if (box) box.scrollTop = top;
  }

  async function renderDashboard(root) {
    root.replaceChildren();
    await guarded(root, async () => {
      const query = new URLSearchParams({ range: dashboard.range });
      if (dashboard.range === "rentang" && dashboard.from && dashboard.to) {
        query.set("from", dashboard.from);
        query.set("to", dashboard.to);
      }
      const [overview, interactions, questions] = await Promise.all([
        api(`/admin/overview?${query}`),
        api(`/admin/interactions?${new URLSearchParams({ page: dashboard.page, ...(dashboard.outcome ? { outcome: dashboard.outcome } : {}), ...(dashboard.category ? { category: dashboard.category } : {}) })}`),
        // Dashboard tetap tampil kalau daftar pertanyaan gagal dimuat (mis. migrasi belum dijalankan).
        api(`/admin/top-questions?${query}`).catch(() => null),
      ]);
      dashboard.data = overview;
      draw(root, overview, interactions, questions?.topQuestions ?? null);
    });
  }

  function draw(root, overview, interactions, topQuestions = null) {
    root.replaceChildren();
    const s = overview.summary;

    /* --- kepala + kontrol --- */
    const head = pageHeader(root, "Ringkasan Dashboard", "dashboard-title");
    const controls = make("div", "owner-controls");

    const refresh = make("button", "icon-btn");
    refresh.type = "button";
    refresh.setAttribute("aria-label", "Muat ulang data");
    refresh.append(icon("refresh"));
    refresh.addEventListener("click", () => renderDashboard(root));

    const segmented = make("div", "segmented");
    segmented.setAttribute("role", "group");
    segmented.setAttribute("aria-label", "Rentang waktu");
    for (const [id, label] of [["harian", "Harian"], ["mingguan", "Mingguan"], ["bulanan", "Bulanan"], ["rentang", "Rentang"]]) {
      const button = make("button", id === dashboard.range ? "is-active" : "", label);
      button.type = "button";
      button.addEventListener("click", () => {
        dashboard.range = id;
        dashboard.page = 1;
        renderDashboard(root);
      });
      segmented.append(button);
    }

    const exportWrap = make("div", "menu-anchor export-anchor");
    const exportButton = make("button", "btn-primary");
    exportButton.type = "button";
    exportButton.setAttribute("aria-haspopup", "menu");
    exportButton.setAttribute("aria-expanded", "false");
    exportButton.append(icon("export"), "Export Laporan");
    const exportMenu = make("div", "pop-menu export-menu");
    exportMenu.setAttribute("role", "menu");
    exportMenu.hidden = true;
    for (const [label, hint, run] of [
      ["Excel (.xlsx)", "Dashboard, grafik, dan seluruh aktivitas", () => exportReport(overview)],
      ["CSV", "Data rekapitulasi agregat per periode", () => exportCsv(overview)],
      ["PDF", "Ringkasan kinerja layanan (dialog cetak)", () => exportPdf(overview)],
    ]) {
      const item = make("button", "export-item");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.append(make("strong", "", label), make("small", "", hint));
      item.addEventListener("click", () => {
        exportMenu.hidden = true;
        exportButton.setAttribute("aria-expanded", "false");
        run();
      });
      exportMenu.append(item);
    }
    exportButton.addEventListener("click", (event) => {
      event.stopPropagation();
      exportMenu.hidden = !exportMenu.hidden;
      exportButton.setAttribute("aria-expanded", String(!exportMenu.hidden));
    });
    document.addEventListener(
      "click",
      () => {
        exportMenu.hidden = true;
        exportButton.setAttribute("aria-expanded", "false");
      },
      { once: true },
    );
    exportWrap.append(exportButton, exportMenu);

    controls.append(refresh, segmented, exportWrap);
    head.append(controls);

    if (dashboard.range === "rentang") {
      const pick = make("div", "range-pick");
      const from = make("input");
      from.type = "date";
      from.value = dashboard.from;
      from.setAttribute("aria-label", "Dari tanggal");
      const to = make("input");
      to.type = "date";
      to.value = dashboard.to;
      to.setAttribute("aria-label", "Sampai tanggal");
      const apply = make("button", "btn", "Terapkan");
      apply.type = "button";
      apply.addEventListener("click", () => {
        if (!from.value || !to.value) return showToast("Pilih tanggal awal dan akhir.");
        dashboard.from = from.value;
        dashboard.to = to.value;
        renderDashboard(root);
      });
      pick.append(make("span", "", "Dari"), from, make("span", "", "sampai"), to, apply);
      root.append(pick);
    }

    if (s.truncated) {
      root.append(make("p", "owner-note", "Periode ini memuat lebih dari 20.000 interaksi; angka dihitung dari 20.000 interaksi paling awal. Persempit rentang waktu untuk hasil yang utuh."));
    }

    /* --- kartu angka --- */
    const grid = make("div", "stat-grid");
    const card = (title, value, suffix, caption, iconName, tone, delta) => {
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
    };

    let delta = null;
    if (s.change !== null) {
      delta = make("span", `delta ${s.change >= 0 ? "up" : "down"}`);
      delta.innerHTML = ICONS.trend;
      delta.append(`${s.change >= 0 ? "+" : ""}${pf.format(s.change)}% ${s.range === "harian" ? "d/d" : s.range === "bulanan" ? "m/m" : "w/w"}`);
    }

    grid.append(
      card("Total Interaksi", nf.format(s.total), "", "Jumlah pertanyaan yang dikirim pengguna ke SAPA UPI.", "chat", "blue", delta),
      card("Jawaban Berbasis Sumber", nf.format(s.counts.berbasis_sumber), `(${formatPercent(s.percents.berbasis_sumber)})`, "Jawaban yang didukung oleh dokumen resmi akademik UPI.", "check", "red"),
      card("Tingkat Klarifikasi", formatPercent(s.percents.klarifikasi), `(${nf.format(s.counts.klarifikasi)} interaksi)`, "Pertanyaan yang membutuhkan penjelasan tambahan dari pengguna.", "question", "blue"),
      card("Keterbatasan Bukti", formatPercent(s.percents.bukti_terbatas), `(${nf.format(s.counts.bukti_terbatas)} interaksi)`, "Jawaban dengan sumber rujukan yang belum cukup lengkap.", "doc", "violet"),
      card("Kegagalan Teknis", formatPercent(s.percents.gangguan_teknis), `(${nf.format(s.counts.gangguan_teknis)} interaksi)`, "Pertanyaan yang gagal diproses karena kendala teknis sistem.", "warn", "red"),
      card("Kesiapan Sumber", formatPercent(overview.documents.readiness), `(${overview.documents.ready} dari ${overview.documents.total} dokumen)`, "Dokumen yang siap digunakan sebagai sumber jawaban chatbot.", "docCheck", "violet"),
    );
    root.append(grid);

    /* --- grafik --- */
    const charts = make("div", "chart-row");
    charts.append(trendCard(s), donutCard(s));
    root.append(charts);

    /* --- analitik tambahan (Lampiran A, Tabel A.7) --- */
    // Grafik 5 ("Status Dokumen") sengaja tidak dipakai di sini: datanya
    // sama persis dengan bagian "Kondisi Sumber Informasi Akademik" di
    // bawah (sourceCard), yang lebih lengkap (ada catatan per status dan
    // tautan Kelola Knowledge Base) — menampilkan dua-duanya cuma mengulang
    // angka yang sama dua kali di satu halaman.
    const more = make("div", "chart-grid");
    more.append(
      stackedOutcomeCard(s, OUTCOME),
      responseTimeCard(s),
      topicsCard(s),
      failureStageCard(s),
      feedbackCard(overview.feedback),
      evaluationCard(),
    );
    root.append(more);

    /* --- pertanyaan teratas --- */
    root.append(topQuestionsCard(topQuestions));

    /* --- kondisi sumber --- */
    root.append(sourceCard(overview.documents));

    /* --- aktivitas --- */
    root.append(activityCard(root, overview, interactions));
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
    wrap.append(chart);

    const foot = make("div", "chart-foot");
    foot.append(
      make("span", "", s.total ? `Puncak: ${s.peak.label} (${nf.format(s.peak.total)} interaksi)` : "Belum ada interaksi pada periode ini."),
      make("span", "", `Rata-rata: ${pf.format(s.averagePerBucket)} interaksi/${s.range === "harian" || s.range === "rentang" ? "hari" : s.range === "bulanan" ? "bulan" : "minggu"}`),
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
    const link = make("button", "link-arrow");
    link.type = "button";
    link.append("Kelola Basis Pengetahuan", icon("arrow"));
    link.addEventListener("click", () => document.getElementById("nav-kb").click());
    head.append(text, link);
    wrap.append(head);

    const bar = make("div", "stack-bar");
    bar.setAttribute("role", "img");
    for (const state of SOURCE_STATE) {
      const count = stats[state.key];
      if (!count) continue;
      const seg = make("span");
      seg.style.flex = String(count);
      seg.style.background = state.color;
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
  function topQuestionsCard(data) {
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

    const table = make("table", "owner-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const column of ["#", "Pertanyaan", "Jumlah", "Rincian Hasil", "Dugaan Sisi Masalah"]) headRow.append(make("th", "", column));
    thead.append(headRow);

    const tbody = document.createElement("tbody");
    data.questions.forEach((item, index) => {
      const tr = document.createElement("tr");
      const breakdown = make("td", "breakdown-cell");
      for (const [outcome, count] of Object.entries(item.counts)) {
        if (count) breakdown.append(make("span", `outcome-pill outcome-${outcome}`, `${OUTCOME[outcome]?.label ?? outcome} ${count}`));
      }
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

  function activityCard(root, overview, interactions) {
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
      const chip = make("button", `chip${dashboard.outcome === value ? " is-active" : ""}`, `${label} (${nf.format(count)})`);
      chip.type = "button";
      chip.addEventListener("click", () => {
        dashboard.outcome = value;
        dashboard.page = 1;
        refreshInPlace(root);
      });
      chips.append(chip);
    }
    head.append(chips);

    // Filter "Kategori Pertanyaan": topik yang tercatat pada periode ini.
    const topics = overview.summary.topics ?? [];
    if (topics.length || dashboard.category) {
      const category = make("select", "select");
      category.setAttribute("aria-label", "Filter kategori pertanyaan");
      const names = [...new Set([...topics.map((t) => t.category), ...(dashboard.category ? [dashboard.category] : [])])];
      for (const [value, label] of [["", "Semua Kategori"], ...names.map((n) => [n, n])]) {
        const option = make("option", "", label);
        option.value = value;
        option.selected = value === dashboard.category;
        category.append(option);
      }
      category.addEventListener("change", () => {
        dashboard.category = category.value;
        dashboard.page = 1;
        refreshInPlace(root);
      });
      head.append(category);
    }
    wrap.append(head);

    if (!interactions.rows.length) {
      wrap.append(emptyState(totals.all ? "Tidak ada interaksi untuk filter ini." : "Belum ada interaksi tercatat. Angka akan muncul setelah mahasiswa mulai bertanya."));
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
        dashboard.page = page;
        refreshInPlace(root);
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

  function exportCsv(overview) {
    const csv = buildRecapCsv({
      summary: overview.summary,
      documents: overview.documents,
      outcomes: OUTCOME,
      exportedAt: exportedAtLabel(),
    });
    download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `rekapitulasi-sapa-upi-${today()}.csv`);
    showToast("Rekapitulasi CSV diunduh.");
  }

  /** Ringkasan kinerja untuk dicetak atau disimpan sebagai PDF lewat dialog cetak. */
  function exportPdf(overview) {
    const win = window.open("", "_blank");
    if (!win) return showToast("Browser memblokir jendela cetak. Izinkan pop-up untuk situs ini.");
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

  async function allInteractions() {
    const rows = [];
    for (let page = 1; page <= EXPORT_MAX_PAGES; page += 1) {
      const chunk = await api(`/admin/interactions?page=${page}&size=${EXPORT_PAGE}`);
      rows.push(...chunk.rows);
      if (rows.length >= chunk.total || !chunk.rows.length) break;
    }
    return rows;
  }

  async function exportReport(overview) {
    showToast("Menyiapkan laporan Excel...");
    let rows = [];
    try {
      rows = await allInteractions();
    } catch (error) {
      showToast("Rincian aktivitas gagal diambil; laporan hanya memuat ringkasan.");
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
    showToast("Laporan Excel diunduh.");
  }

  /* ============================================================
     METRICS
  ============================================================ */

  async function renderMetrics(root) {
    root.replaceChildren();
    await guarded(root, async () => {
      const overview = await api("/admin/overview?range=bulanan");
      const s = overview.summary;
      pageHeader(root, "Metrik", "metrics-title");
      root.append(
        make(
          "p",
          "owner-lede",
          `Rancangan KPI Dashboard Admin beserta definisi dan rumusnya (Lampiran A, Tabel A.6). Nilai dihitung dari ${nf.format(s.total)} interaksi pada ${s.label.toLowerCase()}.`,
        ),
      );

      const seconds = (ms) => (ms === null || ms === undefined ? null : (ms / 1000).toFixed(1).replace(".", ","));
      const average = seconds(s.durationMs.average);
      const NOT_EVALUATED = "Belum dievaluasi";

      // [KPI, definisi operasional, rumus, satuan, nilai, catatan]
      const kpis = [
        ["Total Interaksi", "Jumlah permintaan yang diterima dalam periode tertentu", "Jumlah ID interaksi unik", "Interaksi", nf.format(s.total)],
        [
          "Proporsi Jawaban Berbasis Sumber",
          "Persentase interaksi dengan jawaban substantif dan referensi tercatat",
          "(Jawaban berbasis sumber ÷ Total interaksi) × 100%",
          "%",
          formatPercent(s.percents.berbasis_sumber),
        ],
        [
          "Tingkat Keterbatasan Bukti",
          "Persentase interaksi tanpa bukti memadai",
          "(Interaksi tanpa bukti memadai ÷ Total interaksi) × 100%",
          "%",
          formatPercent(s.percents.bukti_terbatas),
        ],
        [
          "Tingkat Klarifikasi",
          "Persentase interaksi yang memerlukan klarifikasi",
          "(Interaksi klarifikasi ÷ Total interaksi) × 100%",
          "%",
          formatPercent(s.percents.klarifikasi),
        ],
        [
          "Rata-Rata Waktu Respons Pertama",
          "Rata-rata waktu sejak permintaan hingga respons pertama",
          "Total durasi respons pertama ÷ Interaksi dengan data waktu valid",
          "Detik",
          null,
          "Jawaban dikirim utuh, bukan bertahap, jadi respons pertama sama dengan penyelesaian.",
          "Belum diukur",
        ],
        [
          "Rata-Rata Waktu Penyelesaian",
          "Rata-rata waktu sejak permintaan hingga respons selesai",
          "Total durasi penyelesaian ÷ Interaksi selesai dengan data waktu valid",
          "Detik",
          average,
          average ? `Median ${seconds(s.durationMs.median)} detik; persentil ke-95 ${seconds(s.durationMs.p95)} detik.` : "Belum ada interaksi dengan data waktu.",
        ],
        [
          "Tingkat Kegagalan Teknis",
          "Persentase interaksi yang mengalami gangguan teknis",
          "(Interaksi gagal teknis ÷ Total interaksi) × 100%",
          "%",
          formatPercent(s.percents.gangguan_teknis),
        ],
        [
          "Tingkat Kesiapan Sumber",
          "Persentase versi dokumen yang memenuhi kriteria penggunaan",
          "(Versi siap digunakan ÷ Total versi dalam cakupan) × 100%",
          "%",
          formatPercent(overview.documents.readiness),
          `${overview.documents.ready} dari ${overview.documents.total} versi dokumen siap dipakai menjawab.`,
        ],
        [
          "Kesesuaian Jawaban dengan Sumber",
          "Persentase jawaban yang dinilai sesuai dengan sumber",
          "(Jawaban sesuai ÷ Jawaban yang dievaluasi) × 100%",
          "%",
          null,
          "Butuh penilaian manusia atas sampel pengujian; belum ditampilkan sebagai hasil aktual.",
        ],
        [
          "Ketepatan Referensi",
          "Persentase referensi yang mendukung klaim jawaban",
          "(Referensi tepat ÷ Referensi yang dievaluasi) × 100%",
          "%",
          null,
          "Butuh penilaian manusia atas sampel pengujian; belum ditampilkan sebagai hasil aktual.",
        ],
      ];

      const table = make("table", "owner-table metric-table");
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      for (const column of ["NO", "KPI", "DEFINISI OPERASIONAL", "RUMUS", "SATUAN", "NILAI SAAT INI"]) headRow.append(make("th", "", column));
      thead.append(headRow);

      const tbody = document.createElement("tbody");
      kpis.forEach(([name, definition, formula, unit, value, note, pendingLabel], index) => {
        const tr = document.createElement("tr");
        const valueCell = make("td", "metric-value");
        if (value === null || value === undefined) {
          valueCell.append(make("span", "metric-pending", pendingLabel ?? NOT_EVALUATED));
        } else {
          valueCell.append(make("strong", "", value));
        }
        if (note) valueCell.append(make("small", "", note));
        tr.append(
          make("td", "metric-no", String(index + 1)),
          make("td", "metric-name", name),
          make("td", "", definition),
          make("td", "metric-formula", formula),
          make("td", "", unit),
          valueCell,
        );
        tbody.append(tr);
      });
      stackLabels(thead, tbody);
    table.append(thead, tbody);

      const card = make("section", "panel-card table-card");
      const scroll = make("div", "table-scroll");
      scroll.append(table);
      card.append(scroll);
      root.append(card);

      root.append(
        make(
          "p",
          "owner-note",
          "Setiap interaksi dihitung pada satu jenis hasil akhir, sehingga jumlah kategori sama dengan total interaksi. Indikator kualitas (kesesuaian jawaban dan ketepatan referensi) baru tampil sebagai angka setelah pengujian dilaksanakan.",
        ),
      );
    });
  }

  /* ============================================================
     KNOWLEDGE BASE
  ============================================================ */

  const kb = { search: "", status: "all", category: "all", page: 1 };
  const KB_PAGE_SIZE = 8;

  const STATUS_META = {
    ready: { label: "Tervalidasi", tone: "ok" },
    validating: { label: "Menunggu Validasi", tone: "wait" },
    parse_failed: { label: "Perlu Penanganan", tone: "bad" },
    inactive: { label: "Nonaktif", tone: "muted" },
    expired: { label: "Tidak Berlaku", tone: "muted" },
  };

  const sizeLabel = (bytes) => (bytes >= 1048576 ? `${pf.format(bytes / 1048576)} MB` : `${nf.format(Math.max(1, Math.round(bytes / 1024)))} KB`);

  async function renderKnowledgeBase(root) {
    root.replaceChildren();
    await guarded(root, async () => {
      const [data, audit] = await Promise.all([api("/admin/documents"), api("/admin/audit")]);
      drawKnowledgeBase(root, data, audit.entries);
    });
  }

  function drawKnowledgeBase(root, data, auditEntries) {
    root.replaceChildren();
    pageHeader(root, "Basis Pengetahuan", "kb-title");

    /* --- kartu repositori --- */
    const repo = make("section", "panel-card repo-card");
    const text = make("div");
    text.append(
      make("h2", "", "Dokumen Repositori AI & RAG"),
      make("p", "", "Penyimpanan terpusat berkas resmi: pedoman akademik, surat keputusan, dan pengumuman program studi yang dipakai chatbot SAPA UPI sebagai rujukan utama."),
    );
    repo.append(text);
    if (canUpload()) {
      const upload = make("button", "btn-primary");
      upload.type = "button";
      upload.append(icon("upload"), "Upload File");
      upload.addEventListener("click", () => openUpload(() => renderKnowledgeBase(root)));
      repo.append(upload);
    }
    root.append(repo);

    /* --- statistik --- */
    const stats = data.stats;
    const needs = stats.parse_failed + stats.expired + stats.inactive;
    const statRow = make("div", "kb-stats");
    for (const [label, value] of [
      ["TOTAL DOKUMEN RAG", stats.total],
      ["TERVALIDASI & AKTIF", stats.ready],
      ["REVIEW / MENUNGGU", stats.validating],
      ["PERLU PENANGANAN", needs],
    ]) {
      const cell = make("div", "kb-stat");
      cell.append(make("span", "", label), make("strong", "", `${nf.format(value)} Dokumen`));
      statRow.append(cell);
    }
    root.append(statRow);

    /* --- tabel --- */
    const panel = make("section", "panel-card table-card");
    const tools = make("div", "table-tools");
    const search = make("label", "field field-search");
    search.append(icon("search"));
    const input = make("input");
    input.type = "search";
    input.placeholder = "Cari dokumen repositori...";
    input.value = kb.search;
    input.autocomplete = "off";
    search.append(input);

    const select = make("select", "select");
    select.setAttribute("aria-label", "Filter status");
    for (const [value, label] of [["all", "Semua Status"], ...Object.entries(STATUS_META).map(([k, v]) => [k, v.label])]) {
      const option = make("option", "", label);
      option.value = value;
      option.selected = value === kb.status;
      select.append(option);
    }
    const categorySelect = make("select", "select");
    categorySelect.setAttribute("aria-label", "Filter kategori");
    const knownCategories = [...new Set(data.documents.map((doc) => doc.category).filter(Boolean))];
    for (const [value, label] of [["all", "Semua Kategori"], ...knownCategories.map((c) => [c, c])]) {
      const option = make("option", "", label);
      option.value = value;
      option.selected = value === kb.category;
      categorySelect.append(option);
    }
    tools.append(search, select, categorySelect);
    panel.append(tools);

    const body = make("div");
    panel.append(body);
    root.append(panel);

    const redraw = () => {
      const term = kb.search.trim();
      const list = data.documents.filter(
        (doc) =>
          (kb.status === "all" || doc.status === kb.status) &&
          (kb.category === "all" || doc.category === kb.category) &&
          matchesLoosely(`${doc.title} ${doc.reference} ${doc.owner} ${doc.category ?? ""}`, term),
      );
      drawDocumentTable(body, root, data, list);
    };
    input.addEventListener("input", () => {
      kb.search = input.value;
      kb.page = 1;
      redraw();
    });
    select.addEventListener("change", () => {
      kb.status = select.value;
      kb.page = 1;
      redraw();
    });
    categorySelect.addEventListener("change", () => {
      kb.category = categorySelect.value;
      kb.page = 1;
      redraw();
    });
    redraw();

    /* --- log audit --- */
    root.append(auditCard(auditEntries));
  }

  /**
   * Keterangan versi di bawah judul dokumen: "Versi 2 dari 3", dokumen yang diperbarui,
   * yang menggantikannya, dan dokumen terkait. Tidak ada apa-apa untuk dokumen yang berdiri
   * sendiri. Semua nama dipasang lewat textContent.
   */
  function lineageBlock(doc, allDocs) {
    const info = versionInfo(doc, allDocs);
    if (!info.inChain && !info.related.length) return null;
    // `inChain` saja sudah cukup untuk menampilkan baris "Memperbarui: …" walau leluhurnya sudah dihapus.

    const block = make("div", "doc-lineage");
    // Lencana hanya kalau memang ada lebih dari satu versi yang masih ada; "Versi 1 dari 1"
    // untuk dokumen yang memperbarui sesuatu yang sudah dihapus tidak berarti apa-apa.
    if (info.total > 1) {
      const head = make("span", "version-tag", `Versi ${info.number} dari ${info.total}`);
      head.title = "Urutan dokumen ini dalam rantai pembaruan (Perbarui Versi).";
      block.append(head);
    }
    const line = (label, docs) => {
      const row = make("div", "doc-lineage-row");
      row.append(make("span", "doc-lineage-label", `${label} `), docs.map(versionLabel).join(", "));
      block.append(row);
    };
    if (info.replaces) line("Memperbarui:", [info.replaces]);
    if (info.replacedBy.length) line("Digantikan oleh:", info.replacedBy);
    if (info.related.length) line("Terkait:", info.related);
    return block;
  }

  function drawDocumentTable(body, root, data, list) {
    body.replaceChildren();
    if (!list.length) {
      body.append(emptyState("Tidak ada dokumen yang cocok."));
      return;
    }

    const pages = Math.max(1, Math.ceil(list.length / KB_PAGE_SIZE));
    kb.page = Math.min(kb.page, pages);
    const visible = list.slice((kb.page - 1) * KB_PAGE_SIZE, kb.page * KB_PAGE_SIZE);

    const table = make("table", "owner-table kb-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const column of ["NAMA DOKUMEN & ID VERSI", "TIPE FILE", "STATUS VALIDASI", "TANGGAL BERLAKU", "STATUS RAG", "AKSI"]) headRow.append(make("th", "", column));
    thead.append(headRow);

    const tbody = document.createElement("tbody");
    for (const doc of visible) {
      const tr = document.createElement("tr");

      const name = make("td", "doc-name");
      const icon = make("span", "doc-kind", doc.kind);
      icon.dataset.kind = doc.kind;
      const label = make("div");
      label.append(make("strong", "", doc.title), make("small", "", `${doc.reference} • ${sizeLabel(doc.sizeBytes)} • ${doc.pages} hlm`));
      const lineage = lineageBlock(doc, data.documents);
      if (lineage) label.append(lineage);
      name.append(icon, label);

      const meta = STATUS_META[doc.status] ?? { label: doc.status, tone: "muted" };
      const status = make("td");
      status.append(make("span", `status-tag tone-${meta.tone}`, meta.label));

      const rag = make("td");
      const toggle = make("button", `switch${doc.usable ? " is-on" : ""}`);
      toggle.type = "button";
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(doc.usable));
      toggle.setAttribute("aria-label", `RAG untuk ${doc.title}`);
      toggle.disabled = !canReview() || (doc.status !== "ready");
      toggle.title = doc.status !== "ready" ? "Hanya dokumen tervalidasi yang bisa dinyalakan" : "";
      toggle.append(make("i"));
      toggle.addEventListener("click", () => act(root, `/admin/documents/${doc.id}/rag`, { active: !doc.ragActive }, doc.ragActive ? "RAG dimatikan." : "RAG dinyalakan."));
      rag.append(toggle);

      const actions = make("td", "doc-actions");
      const view = make("button", "link", "Detail");
      view.type = "button";
      view.addEventListener("click", () => {
        const absolute = doc.file?.startsWith("/") ? `${apiOrigin()}${doc.file}` : doc.file;
        if (!absolute) return showToast("Berkas belum diunggah.");
        const file = doc.bundled ? new URL(absolute, window.location.href).href : absolute;
        openViewer(
          { file, title: doc.title, owner: doc.owner, reference: doc.reference, period: doc.period, pages: doc.pages },
          { page: 1, headers: doc.status === "ready" || doc.bundled ? null : authHeaders() },
        );
      });
      actions.append(view);

      if (doc.status === "parse_failed" && canUpload() && !doc.bundled) {
        const again = make("button", "link strong", "Proses Ulang");
        again.type = "button";
        again.addEventListener("click", () => reprocess(root, doc, again));
        actions.append(again);
      }

      if (doc.status === "validating" && canReview()) {
        const validate = make("button", "link strong", "Validasi");
        validate.type = "button";
        validate.addEventListener("click", () => act(root, `/admin/documents/${doc.id}/validate`, {}, "Dokumen divalidasi dan aktif."));
        actions.append(validate);
      }
      if (!doc.bundled && (isAdmin() || (canUpload() && doc.uploadedBy === getAccount()?.email))) {
        const edit = make("button", "link", "Ubah");
        edit.type = "button";
        edit.title = "Ubah nomor, masa berlaku, tanggal berlaku, dan deskripsi dokumen.";
        edit.addEventListener("click", () => openDetails(root, doc));
        actions.append(edit);

        const remove = make("button", "link danger", "Hapus");
        remove.type = "button";
        remove.addEventListener("click", () => {
          if (window.confirm(`Hapus "${doc.title}"? Teks dan berkasnya ikut terhapus.`)) act(root, `/admin/documents/${doc.id}`, null, "Dokumen dihapus.", "DELETE");
        });
        actions.append(remove);
      }
      if (isAdmin() && doc.status === "ready") {
        // Label tombol sengaja berupa kata kerja ("Nonaktifkan"), beda dari label
        // status hasilnya ("Tidak Berlaku") yang berupa kata sifat/keadaan — supaya
        // jelas ini aksi yang bisa diklik, bukan sekadar menyebut status.
        const expire = make("button", "link", "Nonaktifkan");
        expire.type = "button";
        expire.title = "Menandai dokumen tidak berlaku. Berkasnya tetap tersimpan untuk arsip pengelola dan tidak bisa dibuka publik. Untuk menghapusnya permanen, gunakan Hapus.";
        expire.addEventListener("click", () => {
          if (window.confirm(`Nonaktifkan "${doc.title}"? Dokumen akan berstatus Tidak Berlaku dan berhenti dipakai menjawab. Berkasnya tetap tersimpan untuk arsip pengelola dan tidak bisa dibuka publik.${doc.bundled ? " Catatan: ini dokumen bawaan, salinan PDF-nya tetap ada di folder dokumen/ pada repositori situs." : ""}`)) {
            act(root, `/admin/documents/${doc.id}/expire`, {}, "Dokumen dinonaktifkan (Tidak Berlaku).");
          }
        });
        actions.append(expire);
      }

      tr.append(name, make("td", "", doc.type ?? doc.kind), status, make("td", "", doc.period), rag, actions);
      tbody.append(tr);
    }
    stackLabels(thead, tbody);
    table.append(thead, tbody);
    const scroll = make("div", "table-scroll");
    scroll.append(table);
    body.append(scroll);

    const foot = make("div", "table-foot");
    foot.append(make("span", "", `Menampilkan ${visible.length} dari ${list.length} dokumen repositori`));
    const pager = make("div", "pager");
    const goTo = (label, p, disabled, active) => {
      const button = make("button", active ? "is-active" : "", label);
      button.type = "button";
      button.disabled = disabled;
      button.addEventListener("click", () => {
        kb.page = p;
        drawDocumentTable(body, root, data, list);
      });
      pager.append(button);
    };
    goTo("Sebelumnya", kb.page - 1, kb.page <= 1);
    for (let p = 1; p <= pages; p += 1) goTo(String(p), p, false, p === kb.page);
    goTo("Selanjutnya", kb.page + 1, kb.page >= pages);
    if (pages > 1) foot.append(pager);
    body.append(foot);
  }

  /** Baca ulang teks dari berkas yang sudah tersimpan, lalu kirim ke Worker. */
  async function reprocess(root, doc, button) {
    if (!doc.file) return showToast("Berkas belum diunggah.");
    button.disabled = true;
    button.textContent = "Memproses...";
    try {
      const url = doc.file.startsWith("/") ? `${apiOrigin()}${doc.file}` : doc.file;
      const response = await fetch(url, { headers: authHeaders() });
      if (!response.ok) throw new Error(`berkas ${response.status}`);
      const passages = await extractPassages(await response.arrayBuffer());
      const result = await api(`/admin/documents/${doc.id}/reprocess`, { method: "POST", body: JSON.stringify({ passages }) });
      showToast(result.status === "validating" ? "Teks terbaca. Dokumen menunggu validasi." : "Teks masih tidak terbaca; kemungkinan dokumen hasil pindai.");
      renderKnowledgeBase(root);
    } catch (error) {
      console.warn("Proses ulang gagal:", error);
      showToast(error.status === 403 ? "Peranmu tidak berwenang memproses ulang." : "Proses ulang gagal. Coba lagi.");
      button.disabled = false;
      button.textContent = "Proses Ulang";
    }
  }

  let apiBase = "";
  const apiOrigin = () => apiBase;

  async function act(root, path, payload, success, method = "POST") {
    try {
      await api(path, { method, body: payload === null ? undefined : JSON.stringify(payload) });
      showToast(success);
      renderKnowledgeBase(root);
    } catch (error) {
      console.warn("Aksi dokumen gagal:", error);
      showToast(error.status === 403 ? "Peranmu tidak berwenang melakukan ini." : error.status === 409 ? "Status dokumen sudah berubah. Muat ulang." : "Aksi gagal. Coba lagi.");
    }
  }

  /** Ubah nomor, masa berlaku, tanggal berlaku, dan deskripsi dokumen yang sudah ada (bukan dokumen bawaan). */
  function openDetails(root, doc) {
    const dialog = make("div", "modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "details-title");
    const scrim = make("div", "modal-scrim");
    const box = make("form", "modal-box upload-box details-box");
    box.noValidate = true;
    dialog.append(scrim, box);

    const close = () => {
      dialog.remove();
      document.removeEventListener("keydown", onKey);
    };
    function onKey(event) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    scrim.addEventListener("click", close);

    const head = make("div", "upload-head");
    const titles = make("div", "upload-titles");
    const title = make("h2", "", "Ubah Detail Dokumen");
    title.id = "details-title";
    titles.append(title, make("p", "", doc.title));
    const closeButton = make("button", "icon-btn");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Tutup");
    closeButton.append(icon("close"));
    closeButton.addEventListener("click", close);
    head.append(titles, closeButton);

    const grid = make("div", "upload-grid details-grid");
    const field = (label, { tag = "input", type = "text", value = "", required = false, span = 2, max = 160 } = {}) => {
      const wrap = make("label", `upload-field span-${span}`);
      const text = make("span", "upload-label", label);
      if (required) text.append(make("b", "", " *"));
      const input = tag === "textarea" ? make("textarea") : make("input");
      if (tag === "input") input.type = type;
      if (tag === "textarea") input.rows = 3;
      input.maxLength = max;
      input.value = value;
      wrap.append(text, input);
      grid.append(wrap);
      return input;
    };
    const referenceInput = field("Nomor Surat / SK Resmi", { value: doc.reference ?? "", span: 1 });
    const periodInput = field("Masa Berlaku", { value: doc.period ?? "", required: true, span: 1, max: 120 });
    const dateInput = field("Tanggal Berlaku", { type: "date", value: doc.effectiveDate ?? "", span: 1 });
    const descInput = field("Deskripsi / Singkat Dokumen", { tag: "textarea", value: doc.description ?? "", max: 500 });

    const message = make("p", "modal-message");
    message.setAttribute("role", "status");
    message.hidden = true;
    const footer = make("div", "upload-foot");
    const cancel = make("button", "btn upload-cancel", "Batal");
    cancel.type = "button";
    cancel.addEventListener("click", close);
    const save = make("button", "btn-primary upload-submit", "Simpan");
    save.type = "submit";
    footer.append(make("p", "upload-note", "Perubahan dicatat di log audit."), cancel, save);

    box.append(head, grid, message, footer);
    document.body.append(dialog);
    periodInput.focus();

    box.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!periodInput.value.trim()) {
        message.hidden = false;
        message.textContent = "Masa berlaku wajib diisi.";
        return;
      }
      save.disabled = true;
      try {
        await api(`/admin/documents/${doc.id}/details`, {
          method: "POST",
          body: JSON.stringify({ reference: referenceInput.value, period: periodInput.value, effectiveDate: dateInput.value, description: descInput.value }),
        });
        showToast("Detail dokumen diperbarui.");
        close();
        renderKnowledgeBase(root);
      } catch (error) {
        console.warn("Ubah detail gagal:", error);
        message.hidden = false;
        message.textContent = error.status === 400 ? error.message : error.status === 403 ? "Peranmu tidak berwenang mengubah dokumen ini." : "Gagal menyimpan. Coba lagi.";
        save.disabled = false;
      }
    });
  }

  const ACTION_LABELS = {
    unggah: "mengunggah",
    "ubah-detail": "mengubah detail dokumen",
    "unggah-berkas": "menyimpan berkas",
    validasi: "memvalidasi",
    "rag-aktif": "menyalakan RAG",
    "rag-nonaktif": "mematikan RAG",
    "tidak-berlaku": "menandai tidak berlaku",
    hapus: "menghapus",
    "proses-ulang": "memproses ulang teks",
    digantikan: "mencatat dokumen digantikan versi baru",
  };

  function auditCard(entries) {
    const wrap = make("section", "panel-card");
    const head = make("div", "panel-card-head");
    const text = make("div");
    text.append(make("h2", "", "Aktivitas Terbaru Knowledge Base"), make("p", "", "Setiap perubahan tercatat beserta siapa yang melakukannya."));
    head.append(text);
    wrap.append(head);

    if (!entries.length) {
      wrap.append(emptyState("Belum ada perubahan tercatat."));
      return wrap;
    }

    const list = make("ul", "audit-list");
    for (const entry of entries) {
      const item = make("li");
      const when = wibParts(entry.at);
      const line = make("div");
      line.append(make("strong", "", entry.actor), ` ${ACTION_LABELS[entry.action] ?? entry.action}`);
      if (entry.detail) line.append(make("small", "", entry.detail));
      item.append(line, make("span", "", `${when.label}, ${when.time}`));
      list.append(item);
    }
    wrap.append(list);
    return wrap;
  }

  /* ============================================================
     UNGGAH
  ============================================================ */

  const STEPS = ["Membaca berkas", "Mengekstrak teks per halaman", "Mengunggah dokumen", "Menunggu validasi"];

  /** Teks tiap halaman PDF, dibaca di browser dengan PDF.js. */
  async function extractPassages(bytes, onProgress) {
    const pdfjs = await loadPdfJs();
    const pdf = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
    const passages = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      passages.push({ page: number, text: content.items.map((item) => item.str).join(" ") });
      onProgress?.(number, pdf.numPages);
    }
    return passages;
  }

  const METHODS = [
    { id: "baru", icon: "doc", title: "Dokumen Baru", text: "Unggah sebagai dokumen baru yang berdiri sendiri." },
    { id: "gabung", icon: "link", title: "Gabungkan Terkait", text: "Hubungkan dengan dokumen yang telah ada tanpa mengubah file master sebelumnya." },
    { id: "versi", icon: "clock", title: "Perbarui Versi", text: "Gantikan dokumen yang sedang berlaku dengan versi terbarunya. Dokumen lama menjadi Tidak Berlaku." },
  ];
  const FALLBACK_CATEGORIES = ["Pedoman Akademik & Tugas Akhir", "Peraturan, Edaran", "Surat Keputusan", "Pengumuman", "Kalender Akademik", "Template Dokumen", "Lainnya"];
  const MAX_UPLOAD = 24 * 1024 * 1024;

  async function openUpload(onDone) {
    let existing = [];
    let categories = FALLBACK_CATEGORIES;
    try {
      const catalog = await api("/admin/documents");
      existing = catalog.documents ?? [];
      categories = catalog.categories ?? categories;
    } catch {
      /* metode "Dokumen Baru" tetap bisa dipakai tanpa daftar */
    }

    const dialog = make("div", "modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "upload-title");
    const scrim = make("div", "modal-scrim");
    const box = make("form", "modal-box upload-box");
    box.noValidate = true;
    dialog.append(scrim, box);

    const close = () => {
      dialog.remove();
      document.removeEventListener("keydown", onKey);
      categoryInput.destroy();
      targetSelect.destroy();
    };
    function onKey(event) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    scrim.addEventListener("click", close);

    /* ---- kepala ---- */
    const head = make("div", "upload-head");
    const badge = make("span", "upload-badge");
    badge.append(icon("doc"));
    const titles = make("div", "upload-titles");
    const title = make("h2", "", "Upload Dokumen");
    title.id = "upload-title";
    titles.append(title, make("p", "", "Tambahkan dokumen akademik ke Knowledge Base SAPA UPI."));
    const closeButton = make("button", "icon-btn");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Tutup");
    closeButton.append(icon("close"));
    closeButton.addEventListener("click", close);
    head.append(badge, titles, closeButton);

    /* ---- kolom kiri: berkas ---- */
    const left = make("div", "upload-col");
    const leftLabel = make("div", "upload-label-row");
    leftLabel.append(make("span", "upload-label", "Berkas Dokumen"), make("span", "upload-required", "Wajib diisi"));
    const drop = make("div", "upload-drop");
    const picker = make("input");
    picker.type = "file";
    picker.accept = "application/pdf,.pdf";
    picker.className = "sr-only";
    picker.id = "upload-file";
    const pickButton = make("button", "upload-pick");
    pickButton.type = "button";
    pickButton.append(icon("file"), "Pilih File");
    pickButton.addEventListener("click", () => picker.click());
    drop.append(
      icon("cloud"),
      make("strong", "", "Tarik & letakkan file di sini"),
      make("small", "", "atau pilih file dari perangkat lokal"),
      pickButton,
      make("em", "", "Format didukung: PDF (Maksimal 24 MB)"),
      picker,
    );
    const chosenLine = make("div", "upload-chosen");
    chosenLine.append(icon("file"));
    const chosenText = make("span", "", "Belum ada file yang dipilih");
    chosenLine.append(chosenText);
    const aiNote = make("p", "upload-ai-note");
    aiNote.setAttribute("role", "status");
    aiNote.hidden = true;
    left.append(leftLabel, drop, chosenLine, aiNote);

    /* ---- kolom kanan: isian ---- */
    const right = make("div", "upload-col");
    const field = (label, { required = false, tag = "input", type = "text", placeholder = "", span = 2, options } = {}) => {
      const wrap = make("label", `upload-field span-${span}`);
      const text = make("span", "upload-label", label);
      if (required) text.append(make("b", "", " *"));
      let input;
      if (tag === "combobox") {
        input = createCombobox({ placeholder: placeholder || "Ketik untuk mencari..." });
        input.setOptions(options.map((item) => ({ value: item, label: item })));
      } else {
        input = tag === "textarea" ? make("textarea") : make("input");
        if (tag === "input") input.type = type;
        if (placeholder) input.placeholder = placeholder;
        input.maxLength = tag === "textarea" ? 500 : 160;
        if (tag === "textarea") input.rows = 3;
      }
      wrap.append(text, input);
      right.append(wrap);
      return input;
    };
    right.classList.add("upload-grid");
    const titleInput = field("Nama Dokumen Resmi", { required: true, placeholder: "Contoh: Buku Pedoman Akademik UPI 2024" });
    const categoryInput = field("Kategori Dokumen Knowledge Base", { required: true, tag: "combobox", placeholder: "Pilih atau ketik kategori...", options: categories });
    const ownerInput = field("Penerbit / Unit Kerja", { required: true, placeholder: "Direktorat / Prodi...", span: 1 });
    const referenceInput = field("Nomor Surat / SK Resmi", { placeholder: "Nomor SK Rektor...", span: 1 });
    const dateInput = field("Tanggal Berlaku", { type: "date", span: 1 });
    const periodInput = field("Periode Akademik", { placeholder: "Semester Ganjil 2024/2025", span: 1 });
    const descInput = field("Deskripsi / Singkat Dokumen", {
      tag: "textarea",
      placeholder: "Ringkasan singkat isi dokumen, agar mudah dikenali pengelola lain...",
    });

    const body = make("div", "upload-body");
    body.append(left, right);

    /* ---- metode penyimpanan ---- */
    const methodWrap = make("div", "upload-methods");
    methodWrap.append(make("span", "upload-section", "METODE PENYIMPANAN DOKUMEN"));
    const cards = make("div", "upload-method-cards");
    let method = "baru";
    const targetRow = make("label", "upload-field upload-target");
    const targetLabel = make("span", "upload-label");
    const targetSelect = createCombobox({ placeholder: "Ketik judul dokumen..." });
    targetRow.append(targetLabel, targetSelect);
    targetRow.hidden = true;

    const cardButtons = METHODS.map((item) => {
      const card = make("button", "method-card");
      card.type = "button";
      card.setAttribute("role", "radio");
      const mark = make("i", "method-mark");
      const top = make("div", "method-top");
      top.append(icon(item.icon), mark);
      card.append(top, make("strong", "", item.title), make("small", "", item.text));
      card.addEventListener("click", () => selectMethod(item.id));
      cards.append(card);
      return [item.id, card];
    });

    function selectMethod(id) {
      method = id;
      for (const [key, card] of cardButtons) {
        card.classList.toggle("is-active", key === id);
        card.setAttribute("aria-checked", String(key === id));
      }
      targetRow.hidden = id === "baru";
      if (id !== "baru") {
        targetLabel.textContent = id === "versi" ? "Dokumen yang diperbarui (akan Tidak Berlaku setelah versi baru divalidasi)" : "Dokumen yang dihubungkan";
        // "Perbarui Versi" cuma masuk akal untuk dokumen yang memang sedang
        // berlaku — dokumen yang belum pernah divalidasi tidak bisa "menjadi
        // tidak berlaku lagi", karena belum pernah berlaku sama sekali.
        const candidates = id === "versi" ? existing.filter((d) => d.status === "ready") : existing.filter((d) => d.status !== "expired");
        targetSelect.setOptions(
          candidates.length
            ? candidates.map((doc) => ({ value: doc.id, label: doc.title }))
            : [{ value: "", label: id === "versi" ? "Belum ada dokumen aktif untuk diperbarui" : "Belum ada dokumen", disabled: true }],
        );
      }
      refresh();
    }
    methodWrap.append(cards, targetRow);

    /* ---- kaki ---- */
    const message = make("p", "modal-message");
    message.setAttribute("role", "status");
    message.hidden = true;
    const footer = make("div", "upload-foot");
    const note = make("p", "upload-note");
    note.append(icon("info"), "Isian diisi otomatis dari isi berkas. Periksa pratinjau dulu; dokumen baru dipakai menjawab setelah kamu memvalidasinya.");
    const cancel = make("button", "btn upload-cancel", "Batal");
    cancel.type = "button";
    cancel.addEventListener("click", () => (stage === "preview" ? backToForm() : close()));
    const submit = make("button", "btn-primary upload-submit");
    submit.type = "submit";
    const submitLabel = make("span", "", "Pratinjau");
    submit.append(icon("doc"), submitLabel);
    footer.append(note, cancel, submit);

    const progress = make("ol", "steps-progress");
    progress.hidden = true;
    for (const step of STEPS) progress.append(make("li", "", step));

    const preview = make("div", "upload-preview");
    preview.hidden = true;

    box.append(head, body, methodWrap, preview, progress, message, footer);
    document.body.append(dialog);

    /* ---- perilaku ---- */
    let chosen = null;
    let analysis = null; // { bytes, passages } dari berkas yang dipilih; dipakai ulang saat mengunggah
    let analysisToken = 0;
    let stage = "form"; // "form" lalu "preview" sebelum dokumen dikirim
    const touched = new Set(); // isian yang sudah diubah pengelola; tidak ditimpa usulan AI

    function refresh() {
      const needsTarget = method !== "baru";
      const ready =
        chosen &&
        titleInput.value.trim().length >= 3 &&
        categoryInput.value &&
        ownerInput.value.trim().length >= 2 &&
        (!needsTarget || targetSelect.value);
      submit.disabled = !ready;
    }

    const accept = (file) => {
      if (!file) return;
      message.hidden = false;
      if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
        message.textContent = "Hanya berkas PDF yang bisa dibaca saat ini.";
        return;
      }
      if (file.size > MAX_UPLOAD) {
        message.textContent = "Berkas melebihi 24 MB.";
        return;
      }
      message.hidden = true;
      chosen = file;
      chosenText.textContent = `${file.name} • ${(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
      drop.classList.add("has-file");
      if (!titleInput.value.trim() || !touched.has("title")) titleInput.value = file.name.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();
      refresh();
      analyze(file);
    };

    const FIELDS = {
      title: [titleInput, "title"],
      category: [categoryInput, "category"],
      owner: [ownerInput, "owner"],
      reference: [referenceInput, "reference"],
      effectiveDate: [dateInput, "effectiveDate"],
      period: [periodInput, "period"],
      description: [descInput, "description"],
    };
    for (const [key, [input]] of Object.entries(FIELDS)) input.addEventListener("input", () => touched.add(key));

    /** Isi isian dari usulan AI, tanpa menimpa yang sudah diubah pengelola. Mengembalikan jumlah isian yang terisi. */
    function applySuggestion(suggestion) {
      let filled = 0;
      for (const [key, [input]] of Object.entries(FIELDS)) {
        const value = suggestion?.[key];
        if (!value || touched.has(key)) continue;
        input.value = value;
        input.closest(".upload-field")?.classList.add("is-ai");
        filled += 1;
      }
      return filled;
    }

    /** Baca isi berkas di browser, lalu minta AI mengusulkan isian formulirnya. */
    async function analyze(file) {
      const token = ++analysisToken;
      analysis = null;
      aiNote.hidden = false;
      aiNote.className = "upload-ai-note is-working";
      aiNote.textContent = "Membaca isi berkas…";
      try {
        const bytes = await file.arrayBuffer();
        const passages = await extractPassages(bytes, (number, total) => {
          if (token === analysisToken) aiNote.textContent = `Membaca isi berkas… (halaman ${number}/${total})`;
        });
        if (token !== analysisToken) return;
        analysis = { bytes, passages };

        if (!passages.some((item) => item.text.trim().length >= 20)) {
          aiNote.className = "upload-ai-note is-warn";
          aiNote.textContent = "Berkas ini tidak memuat teks yang bisa dibaca (mungkin hasil pindai). Isi datanya manual.";
          return;
        }

        aiNote.textContent = "AI sedang mengisi isian dari isi berkas…";
        const result = await api("/admin/documents/suggest", {
          method: "POST",
          body: JSON.stringify({ fileName: file.name, passages: passages.slice(0, 3) }),
        });
        if (token !== analysisToken) return;
        const filled = applySuggestion(result.suggestion);
        aiNote.className = filled ? "upload-ai-note is-done" : "upload-ai-note is-warn";
        aiNote.textContent = filled
          ? `${filled} isian diisi otomatis dari isi berkas (ditandai). Periksa dan ubah bila perlu.`
          : "AI belum bisa mengisi dari berkas ini. Isi datanya manual.";
        refresh();
      } catch (error) {
        console.warn("Analisis berkas gagal:", error);
        if (token !== analysisToken) return;
        aiNote.className = "upload-ai-note is-warn";
        aiNote.textContent = "Isi berkas belum bisa dibaca otomatis. Isi datanya manual.";
      }
    }

    picker.addEventListener("change", () => accept(picker.files?.[0]));
    for (const type of ["dragenter", "dragover"]) {
      drop.addEventListener(type, (event) => {
        event.preventDefault();
        drop.classList.add("is-over");
      });
    }
    for (const type of ["dragleave", "drop"]) {
      drop.addEventListener(type, () => drop.classList.remove("is-over"));
    }
    drop.addEventListener("drop", (event) => {
      event.preventDefault();
      accept(event.dataTransfer?.files?.[0]);
    });
    for (const input of [titleInput, categoryInput, ownerInput, targetSelect]) {
      input.addEventListener("input", refresh);
      input.addEventListener("change", refresh);
    }
    selectMethod("baru");

    const mark = (index) => {
      [...progress.children].forEach((li, i) => {
        li.className = i < index ? "is-done" : i === index ? "is-current" : "";
      });
    };


    function backToForm() {
      stage = "form";
      preview.hidden = true;
      body.hidden = false;
      methodWrap.hidden = false;
      cancel.textContent = "Batal";
      submitLabel.textContent = "Pratinjau";
      message.hidden = true;
    }

    /** Halaman pertama PDF sebagai gambar, supaya pengelola melihat berkas yang akan diunggah. */
    async function renderFirstPage(bytes, canvas) {
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(1.4, 360 / base.width) });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      return pdf.numPages;
    }

    /** Pratinjau sebelum dokumen dikirim: berkasnya, isian yang akan tersimpan, dan cuplikan isinya. */
    async function showPreview() {
      if (!analysis) {
        message.hidden = false;
        message.textContent = "Berkas masih dibaca. Tunggu sebentar, lalu coba lagi.";
        return;
      }
      stage = "preview";
      message.hidden = true;
      body.hidden = true;
      methodWrap.hidden = true;
      preview.hidden = false;
      cancel.textContent = "Ubah isian";
      submitLabel.textContent = "Upload & kirim ke validasi";

      const target = method === "baru" ? null : existing.find((doc) => doc.id === targetSelect.value);
      const rows = [
        ["Nama dokumen", titleInput.value.trim()],
        ["Kategori", categoryInput.value],
        ["Penerbit / unit kerja", ownerInput.value.trim()],
        ["Nomor surat / SK", referenceInput.value.trim()],
        ["Tanggal berlaku", dateInput.value],
        ["Periode akademik", periodInput.value.trim()],
        ["Deskripsi", descInput.value.trim()],
        ["Metode", `${METHODS.find((item) => item.id === method)?.title}${target ? `: ${target.title}` : ""}`],
        ["Berkas", `${chosen.name} • ${(chosen.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB`],
      ];

      const canvas = make("canvas", "upload-preview-page");
      const pageBox = make("div", "upload-preview-pane");
      const pageCaption = make("small", "", "Halaman 1");
      pageBox.append(canvas, pageCaption);

      const list = make("dl", "upload-preview-list");
      for (const [label, value] of rows) {
        const row = make("div", value ? "" : "is-empty");
        row.append(make("dt", "", label), make("dd", "", value || "Tidak diisi"));
        list.append(row);
      }
      const excerpt = (analysis.passages[0]?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 420);
      const details = make("div", "upload-preview-details");
      details.append(list);
      if (excerpt) {
        details.append(make("p", "upload-preview-excerpt-label", "Cuplikan isi halaman 1"), make("p", "upload-preview-excerpt", `${excerpt}…`));
      }
      details.append(
        make(
          "p",
          "upload-preview-note",
          method === "versi"
            ? "Setelah diunggah, dokumen menunggu validasi. Versi lama berhenti dipakai begitu versi baru ini divalidasi."
            : "Setelah diunggah, dokumen berstatus Menunggu Validasi dan belum dipakai menjawab sampai kamu memvalidasinya di Knowledge Base.",
        ),
      );

      preview.replaceChildren(make("h3", "upload-preview-title", "Pratinjau sebelum diunggah"), make("div", "upload-preview-grid"));
      preview.lastChild.append(pageBox, details);

      try {
        const pages = await renderFirstPage(analysis.bytes, canvas);
        pageCaption.textContent = `Halaman 1 dari ${pages}`;
      } catch (error) {
        console.warn("Pratinjau halaman gagal:", error);
        canvas.remove();
        pageCaption.textContent = "Pratinjau halaman tidak tersedia, tetapi teks berkas terbaca.";
      }
    }

    box.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!chosen || submit.disabled) return;
      if (stage === "form") return showPreview();
      body.hidden = true;
      methodWrap.hidden = true;
      preview.hidden = true;
      footer.hidden = true;
      progress.hidden = false;
      message.hidden = true;

      try {
        mark(0);
        const bytes = analysis?.bytes ?? (await chosen.arrayBuffer());

        mark(1);
        const passages =
          analysis?.passages ??
          (await extractPassages(bytes, (number, total) => {
            progress.children[1].textContent = `Mengekstrak teks per halaman (${number}/${total})`;
          }));

        mark(2);
        const created = await api("/admin/documents", {
          method: "POST",
          body: JSON.stringify({
            title: titleInput.value,
            category: categoryInput.value,
            owner: ownerInput.value,
            reference: referenceInput.value,
            effectiveDate: dateInput.value,
            period: periodInput.value,
            description: descInput.value,
            method,
            targetId: method === "baru" ? undefined : targetSelect.value,
            sizeBytes: chosen.size,
            passages,
          }),
        });
        await api(`/admin/documents/${created.id}/file`, {
          method: "PUT",
          headers: { "content-type": "application/pdf" },
          body: bytes,
        });

        mark(4);
        message.hidden = false;
        message.textContent = created.warnings?.length
          ? `Diunggah, tetapi: ${created.warnings.join(" ")}`
          : method === "versi"
            ? "Dokumen diunggah. Versi lama berhenti dipakai begitu versi baru divalidasi."
            : "Dokumen diunggah dan menunggu validasi.";
        showToast("Dokumen diunggah.");
        onDone?.();
        setTimeout(close, created.warnings?.length ? 4000 : 1600);
      } catch (error) {
        console.warn("Unggah gagal:", error);
        message.hidden = false;
        message.textContent =
          error.status === 403
            ? "Peranmu tidak berwenang mengunggah."
            : error.status === 413
              ? "Berkas terlalu besar."
              : error.status === 400
                ? error.message
                : "Unggah gagal. Periksa berkasnya, lalu coba lagi.";
        progress.hidden = true;
        preview.hidden = false; // tetap di pratinjau; isian bisa diubah lewat "Ubah isian"
        footer.hidden = false;
      }
    });
  }

  return {
    setApiBase(base) {
      apiBase = base;
    },
    renderDashboard,
    renderMetrics,
    renderKnowledgeBase,
  };
}
