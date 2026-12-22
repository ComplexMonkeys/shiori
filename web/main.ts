import '@fontsource-variable/jetbrains-mono';
import './style.css';
import { compareBooks, numeric, type Column } from './sort.ts';

const body = document.querySelector('tbody')!;
const rows = [...body.querySelectorAll<HTMLTableRowElement>('tr[data-date]')];
const buttons = [
  ...document.querySelectorAll<HTMLButtonElement>('button[data-sort]'),
];
let by: Column = 'date';
let down = true;

function sort() {
  const keys = (row: HTMLTableRowElement) =>
    row.dataset as Record<Column, string>;
  const sorted = rows.toSorted((a, b) =>
    compareBooks(keys(a), keys(b), by, down),
  );
  body.append(...sorted);
  for (const button of buttons) {
    const on = button.dataset.sort === by;
    button.classList.toggle('on', on);
    button.classList.toggle('up', on && !down);
    const th = button.closest('th');
    if (on) th?.setAttribute('aria-sort', down ? 'descending' : 'ascending');
    else th?.removeAttribute('aria-sort');
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const column = button.dataset.sort as Column;
    [by, down] = column === by ? [by, !down] : [column, numeric.has(column)];
    sort();
  });
}

// the build counted the year it ran in, the visitor may be in a later one
const year = String(new Date().getFullYear());
const recent = document.querySelector('[data-this-year]');
if (recent) {
  recent.textContent = String(
    rows.filter((row) => row.dataset.date!.startsWith(year)).length,
  );
}
