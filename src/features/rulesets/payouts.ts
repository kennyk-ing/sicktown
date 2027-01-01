const percentageFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});

export function formatPlayerRange(minimum: number, nextMinimum?: number) {
  // The final tier also covers attendance above the registration capacity.
  if (nextMinimum === undefined) {
    return `${minimum}+`;
  }

  if (nextMinimum === minimum + 1) {
    return String(minimum);
  }

  return `${minimum}–${nextMinimum - 1}`;
}

export function formatPercentage(basisPoints: number) {
  // 10,000 basis points represent the entire prize pool.
  return percentageFormatter.format(basisPoints / 10_000);
}
