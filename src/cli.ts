#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { parseArgs, styleText } from 'node:util';
import {
  appendBook,
  bookLine,
  isValidDate,
  isValidIsbn,
  isValidRating,
  normalizeIsbn,
  parseBooks,
  ratingRule,
  type Book,
} from './books.ts';
import {
  editions,
  search,
  sourceFor,
  sourceNames,
  type Found,
  type Source,
} from './search.ts';

const usage = `usage:
  shiori add [title or isbn]   look a book up, pick it, then date, rating and comment
  shiori batch <titles.txt>    one title per line, only picks each book

options:
  -f, --file <path>   the books file, default $SHIORI_FILE or ./books.csv
  -h, --help          show this`;

const dim = (text: string) => styleText('dim', text);
const green = (text: string) => styleText('green', text);
const say = (text = '') => process.stdout.write(text + '\n');

class Quit extends Error {}

const input = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: process.stdin.isTTY,
});
input.on('SIGINT', () => {
  say();
  process.exit(130);
});
const lines = input[Symbol.asyncIterator]();
// piped input can end before its last answers are read
let closed = false;
input.on('close', () => (closed = true));

async function ask(question: string, fallback = '') {
  if (closed) process.stdout.write(question);
  else {
    input.setPrompt(question);
    input.prompt();
  }
  const { value, done } = await lines.next();
  if (done) throw new Quit();
  // piped answers do not show up on their own
  if (!process.stdin.isTTY) say(value);
  return value.trim() || fallback;
}

async function askUntil(
  question: string,
  check: (answer: string) => string | undefined,
  fallback = '',
) {
  for (;;) {
    const answer = await ask(question, fallback);
    const problem = check(answer);
    if (!problem) return answer;
    say(`  ${problem}`);
  }
}

const askYes = async (question: string) =>
  /^y(es)?$/i.test(await ask(`${question} [y/N] `));

const askNumber = async (
  question: string,
  fallback: number | null,
  ok: (n: number) => boolean,
  rule: string,
) => {
  const shown = fallback === null ? '' : String(fallback);
  const answer = await askUntil(
    question + (shown ? ` [${shown}]: ` : ': '),
    (a) =>
      !a || (/^\d+(\.\d+)?$/.test(a) && ok(Number(a))) ? undefined : rule,
    shown,
  );
  return answer ? Number(answer) : null;
};

