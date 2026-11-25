export function formatWhen(iso: string | null): string
{
  if (!iso) {
    return "—";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function formatNumber(value: number): string
{
  return new Intl.NumberFormat().format(value);
}