import test from "node:test";
import assert from "node:assert/strict";
import { EMBED_DIMENSIONS, embedTexts, fuseRankings, indexPassages, passageEmbeddingText, passageVectorId, semanticPassages } from "../worker/src/vectors.js";
import { searchPassages } from "../worker/src/documents.js";

const vec = (n) => Array.from({ length: EMBED_DIMENSIONS }, () => n);
const fakeAi = (calls = []) => ({
  async run(model, input) {
    calls.push({ model, count: input.text.length });
    return { data: input.text.map((_, i) => vec(i)) };
  },
});

test("a page is embedded with its document title for context, and capped", () => {
  const text = passageEmbeddingText("Peraturan Rektor 38", "  Satu SKS   setara 45 jam. ");
  assert.equal(text, "Peraturan Rektor 38\nSatu SKS setara 45 jam.");
  assert.ok(passageEmbeddingText("t", "x".repeat(9000)).length <= 2000);
  assert.equal(passageVectorId("buku-panduan", 16), "p:buku-panduan:16");
});

test("texts are embedded in batches and the vectors keep their order", async () => {
  const calls = [];
  const vectors = await embedTexts(fakeAi(calls), Array.from({ length: 40 }, (_, i) => `t${i}`));
  assert.equal(vectors.length, 40);
  assert.deepEqual(calls.map((call) => call.count), [16, 16, 8]);
  assert.equal(calls[0].model, "@cf/baai/bge-m3");
  await assert.rejects(embedTexts({ run: async () => ({ data: [] }) }, ["a"]), /bentuk jawaban/);
});

test("rank fusion lifts what both lists agree on and needs no comparable scores", () => {
  assert.deepEqual(fuseRankings([["a", "b", "c"], ["c", "d", "a"]], 3), ["a", "c", "b"]);
  assert.deepEqual(fuseRankings([["a"], []], 5), ["a"]);
  assert.deepEqual(fuseRankings([[], []], 5), []);
  assert.equal(fuseRankings([["a", "b", "c", "d"]], 2).length, 2);
});

test("semantic search returns pages by meaning, and never throws when the service is down", async () => {
  const env = {
    AI: fakeAi(),
    VECTORIZE: {
      async query(vector, options) {
        assert.equal(vector.length, EMBED_DIMENSIONS);
        assert.equal(options.topK, 4);
        return { matches: [
          { id: "p:a:3", score: 0.9, metadata: { documentId: "a", page: 3 } },
          { id: "bad", score: 0.8, metadata: {} },
          { id: "p:b:7", score: 0.7, metadata: { documentId: "b", page: "7" } },
        ] };
      },
    },
  };
  assert.deepEqual(await semanticPassages(env, "boleh kuliah di kampus lain", { limit: 4 }), [
    { documentId: "a", page: 3, score: 0.9 },
    { documentId: "b", page: 7, score: 0.7 },
  ]);
  assert.deepEqual(await semanticPassages({ AI: env.AI }, "x"), [], "no Vectorize binding");
  assert.deepEqual(await semanticPassages(env, "   "), [], "empty question");
  const broken = { AI: { run: async () => { throw new Error("quota"); } }, VECTORIZE: env.VECTORIZE };
  assert.deepEqual(await semanticPassages(broken, "x"), [], "an AI failure falls back to keyword search");
});

test("indexing embeds every usable page and upserts them under stable ids", async () => {
  const rows = [
    { document_id: "buku-panduan", page: 1, body: "Halaman satu", title: "Buku Panduan" },
    { document_id: "buku-panduan", page: 2, body: "Halaman dua", title: "Buku Panduan" },
  ];
  const upserts = [];
  const env = {
    AI: fakeAi(),
    sapa_upi_kb: { prepare: () => ({ all: async () => ({ results: rows }) }) },
    VECTORIZE: { upsert: async (items) => upserts.push(...items) },
  };
  assert.deepEqual(await indexPassages(env), { indexed: 2, total: 2 });
  assert.deepEqual(upserts.map((item) => item.id), ["p:buku-panduan:1", "p:buku-panduan:2"]);
  assert.deepEqual(upserts[0].metadata, { documentId: "buku-panduan", page: 1 });
});

