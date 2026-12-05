import { formatMinorCurrency } from '@tracker/shared';

export function MoneyText({
  amountMinor,
  currency = 'INR',
  className = '',
}: {
  amountMinor: number;
  currency?: string;
  className?: string;
}) {
  return (
    <span className={`tabular ${className}`.trim()}>
      {formatMinorCurrency(amountMinor, currency)}
    </span>
  );
}
