export const EXPERIENCE_SPEC_KIND = 'infiniteboard/experience-spec@1';

const COLORS = ['#6d5efc', '#11a88a', '#f59e0b', '#ef5b72', '#3b82f6', '#8b5cf6'];
const WIDTHS = new Set(['full', 'half', 'third']);
const TYPES = new Set(['heading', 'text', 'callout', 'metric', 'chart', 'graph', 'table', 'image', 'code', 'divider']);
const fail = (message) => { throw new Error(message); };
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function string(value, name, max = 4000) {
  if (typeof value !== 'string' || value.length > max) fail(name + ' must be a string of at most ' + max + ' characters');
  return value;
}

function imageSource(value) {
  if (typeof value !== 'string' || value.length > 300000) fail('image.src must be a local asset path or a small data image');
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value)) return value;
  if (/^\/(?:assets|uploads)\/[A-Za-z0-9._/-]+$/.test(value) && !value.split('/').includes('..')) return value;
  fail('image.src must use a supplied local asset; remote URLs are not allowed');
}

function normalizeElement(raw, index, ids) {
  if (!plain(raw) || !TYPES.has(raw.type)) fail('elements[' + index + '] has an unsupported type');
  const id = raw.id === undefined ? 'e' + String(index + 1).padStart(3, '0') : string(raw.id, 'element.id', 64);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) fail('element ids must be unique and use letters, numbers, _ or -');
  ids.add(id);
  const width = raw.width === undefined ? 'full' : raw.width;
  if (!WIDTHS.has(width)) fail('element.width must be full, half or third');
  const base = { id, width, type: raw.type };
  if (raw.type === 'heading') {
    const level = raw.level === undefined ? 2 : raw.level;
    if (![1, 2, 3].includes(level)) fail('heading.level must be 1, 2 or 3');
    return { ...base, level, text: string(raw.text, 'heading.text') };
  }
  if (raw.type === 'text') {
    const style = raw.style === undefined ? 'body' : raw.style;
    if (!['body', 'lead', 'quote'].includes(style)) fail('text.style must be body, lead or quote');
    return { ...base, style, text: string(raw.text, 'text.text') };
  }
  if (raw.type === 'callout') {
    const tone = raw.tone === undefined ? 'info' : raw.tone;
    if (!['info', 'warning', 'success', 'question'].includes(tone)) fail('callout.tone is invalid');
    return { ...base, tone, title: raw.title === undefined ? '' : string(raw.title, 'callout.title', 240), text: string(raw.text, 'callout.text') };
  }
  if (raw.type === 'metric') {
    return { ...base, label: string(raw.label, 'metric.label', 240), value: string(String(raw.value), 'metric.value', 240), detail: raw.detail === undefined ? '' : string(raw.detail, 'metric.detail', 500) };
  }
  if (raw.type === 'chart') {
    const chartType = raw.chartType, labels = raw.labels, series = raw.series;
    if (!['bar', 'line'].includes(chartType) || !Array.isArray(labels) || labels.length < 1 || labels.length > 40 || !Array.isArray(series) || series.length < 1 || series.length > 6) fail('chart needs bar or line data with 1-40 labels and 1-6 series');
    const cleanLabels = labels.map((item) => string(item, 'chart label', 80));
    const cleanSeries = series.map((item) => {
      if (!plain(item) || !Array.isArray(item.values) || item.values.length !== cleanLabels.length) fail('each chart series must match the label count');
      const values = item.values.map((number) => {
        if (typeof number !== 'number' || !Number.isFinite(number) || Math.abs(number) > 1e12) fail('chart values must be finite numbers');
        return number;
      });
      return { name: string(item.name, 'series.name', 120), values };
    });
    return { ...base, chartType, title: string(raw.title, 'chart.title', 240), labels: cleanLabels, series: cleanSeries };
  }
  if (raw.type === 'graph') {
    if (!Array.isArray(raw.nodes) || raw.nodes.length < 2 || raw.nodes.length > 24 || !Array.isArray(raw.edges) || raw.edges.length > 120) fail('graph needs 2-24 nodes and at most 120 edges');
    const nodeIds = new Set();
    const nodes = raw.nodes.map((node) => {
      if (!plain(node)) fail('graph nodes must be objects');
      const nodeId = string(node.id, 'graph node.id', 64);
      if (!/^[A-Za-z0-9_-]+$/.test(nodeId) || nodeIds.has(nodeId)) fail('graph node ids must be unique and simple');
      nodeIds.add(nodeId);
      return { id: nodeId, label: string(node.label, 'graph node.label', 120) };
    });
    const edges = raw.edges.map((edge) => {
      if (!plain(edge) || !nodeIds.has(edge.from) || !nodeIds.has(edge.to)) fail('graph edges must reference existing nodes');
      return { from: edge.from, to: edge.to, label: edge.label === undefined ? '' : string(edge.label, 'graph edge.label', 100) };
    });
    return { ...base, title: string(raw.title, 'graph.title', 240), nodes, edges };
  }
  if (raw.type === 'table') {
    if (!Array.isArray(raw.columns) || raw.columns.length < 1 || raw.columns.length > 20 || !Array.isArray(raw.rows) || raw.rows.length > 200) fail('table needs 1-20 columns and at most 200 rows');
    const columns = raw.columns.map((item) => string(item, 'table column', 120));
    const rows = raw.rows.map((row) => {
      if (!Array.isArray(row) || row.length !== columns.length) fail('table rows must match the column count');
      return row.map((cell) => string(String(cell), 'table cell', 1000));
    });
    return { ...base, title: raw.title === undefined ? '' : string(raw.title, 'table.title', 240), columns, rows };
  }
  if (raw.type === 'image') return { ...base, src: imageSource(raw.src), alt: string(raw.alt, 'image.alt', 500), caption: raw.caption === undefined ? '' : string(raw.caption, 'image.caption', 500) };
  if (raw.type === 'code') return { ...base, language: raw.language === undefined ? '' : string(raw.language, 'code.language', 40), text: string(raw.text, 'code.text', 12000) };
  return base;
}

