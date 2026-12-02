/**
 * Pencarian semantik (Cloudflare Vectorize + embedding Workers AI) untuk halaman dokumen.
 *
 * Pencarian kata kunci (FTS5) gagal bila pertanyaan memakai kata yang berbeda dari teks dokumen
 * ("uang kuliah" lawan "UKT", "libur" lawan "cuti"). Embedding menangkap maknanya: pertanyaan dan tiap
 * halaman diubah menjadi vektor, dan halaman dengan vektor terdekat ditemukan. Hasilnya digabung dengan
 * hasil FTS5 (reciprocal rank fusion), tidak menggantikannya: nomor, singkatan, dan nama diri tetap
 * paling andal dicari lewat kata kunci.
 *
 * Semuanya gagal-ke-aman: bila Vectorize atau Workers AI tidak terjangkau, pencarian jalan dengan FTS5 saja.
 */

export const EMBED_MODEL = "@cf/baai/bge-m3";
export const EMBED_DIMENSIONS = 1024;
const EMBED_BATCH = 16;
const MAX_EMBED_CHARS = 2000;
const UPSERT_BATCH = 100;
const RRF_K = 60;
/** Kemiripan cosine minimum agar sebuah halaman dianggap berkaitan; di bawahnya pertanyaan dianggap tidak punya padanan. */
export const MIN_SEMANTIC_SCORE = 0.5;

/** Teks yang di-embed untuk sebuah halaman: judul dokumen memberi konteks, lalu awal halamannya. */
export function passageEmbeddingText(title, body) {
  return `${title}\n${String(body ?? "").replace(/\s+/g, " ").trim()}`.slice(0, MAX_EMBED_CHARS);
}

/** Id vektor sebuah halaman; sama dengan id topik sementara halaman di alur jawaban ("p:<dokumen>:<halaman>"). */
export const passageVectorId = (documentId, page) => `p:${documentId}:${page}`;

/** Vektor untuk satu atau beberapa teks. Mengembalikan daftar vektor, urutannya sama dengan masukan. */
export async function embedTexts(ai, texts) {
  const out = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const result = await ai.run(EMBED_MODEL, { text: texts.slice(i, i + EMBED_BATCH) });
    const vectors = result?.data;
    if (!Array.isArray(vectors) || vectors.length !== texts.slice(i, i + EMBED_BATCH).length) {
      throw new Error("embedding: bentuk jawaban tidak dikenal");
    }
    out.push(...vectors);
  }
  return out;
}

/**
 * Gabungkan dua daftar peringkat (id), masing-masing urut dari yang terbaik, dengan reciprocal rank fusion:
 * id yang tinggi di salah satu daftar, apalagi di keduanya, naik. Tidak butuh skor yang sebanding antar daftar.
 */
