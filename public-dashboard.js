/**
 * Dashboard publik SAPA UPI (dashboard.html): ringkasan agregat tanpa login.
 *
 * Kartu dan grafiknya digambar oleh modul yang sama dengan Dashboard di akun pengelola (lib/dashboard-view.js),
 * jadi tampilannya tidak bisa berbeda. Yang berbeda hanya apa yang boleh diberikan: datanya dari
 * GET /public/dashboard, yang hanya berisi hitungan. Teks pertanyaan, log per interaksi, dan identitas pengguna
 * tidak ada di sana, dan aksi pengelola (ekspor, kelola basis pengetahuan) tidak ada di halaman ini. Halaman ini
 * sengaja tidak memuat kode aplikasi (app.js) maupun pengelola (owner.js).
 */

import { API_URL } from "./config.js";
import {
  DASHBOARD_ICONS,
  RANGES,
  analyticsGrid,
  chartRow,
  kpiGrid,
  make,
  rangePick,
  sourceCard,
  topQuestionsCard,
} from "./lib/dashboard-view.js";

const REFRESH_MS = 60_000;
const ICONS = { ...DASHBOARD_ICONS, moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/></svg>' };

const root = document.getElementById("public-root");
const state = { range: "mingguan", from: "", to: "", timer: null, loading: false };

/* ------------------------------------------------------------ halaman */

function header(data) {
  const head = make("div", "public-head");
  const brand = make("div", "public-brand");
  const logo = document.createElement("img");
  logo.src = "./assets/mascot-sapa.png";
  logo.alt = "";
  const names = make("div");
  const when = new Date(data.generatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  names.append(make("h1", "", "Ringkasan Dashboard"), make("p", "", `SAPA UPI • ringkasan publik • diperbarui ${when} WIB`));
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
      if (id !== "rentang") load();
      else if (state.from && state.to) load();
      else render(lastData); // pilih tanggal dulu; datanya baru dimuat setelah "Terapkan"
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

let lastData = null;

function render(data) {
  lastData = data;
  const s = data.summary;
  root.replaceChildren(header(data));

  if (state.range === "rentang") {
    root.append(
      rangePick(state, (from, to) => {
        state.from = from;
        state.to = to;
        load();
      }, (message) => root.append(make("p", "public-error", message))),
    );
  }
  if (s.truncated) {
    root.append(make("p", "owner-note", "Periode ini memuat lebih dari 20.000 interaksi; angka dihitung dari 20.000 interaksi paling awal. Persempit rentang waktu untuk hasil yang utuh."));
  }

  // Urutan dan isi sama dengan Dashboard di akun pengelola.
  root.append(kpiGrid(s, data.documents));
  root.append(chartRow(s));
  root.append(analyticsGrid(s, data.feedback));
  // Pertanyaan teratas: hanya pembagian sisi masalahnya (angka). Daftar teks pertanyaannya hanya untuk pengelola.
  root.append(topQuestionsCard(data.questions ? { ...data.questions, unique: 0, questions: [] } : null, { detail: false }));
  root.append(sourceCard(data.documents));

  root.append(
    make(
      "p",
      "public-foot",
      "Halaman ini hanya menampilkan angka agregat. Teks pertanyaan, log interaksi, riwayat percakapan, dan identitas pengguna hanya tersedia bagi pengelola di aplikasi. Data diperbarui otomatis setiap menit. SAPA UPI adalah prototipe asisten informasi akademik Program Studi Bisnis Digital, UPI Kampus Tasikmalaya; jawabannya belum melalui peninjauan tenaga akademik dan bukan keputusan resmi.",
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
    const query = new URLSearchParams({ range: state.range });
    if (state.range === "rentang" && state.from && state.to) {
      query.set("from", state.from);
      query.set("to", state.to);
    }
    const response = await fetch(`${API_URL}/public/dashboard?${query}`, { signal: AbortSignal.timeout(15_000) });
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
