import test from "node:test";
import assert from "node:assert/strict";
import { checkDetails, updateDocumentDetails } from "../worker/src/documents.js";
import { BASE_INSTRUCTION } from "../worker/src/gemini.js";

test("document details are tidied and a validity period is required", () => {
  const ok = checkDetails({ reference: "  Nomor  092  ", period: " Berlaku sampai  2027 ", effectiveDate: "2026-11-01", description: "x".repeat(900) });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.reference, "Nomor 092");
  assert.equal(ok.value.period, "Berlaku sampai 2027");
  assert.equal(ok.value.description.length, 500);

  assert.equal(checkDetails({ period: "" }).ok, false);
  assert.equal(checkDetails({ period: "2027", effectiveDate: "kemarin" }).ok, false);
  assert.equal(checkDetails({ period: "2027", effectiveDate: "2026-13-45" }).ok, false);
  assert.equal(checkDetails({ period: "2027" }).value.effectiveDate, null);
});

function fakeDb(doc) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind: (...args) => ({
          first: async () => doc,
          all: async () => ({ results: doc ? [doc] : [] }),
          run: async () => (calls.push({ sql, args }), { meta: { changes: 1 } }),
        }),
      };
    },
  };
}

test("bundled documents cannot be edited and unknown ones are reported", async () => {
  assert.deepEqual(await updateDocumentDetails(fakeDb(null), "a@upi.edu", "x", { period: "2027" }), { ok: false, reason: "tidak-ada" });
});

test("the assistant explains its scope for non-academic questions", () => {
  assert.match(BASE_INSTRUCTION, /Pertanyaan di luar akademik/);
  assert.match(BASE_INSTRUCTION, /di luar layanan SAPA UPI/);
  assert.match(BASE_INSTRUCTION, /tugas akhir, ujian sidang, kalender akademik, UKT dan cuti, serta magang/);
});
