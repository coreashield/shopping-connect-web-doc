// TRV-01 여행 비교 글의 거짓 이름표 안전장치. 실행: node --test tests/trv01.test.mjs (빌드·네트워크 없음)
//   글 원본이 아니라 "화면에 나가는 값"을 검사한다 — 옛 생성기 글이 main 에 들어와도 화면이 참이면 통과.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixTravelClaims } from '../src/lib/travel-claims.mjs';
import { applyGuidePrices } from '../src/lib/guide-prices.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const won = (n) => `${n.toLocaleString('ko-KR')}원`;

// 옛 생성기가 실제로 쓰던 형식(리뷰 최다가 단독 최저가여도 둘째를 '가장 낮은'이라 씀)
const P = (id, store, rating, reviewCount, price) => ({ productId: id, name: `상품 ${id}`, store, rating, reviewCount, price, status: 'ON', affiliateUrl: `https://naver.me/${id}` });
const ferry = () => {
	const products = [P('1', '대마도 여행', 4.9, 2377, 44000), P('2', '나의여행', 4.9, 492, 75000), P('3', '일본만', 5, 435, 64000), P('4', '엔타비글로벌', 5, 146, 75000), P('5', 'ONEPICK TOUR', 4.7, 102, 299000)];
	return {
		products,
		picks: [
			{ productId: '1', label: '리뷰가 가장 많은 상품', reason: '대마도 여행 · 리뷰 2,377개 · 평점 4.9' },
			{ productId: '3', label: '1인 가격이 가장 낮은 상품', reason: '일본만 · 1인 64,000원 · 리뷰 435개' },
			{ productId: '2', label: '평점이 가장 높은 대안', reason: '나의여행 · 평점 4.9 · 리뷰 492개' },
		],
		verdict: '리뷰가 가장 많은 상품은 대마도 여행의 1인 44,000원 상품(리뷰 2,377개, 평점 4.9)이다. 1인 가격이 가장 낮은 상품은 일본만의 64,000원 상품(리뷰 435개)이다. 다른 선택지로는 나의여행의 75,000원 상품(평점 4.9, 리뷰 492개)이 있다.',
	};
};

test('옛 생성기의 부산 후쿠오카 배편: 이름표·결론이 참으로 바뀌고 상품·추천 대상·이유는 그대로', () => {
	const g = ferry(); const before = structuredClone(g); const r = fixTravelClaims(g);
	assert.deepEqual(r.picks.map((k) => k.label), ['리뷰가 가장 많은 상품', '1인 가격이 두 번째로 낮은 상품', '다른 판매처의 선택지']);
	assert.deepEqual(r.picks.map((k) => [k.productId, k.reason]), before.picks.map((k) => [k.productId, k.reason]));
	assert.equal(r.verdict, '리뷰가 가장 많은 상품은 대마도 여행의 1인 44,000원 상품(리뷰 2,377개, 평점 4.9)이다. 1인 가격이 가장 낮은 상품은 대마도 여행의 44,000원 상품(리뷰 2,377개)이다. 다른 선택지로는 나의여행의 75,000원 상품(평점 4.9, 리뷰 492개)이 있다.');
	assert.deepEqual(g, before);   // 입력을 고치지 않는다
});

test('참인 글은 글자 그대로: 최고 평점(동점 포함)·실제 최저가·새 생성기 문장', () => {
	const g = ferry();
	g.picks[1] = { productId: '3', label: '1인 가격이 두 번째로 낮은 상품', reason: '일본만 · 1인 64,000원' };
	g.picks[2] = { productId: '4', label: '평점이 가장 높은 대안', reason: '엔타비글로벌 · 평점 5' };   // 5점 동점
	g.verdict = '1인 가격이 가장 낮은 상품도 같은 상품(44,000원)이다. 두 번째로 낮은 상품은 일본만의 64,000원 상품(리뷰 435개)이다.';
	const r = fixTravelClaims(g);
	assert.deepEqual(r.picks, g.picks); assert.equal(r.verdict, g.verdict);
	const t = ferry(); t.products[2].price = 44000;
	t.picks = t.picks.slice(0, 2);
	t.verdict = '1인 가격이 가장 낮은 상품은 일본만의 44,000원 상품(리뷰 435개)으로, 리뷰 최다 상품과 같은 가격대다.';
	assert.deepEqual(fixTravelClaims(t), { picks: t.picks, verdict: t.verdict });
});