export function fuseRankings(lists, limit) {
  const score = new Map();
  for (const list of lists) {
    list.forEach((id, index) => score.set(id, (score.get(id) ?? 0) + 1 / (RRF_K + index + 1)));
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}

/**
 * Halaman yang paling dekat maknanya dengan pertanyaan: [{ documentId, page }] urut dari yang terdekat.
 * Mengembalikan daftar kosong (tidak melempar) bila Vectorize atau Workers AI tidak tersedia.
 */
export async function semanticPassages(env, question, { limit = 6, minScore = MIN_SEMANTIC_SCORE } = {}) {
  if (!env?.VECTORIZE || !env?.AI || !String(question ?? "").trim()) return [];
  try {
    const [vector] = await embedTexts(env.AI, [String(question).slice(0, 500)]);
    const result = await env.VECTORIZE.query(vector, { topK: limit, returnMetadata: "all" });
    return (result?.matches ?? [])
      .map((match) => ({ documentId: match.metadata?.documentId, page: Number(match.metadata?.page), score: match.score }))
      .filter((hit) => hit.documentId && Number.isInteger(hit.page) && hit.score >= minScore);
  } catch (error) {
    console.warn("vectorize: pencarian semantik gagal —", String(error?.message ?? error).slice(0, 160));
    return [];
  }
}

/**
 * Isi indeks dari tabel passages: tiap halaman di-embed dan di-upsert. Aman diulang (id sama menimpa).
 * Hanya dipanggil dari rute pengindeksan mode dev, bukan dari permintaan pengguna.
 */
export async function indexPassages(env, { onProgress } = {}) {
  const { results } = await env.sapa_upi_kb
    .prepare(
      `SELECT p.document_id, p.page, p.body, d.title
         FROM passages p JOIN documents d ON d.id = p.document_id
        WHERE d.status = 'ready' AND d.rag_active = 1
        ORDER BY p.document_id, p.page`,
    )
    .all();

  let indexed = 0;
  for (let i = 0; i < results.length; i += UPSERT_BATCH) {
    const batch = results.slice(i, i + UPSERT_BATCH);
    const vectors = await embedTexts(env.AI, batch.map((row) => passageEmbeddingText(row.title, row.body)));
    await env.VECTORIZE.upsert(
      batch.map((row, index) => ({
        id: passageVectorId(row.document_id, row.page),
        values: vectors[index],
        metadata: { documentId: row.document_id, page: row.page },
      })),
    );
    indexed += batch.length;
    onProgress?.(indexed, results.length);
  }
  return { indexed, total: results.length };
}

/**
 * Indeks satu dokumen: dipanggil otomatis setelah halaman sebuah dokumen disimpan (unggah, proses ulang).
 * Halaman dokumen yang belum divalidasi ikut diindeks tanpa bahaya: pencarian menyaring hasilnya dengan
 * `isUsable` saat membaca, jadi hanya dokumen yang tervalidasi dan RAG-nya menyala yang pernah dipakai menjawab.
 * Tidak pernah melempar: gagal mengindeks tidak boleh menggagalkan unggahan, dan halamannya tetap
 * ditemukan lewat kata kunci.
 */
export async function indexDocument(env, documentId) {
  if (!env?.VECTORIZE || !env?.AI || !env?.sapa_upi_kb || !documentId) return { indexed: 0, skipped: true };
  try {
    const { results } = await env.sapa_upi_kb
      .prepare(
        `SELECT p.document_id, p.page, p.body, d.title
           FROM passages p JOIN documents d ON d.id = p.document_id
          WHERE p.document_id = ? ORDER BY p.page`,
      )
      .bind(documentId)
      .all();
    const rows = results ?? [];
    for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
      const batch = rows.slice(i, i + UPSERT_BATCH);
      const vectors = await embedTexts(env.AI, batch.map((row) => passageEmbeddingText(row.title, row.body)));
      await env.VECTORIZE.upsert(
        batch.map((row, index) => ({
          id: passageVectorId(row.document_id, row.page),
          values: vectors[index],
          metadata: { documentId: row.document_id, page: row.page },
        })),
      );
    }
    return { indexed: rows.length };
  } catch (error) {
    console.warn("vectorize: gagal mengindeks dokumen —", documentId, String(error?.message ?? error).slice(0, 160));
    return { indexed: 0, error: true };
  }
}

/**
 * Hapus vektor satu dokumen. Harus dipanggil SEBELUM halaman dokumennya dihapus dari tabel passages,
 * karena id vektor disusun dari nomor halaman yang tercatat di sana. Tidak pernah melempar.
 */
export async function removeDocumentVectors(env, documentId) {
  if (!env?.VECTORIZE || !env?.sapa_upi_kb || !documentId) return { removed: 0, skipped: true };
  try {
    const { results } = await env.sapa_upi_kb.prepare("SELECT page FROM passages WHERE document_id = ?").bind(documentId).all();
    const ids = (results ?? []).map((row) => passageVectorId(documentId, row.page));
    for (let i = 0; i < ids.length; i += UPSERT_BATCH) await env.VECTORIZE.deleteByIds(ids.slice(i, i + UPSERT_BATCH));
    return { removed: ids.length };
  } catch (error) {
    console.warn("vectorize: gagal menghapus vektor —", documentId, String(error?.message ?? error).slice(0, 160));
    return { removed: 0, error: true };
  }
}
