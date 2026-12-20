// TRV-02 여행 비교 글의 금액·가격 순위 숨김. 실행: node --test tests/trv02.test.mjs (빌드·네트워크 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { TRAVEL_PRICE_ON, PRICE_NOTE, hideProductPrices, hideTravelPrices, scrubPriceHtml, scrubPriceName, scrubPriceText } from '../src/lib/travel-price.mjs';
import { fixTravelClaims } from '../src/lib/travel-claims.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const BAD = /\d[\d,]{2,}\s?원|\d\s?만\s?원|가격[이은]?\s?(가장|두 번째로)\s?(낮|높)|두 번째로 낮|최저\s?가|같은 가격대|성인 1인|1인 가격|\d{4}-\d{2}-\d{2}[^.]*판매처/;

// 옛 생성기가 12/20 에 실제로 쓴 문장들(busan-fukuoka-ferry·osaka-kyoto-tour)
const OLD = {
	title: '부산–후쿠오카 배편 비교',
	description: '부산 후쿠오카 배편 상품 5개(판매처 5곳)를 1인 가격·리뷰 수·평점·코스 표기로 비교했다. 가격은 44,000원부터 299,000원까지, 2026-12-20 판매처 표시 기준.',
	verdict: '리뷰가 가장 많은 상품은 대마도 여행의 1인 44,000원 상품(리뷰 2,377개, 평점 4.9)이다. 1인 가격이 가장 낮은 상품도 같은 상품(44,000원)이다. 두 번째로 낮은 상품은 일본만의 64,000원 상품(리뷰 435개)이다. 다른 선택지로는 나의여행의 75,000원 상품(평점 4.9, 리뷰 492개)이 있다.',
	picks: [
		{ productId: '1', label: '리뷰가 가장 많은 상품', reason: '대마도 여행 · 리뷰 2,377개 · 평점 4.9' },
		{ productId: '2', label: '1인 가격이 두 번째로 낮은 상품', reason: '일본만 · 1인 64,000원 · 리뷰 435개' },
		{ productId: '3', label: '평점이 가장 높은 대안', reason: '나의여행 · 평점 5 · 리뷰 492개' },
	],
	faq: [{ q: '가격은 언제 기준인가요?', a: '2026-12-20에 판매처에 표시된 성인 1인 가격입니다. 날짜·인원·옵션에 따라 달라지므로 예약 화면에서 최종 금액을 확인해야 합니다.' }, { q: '취소 규정은?', a: '상품마다 다릅니다. 예약 전에 확인해야 합니다.' }],
};
const OLD_BODY = '<blockquote>\n<p>이 글에는 네이버 브랜드커넥트 제휴 링크가 포함되어 있으며, 구매 시 일정 수수료를 받습니다. 가격·리뷰 수·평점은 아래 기준일에 판매처에 표시된 값입니다.</p>\n</blockquote>\n<p>부산 후쿠오카 배편으로 검색되는 판매 중 상품 5개를 판매처 5곳에서 골라 같은 기준으로 정리했다. 1인 가격은 44,000원부터 299,000원까지다. 모든 숫자는 2026-12-20 판매처 표시값이고, 비교표의 코스·특징은 판매처가 상품명에 적은 내용만 옮겼다.</p>\n<ul>\n<li><strong>대마도 여행</strong> · 1인 44,000원 · 리뷰 2,377개 · 평점 4.9 — 상품명 표기: 경유: 후쿠오카</li>\n</ul>\n<p><a href="https://naver.me/x?p=44,000원">보기</a></p>';

test('스위치는 꺼짐(금액 숨김)', () => assert.equal(TRAVEL_PRICE_ON, false));

test('옛 생성기 글: 결론·추천·설명·FAQ 에서 금액·순위·기준일이 빠지고 참인 자료는 남는다', () => {
	const before = structuredClone(OLD); const r = hideTravelPrices(OLD);
	assert.deepEqual(OLD, before);
	assert.equal(r.title, OLD.title);
	assert.equal(r.verdict, '리뷰가 가장 많은 상품은 대마도 여행의 상품(리뷰 2,377개, 평점 4.9)이다. 다른 선택지로는 나의여행의 상품(평점 4.9, 리뷰 492개)이 있다.');
	assert.deepEqual(r.picks.map((k) => k.label), ['리뷰가 가장 많은 상품', '함께 비교할 상품', '평점이 가장 높은 대안']);
	assert.equal(r.picks[1].reason, '일본만 · 리뷰 435개');
	assert.deepEqual(r.picks.map((k) => k.productId), ['1', '2', '3']);
	assert.equal(r.description, `부산 후쿠오카 배편 상품 5개(판매처 5곳)를 리뷰 수·평점·코스 표기로 비교했다. ${PRICE_NOTE}`);
	assert.deepEqual(r.faq[1], OLD.faq[1]);
	assert.doesNotMatch(JSON.stringify(r), BAD);
});

