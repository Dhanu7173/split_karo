// Keep in sync with private.currency_exponent() in the migrations (tested in tests/db/money.test.ts).
export const CURRENCIES = [
  { code: 'INR', name: 'Indian rupee', decimals: 2 },
  { code: 'USD', name: 'US dollar', decimals: 2 },
  { code: 'EUR', name: 'Euro', decimals: 2 },
  { code: 'GBP', name: 'British pound', decimals: 2 },
  { code: 'AED', name: 'UAE dirham', decimals: 2 },
  { code: 'AUD', name: 'Australian dollar', decimals: 2 },
  { code: 'CAD', name: 'Canadian dollar', decimals: 2 },
  { code: 'CHF', name: 'Swiss franc', decimals: 2 },
  { code: 'IDR', name: 'Indonesian rupiah', decimals: 2 },
  { code: 'JPY', name: 'Japanese yen', decimals: 0 },
  { code: 'KRW', name: 'South Korean won', decimals: 0 },
  { code: 'LKR', name: 'Sri Lankan rupee', decimals: 2 },
  { code: 'MYR', name: 'Malaysian ringgit', decimals: 2 },
  { code: 'NPR', name: 'Nepalese rupee', decimals: 2 },
  { code: 'SGD', name: 'Singapore dollar', decimals: 2 },
  { code: 'THB', name: 'Thai baht', decimals: 2 },
  { code: 'VND', name: 'Vietnamese dong', decimals: 0 },
] as const

export const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as string[]

export function currencyDecimals(code: string): number {
  return CURRENCIES.find((c) => c.code === code)?.decimals ?? 2
}
