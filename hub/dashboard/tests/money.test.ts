import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { CURRENCY_FORMATS, formatMoney, usd } from "../src/money.ts";

test("negative USD keeps the sign outside the dollar", () => {
  assert.equal(usd(-0.45), "-$0.45");
  assert.equal(usd(0), "$0.00");
  assert.equal(usd(1234.5), "$1,234.50");
  assert.equal(usd(null), "未提供");
});

test("rounded zero has no negative sign and unavailable amounts stay unknown", () => {
  assert.equal(usd(-0.004), "$0.00");
  assert.equal(usd(-0), "$0.00");
  assert.equal(usd(-0.005), "-$0.01");
  assert.equal(usd(Number.NaN), "未提供");
  assert.equal(usd(Number.POSITIVE_INFINITY), "未提供");
});

test("formatMoney unifies USD and CNY symbols without CN¥ prefix", () => {
  assert.equal(formatMoney(99, "CNY"), "¥99.00");
  assert.equal(formatMoney(1234.5, "cny"), "¥1,234.50");
  assert.equal(formatMoney(-99, "CNY"), "-¥99.00");
  assert.equal(formatMoney(20, "USD"), "$20.00");
});


test("the fourteen official display currencies use the official symbols and decimals", () => {
  const require = createRequire(import.meta.url);
  const official = require("../../tm-core/vendor/src/shared/currency.js");
  assert.deepEqual(Object.keys(CURRENCY_FORMATS), [...official.CURRENCY_CODES]);
  for (const code of official.CURRENCY_CODES) {
    assert.equal(CURRENCY_FORMATS[code].symbol, official.CURRENCY_RATES[code].symbol, code);
    assert.equal(CURRENCY_FORMATS[code].digits, official.CURRENCY_RATES[code].fractionDigits, code);
  }
  assert.equal(formatMoney(1500, "JPY"), "JP¥1,500");
  assert.equal(formatMoney(-1500.4, "jpy"), "-JP¥1,500");
  assert.equal(formatMoney(-0.4, "JPY"), "JP¥0");
  assert.equal(formatMoney(29000, "KRW"), "₩29,000");
  assert.equal(formatMoney(12.5, "EUR"), "€12.50");
  assert.equal(formatMoney(12.5, "CHF"), "CHF 12.50");
  assert.equal(formatMoney(-3, "HKD"), "-HK$3.00");
  assert.equal(formatMoney(8, "CNH"), "¥8.00");
});
