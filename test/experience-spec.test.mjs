import test from 'node:test';
import assert from 'node:assert/strict';
import { compileExperienceSpec, EXPERIENCE_SPEC_KIND } from '../lib/experience-spec.mjs';

const sample = {
  kind: EXPERIENCE_SPEC_KIND,
  title: 'Energy and growth',
  elements: [
    { id: 'title', type: 'heading', level: 1, text: 'Energy changes' },
    { type: 'text', style: 'lead', text: 'A compact source format becomes a complete interface.' },
    { id: 'growth', type: 'chart', chartType: 'line', title: 'Growth', labels: ['A', 'B', 'C'], series: [{ name: 'Observed', values: [1, 3, 2] }] },
    { id: 'mechanism', type: 'graph', title: 'Mechanism', nodes: [{ id: 'sun', label: 'Sunlight' }, { id: 'plant', label: 'Plant' }], edges: [{ from: 'sun', to: 'plant', label: 'powers' }] },
    { type: 'table', columns: ['Term', 'Meaning'], rows: [['Energy', 'Capacity for change']] }
  ]
};

test('compiles compact elements into an accessible standalone experience', () => {
  const result = compileExperienceSpec(sample);
  assert.match(result.html, /<h1>Energy changes<\/h1>/);
  assert.match(result.html, /class="ib-card ib-chart/);
  assert.match(result.html, /role="img" aria-label="Growth"/);
  assert.match(result.html, /Sunlight powers Plant/);
  assert.match(result.html, /<th scope="col">Term<\/th>/);
  assert.equal(result.manifest.elements.length, 5);
});

test('escapes generated text instead of interpreting it as markup', () => {
  const result = compileExperienceSpec({ ...sample, elements: [{ type: 'text', text: '<img src=x onerror=alert(1)>' }] });
  assert.match(result.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(result.html, /<img src=x onerror/);
});

test('rejects untrusted image URLs and malformed relationships', () => {
  assert.throws(() => compileExperienceSpec({ ...sample, elements: [{ type: 'image', src: 'https://example.com/a.png', alt: 'A' }] }), /remote URLs/);
  assert.throws(() => compileExperienceSpec({ ...sample, elements: [{ type: 'graph', title: 'G', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'missing' }] }] }), /existing nodes/);
});

