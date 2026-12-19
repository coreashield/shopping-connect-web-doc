// TRV-01 (2026-12-19 21:30, PM B 승인): 여행 비교 글(/travel/compare/) 화면 안전장치.
//   왜: 글 생성기가 최고 평점이 아닌 상품에 "평점이 가장 높은 대안", 최저가가 아닌 상품에 "1인 가격이 가장 낮은 상품"을 붙여 공개했다.
//       생성기를 고쳐도 자동 발행 PC 에 늦게 들어올 수 있고, 가격은 guide_prices.json 이 화면에서 바꾸므로 그리는 순간에 다시 확인한다.
//   무엇: 화면에 나가는 products 값과 어긋나는 추천 이름표·결론 문장만 참인 문구로 바꾼다. 맞는 글은 글자 그대로.
//       구매 링크·가격·상품 순서·추천 대상은 바꾸지 않는다. GuidePost 에서 isTravel 일 때만 부른다(/guide/ 영향 0).
//   되돌리기: revert PR

const TOP_RATING = /평점[이은]?\s?(가장|제일)\s?높|최고\s?평점/;
const LOWEST = /가격[이은도]?\s?(가장|제일)\s?(낮|싸|싼|저렴)|최저\s?가/;
const SECOND = /두\s?번째로\s?(낮|싸|싼|저렴)/;
const NEUTRAL = '함께 비교할 상품';

const fmt = (n) => Number(n).toLocaleString('ko-KR');
const storeOf = (p) => p.store || '판매처';
const reviewsOf = (p) => p.reviewCount || 0;
const reviewText = (p) => (p.reviewCount != null ? `리뷰 ${fmt(p.reviewCount)}개` : '리뷰 수 미표시');
const firstWon = (s) => { const m = s.match(/(\d[\d,]*)원/); return m ? Number(m[1].replace(/,/g, '')) : null; };

/**
 * @param {{ products: any[], picks?: any[], verdict?: string }} view 화면에 나가는 값(applyGuidePrices 를 거친 뒤)
 * @returns {{ picks: any[], verdict: string|undefined }}
 */
export function fixTravelClaims({ products = [], picks = [], verdict }) {
	if (!products.length) return { picks, verdict };
	const byId = new Map(products.map((p) => [p.productId, p]));
	const minPrice = Math.min(...products.map((p) => p.price));
	const maxRating = Math.max(...products.map((p) => p.rating ?? -1));
	const isTop = (p) => p.rating != null && p.rating === maxRating;
	const isSecond = (p) => products.filter((x) => x.price < p.price).length === 1;
	const byReviews = [...products].sort((a, b) => reviewsOf(b) - reviewsOf(a));

	const fixedPicks = picks.map((pick) => {
		const p = byId.get(pick.productId);
		if (!p) return pick;
		const text = `${pick.label}\n${pick.reason}`;
		const badRating = TOP_RATING.test(text) && !isTop(p);
		const badLowest = LOWEST.test(text) && p.price !== minPrice;
		const badSecond = SECOND.test(text) && !isSecond(p);
		if (!badRating && !badLowest && !badSecond) return pick;
		const otherStore = p.store && picks.every((q) => q === pick || byId.get(q.productId)?.store !== p.store);
		const label = badLowest && isSecond(p) ? '1인 가격이 두 번째로 낮은 상품' : badRating && otherStore ? '다른 판매처의 선택지' : NEUTRAL;
		const reasonClaims = TOP_RATING.test(pick.reason) || LOWEST.test(pick.reason) || SECOND.test(pick.reason);
		return { ...pick, label, ...(reasonClaims ? { reason: `${storeOf(p)} · 1인 ${fmt(p.price)}원 · ${reviewText(p)}` } : {}) };
	});

	if (!verdict) return { picks: fixedPicks, verdict };
	const topReview = byReviews[0];
	// 문장이 가리키는 상품 = 판매처 이름과 처음 나오는 금액이 모두 맞는 상품
	const named = (s) => products.filter((p) => p.store && s.includes(p.store) && firstWon(s) === p.price);
	const lowestTrue = (s) => (/같은 상품/.test(s)
		? topReview.price === minPrice && firstWon(s) === minPrice
		: named(s).some((p) => p.price === minPrice) && (!/같은 가격대/.test(s) || topReview.price === minPrice));
	const cheapestOnSale = byReviews.find((p) => p.price === minPrice && !p.discontinued);
	const sentences = verdict.split(/(?<=다\.)\s+/);
	const fixed = sentences.map((s) => {
		if (TOP_RATING.test(s) && !named(s).some(isTop)) return null;
		if (SECOND.test(s) && !named(s).some(isSecond)) return null;
		if (LOWEST.test(s) && !lowestTrue(s)) return cheapestOnSale ? `1인 가격이 가장 낮은 상품은 ${storeOf(cheapestOnSale)}의 ${fmt(minPrice)}원 상품(${reviewText(cheapestOnSale)})이다.` : null;
		return s;
	});
	if (fixed.every((s, i) => s === sentences[i])) return { picks: fixedPicks, verdict };
	// 결론이 비면 GuidePost 가 옛 카드 형식으로 바뀌므로 가격 범위 한 문장은 남긴다
	const range = `비교한 상품 ${products.length}개의 1인 가격은 ${fmt(minPrice)}원부터 ${fmt(Math.max(...products.map((p) => p.price)))}원까지다.`;
	return { picks: fixedPicks, verdict: fixed.filter(Boolean).join(' ') || range };
}