function renderChart(element) {
  const width = 760, height = 330, left = 54, right = 18, top = 24, bottom = 58;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const all = element.series.flatMap((item) => item.values), min = Math.min(0, ...all), max = Math.max(1, ...all);
  const y = (value) => top + (max - value) / (max - min || 1) * plotHeight;
  const x = (index) => left + (index + 0.5) * plotWidth / element.labels.length;
  const grid = Array.from({ length: 5 }, (_, index) => {
    const value = min + (max - min) * index / 4, py = y(value);
    return '<g><line x1="' + left + '" y1="' + py + '" x2="' + (width - right) + '" y2="' + py + '" class="grid"/><text x="' + (left - 8) + '" y="' + (py + 4) + '" text-anchor="end" class="axis">' + escapeHtml(Number(value.toPrecision(3))) + '</text></g>';
  }).join('');
  const marks = element.chartType === 'bar' ? element.series.map((item, seriesIndex) => item.values.map((value, index) => {
    const slot = plotWidth / element.labels.length, barWidth = Math.min(34, slot * 0.72 / element.series.length);
    const px = x(index) - element.series.length * barWidth / 2 + seriesIndex * barWidth;
    const py = Math.min(y(value), y(0)), barHeight = Math.max(1, Math.abs(y(value) - y(0)));
    return '<rect x="' + px + '" y="' + py + '" width="' + barWidth + '" height="' + barHeight + '" rx="4" fill="' + COLORS[seriesIndex] + '"><title>' + escapeHtml(item.name + ', ' + element.labels[index] + ': ' + value) + '</title></rect>';
  }).join('')).join('') : element.series.map((item, seriesIndex) => {
    const points = item.values.map((value, index) => [x(index), y(value)]);
    const path = points.map(([px, py], index) => (index ? 'L' : 'M') + px.toFixed(1) + ',' + py.toFixed(1)).join(' ');
    return '<path d="' + path + '" fill="none" stroke="' + COLORS[seriesIndex] + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' + points.map(([px, py], index) => '<circle cx="' + px + '" cy="' + py + '" r="4" fill="' + COLORS[seriesIndex] + '"><title>' + escapeHtml(item.name + ', ' + element.labels[index] + ': ' + item.values[index]) + '</title></circle>').join('');
  }).join('');
  const labels = element.labels.map((label, index) => '<text x="' + x(index) + '" y="' + (height - 31) + '" text-anchor="middle" class="axis">' + escapeHtml(label.slice(0, 14)) + '</text>').join('');
  const legend = element.series.map((item, index) => '<span><i style="background:' + COLORS[index] + '"></i>' + escapeHtml(item.name) + '</span>').join('');
  return '<figure class="ib-card ib-chart ' + element.width + '" id="' + element.id + '"><figcaption>' + escapeHtml(element.title) + '</figcaption><svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + escapeHtml(element.title) + '">' + grid + marks + labels + '</svg><div class="ib-legend">' + legend + '</div></figure>';
}

