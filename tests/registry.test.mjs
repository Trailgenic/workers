import test from 'node:test';
import assert from 'node:assert/strict';
import { DATA_TOOLS, SUPPORTED_MCP_PROTOCOL_VERSIONS, BUILD, mcpTools } from '../lib/registry.js';
import { resourceInventory } from '../lib/resources.js';

test('all registry tools are preserved and annotated', () => {
  assert.equal(BUILD.version, '1.9.0');
  assert.deepEqual(SUPPORTED_MCP_PROTOCOL_VERSIONS, ['2025-11-25','2025-06-18']);
  assert.deepEqual(mcpTools().map((tool) => tool.name).sort(), DATA_TOOLS.map((tool) => tool.id).sort());
  for (const tool of mcpTools()) assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
});

test('resources are generated', () => {
  const uris = resourceInventory().map(r => r.uri);
  assert.ok(uris.includes('trailgenic://datasets/index'));
  assert.ok(uris.every(uri => uri.startsWith('trailgenic://')));
});

import { searchEvidence } from '../lib/science.js';
import { readResource } from '../lib/resources.js';
test('scientific evidence includes only the reviewed public release', () => {
  const all = readResource('trailgenic://datasets/tg_scientific_evidence_v1').records;
  assert.equal(all.length, 39);
  assert.equal(new Set(all.map(r=>r.pmid)).size, all.length);
  assert.deepEqual(searchEvidence({id:'tg-se-000003'}).records, [all[0]]);
  assert.equal(searchEvidence({query:all[0].doi}).records[0].id, all[0].id);
  assert.equal(searchEvidence({query:'  '}).total, 0);
  assert.equal(searchEvidence({id:'unlisted'}).total, 0);
  assert.equal(searchEvidence({query:'35247352',role:'Context'}).total, 0);
  const pages = [];
  let offset = 0;
  do {
    const result = searchEvidence({offset});
    pages.push(...result.records);
    offset = result.next_offset;
  } while (offset !== null);
  assert.deepEqual(pages, all);
});
