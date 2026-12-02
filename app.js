import { METRICS, valid, filterRows, combineSelection, selectedRows, median, spearman, domainFor } from './core.js';

/* All views share UNITID-based selection. Models are precomputed on the fixed national cohort. */
// AI Scaffold Shared application state, display colors, and DOM helpers.
const d3 = window.d3;
const $ = id => document.getElementById(id);
const COLORS = { Public: '#168b8a', 'Private nonprofit': '#d38b46', 'For-profit': '#8868b2' };
const state = {
  rows: [], analysis: {}, provenance: {}, selection: null, ranges: new Map(), pinned: null,
  axes: ['netPrice', 'debt', 'earnings10', 'completion', 'retention', 'pell'],
};
const number = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
//partial ai code
//format money, percentages, counts
//keep args and missing value behavior compatible with the chart calls.
const fmt = (v, key, compact = false) => {
  if (!valid(v)) return 'Not reported';
  const type = METRICS[key]?.type;
  if (type === 'percent') return `${(v * 100).toFixed(compact ? 0 : 1)}%`;
  if (compact && Math.abs(v) >= 1000) return `${type === 'money' ? '$' : ''}${d3.format('.2~s')(v)}`;
  return type === 'money' ? money.format(v) : number.format(Math.round(v));
};
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const color = row => COLORS[row.control] || '#64748b';
const isActive = () => state.selection !== null || state.ranges.size > 0;
let linkedRenderFrame = null;
const setText = (id, value) => { if ($(id)) $(id).textContent = value; };
const metricOptions = (id, initial) => {
  const element = $(id);
  Object.entries(METRICS).forEach(([key, metric]) => element.add(new Option(metric.label, key)));
  element.value = initial;
};
function filters() {
  return {
    ...Object.fromEntries(['state', 'region', 'control', 'locale'].map(key => [key, $(`filter-${key}`).value])),
    maxPrice: +$('max-price').value,
    priceActive: +$('max-price').value < +$('max-price').max,
    search: $('search').value,
  };
}
//scaffold
function poolAndSelection() {
  const pool = filterRows(state.rows, filters());
  return { pool, selected: selectedRows(pool, state.selection, state.ranges) };
}
//scaffold
function choose(ids) {
  const current = isActive() ? new Set(poolAndSelection().selected.map(row => row.id)) : null;
  state.selection = combineSelection(current, ids, $('selection-mode').value);
  state.ranges.clear();
  render();
}
function resetSelection() {
  cancelAnimationFrame(linkedRenderFrame);
  linkedRenderFrame = null;
  state.selection = null;
  state.ranges.clear();
  state.pinned = null;
}
//wrapper that clears the selection and refreshes the dashboard
function clearSelection() {
  resetSelection();
  render();
}
//added this because switching to a different and isolated state left an empty selection before.
function changePool() {
  //dont hide new results
  resetSelection();
  render();
}
//Ai partial
function showTooltip(event, row, keys) {
  $('tooltip').innerHTML = `<strong>${escape(row.name)}</strong><div>${escape(row.state)} · ${escape(row.control)}</div>` +
    keys.map(key => `<div class="tooltip-row"><span>${escape(METRICS[key].label)}</span><b>${fmt(row[key], key)}</b></div>`).join('') +
    '<small>Click a mark to pin this school below.</small>';
  $('tooltip').hidden = false;
  moveTooltip(event);
}
function moveTooltip(event) {
  const box = $('tooltip');
  box.style.left = `${Math.min(event.clientX + 14, window.innerWidth - box.offsetWidth - 12)}px`;
  box.style.top = `${Math.max(8, Math.min(event.clientY + 14, window.innerHeight - box.offsetHeight - 12))}px`;
}
//remembers a school and displays details.
function pin(row) {
  state.pinned = row;
  showSchool(row);
}
function showSchool(row) {
  if (!row) {
    $('school-detail').innerHTML = '<strong>Every school has a different story.</strong><span>Hover to inspect · click a dot or line to pin a school here.</span>';
    return;
  }
  $('school-detail').innerHTML = `<strong>${escape(row.name)}</strong><span>${escape(row.state)} · ${escape(row.control)} · Net price ${fmt(row.netPrice, 'netPrice')} · Debt ${fmt(row.debt, 'debt')} · Earnings ${fmt(row.earnings10, 'earnings10')} · Completion ${fmt(row.completion, 'completion')} · UNITID ${escape(row.id)}</span>`;
}
//AI scaffold and partial
function svgFrame(id, margin, minHeight = 0) {
  const node = $(id);
  const width = Math.max(200, node.clientWidth);
  const height = Math.max(90, node.clientHeight, minHeight);
  d3.select(node).selectAll('*').remove();
  const svg = d3.select(node).append('svg').attr('width', width).attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`).attr('role', 'img');
  const innerWidth = Math.max(80, width - margin.left - margin.right);
  const innerHeight = Math.max(35, height - margin.top - margin.bottom);
  return { svg, g: svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`),
    width: innerWidth, height: innerHeight, outerWidth: width, outerHeight: height };
}

