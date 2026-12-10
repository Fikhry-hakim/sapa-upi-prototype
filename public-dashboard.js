/**
 * Dashboard publik SAPA UPI (dashboard.html): tanpa login.
 *
 * Seluruh isinya (judul dan kontrol, kartu, grafik, pertanyaan teratas, kondisi sumber, tabel aktivitas, dan
 * menu ekspor) digambar oleh modul yang sama dengan Dashboard di akun pengelola (lib/dashboard-view.js), jadi
 * tampilannya sama persis dan tidak bisa menyimpang. Hanya sumber datanya yang berbeda: endpoint publik di Worker
 * (GET /public/dashboard dan /public/interactions), yang memilih kolomnya satu per satu dan tidak membawa id
 * akun, email, atau alamat IP. Halaman ini sengaja tidak memuat kode aplikasi (app.js) maupun pengelola (owner.js).
 */

import { API_URL } from "./config.js";
import { dashboardBody, dashboardControls, make } from "./lib/dashboard-view.js";

const REFRESH_MS = 60_000;
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/></svg>';

const root = document.getElementById("public-root");
const state = { range: "mingguan", from: "", to: "", outcome: null, category: "", page: 1, timer: null, loading: false };

/* ------------------------------------------------------------ halaman */

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("sapa-theme", next);
  } catch {
    /* tema tetap berganti untuk halaman ini */
  }
}

/** Baris identitas halaman mandiri (di akun, ini ada di sidebar): logo, nama, tema, dan jalan ke aplikasi. */
function brandBar(generatedAt) {
  const bar = make("div", "public-head");
  const brand = make("div", "public-brand");
  const logo = document.createElement("img");
  logo.src = "./assets/mascot-sapa.png";
  logo.alt = "";
  const when = new Date(generatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const names = make("div");
  names.append(make("strong", "public-name", "SAPA UPI"), make("p", "", `Dashboard publik • diperbarui ${when} WIB`));
  brand.append(logo, names);

  const actions = make("div", "public-actions");
  const theme = make("button", "icon-btn");
  theme.type = "button";
  theme.setAttribute("aria-label", "Ganti mode terang atau gelap");
  theme.innerHTML = MOON;
  theme.addEventListener("click", toggleTheme);
  const open = make("a", "public-link", "Buka SAPA UPI");
  open.href = "./";
  actions.append(theme, open);
  bar.append(brand, actions);
  return bar;
}

function notify(message) {
  const toast = make("div", "toast is-visible", message);
  toast.setAttribute("role", "status");
  document.body.append(toast);
  setTimeout(() => toast.remove(), 3200);
}

function render(view, generatedAt) {
  const { overview, interactions, topQuestions } = view;
  root.replaceChildren(brandBar(generatedAt));

  const head = make("div", "owner-head");
  const heading = make("h1", "", "Ringkasan Dashboard");
  heading.id = "dashboard-title";
  head.append(heading);
  head.append(
    dashboardControls({
      state,
      overview,
      onRange: (id) => {
        state.range = id;
        state.page = 1;
        if (id !== "rentang" || (state.from && state.to)) load();
        else render(view, generatedAt); // pilih tanggal dulu; datanya baru dimuat setelah "Terapkan"
      },
      onRefresh: () => load(),
      fetchInteractions: (page, size) => getJson(`/public/interactions?${interactionQuery({ page, size, withFilters: false })}`),
      notify,
    }),
  );
  root.append(head);

  root.append(
    ...dashboardBody({
      overview,
      interactions,
      topQuestions,
      state,
      onChange: (patch) => {
        Object.assign(state, patch);
        load({ keepScroll: !("from" in patch) });
      },
      // Mengelola basis pengetahuan butuh masuk: tautan ini membuka aplikasi.
      onManage: () => {
        location.href = "./";
      },
      notify,
    }),
  );

  root.append(
    make(
      "p",
      "public-foot",
      "Teks pertanyaan yang tampil sudah dirapikan, dipotong 200 karakter, dan email serta angka panjangnya disamarkan; hanya dari pengguna yang mengaktifkan Improve SAPA UPI, dan tanpa identitas penanya. Data diperbarui otomatis setiap menit. SAPA UPI adalah prototipe asisten informasi akademik Program Studi Bisnis Digital, UPI Kampus Tasikmalaya; jawabannya belum melalui peninjauan tenaga akademik dan bukan keputusan resmi.",
    ),
  );
}

function fail(message) {
  root.replaceChildren(make("p", "public-error", message));
}

async function getJson(path) {
  const response = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(15_000) });
  if (response.status === 404) throw Object.assign(new Error("dimatikan"), { status: 404 });
  if (response.status === 429) throw Object.assign(new Error("terlalu banyak"), { status: 429 });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function periodQuery() {
  const query = new URLSearchParams({ range: state.range });
  if (state.range === "rentang" && state.from && state.to) {
    query.set("from", state.from);
    query.set("to", state.to);
  }
  return query;
}

function interactionQuery({ page, size, withFilters = true }) {
  const query = new URLSearchParams({ page: String(page), size: String(size) });
  if (withFilters && state.outcome) query.set("outcome", state.outcome);
  if (withFilters && state.category) query.set("category", state.category);
  return query;
}

async function load({ keepScroll = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  clearTimeout(state.timer);
  const scrollY = keepScroll ? window.scrollY : 0;
  const box = document.querySelector(".public-view");
  const boxTop = keepScroll ? (box?.scrollTop ?? 0) : 0;
  try {
    if (!API_URL) throw new Error("API belum dikonfigurasi");
    const [dashboard, interactions] = await Promise.all([
      getJson(`/public/dashboard?${periodQuery()}`),
      getJson(`/public/interactions?${interactionQuery({ page: state.page, size: 5 })}`),
    ]);
    render(
      {
        overview: { summary: dashboard.summary, documents: dashboard.documents, feedback: dashboard.feedback, totals: dashboard.totals },
        interactions,
        topQuestions: dashboard.topQuestions,
      },
      dashboard.generatedAt,
    );
    if (keepScroll) {
      window.scrollTo(0, scrollY);
      const next = document.querySelector(".public-view");
      if (next) next.scrollTop = boxTop;
    }
  } catch (error) {
    console.warn("Dashboard publik gagal dimuat:", error);
    if (error.status === 404) fail("Dashboard publik sedang dimatikan oleh pengelola.");
    else if (error.status === 429) fail("Terlalu banyak permintaan. Coba lagi sebentar lagi.");
    else fail("Data belum bisa dimuat. Coba muat ulang beberapa saat lagi.");
  } finally {
    state.loading = false;
    state.timer = setTimeout(load, REFRESH_MS);
  }
}

load();