function renderGraph(element) {
  const width = 760, height = 400, cx = width / 2, cy = height / 2, radius = 145, nodeRadius = 34;
  const positions = new Map(element.nodes.map((node, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / element.nodes.length;
    return [node.id, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius }];
  }));
  const edges = element.edges.map((edge) => {
    const from = positions.get(edge.from), to = positions.get(edge.to), midX = (from.x + to.x) / 2, midY = (from.y + to.y) / 2;
    return '<g><line x1="' + from.x + '" y1="' + from.y + '" x2="' + to.x + '" y2="' + to.y + '" class="edge"/><title>' + escapeHtml(edge.label) + '</title>' + (edge.label ? '<text x="' + midX + '" y="' + midY + '" class="edge-label">' + escapeHtml(edge.label.slice(0, 20)) + '</text>' : '') + '</g>';
  }).join('');
  const nodes = element.nodes.map((node, index) => {
    const point = positions.get(node.id), color = COLORS[index % COLORS.length];
    return '<g><circle cx="' + point.x + '" cy="' + point.y + '" r="' + nodeRadius + '" fill="' + color + '"/><text x="' + point.x + '" y="' + (point.y + 4) + '" class="node-label">' + escapeHtml(node.label.slice(0, 18)) + '</text><title>' + escapeHtml(node.label) + '</title></g>';
  }).join('');
  const details = '<ol class="ib-graph-details">' + element.edges.map((edge) => {
    const from = element.nodes.find((node) => node.id === edge.from).label, to = element.nodes.find((node) => node.id === edge.to).label;
    return '<li>' + escapeHtml(from + (edge.label ? ' ' + edge.label + ' ' : ' connects to ') + to) + '</li>';
  }).join('') + '</ol>';
  return '<figure class="ib-card ib-graph ' + element.width + '" id="' + element.id + '"><figcaption>' + escapeHtml(element.title) + '</figcaption><svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + escapeHtml(element.title) + '">' + edges + nodes + '</svg>' + details + '</figure>';
}

