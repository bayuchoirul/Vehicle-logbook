import test from "node:test";
import assert from "node:assert/strict";
import { parseNumericInput, validateNumericInput } from "../js/utils/format.js";

test("accepts a comma decimal separator from a phone keyboard", () => {
  assert.equal(parseNumericInput("3,7"), 3.7);
  assert.equal(parseNumericInput("12,5"), 12.5);
});

test("accepts a dot decimal separator from a desktop keyboard", () => {
  assert.equal(parseNumericInput("3.7"), 3.7);
  assert.equal(parseNumericInput("12.5"), 12.5);
});

test("resolves mixed separators by treating the last one as decimal", () => {
  assert.equal(parseNumericInput("1.234,56"), 1234.56);
  assert.equal(parseNumericInput("1,234.56"), 1234.56);
});

test("treats repeated separators as thousands grouping", () => {
  assert.equal(parseNumericInput("1.234.567"), 1234567);
  assert.equal(parseNumericInput("1,234,567"), 1234567);
});

test("reads the Indonesian thousands form and a currency prefix", () => {
  assert.equal(parseNumericInput("53.000"), 53000);
  assert.equal(parseNumericInput("Rp 53.000"), 53000);
  assert.equal(parseNumericInput("Rp. 53.000"), 53000);
});

test("rejects malformed grouping instead of guessing", () => {
  assert.ok(Number.isNaN(parseNumericInput("1,2,3")));
  assert.ok(Number.isNaN(parseNumericInput("12,5o")));
  assert.ok(Number.isNaN(parseNumericInput(".")));
  assert.ok(Number.isNaN(parseNumericInput("-")));
});

test("returns the fallback for empty and non-numeric input", () => {
  assert.equal(parseNumericInput("", 3.7), 3.7);
  assert.equal(parseNumericInput("   ", 3.7), 3.7);
  assert.equal(parseNumericInput(null, 3.7), 3.7);
  assert.equal(parseNumericInput(undefined, 3.7), 3.7);
  assert.equal(parseNumericInput("abc", 0), 0);
  assert.equal(parseNumericInput(NaN, 5), 5);
});

test("keeps zero and negative values parseable so validation can reject them", () => {
  assert.equal(parseNumericInput("0"), 0);
  assert.equal(parseNumericInput("-5"), -5);
});

test("validateNumericInput rejects empty, NaN, negative and zero", () => {
  assert.equal(validateNumericInput("", { label: "Liter" }).error, "Liter wajib diisi.");
  assert.equal(validateNumericInput("abc", { label: "Liter" }).error, "Liter harus berupa angka.");
  assert.equal(
    validateNumericInput("-2", { label: "Liter" }).error,
    "Liter tidak boleh negatif."
  );
  assert.equal(
    validateNumericInput("0", { label: "Liter" }).error,
    "Liter harus lebih dari 0."
  );
});

test("validateNumericInput allows zero where it is meaningful", () => {
  const result = validateNumericInput("0", { label: "Odometer", allowZero: true });
  assert.equal(result.ok, true);
  assert.equal(result.value, 0);
});

test("validateNumericInput enforces max so a misread thousands form fails loudly", () => {
  const result = validateNumericInput("3.700", { label: "Liter", max: 200 });
  assert.equal(result.ok, false);
  assert.equal(result.value, 3700);
  assert.match(result.error, /maksimal 200/);
});

test("validateNumericInput returns the parsed value on success", () => {
  const result = validateNumericInput("3,7", { label: "Liter", max: 200 });
  assert.deepEqual(result, { ok: true, value: 3.7, error: "" });
});