test('#66 안전장치가 만든 최저가·가격 범위 문장도 숨긴다. 결론은 비지 않는다', () => {
	const P = (productId, price, rating) => ({ productId, store: `곳${productId}`, price, rating, reviewCount: 10 * price });
	const products = [P('1', 44000, 4.9), P('2', 64000, 5)];
	for (const verdict of ['1인 가격이 가장 낮은 상품은 곳2의 64,000원 상품이다.', '평점이 가장 높은 상품은 곳1의 44,000원 상품이다.']) {
		const claims = fixTravelClaims({ products, picks: [{ productId: '2', label: '1인 가격이 가장 낮은 상품', reason: '최저가 64,000원' }], verdict });
		const r = hideTravelPrices({ ...claims, title: 't', description: 'd' });
		assert.equal(r.verdict, PRICE_NOTE);
		assert.doesNotMatch(JSON.stringify(r), BAD);
	}
	assert.equal(hideTravelPrices({ title: 't', description: 'd', verdict: undefined }).verdict, undefined);   // 결론 없는 글은 형식 유지
});

test('본문 HTML: 글자만 처리, 태그·링크 주소·제휴 고지문은 그대로', () => {
	const r = scrubPriceHtml(OLD_BODY);
	assert.doesNotMatch(r.replace(/<[^>]*>/g, ''), BAD);
	assert.ok(r.includes('이 글에는 네이버 브랜드커넥트 제휴 링크가 포함되어 있으며, 구매 시 일정 수수료를 받습니다.'));
	assert.ok(r.includes('<strong>대마도 여행</strong> · 리뷰 2,377개 · 평점 4.9 — 상품명 표기: 경유: 후쿠오카'));
	assert.deepEqual(r.match(/<[^>]*>/g), OLD_BODY.match(/<[^>]*>/g));
	assert.equal(scrubPriceHtml(r), r);
});

test('금액·순위가 아닌 글자는 바꾸지 않는다', () => {
	for (const s of ['입장료·식사·교통비가 가격에 들어 있는지 판매 페이지 표기를 본다.', '리뷰 13,104개 · 평점 4.9', '프라이빗 2027 원데이투어 5종', ' 앞뒤 공백 ', '준페이 100%매장 식사']) assert.equal(scrubPriceText(s), s);
	assert.equal(scrubPriceName('[란덴 열차 체험 포함, 최저가] 오사카 교토 버스투어 (여우신사)'), '[란덴 열차 체험 포함] 오사카 교토 버스투어 (여우신사)');
	assert.equal(scrubPriceName('[최저가] 다낭 투어 9,900원'), '다낭 투어');
	assert.equal(scrubPriceName('오사카  투어'), '오사카  투어');
	const p = { productId: '1', name: '투어', price: 9900, affiliateUrl: 'https://naver.me/a', status: 'ON', discontinued: true, rating: 4.9 };
	assert.deepEqual(hideProductPrices([{ ...p, unitPrice: 10 }]), [p]);
});

test('공개 글 모두: 화면에 나가는 글자와 본문에 금액·순위·기준일 0, 상품 데이터는 남아 있다', () => {
	const dir = path.join(ROOT, 'src/content/travel-guides');
	for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
		const s = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r/g, '');
		const json = (k) => JSON.parse(s.match(new RegExp(`^${k}: (.*)$`, 'm'))[1]);
		const products = json('products'); const shown = hideProductPrices(products);
		const { picks, verdict } = fixTravelClaims({ products: shown, picks: json('picks'), verdict: json('verdict') });
		const view = hideTravelPrices({ title: json('title'), description: json('description'), faq: json('faq'), picks, verdict });
		assert.doesNotMatch(JSON.stringify([view, shown.map((p) => [p.name, p.spec])]), BAD, f);
		assert.doesNotMatch(scrubPriceHtml(s.split('\n---\n')[1]), BAD, f);
		assert.deepEqual(shown.map((p) => [p.productId, p.affiliateUrl]), products.map((p) => [p.productId, p.affiliateUrl]));
		assert.ok(products.every((p) => p.price > 0), f);
	}
});

test('GuidePost: 숨김은 여행 글에서만 켜지고, 금액을 그리는 자리는 모두 스위치를 본다', async () => {
	const s = read('src/layouts/GuidePost.astro');
	assert.match(s, /const hidePrice = isTravel && !TRAVEL_PRICE_ON;/);
	assert.match(s, /hidePrice \? hideTravelPrices\([\s\S]{0,120}\) : \{ title: rawTitle, description: rawDescription, faq: rawFaq, \.\.\.claims \};/);
	for (const l of s.split('\n').filter((x) => /p\.price\.toLocale|won\(p\.price\)|checkedLabel\} (?:판매처|네이버)/.test(x))) assert.match(l, /hidePrice/, l.trim());
	assert.match(read('src/pages/travel/index.astro'), /TRAVEL_PRICE_ON \? `\$\{won\(c\.min\)\}/);
	for (const f of ['src/layouts/GuidePost.astro', 'src/pages/travel/index.astro']) assert.deepEqual((await transform(read(f), { filename: f })).diagnostics.filter((d) => d.severity === 1), [], f);
});