test('화면에서 가격이 바뀌거나 판매 종료되면 바뀐 값으로 판단', () => {
	const g = ferry(); g.picks = [g.picks[0]]; g.verdict = '1인 가격이 가장 낮은 상품은 대마도 여행의 44,000원 상품(리뷰 2,377개)이다.';
	const up = applyGuidePrices(g, { 1: { price: 70000, status: 'ON' } });
	assert.equal(fixTravelClaims({ ...up, verdict: g.verdict }).verdict, '1인 가격이 가장 낮은 상품은 일본만의 64,000원 상품(리뷰 435개)이다.');
	// 표에서 가장 싼 상품이 판매 종료면 최저가 문장을 빼고, 결론은 비우지 않는다(비면 화면 형식이 바뀐다)
	const off = applyGuidePrices(g, { 1: { price: 40000, status: 'OFF' } });
	const v = fixTravelClaims({ ...off, verdict: '1인 가격이 가장 낮은 상품은 일본만의 64,000원 상품이다.' }).verdict;
	assert.equal(v, '비교한 상품 5개의 1인 가격은 44,000원부터 299,000원까지다.');
});

test('앞 추천과 같은 판매처면 "다른 판매처"라고 하지 않는다 · 빈 입력도 안전', () => {
	const g = ferry(); g.products[1].store = '일본만';
	assert.equal(fixTravelClaims(g).picks[2].label, '함께 비교할 상품');
	assert.deepEqual(fixTravelClaims({ products: [], picks: [], verdict: 'x' }), { picks: [], verdict: 'x' });
	assert.equal(fixTravelClaims({ products: ferry().products, picks: [], verdict: undefined }).verdict, undefined);
});

test('travel-guides 의 모든 글: 화면에 나가는 이름표·결론이 참', (t) => {
	const prices = JSON.parse(read('src/data/guide_prices.json'));
	const dir = path.join(ROOT, 'src/content/travel-guides');
	const files = fs.readdirSync(dir).filter((x) => x.endsWith('.md'));
	assert.ok(files.length >= 4);
	for (const f of files) {
		const s = fs.readFileSync(path.join(dir, f), 'utf8');
		const json = (k) => JSON.parse(s.match(new RegExp(`^${k}: (.*)$`, 'm'))[1]);
		const gp = applyGuidePrices({ products: json('products'), picks: json('picks') }, prices);
		const { picks, verdict } = fixTravelClaims({ products: gp.products, picks: gp.picks, verdict: json('verdict') });
		const min = Math.min(...gp.products.map((p) => p.price)); const max = Math.max(...gp.products.map((p) => p.rating ?? 0));
		for (const k of picks) {
			const p = gp.products.find((x) => x.productId === k.productId);
			if (/평점이 가장 높은/.test(k.label)) assert.equal(p.rating, max, `${f} ${k.label}`);
			if (/가격이 가장 낮은/.test(k.label)) assert.equal(p.price, min, `${f} ${k.label}`);
		}
		for (const x of verdict.split(/(?<=다\.)\s+/)) if (/가격이 가장 낮은/.test(x)) assert.ok(x.includes(won(min)), `${f} ${x}`);
		assert.doesNotMatch(verdict, /평점이 가장 높은/, f);
		t.diagnostic(`${f}: ${picks.map((k) => k.label).join(' / ')}`);
	}
});

test('GuidePost: 가격 덮어쓰기 뒤, 여행 글일 때만 부른다', () => {
	const s = read('src/layouts/GuidePost.astro');
	assert.match(s, /= isTravel \? fixTravelClaims\(\{ products, picks: gp\.picks, verdict: rawVerdict \}\) : \{ picks: gp\.picks, verdict: rawVerdict \};/);
	assert.ok(s.indexOf('const gp = applyGuidePrices(') < s.indexOf('isTravel ? fixTravelClaims('));
	assert.equal((s.match(/rawVerdict/g) || []).length, 3);   // 원본 결론이 화면에 바로 나가는 곳 없음
});
