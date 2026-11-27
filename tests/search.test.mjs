import test from "node:test";
import assert from "node:assert/strict";

import { knowledgeBase } from "../data/knowledge-base.js";
import { normalizeText, searchByContent, searchKnowledgeBase, stem } from "../lib/search.js";
import { clarifyQuestion, isClarifiable, splitSentences } from "../lib/clarify.js";

test("normalizeText removes punctuation, casing, and repeated whitespace", () => {
  assert.equal(
    normalizeText("  Bagaimana Cara Daftar SIDANG?!  "),
    "bagaimana cara daftar sidang",
  );
});

test("exact academic question returns the matching knowledge entry", () => {
  const result = searchKnowledgeBase(
    "Apa saja persyaratan pendaftaran sidang?",
    knowledgeBase,
  );

  assert.equal(result.status, "match");
  assert.equal(result.best.entry.id, "sidang-syarat-skripsi");
});

test("informal TA wording resolves to a Tugas Akhir topic", () => {
  const result = searchKnowledgeBase("Gimana mulai TA?", knowledgeBase);

  assert.equal(result.status, "match");
  assert.equal(result.best.entry.category, "Tugas Akhir");
});

test("empty input returns empty without a best result", () => {
  const result = searchKnowledgeBase("   ", knowledgeBase);

  assert.deepEqual(result, {
    status: "empty",
    best: null,
    alternatives: [],
  });
});

test("unrelated input returns none", () => {
  const result = searchKnowledgeBase("Di mana beli tiket konser?", knowledgeBase);

  assert.equal(result.status, "none");
  assert.equal(result.best, null);
  assert.deepEqual(result.alternatives, []);
});

test("a bare sidang query returns close topic suggestions", () => {
  // Several entries answer "sidang": the requirements, how it is run, the
  // result categories. One word does not choose between them.
  const result = searchKnowledgeBase("sidang", knowledgeBase);
  const suggestedIds = result.alternatives.map(({ entry }) => entry.id);

  assert.equal(result.status, "ambiguous");
  assert.ok(suggestedIds.length >= 2, "expected more than one close topic");
  assert.ok(
    suggestedIds.every((id) => knowledgeBase.some((entry) => entry.id === id)),
    "suggestions must be real entries",
  );
});

test("a question naming the sidang wins over the thesis topic it mentions", () => {
  // "skripsi" expands to "tugas akhir", which used to outweigh "sidang" purely
  // by producing more tokens and by repeating across the entry's sample
  // questions and synonym list.
  for (const query of [
    "Apa saja syarat mendaftar sidang skripsi?",
    "syarat sidang skripsi apa aja",
    "mau daftar sidang skripsi gimana",
  ]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.equal(result.best.entry.id, "sidang-syarat-skripsi", `wrong topic for: ${query}`);
  }
});

test("asking about starting the thesis lands on the Tugas Akhir topic", () => {
  for (const query of ["mau mulai skripsi mulai dari mana", "Apa syarat mengambil skripsi?"]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.equal(
      result.best.entry.id,
      "skripsi-syarat-mengambil",
      `wrong topic for: ${query}`,
    );
  }
});

test("a question these documents do not cover is refused, not force-matched", () => {
  // The source documents say nothing about attendance or scholarships. (Tuition and program transfer
  // and academic leave used to be here too; the 2026 circulars now cover both.)
  // A weak coincidental overlap must not be served as an answer.
  for (const query of [
    "Berapa minimal kehadiran kuliah?",
    "jam buka kantin",
    "tarif parkir motor kampus",
    "beasiswa apa saja",
  ]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.equal(result.status, "none", `should not have matched: ${query}`);
  }
});

test("stem lets official wording and student shorthand meet", () => {
  // Documents say "persyaratan pendaftaran"; students type "syarat daftar".
  assert.equal(stem("persyaratan"), stem("syarat"));
  assert.equal(stem("pendaftaran"), stem("daftar"));
  assert.equal(stem("mendaftar"), stem("daftar"));
  assert.equal(stem("kehadiran"), stem("hadir"));
  assert.equal(stem("perkuliahan"), stem("kuliah"));
  assert.equal(stem("kelulusan"), stem("lulus"));

  // and does not chew short words down to nothing
  assert.equal(stem("sidang"), "sidang");
  assert.equal(stem("berkas"), "berkas");
  assert.equal(stem("tugas"), "tugas");
});

