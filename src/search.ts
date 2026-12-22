import { isValidIsbn, normalizeIsbn } from './books.ts';

export type Found = {
  title: string;
  author: string;
  year: number | null;
  pages: number | null;
  isbn: string;
  source: string;
  // shown in the pick list to tell editions apart
  note: string;
  // open library work key, /works/OL893414W
  work?: string;
};

export type Edition = {
  title: string;
  pages: number | null;
  isbn: string;
  note: string;
};

export type Source = 'openlibrary' | 'ndl';

export const sourceNames: Record<Source, string> = {
  openlibrary: 'Open Library',
  ndl: 'National Diet Library',
};

export const isJapanese = (text: string) =>
  /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(text);

// 978-4 and isbn-10 starting with 4 are books from japan
export function sourceFor(query: string): Source {
  if (isValidIsbn(query)) {
    return /^(9784|4)/.test(normalizeIsbn(query)) ? 'ndl' : 'openlibrary';
  }
  return isJapanese(query) ? 'ndl' : 'openlibrary';
}

export class BusyError extends Error {}

const agent = 'shiori (https://github.com/ComplexMonkeys/shiori)';
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function get(url: string) {
  const response = await fetch(url, {
    headers: { 'User-Agent': agent },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 429) {
    throw new BusyError(`${new URL(url).host} is busy`);
  }
  if (!response.ok) {
    throw new Error(`${new URL(url).host} answered ${response.status}`);
  }
  return response;
}

const getJson = async <T>(url: string) => (await (await get(url)).json()) as T;

export function search(query: string, source: Source) {
  return source === 'ndl' ? searchNdl(query) : searchOpenLibrary(query);
}

const openLibrary = 'https://openlibrary.org';

// no book has 1 or 2 pages, those are entry mistakes
const realPages = (pages?: number) => (pages && pages >= 3 ? pages : null);
const isAudio = (edition: OpenLibraryEdition) =>
  /audio|cassette|mp3/i.test(edition.physical_format ?? '');

type OpenLibraryDoc = {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  number_of_pages_median?: number;
  edition_count?: number;
};

type OpenLibraryEdition = {
  title: string;
  number_of_pages?: number;
  publish_date?: string;
  publishers?: string[];
  physical_format?: string;
  languages?: { key: string }[];
  isbn_13?: string[];
  isbn_10?: string[];
};

export const fromOpenLibrary = (json: { docs: OpenLibraryDoc[] }): Found[] =>
  json.docs.map((doc) => ({
    title: doc.title,
    author: (doc.author_name ?? []).join(', '),
    year: doc.first_publish_year ?? null,
    pages: realPages(doc.number_of_pages_median),
    isbn: '',
    source: `openlibrary:${doc.key.replace('/works/', '')}`,
    note:
      doc.edition_count === 1
        ? '1 edition'
        : `${doc.edition_count ?? 0} editions`,
    work: doc.key,
  }));

const editionNote = (edition: OpenLibraryEdition) =>
  [
    edition.publish_date,
    edition.publishers?.[0],
    edition.physical_format,
    ...(edition.languages ?? []).map((l) => l.key.replace('/languages/', '')),
  ]
    .filter(Boolean)
    .join(', ');

const editionIsbn = (edition: OpenLibraryEdition) =>
  [...(edition.isbn_13 ?? []), ...(edition.isbn_10 ?? [])].find(isValidIsbn) ??
  '';

export async function searchOpenLibrary(query: string): Promise<Found[]> {
  const isbn = isValidIsbn(query) ? normalizeIsbn(query) : '';
  const params = new URLSearchParams({
    q: isbn ? `isbn:${isbn}` : query,
    fields:
      'key,title,author_name,first_publish_year,number_of_pages_median,edition_count',
    limit: '8',
  });
  const found = fromOpenLibrary(
    await getJson<{ docs: OpenLibraryDoc[] }>(
      `${openLibrary}/search.json?${params}`,
    ),
  );
  if (!isbn || !found[0]) return found;

  const edition = await getJson<OpenLibraryEdition>(
    `${openLibrary}/isbn/${isbn}.json`,
  );
  return [
    {
      ...found[0],
      isbn,
      pages: realPages(edition.number_of_pages) ?? found[0].pages,
      note: editionNote(edition),
    },
  ];
}

export const fromOpenLibraryEditions = (json: {
  entries: OpenLibraryEdition[];
}): Edition[] =>
  json.entries
    .filter((edition) => !isAudio(edition))
    .map((edition) => ({
      title: edition.title,
      pages: realPages(edition.number_of_pages),
      isbn: editionIsbn(edition),
      note: editionNote(edition),
    }));

export async function editions(work: string) {
  const url = `${openLibrary}${work}/editions.json?limit=100`;
  return fromOpenLibraryEditions(
    await getJson<{ entries: OpenLibraryEdition[] }>(url),
  );
}

const ndl = 'https://ndlsearch.ndl.go.jp/api/opensearch';

const unescape = (text: string) =>
  text
    .replace(/&#x([\da-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');

function tag(item: string, name: string, type?: string) {
  const attributes = type ? ` xsi:type="${type}"` : '';
  const match = new RegExp(`<${name}${attributes}>([^<]*)</${name}>`).exec(
    item,
  );
  return match ? unescape(match[1]).trim() : '';
}

// "綾辻, 行人, 1960-" is 綾辻行人, "Kay, Adam" is Adam Kay
export function ndlName(creator: string) {
  const parts = creator
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !/^\d{4}-(\d{4})?$/.test(part));
  if (isJapanese(parts.join('')))
    return parts.join('').replace(/[\s\u3000]/g, '');
  return parts.length > 1 ? `${parts[1]} ${parts[0]}` : (parts[0] ?? '');
}

function ndlTitle(title: string, volume: string) {
  const full = isJapanese(title)
    ? title.replaceAll('?', '？').replaceAll('!', '！')
    : title;
  if (!volume) return full;
  return /[\x20-\x7e]$/.test(full) ? `${full} ${volume}` : full + volume;
}

export function fromNdl(xml: string): Found[] {
  if (/<error>[\s\S]*<code>429<\/code>/.test(xml)) {
    throw new BusyError('the National Diet Library is busy');
  }
  const books = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(
    ([, item]) => {
      // audiobooks, e-books and sets have no page count
      const pages = /(\d+)\s*p\b/.exec(tag(item, 'dc:extent'));
      if (!pages) return [];
      const isbn = normalizeIsbn(tag(item, 'dc:identifier', 'dcndl:ISBN'));

      const issued = tag(item, 'dcterms:issued') || tag(item, 'dc:date');
      const id =
        tag(item, 'dc:identifier', 'dcndl:NDLBibID') ||
        /R\d+-I\w+/.exec(tag(item, 'link'))?.[0] ||
        '';
      return [
        {
          title: ndlTitle(tag(item, 'dc:title'), tag(item, 'dcndl:volume')),
          author: ndlName(tag(item, 'dc:creator')),
          year: Number(/\d{4}/.exec(issued)?.[0]) || null,
          pages: Number(pages[1]),
          isbn: isValidIsbn(isbn) ? isbn : '',
          source: id ? `ndl:${id}` : '',
          note: [
            issued,
            tag(item, 'dcndl:seriesTitle'),
            tag(item, 'dc:publisher'),
          ]
            .filter(Boolean)
            .join(', '),
        },
      ];
    },
  );

  // every ndl record is one edition, the year shown is when the book first came out
  const first = new Map<string, number>();
  for (const book of books) {
    const key = `${book.title}|${book.author}`;
    if (book.year) first.set(key, Math.min(book.year, first.get(key) ?? 9999));
  }
  // the same isbn can be listed twice, the copy with an ndl bib id wins
  const bib = (book: Found) => /^ndl:\d+$/.test(book.source);
  const kept = books.filter(
    (book, i) =>
      !book.isbn ||
      i ===
        books.findIndex(
          (other) =>
            other.isbn === book.isbn &&
            (bib(other) || !books.some((b) => b.isbn === book.isbn && bib(b))),
        ),
  );
  return kept.map((book) => ({
    ...book,
    year: first.get(`${book.title}|${book.author}`) ?? book.year,
  }));
}

async function askNdl(params: Record<string, string>) {
  const query = new URLSearchParams({
    cnt: '20',
    mediatype: 'books',
    ...params,
  });
  for (let attempt = 1; ; attempt++) {
    try {
      return fromNdl(await (await get(`${ndl}?${query}`)).text());
    } catch (error) {
      if (!(error instanceof BusyError) || attempt === 3) throw error;
      await sleep(attempt * 3000);
    }
  }
}

export async function searchNdl(query: string): Promise<Found[]> {
  if (!isValidIsbn(query)) return askNdl({ title: query });
  const [book] = await askNdl({ isbn: normalizeIsbn(query) });
  if (!book) return [];
  // an isbn finds one edition, its other editions tell when it first came out
  try {
    const all = await askNdl({ title: book.title });
    const same = all.find(
      (b) => b.title === book.title && b.author === book.author,
    );
    if (same?.year && (!book.year || same.year < book.year)) {
      return [{ ...book, year: same.year }];
    }
  } catch {
    return [{ ...book, note: `${book.note}, first year not checked` }];
  }
  return [book];
}
