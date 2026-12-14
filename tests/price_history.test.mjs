// 가격 이력 규칙 테스트 (REV-06). 실행: node --test tests/price_history.test.mjs
//   파일·DB·네트워크를 쓰지 않는다. scripts/lib/price_history.mjs 의 순수 함수만 부른다.
//   12/12 qa 가 찾은 "읽지 않은 직접 읽음(d) 점" 시나리오 3가지를 그대로 넣었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addPoint, appendToday, collapseReads, readPairFromHead, mergeRestored, emptyHistory, kstToday } from '../scripts/lib/price_history.mjs';

// 글 머리말 → 읽은 기록. 생성 스크립트(blogPriceReads)와 같은 길을 탄다.
const head = (o) => `---\ntitle: "가"\n${Object.entries(o).map(([k, v]) => `${k}: ${typeof v === 'number' ? v : `"${v}"`}`).join('\n')}\n---\n`;
const readsOf = (...heads) => heads.map(readPairFromHead).filter(Boolean);
const run = (h, today, dbPrice, heads) => appendToday(h, { today, products: [{ id: '1', price: dbPrice }], reads: readsOf(...heads) });

test('기본 규칙: 같은 가격은 점 없음, 과거 날짜 거절, 잘못된 값 거절', () => {
  const p = [];
  assert.equal(addPoint(p, '2026-12-01', 1000, 'c'), 'base');
  assert.equal(addPoint(p, '2026-12-02', 1000, 'c'), null);
  assert.equal(addPoint(p, '2026-12-03', 900, 'c'), 'change');
  assert.equal(addPoint(p, '2026-12-02', 800, 'c'), null);
  for (const bad of [0, -5, NaN, null, 'x', 0.4]) assert.equal(addPoint(p, '2026-12-13', bad, 'c'), null);
  assert.equal(addPoint(p, '20261213', 100, 'c'), null);
  assert.deepEqual(p, [['2026-12-01', 1000, 'b'], ['2026-12-03', 900, 'c']]);
});

test('같은 날짜에 다른 가격은 덧붙지 않는다 (c·d 모두)', () => {
  const p = [['2026-12-01', 1000, 'b'], ['2026-12-13', 900, 'd']];
  assert.equal(addPoint(p, '2026-12-13', 1200, 'd'), null);
  assert.equal(addPoint(p, '2026-12-13', 1200, 'c'), null);
  assert.equal(p.length, 2);
  assert.equal(addPoint(p, '2026-12-14', 1200, 'c'), 'change');   // 다음 날 실행이 잡는다
});

test('직접 확인: 같은 가격은 마지막 확인 한 점만(날짜만 옮김)', () => {
  const p = [['2026-12-01', 1000, 'b']];
  assert.equal(addPoint(p, '2026-12-05', 1000, 'd'), 'confirm');
  assert.equal(addPoint(p, '2026-12-09', 1000, 'd'), 'confirm');
  assert.deepEqual(p, [['2026-12-01', 1000, 'b'], ['2026-12-09', 1000, 'd']]);
});

test('같은 날 DB 변화(c)가 먼저 찍히고 읽은 기록이 하루 늦게 오면 출처만 d 로', () => {
  const p = [['2026-12-01', 1000, 'b'], ['2026-12-13', 900, 'c']];
  assert.equal(addPoint(p, '2026-12-13', 900, 'd'), 'confirm');
  assert.deepEqual(p.at(-1), ['2026-12-13', 900, 'd']);
});

test('머리말 짝: priceReadAt 과 priceReadPrice 가 둘 다 있어야 하고 productPrice 는 보지 않는다', () => {
  assert.equal(readPairFromHead(head({ productId: '1', productPrice: 12000, priceReadAt: '2026-12-13' })), null);
  assert.equal(readPairFromHead(head({ productId: '1', productPrice: 12000, priceReadPrice: 10000 })), null);
  assert.deepEqual(readPairFromHead(head({ productId: '1', productPrice: 12000, priceReadAt: '2026-12-13', priceReadPrice: 10000 })), { id: '1', date: '2026-12-13', price: 10000 });
  assert.deepEqual(readPairFromHead(head({ productId: '1', priceReadAt: '2026-12-13', priceReadPrice: 10000 }).replace(/\n/g, '\r\n')), { id: '1', date: '2026-12-13', price: 10000 });
});

test('qa 시나리오 1: 같은 가격을 읽은 뒤 DB 가 바뀜 — 12/13 에 12,000 을 읽은 점이 생기면 안 된다', () => {
  const h = emptyHistory();
  run(h, '2026-11-01', 10000, []);
  // 12/13 직접 확인(10,000 그대로) → 12/14 실행이 본다
  const h13 = head({ productId: '1', productPrice: 10000, priceReadAt: '2026-12-13', priceReadPrice: 10000 });
  run(h, '2026-12-14', 10000, [h13]);
  // 12/19 카페 발행기가 DB 를 12,000 으로, 글 머리말 productPrice 도 DB 동기화로 12,000 (읽은 기록은 그대로)
  const h19 = head({ productId: '1', productPrice: 12000, priceReadAt: '2026-12-13', priceReadPrice: 10000 });
  run(h, '2026-12-20', 12000, [h19]);
  assert.deepEqual(h.items['1'], [['2026-11-01', 10000, 'b'], ['2026-12-13', 10000, 'd'], ['2026-12-20', 12000, 'c']]);
});