function renderElement(element) {
  const id = ' id="' + escapeHtml(element.id) + '"';
  if (element.type === 'heading') return '<header class="ib-heading ' + element.width + '"' + id + '><h' + element.level + '>' + escapeHtml(element.text) + '</h' + element.level + '></header>';
  if (element.type === 'text') return '<article class="ib-card ib-text ' + element.style + ' ' + element.width + '"' + id + '><p>' + escapeHtml(element.text) + '</p></article>';
  if (element.type === 'callout') return '<aside class="ib-card ib-callout ' + element.tone + ' ' + element.width + '"' + id + '>' + (element.title ? '<strong>' + escapeHtml(element.title) + '</strong>' : '') + '<p>' + escapeHtml(element.text) + '</p></aside>';
  if (element.type === 'metric') return '<article class="ib-card ib-metric ' + element.width + '"' + id + '><span>' + escapeHtml(element.label) + '</span><strong>' + escapeHtml(element.value) + '</strong>' + (element.detail ? '<small>' + escapeHtml(element.detail) + '</small>' : '') + '</article>';
  if (element.type === 'chart') return renderChart(element);
  if (element.type === 'graph') return renderGraph(element);
  if (element.type === 'table') return '<div class="ib-card ib-table ' + element.width + '"' + id + '>' + (element.title ? '<h3>' + escapeHtml(element.title) + '</h3>' : '') + '<div class="ib-table-scroll"><table><thead><tr>' + element.columns.map((column) => '<th scope="col">' + escapeHtml(column) + '</th>').join('') + '</tr></thead><tbody>' + element.rows.map((row) => '<tr>' + row.map((cell) => '<td>' + escapeHtml(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></div>';
  if (element.type === 'image') return '<figure class="ib-card ib-image ' + element.width + '"' + id + '><img src="' + escapeHtml(element.src) + '" alt="' + escapeHtml(element.alt) + '" loading="lazy"/>' + (element.caption ? '<figcaption>' + escapeHtml(element.caption) + '</figcaption>' : '') + '</figure>';
  if (element.type === 'code') return '<pre class="ib-card ib-code ' + element.width + '"' + id + '><code>' + escapeHtml(element.text) + '</code></pre>';
  return '<hr class="ib-divider ' + element.width + '"' + id + '/>';
}

const css = ':root{color-scheme:light dark;--bg:#10131b;--card:#1b2030;--line:#31394b;--text:#f4f6fc;--muted:#a7b0c2;--accent:#9b8cff}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 10% 0%,#252242 0,transparent 42%),var(--bg);color:var(--text);font:15px/1.55 Inter,ui-sans-serif,system-ui,sans-serif}.ib-board{width:min(1200px,100%);margin:0 auto;padding:clamp(18px,4vw,48px);display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px;align-items:start}.full{grid-column:span 6}.half{grid-column:span 3}.third{grid-column:span 2}.ib-card{min-width:0;padding:20px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(145deg,#202638,var(--card));box-shadow:0 12px 32px #0003}.ib-heading{padding:4px 2px}.ib-heading h1,.ib-heading h2,.ib-heading h3{margin:0;line-height:1.16;letter-spacing:-.035em}.ib-heading h1{font-size:clamp(30px,5vw,48px)}.ib-heading h2{font-size:clamp(24px,3vw,34px)}.ib-heading h3{font-size:21px}.ib-text p,.ib-callout p{margin:0;white-space:pre-wrap}.ib-text.lead{font-size:19px;color:#e2e6f2}.ib-text.quote{border-left:3px solid var(--accent);font-size:18px;color:#d7d1ff}.ib-callout strong{display:block;margin-bottom:5px}.ib-callout.info{border-color:#6d5efc88}.ib-callout.warning{border-color:#f59e0b88}.ib-callout.success{border-color:#11a88a88}.ib-callout.question{border-color:#3b82f688}.ib-metric span,.ib-metric small{display:block;color:var(--muted)}.ib-metric strong{display:block;margin:6px 0;font-size:clamp(25px,4vw,40px);line-height:1.1}.ib-chart,.ib-graph,.ib-image{margin:0}.ib-chart figcaption,.ib-graph figcaption{font-weight:650;font-size:18px;margin-bottom:12px}.ib-chart svg,.ib-graph svg{display:block;width:100%;height:auto;overflow:visible}.grid{stroke:#ffffff16;stroke-width:1}.axis{fill:var(--muted);font-size:12px}.ib-legend{display:flex;gap:16px;flex-wrap:wrap;margin-top:10px;color:var(--muted);font-size:12px}.ib-legend span{display:flex;align-items:center;gap:6px}.ib-legend i{width:9px;height:9px;border-radius:50%}.edge{stroke:#7b8498;stroke-width:2}.edge-label{fill:var(--muted);font-size:12px;text-anchor:middle;paint-order:stroke;stroke:var(--card);stroke-width:5px;stroke-linejoin:round}.node-label{fill:white;font-size:13px;text-anchor:middle;font-weight:650}.ib-graph-details{margin:6px 0 0;padding-left:22px;color:var(--muted);font-size:13px}.ib-table h3{margin:0 0 12px}.ib-table-scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px}th,td{padding:9px 11px;border-bottom:1px solid var(--line);text-align:left}th{color:#d5d9e6;font-weight:650}.ib-image img{display:block;width:100%;max-height:520px;object-fit:contain;border-radius:10px}.ib-image figcaption{margin-top:9px;color:var(--muted);font-size:13px}.ib-code{overflow:auto;white-space:pre-wrap;font:13px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace}.ib-divider{height:1px;border:0;background:var(--line)}@media(max-width:720px){.ib-board{grid-template-columns:repeat(2,minmax(0,1fr));padding:18px}.full{grid-column:span 2}.half,.third{grid-column:span 1}}@media(max-width:420px){.ib-board{display:block}.ib-board>*{margin-bottom:12px}}';

export function compileExperienceSpec(spec) {
  if (!plain(spec) || spec.kind !== EXPERIENCE_SPEC_KIND) fail('Unsupported experience spec kind');
  if (!Array.isArray(spec.elements) || spec.elements.length < 1 || spec.elements.length > 80) fail('Experience spec needs 1-80 elements');
  const title = string(spec.title || 'InfiniteBoard experience', 'spec.title', 200), ids = new Set();
  const elements = spec.elements.map((element, index) => normalizeElement(element, index, ids));
  const content = elements.map(renderElement).join('');
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(title) + '</title><style>' + css + '</style></head><body><main class="ib-board" aria-label="' + escapeHtml(title) + '">' + content + '</main></body></html>';
  if (Buffer.byteLength(html) > 3500000) fail('Compiled experience exceeds 3.5 MB');
  return { html, manifest: { kind: EXPERIENCE_SPEC_KIND, title, elements: elements.map(({ id, type }) => ({ id, type })) } };
}

