export const columns = [
  'date',
  'rating',
  'title',
  'author',
  'year',
  'pages',
  'isbn',
  'source',
  'comment',
] as const;

export const header = columns.join(',');

export type Book = {
  // YYYY/MM/DD, YYYY/MM, YYYY or empty
  date: string;
  // 1 to 10
  rating: number | null;
  title: string;
  author: string;
  // first published
  year: number | null;
  pages: number | null;
  // digits only, isbn-10 or isbn-13
  isbn: string;
  // where the data came from: openlibrary:OL893414W, ndl:025167680, or empty
  source: string;
  comment: string;
};

export type Row = { line: number; fields: string[] };

// rfc 4180
export function parseCsv(text: string): Row[] {
  const rows: Row[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let start = 1;

  const endRow = () => {
    fields.push(field);
    if (fields.some((f) => f.trim())) rows.push({ line: start, fields });
    fields = [];
    field = '';
  };

  // excel starts files with a byte order mark
  for (let i = text.startsWith('\uFEFF') ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') {
        if (c === '\n') line++;
        field += c;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '\n') {
      endRow();
      start = ++line;
    } else if (c === ',') {
      fields.push(field);
      field = '';
    } else if (c === '"' && !field) quoted = true;
    else if (c !== '\r') field += c;
  }
  if (quoted) throw new Error(`line ${start}: a quote is never closed`);
  endRow();
  return rows;
}

const quote = (value: string) =>
  /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

export const csvLine = (fields: string[]) => fields.map(quote).join(',');

export function isValidDate(date: string) {
  const match = /^(\d{4})(?:\/(\d{2})(?:\/(\d{2}))?)?$/.exec(date);
  if (!match) return false;
  const [year, month = 1, day = 1] = match.slice(1).filter(Boolean).map(Number);
  const time = new Date(Date.UTC(year, month - 1, day));
  return (
    time.getUTCFullYear() === year &&
    time.getUTCMonth() === month - 1 &&
    time.getUTCDate() === day
  );
}

// a missing month or day sorts first within its year or month
export function dateKey(date: string) {
  if (!date) return null;
  const [year, month = 0, day = 0] = date.split('/').map(Number);
  return year * 10000 + month * 100 + day;
}

export const normalizeIsbn = (isbn: string) =>
  isbn.replace(/[-\s]/g, '').toUpperCase();

// halves allowed: 7.5
export const isValidRating = (n: number) =>
  n >= 1 && n <= 10 && Number.isInteger(n * 2);
export const ratingRule = '1 to 10 in steps of 0.5';

export function isValidIsbn(isbn: string) {
  const digits = normalizeIsbn(isbn);
  if (/^\d{9}[\dX]$/.test(digits)) {
    const sum = [...digits].reduce(
      (n, c, i) => n + (c === 'X' ? 10 : Number(c)) * (10 - i),
      0,
    );
    return sum % 11 === 0;
  }
  if (/^\d{13}$/.test(digits)) {
    const sum = [...digits].reduce(
      (n, c, i) => n + Number(c) * (i % 2 ? 3 : 1),
      0,
    );
    return sum % 10 === 0;
  }
  return false;
}

export function parseBooks(text: string): Book[] {
  const [head, ...rows] = parseCsv(text);
  if (!head) return [];
  if (head.fields.map((f) => f.trim()).join(',') !== header) {
    throw new Error(`line ${head.line}: the first row must be ${header}`);
  }

  const problems: string[] = [];
  const books = rows.map(({ line, fields }) => {
    const problem = (text: string) => problems.push(`line ${line}: ${text}`);
    if (fields.length !== columns.length) {
      problem(`${columns.length} fields expected, found ${fields.length}`);
    }
    const [date, rating, title, author, year, pages, isbn, source, comment] =
      columns.map((_, i) => (fields[i] ?? '').trim());

    const number = (
      name: string,
      value: string,
      ok: (n: number) => boolean,
      rule: string,
    ) => {
      if (!value) return null;
      const n = Number(value);
      if (/^-?\d+(\.\d+)?$/.test(value) && ok(n)) return n;
      problem(`${name} must be ${rule}, found "${value}"`);
      return null;
    };

    if (date && !isValidDate(date)) {
      problem(`date must be YYYY/MM/DD, YYYY/MM or YYYY, found "${date}"`);
    }
    if (!title) problem('title is empty');
    if (isbn && !isValidIsbn(isbn)) problem(`isbn "${isbn}" is not valid`);
    if (source && !/^[a-z]+:\S+$/.test(source)) {
      problem(`source must look like openlibrary:OL893414W, found "${source}"`);
    }

    return {
      date,
      rating: number('rating', rating, isValidRating, ratingRule),
      title,
      author,
      year: number(
        'year',
        year,
        (n) => Number.isInteger(n) && n <= 9999,
        'a year',
      ),
      pages: number(
        'pages',
        pages,
        (n) => Number.isInteger(n) && n > 0,
        'a page count',
      ),
      isbn: isbn && normalizeIsbn(isbn),
      source,
      comment,
    };
  });

  if (problems.length) throw new Error(problems.join('\n'));
  return books;
}

export const bookLine = (book: Book) =>
  csvLine(columns.map((column) => String(book[column] ?? '')));

export function appendBook(text: string, book: Book) {
  const start = text.trim() ? text.replace(/\n?$/, '\n') : header + '\n';
  return start + bookLine(book) + '\n';
}
