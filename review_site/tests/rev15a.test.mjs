// REV-15a 분류 카드 구매 버튼 · 가격 확인일 테스트. 실행: node --test review_site/tests/rev15a.test.mjs
//   가짜 fetch·캐시·임시 폴더만 쓴다 — 네트워크·DB 접속, 클릭 기록 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { usable, unconfirmed, latest, writePriceCheck } from '../scripts/price_check.mjs';
import { card } from '../lib/render.js';
import { onRequestGet as cGet } from '../functions/c/[[path]].js';

const AT = '2026-12-29T21:27:39.706Z';
const DIFF = { date: '2026-12-30', checked_at: AT, mismatch: 3, invalidApi: 0, anomaly: false, not_in_api_ids: ['5'] };
const PLAN = { date: '2026-12-30', update_rows: [['2', 100, 200], ['3', 100, 200]], review: [{ product_id: '4' }] };
const before = '2026-12-20T00:00:00+00:00', after = '2026-12-29T21:40:00+00:00';
const P = (product_id, price_numeric = 100, updated_at = before) => ({ product_id, price_numeric, updated_at });

test('쓸 수 있는 기록: 상품마다 확인 여부를 가릴 수 있을 때만', () => {
  assert.equal(usable(DIFF, PLAN), true);
  assert.equal(usable({ ...DIFF, anomaly: true }, PLAN), false, '목록을 다 못 읽은 날');
  assert.equal(usable({ ...DIFF, invalidApi: 1 }, PLAN), false, '목록 가격이 없는 상품이 있음(번호를 모름)');
  assert.equal(usable({ ...DIFF, mismatch: 303 }, PLAN), false, '제외 목록이 있던 날(번호를 모름)');
  assert.equal(usable(DIFF, { ...PLAN, date: '2026-12-29' }), false);
  assert.equal(usable(DIFF, undefined), false);
  assert.equal(usable(undefined, PLAN), false);
});

test('확인되지 않은 상품만 골라낸다', () => {
  const list = [
    P('1'),                        // 목록과 같음 → 확인됨
    P(2, 200, after),              // 갱신값이 들어감 → 확인됨(상품 번호가 숫자여도)
    P('3', 100),                   // 갱신이 안 들어감
    P('4'), P('5'),                // 50% 넘게 차이 · 목록에 없음
    P('6', 100, after),            // 비교 뒤에 바뀐 행(새 상품 포함)
    P('7', null), P('8', 0),       // 가격 없음
    P('9', 100, null),             // 수정일을 모름
    P('10', 100, AT),              // 비교 시각과 같음 → 확인됨
  ];
  assert.deepEqual(unconfirmed(DIFF, PLAN, list), ['3', '4', '5', '6', '7', '8', '9']);
});

test('가장 최근의 쓸 수 있는 기록을 고른다', () => {
  const files = {
    'price_diff_2026-12-28.json': { ...DIFF, date: '2026-12-28' }, 'price_plan_2026-12-28.json': { ...PLAN, date: '2026-12-28' },
    'price_diff_2026-12-29.json': { ...DIFF, date: '2026-12-29', anomaly: true }, 'price_plan_2026-12-29.json': { ...PLAN, date: '2026-12-29' },
    'price_diff_2026-12-30.json': DIFF, 'price_plan_2026-12-30.json': PLAN,
  };
  const read = (n) => { if (!files[n]) throw new Error('ENOENT'); return typeof files[n] === 'string' ? files[n] : JSON.stringify(files[n]); };
  const names = [...Object.keys(files), 'price_before_2026-12-30.json', 'x.log'];
  assert.equal(latest(names, read).diff.date, '2026-12-30');
  files['price_plan_2026-12-30.json'] = '{깨짐';
  assert.equal(latest(names, read).diff.date, '2026-12-28', '깨진 날·이상 신호 날은 건너뛴다');
  assert.equal(latest([], read), null);
});

test('파일 쓰기: 기록이 없으면 {} 로 바꾸고, 실패해도 멈추지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rev15a-')), out = path.join(dir, 'price_check.json');
  try {
    fs.writeFileSync(path.join(dir, 'price_diff_2026-12-30.json'), JSON.stringify(DIFF));
    fs.writeFileSync(path.join(dir, 'price_plan_2026-12-30.json'), JSON.stringify(PLAN));
    writePriceCheck(out, [P('1'), P('5')], [path.join(dir, '없음'), dir]);
    assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { date: '2026-12-30', no: ['5'] });
    writePriceCheck(out, [P('1')], [path.join(dir, '없음')]);
    assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), {}, '전날 파일을 남기지 않는다');
    assert.doesNotThrow(() => writePriceCheck(path.join(dir, '없음', 'x.json'), [P('1')], [dir]));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── 분류 화면 ──
