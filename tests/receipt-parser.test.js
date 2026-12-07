import test from "node:test";
import assert from "node:assert/strict";
import {
  detectReceiptKind,
  normalizeReceiptText,
  parseFuelReceipt,
  parseReceipt,
  parseReceiptDate,
  parseReceiptNumber,
  parseWorkshopReceipt
} from "../js/utils/receipt-parser.js";

const SPBU_RECEIPT = `
PERTAMINA
SPBU 34.165.09
JL RAYA BOGOR KM 25
07/12/2026 14:32
PERTAMAX
HARGA/LITER : 15.950
VOLUME : 2,21 L
TOTAL BAYAR : 35.250
ODO : 53.120 KM
`;

const WORKSHOP_RECEIPT = `
BENGKEL MOTOR JAYA
Jl. Solo No. 12
Nota #0012
07/12/2026
Ganti Oli Mesin MPX2
Oli Gardan
Total : 85.000
Odo : 53.120
`;

test("parseReceiptNumber handles Indonesian thousands and decimal separators", () => {
  assert.equal(parseReceiptNumber("35.000"), 35000);
  assert.equal(parseReceiptNumber("Rp 35.250,00"), 35250);
  assert.equal(parseReceiptNumber("2,21"), 2.21);
  assert.equal(parseReceiptNumber("2.21"), 2.21);
  assert.equal(parseReceiptNumber("1.250.000"), 1250000);
  assert.equal(parseReceiptNumber(""), null);
  assert.equal(parseReceiptNumber("abc"), null);
});

test("normalizeReceiptText collapses OCR noise into clean lines", () => {
  assert.equal(normalizeReceiptText("  TOTAL | 35.000 \r\n\r\n"), "TOTAL 35.000");
});

test("parseReceiptDate reads d/m/y, ISO and named-month dates", () => {
  assert.equal(parseReceiptDate("07/12/2026"), "2026-12-07");
  assert.equal(parseReceiptDate("2026-12-07"), "2026-12-07");
  assert.equal(parseReceiptDate("7 Des 2026"), "2026-12-07");
  assert.equal(parseReceiptDate("tanpa tanggal", "2026-12-07"), "2026-12-07");
});

test("detectReceiptKind separates fuel receipts from workshop notes", () => {
  assert.equal(detectReceiptKind(SPBU_RECEIPT), "fuel");
  assert.equal(detectReceiptKind(WORKSHOP_RECEIPT), "workshop");
  assert.equal(detectReceiptKind(""), "unknown");
});

test("parseFuelReceipt extracts total, price, liters, odometer and brand", () => {
  const parsed = parseFuelReceipt(SPBU_RECEIPT, "2026-12-07");

  assert.equal(parsed.kind, "fuel");
  assert.equal(parsed.totalCost, 35250);
  assert.equal(parsed.pricePerLiter, 15950);
  assert.equal(parsed.liters, 2.21);
  assert.equal(parsed.loggedAt, "2026-12-07");
  assert.equal(parsed.odometerKm, 53120);
  assert.equal(parsed.fuelBrand, "Pertamax");
  assert.match(parsed.stationName, /SPBU/);
  assert.equal(parsed.confidence, 100);
});

test("parseFuelReceipt derives liters when only total and price are printed", () => {
  const parsed = parseFuelReceipt(
    `
SPBU PERTAMINA
PERTALITE
HARGA : 10.000
TOTAL : 30.000
`,
    "2026-12-07"
  );

  assert.equal(parsed.totalCost, 30000);
  assert.equal(parsed.pricePerLiter, 10000);
  assert.equal(parsed.liters, 3);
});

test("parseWorkshopReceipt extracts total, workshop, title and category", () => {
  const parsed = parseWorkshopReceipt(WORKSHOP_RECEIPT, "2026-12-07");

  assert.equal(parsed.kind, "workshop");
  assert.equal(parsed.totalCost, 85000);
  assert.equal(parsed.odometerKm, 53120);
  assert.equal(parsed.workshopName, "BENGKEL MOTOR JAYA");
  assert.equal(parsed.title, "Ganti Oli Mesin MPX2");
  assert.equal(parsed.category, "oil_change");
  assert.equal(parsed.loggedAt, "2026-12-07");
});

test("parseWorkshopReceipt maps CVT and brake notes to the right category", () => {
  const cvt = parseWorkshopReceipt("AHASS\nServis CVT Roller\nTotal : 120.000", "2026-12-07");
  assert.equal(cvt.category, "cvt_belt");

  const brakes = parseWorkshopReceipt("Bengkel\nKampas Rem Depan\nTotal : 65.000", "2026-12-07");
  assert.equal(brakes.category, "brakes");
});

test("parseReceipt dispatches by detected kind and returns null when unknown", () => {
  assert.equal(parseReceipt(SPBU_RECEIPT, "2026-12-07")?.kind, "fuel");
  assert.equal(parseReceipt(WORKSHOP_RECEIPT, "2026-12-07")?.kind, "workshop");
  assert.equal(parseReceipt("qwerty", "2026-12-07"), null);
});
