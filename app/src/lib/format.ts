// perf: one cached Intl formatter per format. `n.toLocaleString('ar-EG')` builds a fresh formatter (locale data
// lookup + ICU setup) on every call — noticeable on low-end phones when a list renders dozens of numbers and dates.
// Output is identical: toLocaleString(locale, opts) is specified as new Intl.NumberFormat(locale, opts).format(n).
const nf = new Intl.NumberFormat('ar-EG');
export const num = (n: number) => nf.format(n);

const dfLong = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
const dates = new Map<string, string>();
export const dateAr = (iso: string) => {
  let s = dates.get(iso);
  if (s === undefined) dates.set(iso, (s = dfLong.format(new Date(iso))));
  return s;
};

const dfWeekday = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
export const weekdayAr = (d: Date) => dfWeekday.format(d);
