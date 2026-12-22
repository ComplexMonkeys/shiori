import { dateKey, parseBooks, type Book } from '../src/books.ts';
import { isJapanese } from '../src/search.ts';
import { compareBooks, type Column } from './sort.ts';

const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );

// without it browsers may draw kanji in their chinese forms
const lang = (text: string) => (isJapanese(text) ? ' lang="ja"' : '');

const text = (value: string) => `<span${lang(value)}>${escape(value)}</span>`;
const none = '<span class="none">-</span>';

// a half point draws as +
const bar = (rating: number | null) =>
  rating === null
    ? none
    : `<span class="bar">${'#'.repeat(rating)}${rating % 1 ? '+' : ''}<i>${'·'.repeat(10 - Math.ceil(rating))}</i></span> ${rating}`;

// library order: The Hobbit sorts under H
export const withoutArticle = (title: string) =>
  title.replace(/^(the|an?)\s+(?=\S)/i, '');

// what the page sorts by, one attribute per column
export const sortKeys = (book: Book): Record<Column, string> => ({
  date: String(dateKey(book.date) ?? ''),
  title: withoutArticle(book.title),
  author: book.author,
  year: String(book.year ?? ''),
  pages: String(book.pages ?? ''),
  rating: String(book.rating ?? ''),
  comment: book.comment,
});

function row(book: Book) {
  const keys = Object.entries(sortKeys(book))
    .map(([column, key]) => ` data-${column}="${escape(key)}"`)
    .join('');
  const meta = [
    book.author && text(book.author),
    book.year,
    book.pages && `${book.pages} p`,
  ]
    .filter(Boolean)
    .join(' · ');
  return `<tr${keys}>
  <td class="date">${book.date || none}</td>
  <td class="title"${lang(book.title)}>${escape(book.title)}</td>
  <td class="author">${book.author ? text(book.author) : none}</td>
  <td class="num">${book.year ?? none}</td>
  <td class="num">${book.pages ?? none}</td>
  <td class="rating">${bar(book.rating)}</td>
  <td class="meta">${meta}</td>
  <td class="comment">${book.comment ? text(book.comment) : none}</td>
</tr>`;
}

const count = (n: number, one: string, many: string) =>
  `<b>${n.toLocaleString('en')}</b> ${n === 1 ? one : many}`;

export const yearOf = (date: string) => date.slice(0, 4) || 'no date';

// one tbody per year, opened and closed by its header row
function group(year: string, books: Book[]) {
  const pages = books.reduce((sum, book) => sum + (book.pages ?? 0), 0);
  const counts = [
    count(books.length, 'book', 'books'),
    pages && count(pages, 'page', 'pages'),
  ]
    .filter(Boolean)
    .join(' · ');
  return `<tbody class="year" data-year="${year}">
<tr class="head"><th colspan="8"><button type="button" aria-expanded="true"><span class="mark"></span><span class="y">${year}</span><span class="rule"></span><span class="count">${counts}</span></button></th></tr>
${books.map(row).join('\n')}
</tbody>`;
}

export function renderBooks(html: string, csv: string, year: number) {
  const books = parseBooks(csv);
  const keys = new Map(books.map((book) => [book, sortKeys(book)]));
  const sorted = [...books].sort((a, b) =>
    compareBooks(keys.get(a)!, keys.get(b)!, 'date', true),
  );
  const pages = books.reduce((sum, book) => sum + (book.pages ?? 0), 0);
  const recent = books.filter((book) =>
    book.date.startsWith(String(year)),
  ).length;
  const stats = `${count(books.length, 'book', 'books')} · ${count(pages, 'page', 'pages')} · <b data-this-year>${recent}</b> this year`;
  const years = Map.groupBy(sorted, (book) => yearOf(book.date));
  const rows = sorted.length
    ? [...years].map(([year, list]) => group(year, list)).join('\n')
    : '<tbody><tr><td class="empty" colspan="8">no books yet</td></tr></tbody>';
  return html
    .replace('<!-- stats -->', () => stats)
    .replace('<!-- books -->', () => rows);
}
