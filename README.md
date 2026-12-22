# shiori

_Shiori_ (栞, Japanese for "bookmark") is a list of the books you have read. A command line tool looks books up and adds them to a csv file, and a small static page shows that file as a sortable table.

## Command line

Needs Node 24 or newer.

```sh
git clone https://github.com/ComplexMonkeys/shiori.git
cd shiori
npm install
npm link    # makes the shiori command
```

```sh
shiori add this is going to hurt   # search, pick, then date, rating and comment
shiori add 978-4-06-275857-4       # an isbn finds that exact edition
shiori batch titles.txt            # one title per line, only picks each book
```

<img src="docs/add.png" width="800" alt="shiori add: Open Library results for This Is Going to Hurt, the pick, the title fixed, then date, rating and comment, and the line added to books.csv">

<img src="docs/japanese.png" width="800" alt="shiori add with a Japanese title: editions of 十角館の殺人 from the National Diet Library, each with its date and paperback line">

- **file:** `books.csv` in the current folder, or set `SHIORI_FILE`, or use `--file`
- **search:** titles in Japanese and isbns starting 978-4 go to the [National Diet Library](https://ndlsearch.ndl.go.jp/), everything else to [Open Library](https://openlibrary.org/). The pick list can also search the other one, search again or take the book by hand
- **after picking:** pick an edition for its exact pages and isbn, fix the title or author, then the date read (enter for today, `-` for none), a rating and a comment
- **batch:** no questions after the pick, the date, rating and comment stay empty

## Page

```sh
SHIORI_FILE=~/books.csv npm run build   # static page in dist/
SHIORI_FILE=~/books.csv npm run dev     # reloads when the file changes
```

<img src="docs/page.png" width="800" alt="the shiori page: 栞 glyph, the heading every book i have finished, a stats line and the table of books with date, title, author, year, pages, a rating bar and comment">

- **lean:** the books are written into the html at build time, so the page makes no data requests and works without javascript
- **sorting:** click any column header, click again to reverse. Numbers start highest first, titles sort like a library, so _The Hobbit_ goes under H, and empty fields always go last
- **this year:** counted in the browser, so the stats line stays right without a rebuild
- **japanese:** titles and names in Japanese are marked as Japanese, so kanji show in Japanese glyph forms, not Chinese ones
- **phone:** narrow screens get stacked rows and a row of sort buttons

## books.csv

One book per row, with a header row. Fields with commas or quotes are quoted:

```csv
date,rating,title,author,year,pages,isbn,source,comment
2025/11/02,9,This Is Going to Hurt,Adam Kay,2017,276,,openlibrary:OL19752167W,"funny, until it isn't"
2025,,十角館の殺人,綾辻行人,1987,495,9784062758574,ndl:000009135632,
```

- **date read:** `YYYY/MM/DD`, `YYYY/MM`, `YYYY` or empty
- **rating:** 1 to 10 in steps of 0.5, or empty
- **year:** when the book first came out
- **pages:** the picked edition, otherwise the median of all editions
- **source:** where the data came from, Open Library or the National Diet Library, empty when entered by hand

Spreadsheets turn `2025/11/02` and `2025` into dates and numbers, so edit the file as text or import those columns as text.

## License

GPL-3.0
