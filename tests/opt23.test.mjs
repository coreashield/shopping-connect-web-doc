// OPT-23 (12/18 TASK-034) 가이드 가격·판매 상태 덮어쓰기 테스트. 실행: node --test tests/opt23.test.mjs
//   DB·네트워크 없음. 레이아웃은 @astrojs/compiler 로 변환만 한다(전체 빌드 안 함).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { applyGuidePrices, sortTableRows, entriesFromRows, cheapestId } from '../src/lib/guide-prices.mjs';

const P = (id, price, extra = {}) => ({ productId: id, name: `상품${id}`, price, image: 'https://x/y.jpg', affiliateUrl: 'https://naver.me/a', ...extra });
const guide = () => ({
	products: [P('1', 10000, { unitPrice: 1000 }), P('2', 20000, { unitPrice: 1500 }), P('3', 30000, { unitPrice: 3000 }), P('4', 5000)],
	picks: [{ productId: '1', label: 'a', reason: 'r' }, { productId: '2', label: 'b', reason: 'r' }, { productId: '3', label: 'c', reason: 'r' }],
	priceCheckedAt: '2026-11-20',
});

test('① 데이터 파일이 없거나 비면 frontmatter 그대로', () => {
	for (const prices of [null, undefined, {}, 'x']) {
		const g = guide(); const r = applyGuidePrices(g, prices);
		assert.equal(r.products, g.products); assert.equal(r.picks, g.picks);
		assert.equal(r.priceCheckedAt, '2026-11-20'); assert.equal(r.changed, false);
	}
	// 12/19 TASK-051: 데이터 파일을 실제로 채웠다(build_guide_prices.mjs 매일 갱신) → 빈 객체 검사 대신 모양 검사
	const file = JSON.parse(fs.readFileSync(new URL('../src/data/guide_prices.json', import.meta.url), 'utf8'));
	assert.equal(typeof file, 'object'); assert.ok(file && !Array.isArray(file));
	for (const v of Object.values(file).slice(0, 50)) { assert.ok(['ON', 'OFF', 'BLOCKED'].includes(v.status)); assert.match(v.checkedAt, /^\d{4}-\d{2}-\d{2}$/); }
	// 이 가이드 상품이 파일에 하나도 없으면 변화 없음
	const r = applyGuidePrices(guide(), { 999: { status: 'OFF', checkedAt: '2026-12-18' } });
	assert.equal(r.changed, false); assert.equal(r.priceCheckedAt, '2026-11-20');
});

test('② 가격 바뀜: 새 가격·단가 비례 재계산·안내 플래그', () => {
	const r = applyGuidePrices(guide(), { 1: { status: 'ON', price: 12000, checkedAt: '2026-12-18' }, 2: { status: 'ON', price: 20000, checkedAt: '2026-12-18' } });
	const p1 = r.products.find((p) => p.productId === '1');
	assert.equal(p1.price, 12000); assert.equal(p1.unitPrice, 1200); assert.equal(p1.priceChanged, true);
	assert.equal(r.products.find((p) => p.productId === '2').priceChanged, undefined, '같은 가격은 표시 안 함');
	assert.equal(r.nChanged, 1); assert.equal(r.changed, true);
	assert.equal(r.priceCheckedAt, '2026-11-20', '파일에 없는 상품이 있으면 확인일은 원래 값');
	// 단가 없는 상품은 단가를 만들지 않는다
	const r2 = applyGuidePrices(guide(), { 4: { status: 'ON', price: 6000, checkedAt: '2026-12-18' } });
	assert.equal(r2.products.find((p) => p.productId === '4').unitPrice, undefined);
	// 모든 상품이 파일에 있으면 가장 이른 확인일
	const all = { 1: { status: 'ON', price: 10000, checkedAt: '2026-12-18' }, 2: { status: 'ON', price: 20000, checkedAt: '2026-12-17' }, 3: { status: 'ON', price: 30000, checkedAt: '2026-12-18' }, 4: { status: 'ON', price: 5000, checkedAt: '2026-12-18' } };
	const r3 = applyGuidePrices(guide(), all);
	assert.equal(r3.priceCheckedAt, '2026-12-17'); assert.equal(r3.changed, false);
	// 0원·이상한 가격은 무시
	const r4 = applyGuidePrices(guide(), { 1: { status: 'ON', price: 0, checkedAt: '2026-12-18' } });
	assert.equal(r4.products[0].price, 10000); assert.equal(r4.changed, false);
});

