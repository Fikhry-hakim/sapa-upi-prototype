/**
 * Rute pengelola: dashboard, daftar dokumen, unggah, validasi, dan log audit.
 *
 * Semua rute di bawah /admin memeriksa penugasan pengelola dari tabel
 * staff_roles pada setiap permintaan. Peran tidak pernah datang dari browser.
 * Rute publik (daftar dokumen dan isi berkas) ada di bagian bawah berkas ini.
 */

import { authenticate, can, roleOf, touchStaffSession } from "./auth.js";
import {
  audit,
  CATEGORIES,
  checkDetails,
  checkUpload,
  createDocument,
  deleteDocument,
  documentStats,
  expireDocument,
  getDocument,
  isUsable,
  listAudit,
  listDocuments,
  MAX_FILE_BYTES,
  replacePassages,
  setFile,
  setRag,
  updateDocumentDetails,
  validateDocument,
} from "./documents.js";
import { suggestDocumentFields } from "./document-suggest.js";
import { indexDocument, removeDocumentVectors } from "./vectors.js";
import { clientKey, hit } from "./rate-limit.js";
import { feedbackSummary } from "./feedback.js";
import { INTERACTION_PAGE_SIZE, listInteractions, outcomeTotals, summarize, topQuestions, windowFor } from "./events.js";