function chartEmpty(frame, message) {
  frame.g.append('text').attr('class', 'empty-state').attr('x', frame.width / 2).attr('y', frame.height / 2)
    .attr('text-anchor', 'middle').text(message);
}
//proposal calls for linkedcost/debt scatterplots and pca view
//partial ai implementation.
function scatter(id, pool, selected, xKey, yKey, pca = false) {
  const frame = svgFrame(id, { top: 10, right: 22, bottom: 38, left: 59 });
  const { svg, g, width, height } = frame;
  const xy = row => pca ? row.pca : [row[xKey], row[yKey]];
  const rows = pool.filter(row => Array.isArray(xy(row)) && xy(row).every(valid));
  svg.attr('aria-label', pca ? 'PCA institution profiles, brush to select schools' : `${METRICS[xKey].label} versus ${METRICS[yKey].label}, brush to select schools`);
  if (!rows.length) { chartEmpty(frame, pool.length ? 'No reported values for these axes.' : 'No schools match these filters.'); return rows; }
  // PCA coordinates and domains are fixed globally, even when the filter pool changes.
  const domainRows = pca ? state.rows.filter(r => r.pca) : rows;
  const x = d3.scaleLinear().domain(domainFor(domainRows.map(r => xy(r)[0]), !pca && METRICS[xKey].type === 'percent')).nice().range([0, width]);
  const y = d3.scaleLinear().domain(domainFor(domainRows.map(r => xy(r)[1]), !pca && METRICS[yKey].type === 'percent')).nice().range([height, 0]);
  const yTicks = Math.max(2, Math.min(5, Math.floor(height / 30)));
  g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(yTicks).tickSize(-width).tickFormat('')).select('.domain').remove();
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${height})`)
    .call(d3.axisBottom(x).ticks(Math.max(3, width / 95)).tickFormat(v => pca ? d3.format('.1f')(v) : fmt(v, xKey, true)));
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(yTicks).tickFormat(v => pca ? d3.format('.1f')(v) : fmt(v, yKey, true)));
  const variance = state.analysis.pca?.explainedVariance || [];
  g.append('text').attr('class', 'axis-label').attr('x', width / 2).attr('y', height + 33).attr('text-anchor', 'middle')
    .text(pca ? `PC1${variance[0] ? ` · ${(variance[0] * 100).toFixed(1)}% variance` : ''}` : METRICS[xKey].label);
  g.append('text').attr('class', 'axis-label').attr('transform', 'rotate(-90)').attr('x', -height / 2).attr('y', -45).attr('text-anchor', 'middle')
    .text(pca ? `PC2${variance[1] ? ` · ${(variance[1] * 100).toFixed(1)}% variance` : ''}` : METRICS[yKey].label);
  const hitIndex = d3.quadtree().x(point => point.x).y(point => point.y)
    .addAll(rows.map(row => ({ row, x: x(xy(row)[0]), y: y(xy(row)[1]) })));
  const nearest = event => {
    const [px, py] = d3.pointer(event, g.node());
    return hitIndex.find(px, py, 7)?.row;
  };
  const brush = d3.brush().extent([[0, 0], [width, height]]).on('end', event => {
    if (!event.sourceEvent) return;
    if (!event.selection) {
      const row = nearest(event.sourceEvent);
      if (row) pin(row); else clearSelection();
      return;
    }
    const [[x0, y0], [x1, y1]] = event.selection;
    choose(rows.filter(row => { const [a, b] = xy(row); return x(a) >= x0 && x(a) <= x1 && y(b) >= y0 && y(b) <= y1; }).map(row => row.id));
  });
  const ids = new Set(selected.map(row => row.id));
  const active = isActive();
  g.append('g').attr('class', 'marks').selectAll('circle').data(rows.sort((a, b) => Number(ids.has(a.id)) - Number(ids.has(b.id))))
    .join('circle').attr('cx', row => x(xy(row)[0])).attr('cy', row => y(xy(row)[1]))
    .attr('r', row => active && ids.has(row.id) ? 3.7 : 2.7).attr('fill', color)
    .attr('opacity', row => active ? (ids.has(row.id) ? .9 : .09) : .53)
    .attr('stroke', row => active && ids.has(row.id) ? '#fff' : 'none').attr('stroke-width', .7)
    .on('mouseenter', (event, row) => { showTooltip(event, row, pca ? ['netPrice', 'debt', 'earnings10', 'completion'] : [...new Set([xKey, yKey])]); if (!state.pinned) showSchool(row); })
    .on('mousemove', moveTooltip).on('mouseleave', () => { $('tooltip').hidden = true; if (!state.pinned) showSchool(null); })
    .on('click', (event, row) => { event.stopPropagation(); pin(row); });
  // A top interaction layer permits brushing even when a drag starts on a mark.
  // The spatial index preserves hover/click inspection underneath that layer.
  g.append('g').attr('class', 'brush scatter-brush').call(brush)
    .on('mousemove.inspect', event => {
      const row = event.buttons ? null : nearest(event);
      if (row) {
        showTooltip(event, row, pca ? ['netPrice', 'debt', 'earnings10', 'completion'] : [...new Set([xKey, yKey])]);
        if (!state.pinned) showSchool(row);
      } else { $('tooltip').hidden = true; if (!state.pinned) showSchool(null); }
    })
    .on('mouseleave.inspect', () => { $('tooltip').hidden = true; if (!state.pinned) showSchool(null); });
  return rows;
}
//ai scaffold and implementation
function groupBars(pool, selected) {
  const key = $('group-by').value, metric = $('group-metric').value;
  const groupCount = new Set(pool.map(row => row[key])).size;
  const frame = svgFrame('group-chart', { top: 8, right: 111, bottom: 27, left: 113 }, groupCount * 31 + 35);
  const { g, width, height, svg } = frame;
  svg.attr('aria-label', `Institution-level median ${METRICS[metric].label} grouped by ${key}. Click a bar to select a group.`);
  const groups = d3.groups(pool, row => row[key]).map(([name, rows]) => {
    const selectedGroup = selected.filter(row => row[key] === name);
    return { name, rows, count: rows.filter(row => valid(row[metric])).length,
      median: median(rows.map(row => row[metric])), selected: median(selectedGroup.map(row => row[metric])),
      selectedCount: selectedGroup.filter(row => valid(row[metric])).length };
  }).sort((a, b) => (b.median ?? -Infinity) - (a.median ?? -Infinity));
  if (!groups.length) { chartEmpty(frame, 'No schools match these filters.'); return; }
  const allValues = groups.flatMap(row => [row.median, row.selected]).filter(valid);
  const x = d3.scaleLinear().domain([Math.min(0, ...allValues), Math.max(1, ...allValues)]).nice().range([0, width]);
  const y = d3.scaleBand().domain(groups.map(row => row.name)).range([0, height]).padding(.3);
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${height})`)
    .call(d3.axisBottom(x).ticks(Math.max(2, width / 95)).tickFormat(v => fmt(v, metric, true)));
  const bars = g.selectAll('.group-row').data(groups).join('g').attr('class', 'group-row')
    .attr('transform', row => `translate(0,${y(row.name)})`).attr('role', 'button').attr('tabindex', 0)
    .attr('aria-label', row => `Select ${row.name}, ${row.count} schools with reported values`)
    .on('click', (_, row) => choose(row.rows.map(r => r.id)))
    .on('keydown', (event, row) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(row.rows.map(r => r.id)); } });
  bars.append('rect').attr('class', 'group-hit').attr('x', -110).attr('width', width + 225).attr('height', y.bandwidth()).attr('fill', 'transparent');
  bars.append('text').attr('x', -10).attr('y', y.bandwidth() / 2 + 3).attr('text-anchor', 'end').attr('class', 'group-label')
    .text(row => row.name).append('title').text(row => row.name);
  bars.filter(row => valid(row.median)).append('rect').attr('class', 'pool-bar')
    .attr('x', row => Math.min(x(0), x(row.median))).attr('y', y.bandwidth() * .12)
    .attr('width', row => Math.max(1, Math.abs(x(row.median) - x(0)))).attr('height', y.bandwidth() * .76).attr('rx', 2)
    .attr('fill', row => key === 'control' ? COLORS[row.name] || '#168b8a' : '#168b8a').attr('opacity', .2);
  bars.filter(row => valid(row.selected)).append('rect').attr('class', 'selection-bar')
    .attr('x', row => Math.min(x(0), x(row.selected))).attr('y', y.bandwidth() * .28)
    .attr('width', row => Math.max(1, Math.abs(x(row.selected) - x(0)))).attr('height', y.bandwidth() * .44).attr('rx', 2)
    .attr('fill', row => key === 'control' ? COLORS[row.name] || '#168b8a' : '#168b8a');
  bars.append('text').attr('class', 'group-value').attr('x', width + 10).attr('y', y.bandwidth() / 2 - 1)
    .text(row => valid(row.selected) ? fmt(row.selected, metric, true) : '—');
  bars.append('text').attr('class', 'group-count').attr('x', width + 10).attr('y', y.bandwidth() / 2 + 11)
    .text(row => `${row.selectedCount} / ${row.count} valid`);
  setText('group-note', `${METRICS[metric].label} · solid = ${isActive() ? 'selection' : 'filtered pool'}; pale = pool · click a group to select.`);
}
//ai scaffold
function parallelNote(pool) {
  const incomplete = pool.filter(row => state.axes.some(key => !valid(row[key]))).length;
  const criteria = [...state.ranges].map(([key, [lo, hi]]) => `${METRICS[key].short} ${fmt(lo, key, true)}–${fmt(hi, key, true)}`);
  setText('parallel-note', criteria.length
    ? `${criteria.length} axis range(s): ${criteria.join(' · ')} · ${number.format(incomplete)} profiles with gaps.`
    : `Drag titles ↔ to reorder · drag vertically on an axis to select · ${number.format(incomplete)} profiles with gaps.`);
  $('parallel-note').title = $('parallel-note').textContent;
}

