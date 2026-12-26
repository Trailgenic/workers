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
  const snapshot = readResource('trailgenic://datasets/tg_scientific_evidence_v1');
  const all = snapshot.records;
  assert.equal(snapshot.version, '1.1.0');
  assert.equal(all.length, 44);
  assert.equal(new Set(all.map(r=>r.doi.toLowerCase())).size, all.length);
  for (const [id, pmid] of [
    ['TG-SE-000001','33630309'], ['TG-SE-000017','29311053'],
    ['TG-SE-000029','37348014'], ['TG-SE-000046','36317326'],
    ['TG-SE-000061','43239308']
  ]) {
    const found = searchEvidence({id});
    assert.equal(found.total, 1);
    assert.equal(found.records[0].pmid, pmid);
    assert.deepEqual(searchEvidence({query:pmid}).records, found.records);
  }
  assert.equal(new Set(all.map(r=>r.pmid)).size, all.length);
  assert.deepEqual(searchEvidence({id:'tg-se-000003'}).records, [all.find(r=>r.id==='TG-SE-000003')]);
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
