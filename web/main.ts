import '@fontsource-variable/jetbrains-mono';
import './style.css';
import { compareBooks, numeric, type Column } from './sort.ts';

const table = document.querySelector<HTMLTableElement>('main table')!;
const years = [
  ...table.querySelectorAll<HTMLTableSectionElement>('tbody.year'),
];
const rows = [...table.querySelectorAll<HTMLTableRowElement>('tr[data-date]')];
const yearBody = new Map(rows.map((row) => [row, row.closest('tbody')!]));
const flat = table.createTBody();
flat.hidden = true;

const buttons = [
  ...document.querySelectorAll<HTMLButtonElement>('button[data-sort]'),
];
const view = document.querySelector<HTMLElement>('.view')!;
const views = [
  ...view.querySelectorAll<HTMLButtonElement>('button[data-view]'),
];
let by: Column = 'date';
let down = true;
let grouped = true;

const keys = (row: HTMLTableRowElement) =>
  row.dataset as Record<Column, string>;

function sort() {
  const sorted = rows.toSorted((a, b) =>
    compareBooks(keys(a), keys(b), by, down),
  );
  if (grouped) {
    // rows go back to their own year, in the new order
    for (const row of sorted) yearBody.get(row)!.append(row);
    // oldest year first only when the dates are oldest first, no date stays last
    const dated = years.filter((body) => body.dataset.year !== 'no date');
    const order = by === 'date' && !down ? dated.toReversed() : dated;
    flat.before(...order, ...years.filter((body) => !dated.includes(body)));
  } else {
    flat.append(...sorted);
  }
  for (const body of years) body.hidden = !grouped;
  flat.hidden = grouped;

  for (const button of buttons) {
    const on = button.dataset.sort === by;
    button.classList.toggle('on', on);
    button.classList.toggle('up', on && !down);
    const th = button.closest('th');
    if (on) th?.setAttribute('aria-sort', down ? 'descending' : 'ascending');
    else th?.removeAttribute('aria-sort');
  }
  for (const button of views) {
    button.classList.toggle('on', (button.dataset.view === 'year') === grouped);
  }
  view.classList.toggle('flat', !grouped);
}

function setOpen(body: HTMLTableSectionElement, open: boolean) {
  body.classList.toggle('closed', !open);
  body
    .querySelector('tr.head button')!
    .setAttribute('aria-expanded', String(open));
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const column = button.dataset.sort as Column;
    [by, down] = column === by ? [by, !down] : [column, numeric.has(column)];
    sort();
  });
}

for (const button of views) {
  button.addEventListener('click', () => {
    grouped = button.dataset.view === 'year';
    sort();
  });
}

for (const button of view.querySelectorAll<HTMLButtonElement>(
  'button[data-open]',
)) {
  button.addEventListener('click', () => {
    for (const body of years) setOpen(body, button.dataset.open === 'true');
  });
}

for (const body of years) {
  body.querySelector('tr.head button')!.addEventListener('click', () => {
    setOpen(body, body.classList.contains('closed'));
  });
}

// stats start closed on phones, where the list matters more
const panel = document.querySelector<HTMLDetailsElement>('details.panel');
if (panel && matchMedia('(max-width: 640px)').matches) panel.open = false;

// without javascript every year stays open; with it only the newest one
years.forEach((body, i) => setOpen(body, i === 0));
view.hidden = !years.length;

// the build counted the year it ran in, the visitor may be in a later one
const year = String(new Date().getFullYear());
const recent = document.querySelector('[data-this-year]');
if (recent) {
  recent.textContent = String(
    rows.filter((row) => row.dataset.date!.startsWith(year)).length,
  );
}
