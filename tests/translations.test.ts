import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDraft } from '../src/lib/translations/generate';
import { inScope, wineLabel, normalize, status, type Row } from '../src/lib/translations/model';
import { addTranslations } from '../src/lib/translations/public';

const row: Row = {
  item_id: 't1', kind: 'tapas', name: '문어', label: '', source: { name: '문어', desc: '감자' },
  visible: true, wine_active: false, wine_unused: false, source_hash: 'example', locale: 'ja', revision: 0, draft: null, published: null,
  draft_current: false, published_current: false, published_at: null,
};

test('draft, stale source, published and review are distinct', () => {
  assert.equal(status(row), '미번역');
  const draft = { name: 'タコ' };
  assert.equal(status({ ...row, draft }), '원문 변경');
  assert.equal(status({ ...row, draft, draft_current: true, published_current: true }), '검수 대기');
  assert.equal(status({ ...row, published_current: true }), '게시 중');
  assert.equal(status({ ...row, source: { desc: '' } }), '번역 불필요');
});

test('only source fields are allowed, partial drafts cannot be published', () => {
  const value = { name: ' タコ ', opinion: 'incorrect' };
  assert.equal(normalize(row.source, value), null);
  assert.deepEqual(normalize(row.source, value, true), { name: 'タコ', desc: '' });
  assert.equal(normalize(row.source, { name: 'x'.repeat(256), desc: 'a' }), null);
  assert.equal(normalize(row.source, { name: 'x', desc: '  ' }), null);
});

test('AI accepts complete structured answers only, without transmitting editor metadata', async t => {
  const reply = (data: object) => Response.json({ status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }] });
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const request = JSON.parse(String(options.body));
    assert.match(request.instructions, /日本語/);
    assert.equal(request.store, false);
    assert.deepEqual(Object.keys(JSON.parse(request.input)), ['menu', 'wineLabel', 'fields']);
    return reply({ name: 'タコ', desc: 'じゃがいも' });
  });
  assert.deepEqual(await generateDraft(row), { name: 'タコ', desc: 'じゃがいも' });
  fetchMock.mock.mockImplementation(async () => reply({ name: 'タコ' }));
  assert.equal(await generateDraft(row), null);
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(generateDraft(row));
});

test('Korean, missing and unsupported locales do not query translations', async () => {
  for (const query of ['', '?locale=ko', '?locale=fr']) {
    const items = [{ id: 'a', name: '원문' }];
    await addTranslations({} as never, new Request('https://example.test/' + query), 'tapas', items, x => x);
    assert.deepEqual(items, [{ id: 'a', name: '원문' }]);
  }
});

test('nested wines prefer Japanese, fall back to approved English, then null', async () => {
  const api = {
    from(table: string) { assert.equal(table, 'menu_translation_public'); return this; },
    select() { return this; }, eq() { return this; }, in() { return this; },
    returns() { return { data: [
      { item_id: 'a', locale: 'ja', published: { desc: '赤' } },
      { item_id: 'a', locale: 'en', published: { desc: 'Red' } },
      { item_id: 'b', locale: 'en', published: { desc: 'White' } },
    ] }; },
  };
  const items = ['a','b','c'].map(id => ({ wine: { id }, glassPrice: 16000 }));
  await addTranslations(api as never, new Request('https://example.test/?locale=ja'), 'wines', items, x => x.wine);
  assert.deepEqual(items.map(x => x.wine), [
    { id: 'a', translation: { locale: 'ja', desc: '赤' } },
    { id: 'b', translation: { locale: 'en', desc: 'White' } },
    { id: 'c', translation: null },
  ]);
});

test('all wines includes glass-only, inactive and unused wines without adding hidden tapas', () => {
  const wine = { ...row, kind: 'wines' as const };
  const wines = [{ ...wine, wine_active: true }, wine, { ...wine, visible: false }, { ...wine, wine_unused: true }];
  assert.deepEqual(wines.map(wineLabel), ['활성', '글라스 전용', '비활성', '미활용']);
  assert.deepEqual(wines.filter(w => inScope(w, 'active')), [wines[0]]);
  assert.deepEqual(wines.filter(w => inScope(w, 'all')), wines);
  assert.equal(inScope({ ...row, visible: false }, 'all'), false);
});