function today() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())}`;
}

const describe = (book: Found) =>
  `${book.title} ${dim('—')} ${book.author || '?'} (${book.year ?? '?'}), ${book.pages ?? '?'} p`;

async function byHand(title: string): Promise<Found> {
  return {
    title: await askUntil(
      `title${title ? ` [${title}]` : ''}: `,
      (a) => (a ? undefined : 'a title is needed'),
      title,
    ),
    author: await ask('author: '),
    year: await askNumber(
      'year first published',
      null,
      (n) => Number.isInteger(n) && n <= 9999,
      'a year',
    ),
    pages: await askNumber(
      'pages',
      null,
      (n) => Number.isInteger(n) && n > 0,
      'a page count',
    ),
    isbn: normalizeIsbn(
      await askUntil('isbn: ', (a) =>
        !a || isValidIsbn(a) ? undefined : 'not a valid isbn',
      ),
    ),
    source: '',
    note: '',
  };
}

async function pick(query: string, skip: string): Promise<Found | null> {
  let source: Source = sourceFor(query);
  for (;;) {
    const other: Source = source === 'ndl' ? 'openlibrary' : 'ndl';
    say(dim(`searching ${sourceNames[source]} for ${query}`));
    let found: Found[] = [];
    try {
      found = await search(query, source);
    } catch (error) {
      say(`  ${(error as Error).message}`);
    }
    if (!found.length) say('  nothing found');
    found.forEach((book, i) => {
      say(`  ${green(String(i + 1).padStart(2))}  ${describe(book)}`);
      if (book.note) say(`      ${dim(book.note)}`);
    });
    say(
      dim(
        `   o  search ${sourceNames[other]}  s  search again  m  enter by hand  x  ${skip}`,
      ),
    );

    for (;;) {
      const answer = (await ask('pick: ')).toLowerCase();
      const n = Number(answer);
      if (Number.isInteger(n) && n >= 1 && n <= found.length) {
        return found[n - 1];
      }
      if (answer === 'm') return byHand(/^[\d-]+x?$/i.test(query) ? '' : query);
      if (answer === 'x') return null;
      if (answer === 'o') {
        source = other;
        break;
      }
      if (answer === 's') {
        query = await ask('search: ', query);
        source = sourceFor(query);
        break;
      }
    }
  }
}

async function pickEdition(book: Found) {
  if (!book.work || book.isbn) return book;
  if (!(await askYes('pick an edition for its exact pages and isbn?')))
    return book;
  let list;
  try {
    list = await editions(book.work);
  } catch (error) {
    say(`  ${(error as Error).message}`);
    return book;
  }
  if (!list.length) {
    say('  no editions found');
    return book;
  }
  list.forEach((edition, i) =>
    say(
      `  ${green(String(i + 1).padStart(2))}  ${edition.title}, ${edition.pages ?? '?'} p ${dim(edition.note)}`,
    ),
  );
  const answer = Number(await ask('edition (enter keeps the median): '));
  const edition = list[answer - 1];
  return edition && Number.isInteger(answer)
    ? {
        ...book,
        pages: edition.pages ?? book.pages,
        isbn: edition.isbn || book.isbn,
      }
    : book;
}

async function confirm(book: Found): Promise<Found> {
  say(dim('enter keeps what is in brackets'));
  return {
    ...book,
    title: await ask(`title [${book.title}]: `, book.title),
    author: await ask(`author [${book.author}]: `, book.author),
    year: await askNumber(
      'year first published',
      book.year,
      (n) => Number.isInteger(n) && n <= 9999,
      'a year',
    ),
    pages: await askNumber(
      'pages',
      book.pages,
      (n) => Number.isInteger(n) && n > 0,
      'a page count',
    ),
  };
}

const toBook = (found: Found, details: Partial<Book> = {}): Book => ({
  date: '',
  rating: null,
  title: found.title,
  author: found.author,
  year: found.year,
  pages: found.pages,
  isbn: found.isbn,
  source: found.source,
  comment: '',
  ...details,
});

function readBooks(file: string) {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  return { text, books: parseBooks(text) };
}

// read again before every write, so nothing added meanwhile is lost
async function save(file: string, book: Book) {
  const { text, books } = readBooks(file);
  const same = books.find(
    (b) =>
      (book.source && b.source === book.source) ||
      b.title.toLowerCase() === book.title.toLowerCase(),
  );
  if (same) {
    const when = same.date ? ` (${same.date})` : '';
    if (
      !(await askYes(
        `${same.title}${when} is already in ${file}, add it again?`,
      ))
    ) {
      return false;
    }
  }
  writeFileSync(file, appendBook(text, book));
  say(green('added ') + dim(bookLine(book)));
  return true;
}

async function add(file: string, query: string) {
  query ||= await askUntil('title or isbn: ', (a) =>
    a ? undefined : 'type something',
  );
  let found = await pick(query, 'cancel');
  if (!found) return;
  if (found.source) found = await confirm(await pickEdition(found));

  const date = await askUntil(
    'date read (enter = today, - = none): ',
    (a) =>
      a === '-' || isValidDate(a.replaceAll('-', '/'))
        ? undefined
        : 'YYYY/MM/DD, YYYY/MM or YYYY',
    today(),
  );
  const rating = await askNumber(
    'rating 1-10, halves allowed (enter = none)',
    null,
    isValidRating,
    ratingRule,
  );
  const comment = await ask('comment (enter = none): ');
  await save(
    file,
    toBook(found, {
      date: date === '-' ? '' : date.replaceAll('-', '/'),
      rating,
      comment,
    }),
  );
}

async function batch(file: string, list: string) {
  const titles = readFileSync(list, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  let added = 0;
  for (const [i, title] of titles.entries()) {
    say();
    say(green(`[${i + 1}/${titles.length}] `) + title);
    const found = await pick(title, 'skip this one');
    if (found && (await save(file, toBook(found)))) added++;
  }
  say();
  say(`${added} of ${titles.length} added to ${file}`);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      file: { type: 'string', short: 'f' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) return say(usage);

  const file = values.file || process.env.SHIORI_FILE || 'books.csv';
  try {
    readBooks(file);
  } catch (error) {
    throw new Error(
      `${file} has problems, nothing was changed:\n${(error as Error).message}`,
      { cause: error },
    );
  }
  if (!existsSync(file))
    say(dim(`${file} does not exist yet, it will be made`));

  if (command === 'add') await add(file, rest.join(' '));
  else if (command === 'batch' && rest.length === 1) await batch(file, rest[0]);
  else {
    say(usage);
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  if (!(error instanceof Quit)) {
    process.stderr.write(`${(error as Error).message}\n`);
    process.exitCode = 1;
  }
} finally {
  input.close();
}