test('qa 시나리오 2: 가격이 바뀐 것을 읽은 뒤 DB 가 또 바뀜', () => {
  const h = emptyHistory();
  run(h, '2026-11-01', 10000, []);
  run(h, '2026-12-14', 9000, [head({ productId: '1', productPrice: 9000, priceReadAt: '2026-12-13', priceReadPrice: 9000 })]);
  run(h, '2026-12-20', 12000, [head({ productId: '1', productPrice: 12000, priceReadAt: '2026-12-13', priceReadPrice: 9000 })]);
  assert.deepEqual(h.items['1'], [['2026-11-01', 10000, 'b'], ['2026-12-13', 9000, 'd'], ['2026-12-20', 12000, 'c']]);
});

test('qa 시나리오 3: 한 상품에 글 두 개 — 같은 날 d 점은 하나, 값이 다르면 그 날은 버린다', () => {
  const a = head({ productId: '1', productPrice: 10000, priceReadAt: '2026-12-13', priceReadPrice: 10000 });
  const b = head({ productId: '1', productPrice: 12000, priceReadAt: '2026-12-13', priceReadPrice: 10000 });   // productPrice 만 다름
  let h = emptyHistory();
  run(h, '2026-11-01', 10000, []);
  let s = run(h, '2026-12-14', 10000, [a, b]);
  assert.equal(s.readConflict, 0);
  assert.deepEqual(h.items['1'], [['2026-11-01', 10000, 'b'], ['2026-12-13', 10000, 'd']]);

  const c = head({ productId: '1', productPrice: 9500, priceReadAt: '2026-12-13', priceReadPrice: 9500 });       // 읽은 값이 다름
  h = emptyHistory();
  run(h, '2026-11-01', 10000, []);
  s = run(h, '2026-12-14', 10000, [a, c]);
  assert.equal(s.readConflict, 1);
  assert.deepEqual(h.items['1'], [['2026-11-01', 10000, 'b']]);
  assert.deepEqual(collapseReads(readsOf(a, c)), { reads: [], conflicts: 1 });
});

test('짝이 없는 글(옛 priceReadAt 만 있는 글)은 d 점을 만들지 않는다', () => {
  const h = emptyHistory();
  run(h, '2026-11-01', 10000, []);
  run(h, '2026-12-20', 12000, [head({ productId: '1', productPrice: 12000, priceReadAt: '2026-12-13' })]);
  assert.deepEqual(h.items['1'], [['2026-11-01', 10000, 'b'], ['2026-12-20', 12000, 'c']]);
});

test('같은 날 다시 돌려도 그대로, DB 목록에 같은 상품이 두 번 나와도 처음 것만', () => {
  const h = emptyHistory();
  appendToday(h, { today: '2026-12-13', products: [{ id: '1', price: 100 }, { id: '1', price: 200 }] });
  const s = appendToday(h, { today: '2026-12-13', products: [{ id: '1', price: 100 }, { id: '1', price: 200 }] });
  assert.deepEqual(h.items['1'], [['2026-12-13', 100, 'b']]);
  assert.deepEqual(s, { base: 0, change: 0, confirm: 0, readConflict: 0 });
  assert.equal(kstToday(Date.parse('2026-12-12T21:10:00Z')), '2026-12-13');
});

test('복원 합치기: 쌓인 첫 점 앞에만 붙고, 몇 번 돌려도 같다', () => {
  const restored = [['2026-09-01', 1000, 'b'], ['2026-10-25', 900, 'c'], ['2026-12-16', 950, 'c']];
  // 파일이 없을 때
  assert.deepEqual(mergeRestored(undefined, restored), restored);
  // 쌓기가 12/14 에 시작(기준점 900 = 복원 마지막 가격과 같음) → 기준점은 버리고 뒤 점은 그대로, 12/16 복원 점은 쓰지 않음
  const e1 = [['2026-12-14', 900, 'b'], ['2026-12-15', 900, 'd'], ['2026-12-16', 950, 'c']];
  const m1 = mergeRestored(e1, restored);
  assert.deepEqual(m1, [['2026-09-01', 1000, 'b'], ['2026-10-25', 900, 'c'], ['2026-12-15', 900, 'd'], ['2026-12-16', 950, 'c']]);
  assert.deepEqual(mergeRestored(m1, restored), m1);
  // 기준점 가격이 복원 마지막 가격과 다르면 그 날 바뀐 것을 본 것 → c
  const m2 = mergeRestored([['2026-12-14', 880, 'b']], restored);
  assert.deepEqual(m2, [['2026-09-01', 1000, 'b'], ['2026-10-25', 900, 'c'], ['2026-12-14', 880, 'c']]);
  assert.deepEqual(mergeRestored(m2, restored), m2);
  // 쌓인 것만 있고 복원에 없는 상품
  assert.deepEqual(mergeRestored(e1, []), e1);
});
