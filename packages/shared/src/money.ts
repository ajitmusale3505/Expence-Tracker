const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK']);
const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'JOD', 'KWD', 'OMR', 'TND']);

export function getCurrencyDecimals(currency = 'INR'): number {
  const code = currency.trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

export function getCurrencySymbol(currency = 'INR'): string {
  const code = currency.trim().toUpperCase();
  if (code === 'INR') return '₹';
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? code;
  } catch {
    return code;
  }
}

/**
 * Converts a user-entered decimal string or number into integer minor units
 * without floating-point drift. Throws an Error if invalid or non-positive.
 */
export function parseMajorToMinor(raw: string | number, currency = 'INR'): number {
  const decimals = getCurrencyDecimals(currency);
  const str = typeof raw === 'number' ? String(raw) : raw.trim().replace(/,/g, '');

  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new Error('Enter a valid positive amount.');
  }

  const [wholePart = '0', fracPart = ''] = str.split('.');
  if (fracPart.length > decimals) {
    throw new Error(
      decimals === 0
        ? `${currency} does not support decimal places.`
        : `Enter at most ${decimals} decimal places.`
    );
  }

  const paddedFrac = fracPart.padEnd(decimals, '0');
  const combined = `${wholePart}${paddedFrac}`.replace(/^0+/, '') || '0';
  const big = BigInt(combined);

  if (big <= 0n) {
    throw new Error('Amount must be greater than zero.');
  }
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Amount exceeds maximum supported value.');
  }
  return Number(big);
}

export function minorToMajorString(amountMinor: number, currency = 'INR'): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error('Invalid minor unit amount.');
  }
  const decimals = getCurrencyDecimals(currency);
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  if (decimals === 0) {
    return `${negative ? '-' : ''}${abs}`;
  }
  const factor = 10 ** decimals;
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(decimals, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

export function minorToMajorNumber(amountMinor: number, currency = 'INR'): number {
  return Number(minorToMajorString(amountMinor, currency));
}

export function formatMinorCurrency(amountMinor: number, currency = 'INR'): string {
  const code = currency.trim().toUpperCase();
  const decimals = getCurrencyDecimals(code);
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const value = minorToMajorNumber(amountMinor, code);

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${code} ${minorToMajorString(amountMinor, code)}`;
  }
}

export function sumMinorSafe(values: Iterable<bigint | number>): number {
  let total = 0n;
  for (const val of values) {
    total += typeof val === 'bigint' ? val : BigInt(val);
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error('Aggregate total exceeds JavaScript safe integer range.');
  }
  return Number(total);
}

export function bigIntToSafeNumber(value: bigint | number, fieldName = 'amountMinor'): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`${fieldName} is not a safe integer.`);
    }
    return value;
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error(`${fieldName} exceeds JavaScript safe integer range.`);
  }
  return Number(value);
}
