const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatPaiseToInr(paise: number): string {
  return inrFormatter.format(Math.round(paise / 100));
}