function json(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/** Pekerjaan latar (mengindeks vektor): di belakang respons bila ada ctx, kalau tidak ditunggu. Tidak pernah melempar. */
async function background(ctx, task) {
  const safe = Promise.resolve(task).catch((error) => console.warn("latar:", String(error?.message ?? error).slice(0, 160)));
  if (ctx?.waitUntil) ctx.waitUntil(safe);
  else await safe;
}

/**
 * Pengguna beserta penugasannya, atau { staff: null } kalau bukan pengelola.
 * `idle: true` berarti sesinya sah tetapi sudah dihapus karena tidak dipakai
 * lebih dari STAFF_IDLE_TIMEOUT_MS pada rute pengelola — beda dari sekadar
 * belum masuk, supaya pesannya bisa menjelaskan kenapa.
 */
export async function staffFrom(db, request) {
  const user = await authenticate(db, request);
  if (!user) return { staff: null, idle: false };
  const assignment = await roleOf(db, user.email);
  if (!assignment) return { staff: null, idle: false };

  const touch = await touchStaffSession(db, request);
  if (touch === "idle") return { staff: null, idle: true };

  return { staff: { user, assignment }, idle: false };
}

const fileKey = (id) => `doc:${id}`;

/**
 * Dokumen yang boleh dibaca siapa pun: hanya yang sedang berlaku. Dokumen yang
 * sudah ditandai tidak berlaku tetap tersimpan, tetapi hanya terbuka bagi
 * pengelola — supaya berkas yang ditarik (mis. salah unggah) tidak tetap bisa
 * diunduh orang lain lewat alamatnya.
 */
const PUBLIC_STATUSES = new Set(["ready"]);

/* ------------------------------------------------------------ /admin/* */

export async function handleAdmin(request, env, cors, path, ctx) {
  const db = env.sapa_upi_kb;
  const { staff, idle } = await staffFrom(db, request);
  const headers = cors;

  if (!staff) {
    if (idle) {
      return json(
        { error: "Sesi pengelola berakhir karena tidak aktif. Masuk lagi untuk melanjutkan." },
        { status: 401, headers },
      );
    }
    const signedIn = await authenticate(db, request);
    return json(
      { error: signedIn ? "Akun ini bukan pengelola" : "Perlu masuk" },
      { status: signedIn ? 403 : 401, headers },
    );
  }

  const { user, assignment } = staff;
  const url = new URL(request.url);
  const method = request.method;

  if (path === "/admin/overview" && method === "GET") {
    const window = windowFor(
      url.searchParams.get("range") ?? "mingguan",
      Date.now(),
      url.searchParams.get("from"),
      url.searchParams.get("to"),
    );
    const [summary, docs, totals, feedback] = await Promise.all([
      summarize(db, window),
      listDocuments(db),
      outcomeTotals(db),
      // Tabel umpan balik belum tentu sudah dimigrasi; Dashboard tetap jalan tanpanya.
      feedbackSummary(db, window).catch(() => null),
    ]);
    return json({ summary, documents: documentStats(docs), totals, feedback, role: assignment }, { headers });
  }

  if (path === "/admin/top-questions" && method === "GET") {
    const window = windowFor(
      url.searchParams.get("range") ?? "mingguan",
      Date.now(),
      url.searchParams.get("from"),
      url.searchParams.get("to"),
    );
    // Kolom question baru ada setelah migrasi schema-question.sql; sebelum itu Dashboard tetap jalan tanpanya.
    const result = await topQuestions(db, window).catch(() => null);
    return json({ topQuestions: result }, { headers });
  }

  if (path === "/admin/interactions" && method === "GET") {
    const page = Number(url.searchParams.get("page")) || 1;
    const outcome = url.searchParams.get("outcome");
    // Halaman Dashboard memakai ukuran bawaan; ekspor laporan meminta halaman lebih besar.
    const size = Number(url.searchParams.get("size")) || INTERACTION_PAGE_SIZE;
    const category = url.searchParams.get("category") || null;
    return json(await listInteractions(db, { outcome, category, page, size }), { headers });
  }

  if (path === "/admin/documents" && method === "GET") {
    const docs = await listDocuments(db);
    return json(
      {
        documents: docs.map((doc) => ({ ...doc, usable: isUsable(doc) })),
        stats: documentStats(docs),
        role: assignment,
        limits: { maxFileBytes: MAX_FILE_BYTES },
        categories: CATEGORIES,
      },
      { headers },
    );
  }

  if (path === "/admin/audit" && method === "GET") {
    return json({ entries: await listAudit(db) }, { headers });
  }

  // Usulan isian dari isi PDF (nama, nomor, penerbit, tanggal, ringkasan). Tidak menyimpan apa pun.
  if (path === "/admin/documents/suggest" && method === "POST") {
    if (!can(assignment, "upload")) return json({ error: "Tidak berwenang mengunggah" }, { status: 403, headers });
    const limited = await hit(db, `suggest:${user.id}`, { limit: 12, windowMs: 60_000 });
    if (!limited.allowed) {
      return json({ error: "Terlalu banyak permintaan. Coba lagi sebentar." }, { status: 429, headers: { ...headers, "Retry-After": String(limited.retryAfter) } });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Body harus JSON" }, { status: 400, headers });
    }
    try {
      const suggestion = await suggestDocumentFields({
        fileName: body?.fileName,
        passages: body?.passages,
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
      });
      return json({ suggestion }, { headers });
    } catch (error) {
      console.warn("document-suggest:", error.message);
      return json({ suggestion: null }, { headers });
    }
  }

  if (path === "/admin/documents" && method === "POST") {
    if (!can(assignment, "upload")) return json({ error: "Tidak berwenang mengunggah" }, { status: 403, headers });
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Body harus JSON" }, { status: 400, headers });
    }
    const check = checkUpload(body);
    if (!check.ok) return json({ error: check.errors.join(" ") }, { status: 400, headers });

    if (check.value.targetId) {
      const target = await getDocument(db, check.value.targetId);
      if (!target) return json({ error: "Dokumen yang dituju tidak ditemukan." }, { status: 400, headers });
      // "Perbarui Versi" hanya masuk akal untuk dokumen yang sedang berlaku:
      // draf yang belum divalidasi tidak bisa "menjadi tidak berlaku lagi".
      if (check.value.method === "versi" && target.status !== "ready") {
        return json({ error: "Dokumen yang diperbarui harus berstatus Tervalidasi & Aktif." }, { status: 400, headers });
      }
    }

    const created = await createDocument(db, user.email, check.value);
    // Halaman dokumen langsung diindeks untuk pencarian semantik; gagal pun unggahan tetap berhasil.
    await background(ctx, indexDocument(env, created.id));
    return json({ ...created, warnings: check.warnings }, { status: 201, headers });
  }

  const match = /^\/admin\/documents\/([\w-]+)(?:\/(file|validate|rag|expire|reprocess|details))?$/.exec(path);
  if (!match) return json({ error: "Rute tidak dikenal" }, { status: 404, headers });
  const [, id, action] = match;

  const doc = await getDocument(db, id);
  if (!doc) return json({ error: "Dokumen tidak ditemukan" }, { status: 404, headers });

  if (action === "file" && method === "PUT") {
    if (!can(assignment, "upload")) return json({ error: "Tidak berwenang mengunggah" }, { status: 403, headers });
    if (doc.bundled) return json({ error: "Dokumen bawaan tidak bisa diganti" }, { status: 400, headers });
    if (!env.sapa_upi_files) return json({ error: "Penyimpanan berkas belum dikonfigurasi" }, { status: 503, headers });

    const declared = Number(request.headers.get("content-length")) || 0;
    if (declared > MAX_FILE_BYTES) return json({ error: "Berkas terlalu besar" }, { status: 413, headers });

    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_FILE_BYTES) return json({ error: "Berkas terlalu besar" }, { status: 413, headers });
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
      return json({ error: "Berkas bukan PDF" }, { status: 400, headers });
    }

    await env.sapa_upi_files.put(fileKey(id), bytes);
    await setFile(db, id, `/files/${id}`);
    await audit(db, user.email, "unggah-berkas", id, `${bytes.byteLength} byte`);
    return json({ ok: true, file: `/files/${id}` }, { headers });
  }

  if (action === "reprocess" && method === "POST") {
    if (!can(assignment, "upload")) return json({ error: "Tidak berwenang memproses ulang" }, { status: 403, headers });
    if (doc.bundled) return json({ error: "Dokumen bawaan tidak bisa diproses ulang" }, { status: 400, headers });
    if (!["parse_failed", "validating"].includes(doc.status)) {
      return json({ error: "Hanya dokumen yang belum divalidasi yang bisa diproses ulang" }, { status: 409, headers });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Body harus JSON" }, { status: 400, headers });
    }
    const result = await replacePassages(db, user.email, id, Array.isArray(body?.passages) ? body.passages : []);
    if (!result.ok) return json({ error: result.errors.join(" ") }, { status: 400, headers });
    await background(ctx, indexDocument(env, id));
    return json(result, { headers });
  }

  if (action === "details" && method === "POST") {
    const mine = doc.uploadedBy === user.email;
    if (!can(assignment, "manage") && !(can(assignment, "upload") && mine)) {
      return json({ error: "Tidak berwenang mengubah dokumen ini" }, { status: 403, headers });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Body harus JSON" }, { status: 400, headers });
    }
    const check = checkDetails(body);
    if (!check.ok) return json({ error: check.errors.join(" ") }, { status: 400, headers });
    const result = await updateDocumentDetails(db, user.email, id, check.value);
    if (!result.ok) {
      return json(
        { error: result.reason === "bawaan" ? "Dokumen bawaan tidak bisa diubah" : "Tidak ditemukan" },
        { status: result.reason === "bawaan" ? 400 : 404, headers },
      );
    }
    return json({ ok: true }, { headers });
  }

  if (action === "validate" && method === "POST") {
    if (!can(assignment, "review")) return json({ error: "Tidak berwenang memvalidasi" }, { status: 403, headers });
    if (!doc.file) return json({ error: "Berkas belum diunggah" }, { status: 400, headers });
    const ok = await validateDocument(db, user.email, id);
    return json({ ok }, { status: ok ? 200 : 409, headers });
  }

  if (action === "rag" && method === "POST") {
    if (!can(assignment, "review")) return json({ error: "Tidak berwenang mengubah RAG" }, { status: 403, headers });
    let body = {};
    try {
      body = await request.json();
    } catch {
      /* dianggap kosong */
    }
    const ok = await setRag(db, user.email, id, Boolean(body.active));
    return json({ ok }, { status: ok ? 200 : 409, headers });
  }

  if (action === "expire" && method === "POST") {
    if (!can(assignment, "manage")) return json({ error: "Hanya admin" }, { status: 403, headers });
    const ok = await expireDocument(db, user.email, id);
    return json({ ok }, { status: ok ? 200 : 404, headers });
  }

  if (!action && method === "DELETE") {
    const mine = doc.uploadedBy === user.email;
    if (!can(assignment, "manage") && !(can(assignment, "upload") && mine)) {
      return json({ error: "Tidak berwenang menghapus" }, { status: 403, headers });
    }
    // Vektornya dihapus lebih dulu: id-nya disusun dari nomor halaman yang masih tercatat di tabel passages.
    if (!doc.bundled) await removeDocumentVectors(env, id);
    const result = await deleteDocument(db, user.email, id);
    if (!result.ok) {
      return json(
        { error: result.reason === "bawaan" ? "Dokumen bawaan tidak bisa dihapus" : "Tidak ditemukan" },
        { status: result.reason === "bawaan" ? 400 : 404, headers },
      );
    }
    await env.sapa_upi_files?.delete(fileKey(id));
    return json({ ok: true }, { headers });
  }

  return json({ error: "Metode tidak didukung" }, { status: 405, headers });
}