test("colloquial phrasing reaches the same entry as the formal question", () => {
  const pairs = [
    ["Bagaimana cara mengganti dosen pembimbing skripsi?", "gimana ganti pembimbing"],
    ["Bagaimana aturan penggunaan AI dalam skripsi?", "boleh pakai ai ga buat skripsi"],
    ["Apa ketentuan berpakaian saat seminar hasil?", "pakaian semhas gimana"],
  ];

  for (const [formal, casual] of pairs) {
    assert.equal(
      searchKnowledgeBase(casual, knowledgeBase).best.entry.id,
      searchKnowledgeBase(formal, knowledgeBase).best.entry.id,
      `casual phrasing diverged: ${casual}`,
    );
  }
});

test("ambiguity is judged on the gap in proportion, not a fixed number of points", () => {
  // Scores scale with how rare the matched words are, so a fixed gap would read
  // as ambiguous for a weak match and decisive for a strong one.
  const broad = searchKnowledgeBase("sidang", knowledgeBase);
  assert.equal(broad.status, "ambiguous");

  const specific = searchKnowledgeBase("Apa saja persyaratan pendaftaran sidang?", knowledgeBase);
  assert.equal(specific.status, "match");
  assert.ok(
    specific.best.score > broad.best.score,
    "a precisely worded question should outscore a bare keyword",
  );
});

test("an entry cannot win by listing one concept several ways", () => {
  // "ta", "skripsi" and "tugas akhir" normalize to the same phrase, so an
  // entry listing several of them must not collect the bonus several times.
  const viaSynonym = searchKnowledgeBase("sidang skripsi", knowledgeBase);
  const viaFullWord = searchKnowledgeBase("sidang tugas akhir", knowledgeBase);

  assert.equal(viaSynonym.best.entry.id, viaFullWord.best.entry.id);
  assert.equal(viaSynonym.best.entry.id, "sidang-syarat-skripsi");
});

test("the glossary lets student slang and spelled-out abbreviations reach the entries their short forms already matched", () => {
  for (const [query, expectedId] of [
    ["dospem saya siapa", "pembimbing-penggantian"],
    ["surat keputusan pembimbing", "pembimbing-skripsi"],
    ["indeks prestasi kumulatif minimal berapa", "skripsi-syarat-mengambil"],
    ["satuan kredit semester minimal", "skripsi-syarat-mengambil"],
  ]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.notEqual(result.status, "none", query);
    assert.equal(result.best.entry.id, expectedId, query);
  }
});

test("TTG is found whether asked by its short or long form, on its own or inside a longer question", () => {
  for (const query of ["apa itu TTG", "gmn jalur akhir TTG", "ketentuan Teknologi Tepat Guna"]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.notEqual(result.status, "none", query);
    assert.match(result.best.entry.id, /^ttg-/, query);
  }
});

test("a fully spelled-out English phrase (\"letter of acceptance\") reaches the LoA topics", () => {
  // It used to lose to its own filler words ("letter", "of", "acceptance") and match
  // nothing. With the longer knowledge base the LoA entries now surface, but two of
  // them tie, so the result is still ambiguous rather than a single decisive match.
  assert.equal(searchKnowledgeBase("loa", knowledgeBase).status, "ambiguous");
  const spelledOut = searchKnowledgeBase("letter of acceptance", knowledgeBase);
  assert.equal(spelledOut.status, "ambiguous");
  assert.match(spelledOut.best.entry.id, /artikel/);
});

test("asking whether a document 'is available' no longer loses to its own question words", () => {
  // Reported: "apakah pedoman karya ilmiah sudah ada di file sapa?" came back
  // empty-handed, even though the bare topic words alone matched fine. "apakah",
  // "ada", "sudah", "tersedia" name no topic of their own, but used to still
  // count toward the ratio of the question matchedTokens had to cover — enough
  // filler words could sink a search that was otherwise on target.
  for (const query of [
    "apakah ada pedoman karya ilmiah",
    "apakah pedoman karya ilmiah sudah ada di file sapa",
    "coba cek apakah dokumen syarat kelulusan bisnis digital tersedia",
  ]) {
    assert.notEqual(searchKnowledgeBase(query, knowledgeBase).status, "none", query);
  }
  // "apakah dokumen itu sudah tersedia" stays "none" — "itu" refers to nothing
  // this function can see, so there is genuinely no topic to go on. That is
  // correct, not a case this fix is meant to touch.
  assert.equal(searchKnowledgeBase("apakah dokumen itu sudah tersedia", knowledgeBase).status, "none");
});

