export interface CurrencyConfig { code: string; locale: string }
/** Formats minor-unit-free amounts using the tenant's configured currency; nothing is hardcoded. */
export function formatMoney(amount: number, cfg: CurrencyConfig): string {
  if (!/^[A-Z]{3}$/.test(cfg.code)) throw new Error(`Invalid currency code: ${cfg.code}`);
  return new Intl.NumberFormat(cfg.locale, { style: "currency", currency: cfg.code, maximumFractionDigits: 2 }).format(amount);
}