/* ------------------------------------------------------------ rute publik */

/** Dokumen unggahan yang sedang berlaku, untuk halaman Files. */
export async function handlePublicDocuments(request, env, cors) {
  const docs = (await listDocuments(env.sapa_upi_kb)).filter((doc) => !doc.bundled && PUBLIC_STATUSES.has(doc.status));
  const origin = new URL(request.url).origin;

  return json(
    {
      documents: docs.map((doc) => ({
        id: doc.id,
        title: doc.title,
        owner: doc.owner,
        reference: doc.reference,
        period: doc.period,
        kind: doc.kind,
        pages: doc.pages,
        sizeBytes: doc.sizeBytes,
        updatedAt: doc.updatedAt,
        file: `${origin}/files/${doc.id}`,
      })),
    },
    { headers: cors },
  );
}

/**
 * Isi sebuah berkas unggahan. Dokumen yang sedang berlaku terbuka untuk siapa
 * pun; draf dan dokumen yang tidak berlaku hanya terbuka bagi pengelola.
 */
export async function handleFile(request, env, cors, id) {
  const db = env.sapa_upi_kb;
  const doc = await getDocument(db, id);
  if (!doc || doc.bundled) return json({ error: "Tidak ditemukan" }, { status: 404, headers: cors });

  if (!PUBLIC_STATUSES.has(doc.status)) {
    const { staff } = await staffFrom(db, request);
    if (!staff) return json({ error: "Tidak ditemukan" }, { status: 404, headers: cors });
  }

  const bytes = await env.sapa_upi_files?.get(fileKey(id), "arrayBuffer");
  if (!bytes) return json({ error: "Berkas belum diunggah" }, { status: 404, headers: cors });

  return new Response(bytes, {
    headers: {
      ...cors,
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${id}.pdf"`,
      "cache-control": PUBLIC_STATUSES.has(doc.status) ? "public, max-age=300" : "private, no-store",
    },
  });
}