function updateParallelHighlights(selected) {
  const ids = new Set(selected.map(row => row.id)), active = isActive();
  d3.select('#parallel-chart').selectAll('.parallel-lines path')
    .attr('stroke-opacity', row => active ? (ids.has(row.id) ? .5 : .035) : .12)
    .attr('stroke-width', row => active && ids.has(row.id) ? 1.5 : .9)
    .sort((a, b) => Number(ids.has(a.id)) - Number(ids.has(b.id)));
}
//to add in the draggable parallel axes
//used past info for implementation + scaffold
function parallel(pool, selected) {
  const frame = svgFrame('parallel-chart', { top: 43, right: 39, bottom: 22, left: 43 });
  const { g, width, height, svg } = frame;
  svg.attr('aria-label', 'Parallel coordinates; drag axis titles horizontally to reorder and brush vertically on axes to select. Missing values break lines.');
  if (!pool.length) { chartEmpty(frame, 'No schools match these filters.'); return; }
  const x = d3.scalePoint().domain(state.axes).range([0, width]);
  const scales = Object.fromEntries(state.axes.map(key => [key,
    d3.scaleLinear().domain(domainFor(pool.map(row => row[key]), METRICS[key].type === 'percent')).nice().range([height, 0])]));
  const dragging = new Map();
  const position = key => dragging.has(key) ? dragging.get(key) : x(key);
  const line = d3.line().defined(([key, value]) => valid(value)).x(([key]) => position(key)).y(([key, value]) => scales[key](value));
  const paths = g.append('g').attr('class', 'parallel-lines').selectAll('path').data(pool).join('path')
    .attr('d', row => line(state.axes.map(key => [key, row[key]]))).attr('fill', 'none').attr('stroke', color)
    .on('mouseenter', (event, row) => { showTooltip(event, row, state.axes); if (!state.pinned) showSchool(row); })
    .on('mousemove', moveTooltip).on('mouseleave', () => { $('tooltip').hidden = true; if (!state.pinned) showSchool(null); })
    .on('click', (_, row) => pin(row));
  updateParallelHighlights(selected);
  const axes = g.selectAll('.parallel-axis').data(state.axes, key => key).join('g')
    .attr('class', 'parallel-axis axis').attr('data-key', key => key).attr('transform', key => `translate(${x(key)},0)`);
  const reorder = d3.drag().container(() => g.node()).subject((event, key) => ({ x: x(key), y: 0 }))
    .on('start', function (event, key) {
      $('tooltip').hidden = true;
      dragging.set(key, x(key));
      d3.select(this).classed('dragging', true);
    })
    .on('drag', (event, key) => {
      dragging.set(key, Math.max(0, Math.min(width, event.x)));
      state.axes.sort((a, b) => position(a) - position(b));
      x.domain(state.axes);
      axes.attr('transform', metric => `translate(${position(metric)},0)`);
      paths.attr('d', row => line(state.axes.map(metric => [metric, row[metric]])));
    })
    .on('end', () => { dragging.clear(); render(); });
  axes.each(function (key) {
    const axis = d3.select(this);
    axis.call(d3.axisLeft(scales[key]).ticks(Math.max(2, Math.min(4, Math.floor(height / 28)))).tickFormat(value => fmt(value, key, true)));
    axis.insert('rect', ':first-child').attr('class', 'axis-track').attr('x', -11).attr('y', 0).attr('width', 22).attr('height', height).attr('rx', 3);
    const handle = axis.append('g').attr('class', 'axis-drag-handle').attr('role', 'button').attr('tabindex', 0)
      .attr('aria-label', `${METRICS[key].label}: drag left or right to reorder, or use arrow keys. Delete clears this axis range.`)
      .call(reorder)
      .on('keydown', event => {
        const index = state.axes.indexOf(key);
        const next = index + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0);
        if (['ArrowLeft', 'ArrowRight'].includes(event.key) && next >= 0 && next < state.axes.length) {
          event.preventDefault();
          [state.axes[index], state.axes[next]] = [state.axes[next], state.axes[index]];
          render();
          document.querySelector(`.parallel-axis[data-key="${key}"] .axis-drag-handle`).focus();
        } else if (['Delete', 'Backspace'].includes(event.key)) {
          event.preventDefault(); state.ranges.delete(key); render();
          document.querySelector(`.parallel-axis[data-key="${key}"] .axis-drag-handle`).focus();
        }
      });
    handle.append('rect').attr('x', -36).attr('y', -39).attr('width', 72).attr('height', 34).attr('rx', 4);
    handle.append('text').attr('class', 'parallel-label').attr('text-anchor', 'middle').attr('y', -23).text(METRICS[key].short);
    handle.append('text').attr('class', 'axis-drag-hint').attr('text-anchor', 'middle').attr('y', -10).text('↔');
    const updateRange = selection => {
      if (selection && Math.abs(selection[1] - selection[0]) >= 3) {
        const [minimum, maximum] = scales[key].domain();
        // Browser pointer coordinates round fractional SVG positions. Snap the
        // ends of a full-axis gesture so exact 0% and 100% cases stay included.
        state.ranges.set(key, selection.map(pixel => pixel <= 1 ? maximum
          : pixel >= height - 1 ? minimum : scales[key].invert(pixel)).sort((a, b) => a - b));
      } else state.ranges.delete(key);
    };
    const brush = d3.brushY().extent([[-11, 0], [11, height]]).handleSize(8).on('brush', event => {
      if (!event.sourceEvent) return;
      updateRange(event.selection);
      // Keep this brush's DOM alive throughout its gesture. Only redraw linked
      // views; rebuilding the active SVG makes handles jump or stop dragging.
      if (linkedRenderFrame === null) linkedRenderFrame = requestAnimationFrame(() => {
        linkedRenderFrame = null;
        render({ skipParallel: true });
      });
    }).on('end', event => {
      if (!event.sourceEvent) return;
      cancelAnimationFrame(linkedRenderFrame); linkedRenderFrame = null;
      updateRange(event.selection);
      render();
    });
    const group = axis.append('g').attr('class', 'brush parallel-brush').call(brush);
    const range = state.ranges.get(key);
    if (range) group.call(brush.move, [scales[key](range[1]), scales[key](range[0])]);
    group.selectAll('.handle').append('title').text('Drag to resize this range');
  });
  parallelNote(pool);
}
//ai scaffold for refreshing counts, summaries, and linked views.
function render({ skipParallel = false } = {}) {
  if (!state.rows.length) return;
  $('tooltip').hidden = true;
  const { pool, selected } = poolAndSelection();
  setText('pool-count', number.format(pool.length));
  setText('selection-count', isActive() ? number.format(selected.length) : 'All');
  for (const [id, key] of [['summary-price', 'netPrice'], ['summary-earnings', 'earnings10'], ['summary-completion', 'completion']]) {
    setText(id, selected.length ? fmt(median(selected.map(row => row[key])), key) : '—');
  }
  const feedback = $('selection-feedback');
  feedback.hidden = !isActive() && pool.length > 0;
  feedback.textContent = !pool.length ? 'No schools match these filters. Adjust a filter or reset the view.'
    : !selected.length ? 'No schools selected. Clear selection or widen a brushed range to see results.'
    : `${state.ranges.size ? 'Axis ranges' : 'Chart selection'} active · summaries describe the selected schools. Changing filters clears the selection.`;
  $('clear-selection').disabled = !isActive();
  setText('max-price-label', filters().priceActive ? `≤ ${money.format(filters().maxPrice)}` : 'Any price');
  const costX = $('cost-x').value, costY = $('cost-y').value;
  const first = scatter('cost-chart', pool, selected, costX, costY);
  const correlationRows = isActive() ? first.filter(row => selected.some(s => s.id === row.id)) : first;
  const correlation = spearman(correlationRows, costX, costY);
  setText('cost-note', `${first.length} / ${pool.length} plottable · Spearman ρ ${valid(correlation.rho) ? correlation.rho.toFixed(2) : 'n/a'} (${correlation.n} ${isActive() ? 'selected' : 'schools'}) · drag to select.`);
  const pca = $('debt-mode').value === 'pca';
  $('debt-x').disabled = pca; $('debt-y').disabled = pca;
  const second = scatter('debt-chart', pool, selected, $('debt-x').value, $('debt-y').value, pca);
  setText('debt-note', pca ? `${second.length} / ${pool.length} complete profiles · national PCA stays fixed with filters · details in Methods.` :
    `${second.length} / ${pool.length} plottable · color = institution control · hover for values; click to pin.`);
  groupBars(pool, selected);
  if (skipParallel) { updateParallelHighlights(selected); parallelNote(pool); }
  else parallel(pool, selected);
  showSchool(state.pinned);
}
//ai scaffold + implementation
function populateMethods() {
  const a = state.analysis;
  const pre = object => `<pre>${escape(JSON.stringify(object, null, 2))}</pre>`;
  $('methods-content').innerHTML = `
    <p class="dialog-intro">Compare cost, debt, and outcomes together. This is an institution-level comparison, not a college ranking or a prediction of an individual's earnings.</p>
    <h3>Source & cohort</h3><p>U.S. Department of Education College Scorecard, May 19, 2025 institution archive, obtained through the proposal's public mirror. ${number.format(state.rows.length)} active, predominantly bachelor's-degree institutions with positive undergraduate enrollment in the 50 states and Washington, DC.</p>
    <p>The archive combines the most recent available cohorts: costs, debt, earnings, and completion can refer to different students and years. Earnings are medians among federally aided former students working and not enrolled; six-year completion describes first-time, full-time students. Graduate debt covers federal borrower debt, not all student borrowing. Net price is annual cost after grants and scholarships for eligible Title IV students; grants are not debt.</p>
    <p><a href="https://collegescorecard.ed.gov/data/" target="_blank" rel="noopener">Official data & documentation ↗</a> · <a href="https://github.com/chhuang216/student-outcomes-reporting" target="_blank" rel="noopener">Archive mirror ↗</a> · <a href="data/provenance.json" target="_blank">Pinned commit & SHA-256 ↗</a> · <a href="data/colleges.csv" download>Prepared CSV ↓</a></p>
    <h3>Linked interaction</h3><p>Filters define the pool. Changing a filter, price ceiling, or search clears the previous selection and starts with all matching schools. Scatter brushes and clickable groups select by UNITID; Replace, Add, and Intersect act on the current linked selection, then clear old axis ranges. Parallel-axis ranges combine with AND and intersect an existing chart selection. Drag an axis title horizontally to reorder; drag vertically on an axis to select, move its selected interval, or drag an endpoint to resize. Click unused axis space to clear that range; Clear selection removes all ranges and chart selections. Axis titles also support arrow keys to reorder and Delete to clear their range. A price ceiling excludes schools with unreported net prices; Any price includes them. Search filters institution names or exact UNITID.</p>
    <h3>Summaries & missing values</h3><p>Summary values and bars are unweighted medians of reported values: each school counts equally. Bar labels show selected-valid / pool-valid counts. Scatterplots omit missing x/y pairs; parallel lines break at missing values. Correlations use pairwise-complete Spearman ranks including ties, calculated on the selection when active. An empty selection stays empty. SAT is optional.</p>
    <h3>PCA & clustering</h3><p>The fixed national model uses net price, graduate debt, 10-year earnings, completion, retention, Pell share, and enrollment. Dollar and count inputs use log1p, then all seven inputs are standardized. Complete-case PCA and K-means are fitted once; filtering never refits them. Model comparison and imputation sensitivity are below. Cluster IDs are exploratory labels and carry no rank.</p>
    <div class="analysis-overview" id="analysis-overview"></div>
    <details><summary>Full PCA model output</summary>${pre(a.pca)}</details>
    <details><summary>K = 2–6 comparison & median-imputation sensitivity</summary>${pre({ clustering: a.clustering, sensitivity: a.sensitivity })}</details>
    <details><summary>Correlations by control and admission band</summary>${pre(a.correlations)}</details>
    <details><summary>Full reproducible analytical output</summary>${pre(a)}</details>
    <h3>Interpretation</h3><p>Associations can reflect student background, selection, program mix, and local labor markets. They do not establish an effect of attending a school. Compare admissions bands and institution controls before generalizing. Unreported outcomes and complete-case exclusions may introduce selection bias.</p>`;
  const pca = a.pca || {}, clustering = a.clustering || {}, sensitivity = a.sensitivity || {};
  const decimal = value => valid(value) ? value.toFixed(3) : 'n/a';
  const table = (headers, rows) => `<table><thead><tr>${headers.map(h => `<th>${escape(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const pairRows = (a.correlations?.pairs || []).map(row => [METRICS[row.x]?.label || row.x, METRICS[row.y]?.label || row.y, row.n, decimal(row.rho)]);
  $('analysis-overview').innerHTML = `<p><strong>${number.format(pca.nComplete || 0)}</strong> complete profiles included; <strong>${number.format(pca.nExcluded || 0)}</strong> excluded from the complete-case model. They remain in other views wherever values are available. Missing SAT: ${number.format(a.quality?.missing?.sat || 0)} schools.</p>
    <h3>National relationships</h3>${table(['Measure', 'Compared with', 'Valid n', 'Spearman ρ'], pairRows)}
    <details><summary>Net price and earnings within comparable groups</summary>
    ${table(['Control', 'Valid n', 'Spearman ρ'], (a.correlations?.byControl || []).map(row => [row.group, row.n, decimal(row.rho)]))}
    ${table(['Admission rate band', 'Valid n', 'Spearman ρ'], (a.correlations?.byAdmission || []).map(row => [row.group, row.n, decimal(row.rho)]))}</details>
    <h3>PCA: how to read the profile map</h3><p>Nearby dots have similar standardized profiles across seven measures. PC1 and PC2 summarize ${(100 * (pca.explainedVariance || []).slice(0, 2).reduce((sum, value) => sum + value, 0)).toFixed(1)}% of total variance. Loadings show the direction and contribution of each transformed input; the sign of a component is arbitrary.</p>
    ${table(['Input', 'PC1 loading', 'PC2 loading'], (pca.loadings || []).map(row => [METRICS[row.feature]?.label || row.feature, decimal(row.pc1), decimal(row.pc2)]))}
    <h3>K-means model comparison</h3><p>Chosen K = ${clustering.chosenK ?? 'n/a'}. Inertia decreases with larger K; silhouette measures separation (larger is better). These exploratory groups do not measure college quality.</p>
    ${table(['K', 'Inertia', 'Silhouette'], (clustering.diagnostics || []).map(row => [row.k, valid(row.inertia) ? number.format(Math.round(row.inertia)) : 'n/a', decimal(row.silhouette)]))}
    <p>Chosen-model profile medians (descriptive labels only):</p>
    ${table(['Cluster', 'Schools', 'Net price', 'Debt', 'Earnings, 10y', 'Completion'], (clustering.profiles || []).map(row => [row.cluster, row.n, fmt(row.medians.netPrice, 'netPrice'), fmt(row.medians.debt, 'debt'), fmt(row.medians.earnings10, 'earnings10'), fmt(row.medians.completion, 'completion')]))}
    <p>Median-imputation sensitivity: ${number.format(sensitivity.nWithImputedInputs || 0)} profiles have filled inputs. Agreement on original complete profiles (adjusted Rand index): ${decimal(sensitivity.adjustedRandOnComplete)}. PC absolute cosine similarity: ${(sensitivity.componentAbsoluteCosines || []).map(decimal).join(', ')}. These checks quantify sensitivity to missing data; they do not eliminate missing-data bias.</p>`;
}
//AI Scaffold + implementation
function setup() {
  ['cost-x', 'cost-y', 'debt-x', 'debt-y', 'group-metric'].forEach((id, index) => metricOptions(id, ['netPrice', 'earnings10', 'debt', 'earnings10', 'netPrice'][index]));
  ['state', 'region', 'control', 'locale'].forEach(key => {
    const element = $(`filter-${key}`);
    element.add(new Option(`All ${key === 'control' ? 'controls' : key === 'locale' ? 'locales' : key === 'region' ? 'regions' : 'states'}`, ''));
    [...new Set(state.rows.map(row => row[key]))].filter(Boolean).sort().forEach(value => element.add(new Option(value, value)));
    element.addEventListener('change', changePool);
  });
  const max = Math.ceil(Math.max(0, ...state.rows.map(r => r.netPrice).filter(valid)) / 1000) * 1000;
  $('max-price').max = max; $('max-price').value = max;
  $('max-price').addEventListener('input', changePool);
  let searchTimer;
  $('search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(changePool, 120); });
  ['cost-x', 'cost-y', 'debt-x', 'debt-y', 'debt-mode', 'group-by', 'group-metric'].forEach(id => $(id).addEventListener('change', render));
  $('clear-selection').addEventListener('click', clearSelection);
  $('reset-button').addEventListener('click', () => {
    clearTimeout(searchTimer);
    ['state', 'region', 'control', 'locale'].forEach(key => { $(`filter-${key}`).value = ''; });
    $('search').value = ''; $('max-price').value = max; $('selection-mode').value = 'replace';
    $('cost-x').value = 'netPrice'; $('cost-y').value = 'earnings10';
    $('debt-x').value = 'debt'; $('debt-y').value = 'earnings10'; $('debt-mode').value = 'scatter';
    $('group-by').value = 'control'; $('group-metric').value = 'netPrice';
    state.axes = ['netPrice', 'debt', 'earnings10', 'completion', 'retention', 'pell'];
    $('axis-options').hidden = true;
    $('axis-settings').setAttribute('aria-expanded', 'false');
    renderAxisOptions(); clearSelection();
  });
  renderAxisOptions();
  $('axis-settings').addEventListener('click', () => {
    const opening = $('axis-options').hidden;
    $('axis-options').hidden = !opening;
    $('axis-settings').setAttribute('aria-expanded', String(opening));
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.axis-picker')) {
      $('axis-options').hidden = true;
      $('axis-settings').setAttribute('aria-expanded', 'false');
    }
  });
  $('methods-button').addEventListener('click', () => $('methods-dialog').showModal());
  $('close-methods').addEventListener('click', () => $('methods-dialog').close());
  $('about-button').addEventListener('click', () => $('about-dialog').showModal());
  $('close-about').addEventListener('click', () => $('about-dialog').close());
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  populateMethods();
  setText('data-status', `College Scorecard · May 2025 archive · ${number.format(state.rows.length)} schools`);
  $('loading-message').hidden = true;
  render();
  let resizeFrame;
  new ResizeObserver(() => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(render); }).observe($('cost-chart'));
}
//scaffold
function renderAxisOptions() {
  $('axis-options').innerHTML = '<p>Choose 2–6 axes. Ranges on removed axes are cleared.</p>';
  for (const [key, metric] of Object.entries(METRICS)) {
    const label = document.createElement('label');
    const input = document.createElement('input'); input.type = 'checkbox'; input.value = key; input.checked = state.axes.includes(key);
    input.disabled = (!input.checked && state.axes.length >= 6) || (input.checked && state.axes.length <= 2);
    input.addEventListener('change', () => {
      state.axes = input.checked ? [...state.axes, key] : state.axes.filter(k => k !== key);
      state.ranges.delete(key); renderAxisOptions(); render();
    });
    label.append(input, document.createTextNode(metric.label)); $('axis-options').append(label);
  }
}
//scaffold
try {
  if (!d3) throw new Error('The local D3 library could not be loaded. Check vendor/d3.min.js.');
  [state.rows, state.analysis, state.provenance] = await Promise.all([
    fetch('./data/colleges.json').then(checkedJSON), fetch('./data/analysis.json').then(checkedJSON), fetch('./data/provenance.json').then(checkedJSON),
  ]);
  if (!Array.isArray(state.rows) || !state.rows.length) throw new Error('The prepared institution dataset is empty.');
  setup();
} catch (error) {
  console.error(error);
  $('loading-message').hidden = false;
  $('loading-message').textContent = `Could not load the dashboard. Start the local server with npm start, then open http://localhost:3320. ${error.message}`;
}

function checkedJSON(response) {
  if (!response.ok) throw new Error(`${response.url.split('/').pop()}: HTTP ${response.status}`);
  return response.json();
}
