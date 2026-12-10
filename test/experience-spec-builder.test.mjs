import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExperience } from '../lib/builder.mjs';
import { EXPERIENCE_SPEC_KIND } from '../lib/experience-spec.mjs';

const spec = { kind: EXPERIENCE_SPEC_KIND, title: 'Time and memory', elements: [{ id: 'heading', type: 'heading', level: 1, text: 'Time and memory' }, { id: 'chart', type: 'chart', chartType: 'bar', title: 'Estimated change', labels: ['A', 'B'], series: [{ name: 'Estimate', values: [1, 2] }] }] };

test('builder compiles a compact spec and retains editable source', async () => {
  let verifiedHtml = '';
  const result = await buildExperience({
    prompt: 'Why does time seem to move faster as we age?',
    context: {},
    complete: async (messages) => {
      assert.match(messages[0].content, /infiniteboard\/experience-spec@1/);
      return { title: spec.title, project: spec, model: 'fixture' };
    },
    verify: async (html) => { verifiedHtml = html; return { ok: true, summary: 'fixture verified' }; },
    maxAttempts: 1
  });
  assert.equal(result.project, spec);
  assert.equal(result.html, verifiedHtml);
  assert.match(result.html, /<h1>Time and memory<\/h1>/);
  assert.equal(result.manifest.kind, EXPERIENCE_SPEC_KIND);
});

test('builder keeps full project code as an escape route', async () => {
  const project = { entry: 'index.html', files: { 'index.html': '<!doctype html><html><body><h1>Custom experience</h1></body></html>' } };
  const result = await buildExperience({
    prompt: 'Make a custom experience',
    context: {},
    complete: async () => ({ title: 'Custom experience', project }),
    verify: async () => ({ ok: true }),
    maxAttempts: 1
  });
  assert.match(result.html, /<h1>Custom experience<\/h1>/);
  assert.equal(result.project, project);
});

