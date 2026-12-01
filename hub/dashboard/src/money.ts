/** USD 金额：符号在负号后面，避免 `$-0.45`。 */
export function usd(value: number | null): string {
  return formatMoney(value, "USD");
}

/** 官方客户端的显示币种（tm-core/vendor/src/shared/currency.js）：符号与小数位
 * 照它写，测试逐项对照。日元、韩元没有小数。 */
const CURRENCIES: Record<string, { symbol: string; digits: number }> = {
  USD: { symbol: "$", digits: 2 },
  AUD: { symbol: "A$", digits: 2 },
  BRL: { symbol: "R$", digits: 2 },
  CAD: { symbol: "CA$", digits: 2 },
  CHF: { symbol: "CHF ", digits: 2 },
  CNY: { symbol: "¥", digits: 2 },
  EUR: { symbol: "€", digits: 2 },
  GBP: { symbol: "£", digits: 2 },
  HKD: { symbol: "HK$", digits: 2 },
  INR: { symbol: "₹", digits: 2 },
  JPY: { symbol: "JP¥", digits: 0 },
  KRW: { symbol: "₩", digits: 0 },
  SGD: { symbol: "S$", digits: 2 },
  TWD: { symbol: "NT$", digits: 2 },
};

export const CURRENCY_FORMATS: Readonly<typeof CURRENCIES> = CURRENCIES;

const numberFallback = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
});

export function formatMoney(
  value: number | null | undefined,
  currency?: string | null,
): string {
  if (value === null || value === undefined || !Number.isFinite(value))
    return "未提供";
  const code = (currency || "USD").trim().toUpperCase();
  const known = CURRENCIES[code === "CNH" ? "CNY" : code];
  if (known) {
    // An amount that rounds to zero prints without a sign.
    const clean = Math.abs(value) < 0.5 / 10 ** known.digits ? 0 : value;
    const formatted = Math.abs(clean).toLocaleString("en-US", {
      minimumFractionDigits: known.digits,
      maximumFractionDigits: known.digits,
    });
    return clean < 0 && /[1-9]/.test(formatted)
      ? `-${known.symbol}${formatted}`
      : `${known.symbol}${formatted}`;
  }
  const clean = Math.abs(value) < 0.005 ? 0 : value;
  try {
    return new Intl.NumberFormat("zh-CN", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(clean);
  } catch {
    return `${code} ${numberFallback.format(clean)}`;
  }
}
