export const columns = [
  'date',
  'title',
  'author',
  'year',
  'pages',
  'rating',
  'comment',
] as const;

export type Column = (typeof columns)[number];

// numbers sort highest first on the first click, text a to z
export const numeric: ReadonlySet<Column> = new Set([
  'date',
  'year',
  'pages',
  'rating',
]);

export const collator = new Intl.Collator(['en', 'ja'], {
  numeric: true,
  sensitivity: 'base',
});

// empty values go last in both directions
export function compare(a: string, b: string, column: Column, down: boolean) {
  if (!a || !b) return Number(!a) - Number(!b);
  const order = numeric.has(column)
    ? Number(a) - Number(b)
    : collator.compare(a, b);
  return down ? -order : order;
}

// equal values fall back to the title, a to z
export const compareBooks = (
  a: Record<Column, string>,
  b: Record<Column, string>,
  column: Column,
  down: boolean,
) =>
  compare(a[column], b[column], column, down) ||
  collator.compare(a.title, b.title);
