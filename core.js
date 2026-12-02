/** Shared, dependency-free data and selection rules. */
export const METRICS = {
  netPrice: { label: 'Net price', short: 'Net price', type: 'money' },
  debt: { label: 'Graduate federal debt', short: 'Grad. debt', type: 'money' },
  earnings10: { label: 'Earnings · 10 years', short: 'Earnings, 10y', type: 'money' },
  completion: { label: 'Six-year completion', short: 'Completion', type: 'percent' },
  retention: { label: 'First-year retention', short: 'Retention', type: 'percent' },
  pell: { label: 'Pell Grant share', short: 'Pell share', type: 'percent' },
  enrollment: { label: 'Undergraduate enrollment', short: 'Enrollment', type: 'number' },
  cost: { label: 'Cost of attendance', short: 'Attendance', type: 'money' },
  tuitionIn: { label: 'In-state tuition', short: 'In-state', type: 'money' },
  tuitionOut: { label: 'Out-of-state tuition', short: 'Out-of-state', type: 'money' },
  netPriceLow: { label: 'Net price · income $0–30k', short: 'Price, low inc.', type: 'money' },
  netPriceHigh: { label: 'Net price · income $110k+', short: 'Price, high inc.', type: 'money' },
  admission: { label: 'Admission rate', short: 'Admission', type: 'percent' },
  sat: { label: 'Average SAT', short: 'SAT', type: 'number' },
  loans: { label: 'Federal loan share', short: 'Loan share', type: 'percent' },
  earnings6: { label: 'Earnings · 6 years', short: 'Earnings, 6y', type: 'money' },
};
//accept finite numbers while rejecting null, strings, NaN, infinity.
export const valid = value => typeof value === 'number' && Number.isFinite(value);
//Apply category filters, price ceiling, name/exactID search
export function filterRows(rows, filters) {
  const query = (filters.search || '').trim().toLowerCase();
  return rows.filter(row =>
    ['state', 'region', 'control', 'locale'].every(key => !filters[key] || row[key] === filters[key]) &&
    (!filters.priceActive || (valid(row.netPrice) && row.netPrice <= filters.maxPrice)) &&
    (!query || row.name.toLowerCase().includes(query) || String(row.id) === query));
}
//scaffold
export function combineSelection(current, incoming, mode = 'replace') {
  const next = new Set(incoming);
  if (current === null || mode === 'replace') return next;
  if (mode === 'add') return new Set([...current, ...next]);
  return new Set([...current].filter(id => next.has(id)));
}
//scaffold
export function selectedRows(pool, selection, ranges = new Map()) {
  return pool.filter(row => (selection === null || selection.has(row.id)) &&
    [...ranges].every(([key, [lo, hi]]) => valid(row[key]) && row[key] >= lo && row[key] <= hi));
}
//scaffold
export function median(values) {
  const sorted = values.filter(valid).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null;
}
//assign avg ranks to ties, then put the ranks back in the original row order
function ranks(values) {
  const order = values.map((value, i) => ({ value, i })).sort((a, b) => a.value - b.value);
  const result = new Array(values.length);
  for (let start = 0; start < order.length;) {
    let end = start + 1;
    while (end < order.length && order[end].value === order[start].value) end++;
    for (let j = start; j < end; j++) result[order[j].i] = (start + end - 1) / 2;
    start = end;
  }
  return result;
}
//spearmans correlation -- using complete x/y pairs; set rho to null for fewer than three pairs or constant ranks
export function spearman(rows, xKey, yKey) {
  const pairs = rows.filter(row => valid(row[xKey]) && valid(row[yKey]));
  if (pairs.length < 3) return { n: pairs.length, rho: null };
  const x = ranks(pairs.map(row => row[xKey]));
  const y = ranks(pairs.map(row => row[yKey]));
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = y.reduce((a, b) => a + b, 0) / y.length;
  let covariance = 0, vx = 0, vy = 0;
  x.forEach((v, i) => { covariance += (v - mx) * (y[i] - my); vx += (v - mx) ** 2; vy += (y[i] - my) ** 2; });
  return { n: pairs.length, rho: vx && vy ? covariance / Math.sqrt(vx * vy) : null };
}
//scaffold
export function domainFor(values, percent = false) {
  const clean = values.filter(valid);
  if (!clean.length) return percent ? [0, 1] : [0, 1];
  const lo = Math.min(...clean), hi = Math.max(...clean);
  if (lo === hi) {
    const pad = percent ? .05 : Math.max(Math.abs(lo) * .05, .5);
    return [percent ? Math.max(0, lo - pad) : lo - pad, percent ? Math.min(1, hi + pad) : hi + pad];
  }
  const pad = (hi - lo) * .045;
  return [Math.min(0, lo) < 0 ? lo - pad : Math.max(0, lo - pad), percent ? Math.min(1, hi + pad) : hi + pad];
}