test("naming UPI, the program, or the campus does not sink an otherwise-good match", () => {
  // Reported again, live: "apakah pedoman karya ilmiah UPI sudah ada di file
  // sapa?" still failed even after the question-word fix above — this time
  // "UPI" alone was the one filler word tipping the score under the
  // threshold. Everything in this knowledge base is already about UPI and one
  // program, so these words distinguish nothing (confirmed: zero occurrences
  // in any entry's title/category/keywords/questions).
  // Checked against the actual entry, not just "found something": a generic
  // keyword shared with an unrelated topic (here, "karya" also tagging the
  // Teknologi Tepat Guna entry) can clear the threshold on the WRONG entry,
  // which looks identical to success if only status is asserted.
  for (const query of [
    "apakah pedoman karya tulis UPI tersedia",
    "apakah pedoman karya ilmiah UPI sudah ada di file sapa",
    "pedoman karya ilmiah upi",
  ]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.notEqual(result.status, "none", query);
    assert.equal(result.best.entry.id, "format-penulisan", query);
  }
  // And a normal, specific question naming them still finds the right entry —
  // these words are ignored for scoring, not stripped from meaning entirely.
  const sidang = searchKnowledgeBase("syarat sidang skripsi mahasiswa bisnis digital tasikmalaya", knowledgeBase);
  assert.equal(sidang.status, "match");
  assert.equal(sidang.best.entry.id, "sidang-syarat-skripsi");
});

test("a known limitation: a typo and a missing space together still defeat the match", () => {
  // "pedoma" (missing the final n) stems as if "pe-" were a prefix, leaving
  // garbage ("doma"); "Karyatulis" glued into one word never meets "karya" or
  // "tulis" as separate tokens either. Neither is a filler-word problem — this
  // is the engine's typo/spacing brittleness, a different and harder gap.
  // Covered here, not silently "fixed" by guessing at fuzzy matching tonight.
  assert.equal(searchKnowledgeBase("apakah pedoma Karyatulis sudah ada di file sapa", knowledgeBase).status, "none");
});

/* ---------- kalimat jawaban yang diklik: dicari lewat isi entri ---------- */

test("a sentence from an answer is traced back to the topic whose text contains it", () => {
  const ids = (sentence) => searchByContent(sentence, knowledgeBase).map((entry) => entry.id);

  // Kalimat yang dulu terseret ke "skripsi-syarat-mengambil" oleh kata-kata umum.
  assert.ok(ids("Transkrip dengan jumlah SKS 144 sampai 152 dan tidak ada mata kuliah bernilai E").includes("sidang-syarat-skripsi"));
  // Parafrase AI, bukan kalimat persis dari knowledge base.
  assert.ok(ids("Mengajukan diri kepada dosen pembimbing akademik dengan membawa deskripsi singkat invensi atau ide kamu.").includes("ttg-pengajuan"));
  assert.ok(ids("Font yang dipakai adalah Times New Roman ukuran 12 untuk isi utama").includes("format-penulisan"));
});

test("a sentence too short or unrelated to any topic finds nothing, so the caller falls back", () => {
  assert.deepEqual(searchByContent("Persyaratannya:", knowledgeBase), []);
  assert.deepEqual(searchByContent("", knowledgeBase), []);
  assert.deepEqual(searchByContent("Besok cuaca cerah dan langit biru sekali", knowledgeBase), []);
  assert.deepEqual(searchByContent("kalimat apa saja", []), []);
});

test("content search keeps finding the right topic for the knowledge base's own sentences", () => {
  // Penjaga akurasi: kalau mengedit knowledge base atau mesin pencarian membuat angka ini
  // turun jauh, klik-angka mulai nyasar ke topik lain lagi. Cara lama hanya ~49%.
  let total = 0;
  let first = 0;
  let anywhere = 0;
  for (const entry of knowledgeBase) {
    const sentences = [entry.lead, ...(entry.points ?? [])].flatMap((text) => splitSentences(text)).filter(isClarifiable);
    for (const sentence of sentences) {
      total += 1;
      const hits = searchByContent(sentence, knowledgeBase);
      if (hits[0]?.id === entry.id) first += 1;
      if (hits.some((hit) => hit.id === entry.id)) anywhere += 1;
    }
  }
  assert.ok(total > 100, `terlalu sedikit kalimat untuk diuji: ${total}`);
  assert.ok(first / total >= 0.85, `topik benar di peringkat 1 hanya ${((100 * first) / total).toFixed(1)}%`);
  assert.ok(anywhere / total >= 0.95, `topik benar ada di hasil hanya ${((100 * anywhere) / total).toFixed(1)}%`);
});