const ROWS = Array.from({ length: 30 }, (_, i) => ({ product_id: String(100 + i), name: `상품 ${i} "A&B"`, score: 80 - i, review_count: 10, price: 1000 + i, rating: 4.5, img: null, label: '추천', discount: i % 2 ? 10 : null, pro: null, con: null }));
async function page(check, query = '') {
  const seen = { db: 0, assets: [], other: 0 }, waits = [];
  const real = { fetch: globalThis.fetch, caches: globalThis.caches };
  globalThis.fetch = async (url) => {
    if (!String(url).startsWith('http://db/rest/v1/product_pages?')) { seen.other++; throw new Error('예상 밖 요청'); }
    seen.db++;
    return Response.json(ROWS, { headers: { 'content-range': '0-29/65' } });
  };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const ASSETS = { fetch: async (u) => {
    const p = new URL(u).pathname; seen.assets.push(p);
    if (p === '/_data/cats.json') return Response.json({ tree: { 식품: { n: 65, k: { 과일: { n: 65, k: {} } } } } });
    if (p === '/_data/price_check.json' && check !== undefined) return typeof check === 'string' ? new Response(check) : Response.json(check);
    return new Response('<!doctype html>', { status: 404 });
  } };
  try {
    const request = new Request(`https://review.shopping-log.com/c/%EC%8B%9D%ED%92%88/%EA%B3%BC%EC%9D%BC/${query}`);
    const res = await cGet({ request, params: { path: ['%EC%8B%9D%ED%92%88', '%EA%B3%BC%EC%9D%BC'] }, env: { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_KEY: 'x', ASSETS }, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return { status: res.status, html: await res.text(), seen };
  } finally { Object.assign(globalThis, real); }
}
const links = (h, pos) => [...h.matchAll(/<a [^>]*href="\/go\/(\d+)\/\?pos=([a-z_]+)"[^>]*>/g)].filter((m) => m[2] === pos);

test('확인일 파일이 없거나 깨져도 버튼은 나오고 날짜만 빠진다(실패는 기억하지 않는다)', async () => {
  for (const bad of [undefined, '{깨짐', {}, { date: '어제', no: [] }, { date: '2026-12-30' }]) {
    const { status, html } = await page(bad);
    assert.equal(status, 200);
    assert.equal(links(html, 'cat_card').length, 30);
    assert.doesNotMatch(html, /\d+월 \d+일 확인한 가격|날짜가 적힌 가격|판매 페이지에서 확인해 주세요/);
  }
});

test('카드 30개에 구매 버튼 — TOP 5 표는 그대로, DB 조회 1번', async () => {
  const { status, html, seen } = await page({ date: '2026-12-30', no: ['101'] });
  assert.equal(status, 200);
  assert.deepEqual(links(html, 'cat_card').map((m) => m[1]), ROWS.map((r) => r.product_id));
  assert.deepEqual(links(html, 'cat_table').map((m) => m[1]), ROWS.slice(0, 5).map((r) => r.product_id));
  for (const [a] of links(html, 'cat_card')) assert.match(a, /rel="nofollow sponsored noopener" target="_blank"/);
  assert.equal(html.split('>후기 요약 보기</a>').length - 1, 30);
  assert.equal(html.split('12월 30일 확인한 가격').length - 1, 29);
  assert.equal(html.split('가격은 판매 페이지에서 확인해 주세요').length - 1, 1);
  assert.match(html, /가격 확인 버튼은 제휴 링크입니다/);
  assert.deepEqual([seen.db, seen.other, seen.assets.every((p) => p.startsWith('/_data/'))], [1, 0, true]);
  assert.doesNotMatch(html, /guide\.shopping-log\.com|최저가/);
});

test('2쪽은 표 없이 카드 버튼 30개, 순위는 31위부터', async () => {
  const { html } = await page({ date: '2026-12-30', no: [] }, '?page=2');
  assert.deepEqual([links(html, 'cat_card').length, links(html, 'cat_table').length], [30, 0]);
  assert.match(html, /31위/);
});

test('다른 화면의 카드는 예전 그대로(구매 버튼 없음)', () => {
  const h = card(ROWS[0], 'alt');
  assert.doesNotMatch(h, /\/go\/|가격 확인하기/);
  assert.ok(h.includes('<div class="pc-foot"><a class="btn btn-primary btn-sm" href="/p/100/">후기 요약 보기</a></div>'));
});
