/**
 * Tooltip grafik Dashboard: satu kotak melayang yang dipakai bergantian oleh semua grafik.
 * Muncul saat kursor berada di atas data (atau saat diketuk / difokuskan lewat keyboard)
 * dan memuat angka periode atau kategori yang sedang ditunjuk. Teks disusun per elemen
 * supaya penerjemah antarmuka (lib/i18n.js) tetap bisa mengalihbahasakannya.
 */

let box = null;
let owner = null;
let cleanup = null;

export function hideTip() {
  if (!owner) return;
  cleanup?.();
  cleanup = null;
  owner = null;
  box.hidden = true;
}

function ensureBox() {
  if (box?.isConnected) return box;
  box = document.createElement("div");
  box.className = "chart-tip";
  box.setAttribute("role", "tooltip");
  box.hidden = true;
  document.body.append(box);
  for (const type of ["scroll", "pointerdown", "keydown"]) document.addEventListener(type, hideTip, true);
  window.addEventListener("resize", hideTip);
  return box;
}

/** Kotak di atas titik (x, y); dibalik ke bawah atau digeser agar tetap di dalam layar. */
function place(x, y) {
  const gap = 12;
  const { offsetWidth: w, offsetHeight: h } = box;
  box.style.left = `${Math.min(Math.max(8, x - w / 2), window.innerWidth - w - 8)}px`;
  box.style.top = `${y - h - gap >= 8 ? y - h - gap : y + gap}px`;
}

function fill({ title, rows }) {
  const head = document.createElement("strong");
  head.textContent = title;
  const list = rows.map(({ label, value, color }) => {
    const row = document.createElement("div");
    const dot = document.createElement("i");
    if (color) dot.style.background = color;
    else dot.style.visibility = "hidden";
    const name = document.createElement("span");
    name.textContent = label;
    const number = document.createElement("b");
    number.textContent = value;
    row.append(dot, name, number);
    return row;
  });
  box.replaceChildren(head, ...list);
}

/**
 * Pasang tooltip pada `target`.
 * data    : { title, rows: [{ label, value, color? }] }
 * at      : () => ({ x, y }) koordinat layar tempat kotak menempel; tanpa ini mengikuti kursor
 * onShow  : menyorot data yang ditunjuk; mengembalikan fungsi untuk menghapus sorotan
 */
export function attachTip(target, data, { at = null, onShow = null } = {}) {
  const show = (event) => {
    ensureBox();
    if (owner !== target) {
      hideTip();
      owner = target;
      fill(data);
      box.hidden = false;
      cleanup = onShow?.() ?? null;
    }
    const rect = target.getBoundingClientRect();
    const point = at?.() ?? (event?.clientX ? { x: event.clientX, y: event.clientY } : { x: rect.left + rect.width / 2, y: rect.top });
    place(point.x, point.y);
  };
  target.addEventListener("pointerenter", show);
  target.addEventListener("pointermove", show);
  target.addEventListener("pointerleave", (event) => {
    // Pada layar sentuh "leave" terjadi begitu jari diangkat; kotak dibiarkan sampai ketukan berikutnya.
    if (event.pointerType !== "touch") hideTip();
  });
  target.addEventListener("click", show);
  target.addEventListener("focus", () => show());
  target.addEventListener("blur", hideTip);
  target.setAttribute("tabindex", "0");
  target.setAttribute("aria-label", `${data.title}: ${data.rows.map((row) => `${row.label} ${row.value}`).join(", ")}`);
}

const svgNs = "http://www.w3.org/2000/svg";

/**
 * Grafik berurutan waktu: satu kolom tak terlihat per periode setinggi bidang gambar, jadi kursor
 * cukup berada di atas tanggalnya (tidak harus tepat di titik atau batang). Kolom yang ditunjuk
 * diberi garis bantu dan titiknya diperbesar.
 *   columns: [{ x, y, data }] dalam koordinat viewBox; y = null berarti tanpa titik
 */
export function attachColumns(chart, columns, { top, bottom, left, right }) {
  const make = (tag, attrs) => {
    const node = document.createElementNS(svgNs, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  };
  const guide = make("line", { y1: top, y2: bottom, class: "tip-guide" });
  const dot = make("circle", { r: 5.5, class: "tip-dot" });
  chart.append(guide, dot);

  columns.forEach((column, i) => {
    const from = i ? (columns[i - 1].x + column.x) / 2 : left;
    const to = i < columns.length - 1 ? (column.x + columns[i + 1].x) / 2 : right;
    const band = make("rect", { x: from, y: top, width: Math.max(1, to - from), height: bottom - top, class: "tip-band" });
    chart.append(band);
    attachTip(band, column.data, {
      at: () => {
        const matrix = chart.getScreenCTM();
        return { x: matrix.a * column.x + matrix.e, y: matrix.d * (column.y ?? top) + matrix.f };
      },
      onShow: () => {
        guide.setAttribute("x1", column.x);
        guide.setAttribute("x2", column.x);
        guide.classList.add("on");
        if (column.y !== null && column.y !== undefined) {
          dot.setAttribute("cx", column.x);
          dot.setAttribute("cy", column.y);
          dot.classList.add("on");
        }
        return () => {
          guide.classList.remove("on");
          dot.classList.remove("on");
        };
      },
    });
  });
}