test('③ OFF: 판매 종료 표시·추천 카드 숨김·표 맨 아래', () => {
	const r = applyGuidePrices(guide(), { 1: { status: 'OFF', price: 10000, checkedAt: '2026-12-18' } });
	assert.equal(r.products.length, 4);
	assert.equal(r.products.find((p) => p.productId === '1').discontinued, true);
	assert.deepEqual(r.picks.map((k) => k.productId), ['2', '3']);
	assert.equal(r.nOff, 1); assert.equal(r.changed, true);
	const rows = sortTableRows(r.products, true);
	assert.deepEqual(rows.map((p) => p.productId), ['2', '3', '4', '1'], '단가 없는 4는 판매 중 끝, 종료 1은 맨 아래');
	assert.deepEqual(sortTableRows(r.products, false).map((p) => p.productId), ['4', '2', '3', '1']);
	assert.equal(cheapestId(r.products), '2');
	assert.equal(cheapestId(guide().products), '1');
	// 판매 종료가 없으면 순서는 이전 레이아웃과 같다
	const g = guide();
	const old = (ps, hasUnit) => [...ps].sort((a, b) => (hasUnit ? (a.unitPrice || Infinity) - (b.unitPrice || Infinity) : a.price - b.price));
	for (const hu of [true, false]) assert.deepEqual(sortTableRows(g.products, hu).map((p) => p.productId), old(g.products, hu).map((p) => p.productId));
});

test('④ BLOCKED: 목록·추천·표에서 완전히 뺀다', () => {
	const r = applyGuidePrices(guide(), { 2: { status: 'BLOCKED', checkedAt: '2026-12-18' } });
	assert.deepEqual(r.products.map((p) => p.productId), ['1', '3', '4']);
	assert.deepEqual(r.picks.map((k) => k.productId), ['1', '3']);
	assert.equal(r.nBlocked, 1); assert.equal(r.changed, true);
});

test('생성기 항목: 채널 우선·상태 검증·가격 없음', () => {
	const e = entriesFromRows([
		{ product_id: 1, price_numeric: 100, status: 'ON', channel: 'other' },
		{ product_id: 1, price_numeric: 120, status: 'OFF', channel: 'naver_brand_connect' },
		{ product_id: 2, price_numeric: 0, status: 'ON', channel: 'naver_brand_connect' },
		{ product_id: 3, price_numeric: 5, status: 'WEIRD' },
	], '2026-12-18');
	assert.deepEqual(e, { 1: { status: 'OFF', checkedAt: '2026-12-18', price: 120 }, 2: { status: 'ON', checkedAt: '2026-12-18' } });
});

test('⑤ GuidePost.astro 컴파일 오류 0, 연결 확인, BlogPost 는 건드리지 않음', async () => {
	const src = fs.readFileSync(new URL('../src/layouts/GuidePost.astro', import.meta.url), 'utf8');
	const r = await transform(src, { filename: 'GuidePost.astro' });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
	assert.match(src, /applyGuidePrices\(\{ products: rawProducts, picks: rawPicks, priceCheckedAt: rawChecked \}, guidePrices as any\)/);
	assert.match(src, /gp\.changed && <p class="price-note">※ 아래 비교표와 카드의 가격·판매 상태는 \{checkedLabel\} 기준 최신 정보입니다\.<\/p>/);
	assert.equal((src.match(/p\.discontinued \? <span class="soldout">\{isTravel \? '판매 종료' : '판매가 끝났거나 제휴에서 빠진 상품'\}<\/span>/g) || []).length, 2, '표·카드 두 곳');
	// ItemList 는 표시 목록(products = BLOCKED 제외)을 쓴다
	assert.match(src, /numberOfItems: products\.length, itemListElement: products\.map/);
	assert.doesNotMatch(src, /'aggregateRating'|aggregateRating:/);
});