test("new abbreviations from the 2026 documents find their topics", () => {
  const cases = [
    ["kapan UTS", "kalender-perkuliahan-ujian"],
    ["jadwal UAS semester ganjil", "kalender-perkuliahan-ujian"],
    ["kapan PRS", "kalender-registrasi"], // both it and irs-perwalian-jadwal list the PRS dates
    ["batas bayar UKT", "ukt-pembayaran-ganjil"],
    ["kapan isi IRS angkatan 2024", "irs-perwalian-jadwal"],
    ["kapan pengisian KRS", "irs-perwalian-jadwal"],
    ["laporan akhir MSIB apa saja", "msib-laporan-akhir"],
    ["format PKS dan IA", "msib-laporan-akhir"],
    ["kapan SNBT", "kalender-penerimaan-s1"],
  ];
  for (const [query, id] of cases) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.notEqual(result.status, "none", query);
    assert.equal(result.best.entry.id, id, query);
  }
});

test("MK and IA are understood as mata kuliah and Implementation of Agreement", () => {
  for (const [query, id] of [
    ["mk apa saja untuk angkatan 2025", "mata-kuliah-ganjil-2026"],
    ["bagaimana kontrak mk agama", "irs-prosedur-prodi"],
    ["apa itu dokumen IA magang", "msib-laporan-akhir"],
  ]) {
    const result = searchKnowledgeBase(query, knowledgeBase);
    assert.notEqual(result.status, "none", query);
    assert.equal(result.best.entry.id, id, query);
  }
});

test("magang questions are answered from the Buku Magang topics, not the MSIB circular", async () => {
  const { searchKnowledgeBase } = await import("../lib/search.js");
  const { knowledgeBase } = await import("../data/knowledge-base.js");
  const top = (q) => searchKnowledgeBase(q, knowledgeBase).best?.entry.id;
  assert.equal(top("kriteria magang"), "magang-bisnis-digital");
  assert.equal(top("syarat magang"), "magang-bisnis-digital");
  assert.equal(top("kriteria penilaian magang"), "magang-konversi-penilaian");
  assert.equal(top("kriteria mitra magang"), "magang-bisnis-digital");
  // Yang memang tentang MSIB tetap ke surat edaran MSIB.
  assert.equal(top("laporan msib"), "msib-laporan-akhir");
  assert.equal(top("kewajiban magang msib"), "msib-laporan-akhir");
});

test("PTESOL questions are answered from the 2025 graduation briefing (475), with the older 400 guide shown as the earlier source", async () => {
  const { searchKnowledgeBase } = await import("../lib/search.js");
  const { knowledgeBase } = await import("../data/knowledge-base.js");
  const { sourceSet } = await import("../lib/source-set.js");
  for (const q of ["nilai minimal PTESOL", "berapa skor ptesol minimal", "skor tesol minimal", "toefl itp minimal berapa"]) {
    const result = searchKnowledgeBase(q, knowledgeBase);
    assert.equal(result.best.entry.id, "ptesol-skor-minimal", q);
  }
  const q = "nilai minimal PTESOL";
  const ranked = [searchKnowledgeBase(q, knowledgeBase).best, ...searchKnowledgeBase(q, knowledgeBase).alternatives].filter(Boolean);
  const sources = sourceSet(ranked.slice(0, 3).map((m) => m.entry), "", q);
  assert.equal(sources[0].entry.id, "ptesol-skor-minimal");
  assert.equal(sources[0].newest, true);
  assert.ok(sources.length >= 2, "the older 400 guide stays visible as the earlier document");
  // Pertanyaan syarat sidang biasa tidak terseret ke topik bahasa Inggris.
  assert.equal(searchKnowledgeBase("apa syarat sidang skripsi", knowledgeBase).best.entry.id, "sidang-syarat-skripsi");
});

test("the PTESOL entry states the 475 minimum and the alternatives from the slide", async () => {
  const { knowledgeBase } = await import("../data/knowledge-base.js");
  const entry = knowledgeBase.find((item) => item.id === "ptesol-skor-minimal");
  const text = [entry.lead, ...entry.points, entry.answer].join(" ");
  for (const fact of ["475", "TOEP 41", "TOEFL ITP 459", "TOEFL iBT 48", "IELTS 5,5", "Duolingo English Test 96", "Balai Bahasa UPI"]) assert.ok(text.includes(fact), fact);
});
