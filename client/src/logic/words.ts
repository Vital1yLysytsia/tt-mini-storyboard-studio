/** 1 шот, 2 шоти, 5 шотів. Для дробів – як для двох: 3,5 секунди. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (!Number.isInteger(n)) return few;
  const tens = n % 100;
  const units = n % 10;
  if (units === 1 && tens !== 11) return one;
  if (units >= 2 && units <= 4 && (tens < 12 || tens > 14)) return few;
  return many;
}

export const formatNumber = (n: number): string => String(Math.round(n * 10) / 10).replace(".", ",");

export const shotsCount = (n: number): string => `${n} ${plural(n, "шот", "шоти", "шотів")}`;

/** «4, 5 і 6» */
export const joinList = (items: (string | number)[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} і ${items.at(-1)}`;

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