test("passages found only by meaning are fetched and ranked together with keyword hits", async () => {
  const bodies = { "doc-a:2": "Teks halaman dua dokumen A", "doc-b:5": "Teks halaman lima dokumen B" };
  const doc = (id) => ({ id, title: `Dokumen ${id}`, owner: "UPI", reference: id, period: "2026", kind: "PDF", pages: 9, file: `./dokumen/${id}.pdf`, status: "ready", ragActive: true, bundled: 1 });
  const db = {
    prepare(sql) {
      return {
        bind: (...args) => ({
          all: async () => (/MATCH/.test(sql) ? { results: [{ document_id: "doc-a", page: 2, body: bodies["doc-a:2"] }] } : { results: [] }),
          first: async () => (/document_id = \? AND page = \?/.test(sql) ? { document_id: args[0], page: args[1], body: bodies[`${args[0]}:${args[1]}`] } : null),
        }),
        all: async () => ({ results: [doc("doc-a"), doc("doc-b")].map((d) => ({ ...d, size_bytes: 1, rag_active: 1, uploaded_by: null, validated_by: null, created_at: "", updated_at: "" })) }),
      };
    },
  };
  const found = await searchPassages(db, "jam belajar satu sks", { limit: 3, origin: "https://x", semantic: [{ documentId: "doc-b", page: 5 }, { documentId: "doc-a", page: 2 }] });
  const ids = found.map((entry) => entry.id);
  assert.ok(ids.includes("p:doc-b:5"), "a page only the embeddings found is included");
  assert.equal(ids[0], "p:doc-a:2", "the page both searches agree on ranks first");
});

import { readFile } from "node:fs/promises";
import { indexDocument, removeDocumentVectors } from "../worker/src/vectors.js";

function envWith(rows, extra = {}) {
  const upserts = [];
  const deleted = [];
  const asked = [];
  return {
    upserts,
    deleted,
    asked,
    env: {
      AI: fakeAi(),
      sapa_upi_kb: { prepare: () => ({ bind: (...args) => ({ all: async () => (asked.push(args), { results: rows }) }) }) },
      VECTORIZE: { upsert: async (items) => upserts.push(...items), deleteByIds: async (ids) => deleted.push(...ids) },
      ...extra,
    },
  };
}

test("a newly saved document is indexed on its own, from its own pages only", async () => {
  const rows = [{ document_id: "surat-x", page: 1, body: "Isi surat", title: "Surat X" }, { document_id: "surat-x", page: 2, body: "Lanjutan", title: "Surat X" }];
  const { env, upserts, asked } = envWith(rows);
  assert.deepEqual(await indexDocument(env, "surat-x"), { indexed: 2 });
  assert.deepEqual(asked[0], ["surat-x"], "only that document's pages are read");
  assert.deepEqual(upserts.map((item) => item.id), ["p:surat-x:1", "p:surat-x:2"]);
});

test("indexing never breaks the upload: no binding is a no-op and a failure is reported, not thrown", async () => {
  assert.deepEqual(await indexDocument({}, "x"), { indexed: 0, skipped: true });
  assert.deepEqual(await indexDocument(envWith([]).env, ""), { indexed: 0, skipped: true });
  const { env } = envWith([{ document_id: "d", page: 1, body: "b", title: "t" }], { AI: { run: async () => { throw new Error("quota") } } });
  assert.deepEqual(await indexDocument(env, "d"), { indexed: 0, error: true });
});

test("deleting a document removes its vectors by the pages still recorded", async () => {
  const { env, deleted } = envWith([{ page: 1 }, { page: 2 }, { page: 5 }]);
  assert.deepEqual(await removeDocumentVectors(env, "surat-x"), { removed: 3 });
  assert.deepEqual(deleted, ["p:surat-x:1", "p:surat-x:2", "p:surat-x:5"]);
  assert.deepEqual(await removeDocumentVectors({ sapa_upi_kb: env.sapa_upi_kb }, "x"), { removed: 0, skipped: true });
  const failing = { ...env, VECTORIZE: { deleteByIds: async () => { throw new Error("down") } } };
  assert.deepEqual(await removeDocumentVectors(failing, "x"), { removed: 0, error: true });
});

test("the admin flows keep the vector index in step with the documents", async () => {
  const admin = await readFile(new URL("../worker/src/admin.js", import.meta.url), "utf8");
  assert.match(admin, /background\(ctx, indexDocument\(env, created\.id\)\)/, "upload indexes the new pages");
  assert.match(admin, /background\(ctx, indexDocument\(env, id\)\)/, "reprocessing re-indexes");
  assert.ok(admin.indexOf("removeDocumentVectors(env, id)") < admin.indexOf("await deleteDocument(db, user.email, id)"), "vectors go before the page rows they are named after");
});
