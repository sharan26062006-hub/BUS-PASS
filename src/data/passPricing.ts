export type PassValidity = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';

export const PASS_VALIDITY_OPTIONS: readonly PassValidity[] = [
  'Daily',
  'Weekly',
  'Monthly',
  'Yearly',
];

export const FIXED_PASS_PRICES: Readonly<Record<PassValidity, number>> = {
  Daily: 30,
  Weekly: 160,
  Monthly: 450,
  Yearly: 950,
};

export const PASS_PLAN_LABELS: Readonly<Record<PassValidity, string>> = {
  Daily: 'Daily Pass',
  Weekly: 'Weekly Pass',
  Monthly: 'Monthly Pass',
  Yearly: 'Yearly Pass',
};

export function getFixedPassPrice(validity?: string | null): number {
  switch (validity) {
    case 'Daily':
      return FIXED_PASS_PRICES.Daily;
    case 'Weekly':
      return FIXED_PASS_PRICES.Weekly;
    case 'Monthly':
      return FIXED_PASS_PRICES.Monthly;
    case 'Yearly':
      return FIXED_PASS_PRICES.Yearly;
    default:
      return FIXED_PASS_PRICES.Monthly;
  }
}
