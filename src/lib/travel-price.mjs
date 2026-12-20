// TRV-02 (2026-12-20, OPS-27 근거, PM B 승인): 여행 비교 글(/travel/compare/)에서 금액·가격 순위·가격 기준일을 숨긴다.
//   왜: 공개 6편의 가격 28개 중 18개가 브랜드커넥트 목록가와 달랐고 어느 쪽이 실제 판매가인지 확인하지 못했다.
//       "12월 N일 판매처 표시값"·"성인 1인 가격"도 근거가 없다(글 만든 날을 적은 것).
//   무엇: 화면에 나가기 직전에 카드·비교표·구조화 데이터·본문의 금액과 가격 순위 문장을 걷어낸다.
//       글 원본의 상품 데이터(price 등)·구매 링크·상품 순서는 그대로. 옛 생성기 글이 새로 들어와도 같은 처리를 받는다.
//       /guide/ 는 부르지 않는다(GuidePost 에서 isTravel 일 때만).
//   되돌리기: TRAVEL_PRICE_ON = true (글 원본에서 지운 문장은 revert PR 로 되살린다)

export const TRAVEL_PRICE_ON = false;

export const PRICE_CELL = '판매처에서 확인';
export const PRICE_NOTE = '가격은 날짜·인원·옵션에 따라 달라 판매처에서 확인해야 한다.';
const NEUTRAL_LABEL = '함께 비교할 상품';

const WON = String.raw`(?:₩\s?\d[\d,]*|(?:\d[\d,]{2,}|\d[\d,.]*\s?만(?:\s?\d[\d,]*)?)\s?원(?!데이)(?:대)?)`;
const AMOUNT = new RegExp(WON);
const RANK = /(?:가격|요금|금액|비용)[이은도을]?\s?(?:가장|제일|더|두\s?번째로)?\s?(?:낮|싸|싼|저렴|높|비싸|비싼)|최저\s?가|최저\s?\d|(?:가장|제일|두\s?번째로)\s?(?:낮은|싼|저렴한)|같은 가격대/;
const BASIS = /\d{4}-\d{2}-\d{2}[^.]*판매처\s?표시|성인 1인 가격/;

// 생성기(tools/travel_guide_writer.js)가 쓰는 고정 문장 → 금액·기준일 없는 문장
const TEMPLATES = [
	[/가격·리뷰 수·평점은 아래 기준일에 판매처에 표시된 값입니다\./g, '리뷰 수·평점은 판매처에 표시된 값이며, 가격은 날짜·인원·옵션에 따라 달라 판매처에서 확인해야 합니다.'],
	[/\d{4}-\d{2}-\d{2}에 판매처에 표시된 성인 1인 가격입니다\. 날짜·인원·옵션에 따라 달라지므로 예약 화면에서 최종 금액을 확인해야 합니다\./g, '이 글에는 금액을 적지 않았습니다. 가격은 날짜·인원·옵션에 따라 달라지므로 판매처 예약 화면에서 최종 금액을 확인해야 합니다.'],
	[/가격은 언제 기준인가요\?/g, '가격은 어디서 확인하나요?'],
	[new RegExp(`1인 가격은 ${WON}부터 ${WON}까지다\\. 모든 숫자는 \\d{4}-\\d{2}-\\d{2} 판매처 표시값이고, `, 'g'), `${PRICE_NOTE} `],
	[new RegExp(`가격은 ${WON}부터 ${WON}까지, \\d{4}-\\d{2}-\\d{2} 판매처 표시 기준\\.`, 'g'), PRICE_NOTE],
	[/1인 가격·리뷰 수/g, '리뷰 수'],
];

/** 문장 묶음에서 금액·가격 순위·가격 기준일을 뺀다. 해당 없는 글은 글자 그대로. 남는 문장이 없으면 빈 문자열 */
export function scrubPriceText(text) {
	if (typeof text !== 'string') return text;
	let s = text;
	for (const [re, to] of TEMPLATES) s = s.replace(re, to);
	if (!AMOUNT.test(s) && !RANK.test(s) && !BASIS.test(s)) return s;
	// 문장을 통째로 빼는 경우: 순위 주장, 금액 범위, 가격 기준일. 앞뒤 공백은 남은 문장 것을 쓴다
	const range = new RegExp(`${WON}\\s?(?:부터|에서|~|-|–)`);
	const parts = s.split(/(?<=[다요]\.)(?=\s)/).filter((x) => !RANK.test(x) && !range.test(x) && !BASIS.test(x));
	return parts.join('')
		.replace(new RegExp(`\\s*·\\s*(?:성인\\s?)?(?:1인\\s?)?${WON}(?=\\s*(?:·|—|$))`, 'g'), '')   // "판매처 · 1인 44,900원 · 리뷰" 칸
		.replace(new RegExp(`(?:성인\\s?)?(?:1인\\s?)?${WON}(?:짜리)?\\s?`, 'g'), '')               // "의 1인 44,900원 상품"
		.replace(/^\s+(?=\S)/, (m) => (/^\s/.test(text) ? m : ''));
}

/** 상품명·코스 표기 속 "최저가"·금액만 화면에서 뺀다(판매처가 이름에 넣은 순위 주장) */
export function scrubPriceName(name) {
	if (typeof name !== 'string' || (!/최저\s?가/.test(name) && !AMOUNT.test(name))) return name;
	return name.replace(/\s*,?\s*최저\s?가(?:\s?보장)?/g, '').replace(new RegExp(WON, 'g'), '')
		.replace(/([[(])\s*,\s*/g, '$1').replace(/\[\s*\]|\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
}

/** 본문 HTML: 태그·속성(구매 링크 주소 등)은 건드리지 않고 글자만 처리 */
export const scrubPriceHtml = (html) => String(html).split(/(<[^>]*>)/).map((x, i) => (i % 2 ? x : scrubPriceText(x))).join('');

/** 화면용 상품: 이름·코스 표기만 정리, 단가 열은 쓰지 않는다. 순서·링크·평점·상태는 그대로 */
export const hideProductPrices = (products = []) => products.map(({ unitPrice, unitLabel, ...p }) => ({ ...p, name: scrubPriceName(p.name), ...(p.spec ? { spec: scrubPriceName(p.spec) } : {}) }));

/** 제목·설명란·결론·추천·FAQ. 결론이 비면 화면이 옛 카드 형식으로 바뀌므로 안내 한 문장을 남긴다 */
export function hideTravelPrices({ title, description, verdict, picks = [], faq = [] }) {
	return {
		title: scrubPriceText(title) || title,
		description: scrubPriceText(description) || PRICE_NOTE,
		verdict: verdict ? scrubPriceText(verdict) || PRICE_NOTE : verdict,
		picks: picks.map((k) => ({ ...k, label: RANK.test(k.label) || AMOUNT.test(k.label) ? NEUTRAL_LABEL : k.label, reason: scrubPriceText(k.reason) })),
		faq: faq.map((f) => ({ ...f, q: scrubPriceText(f.q) || '가격은 어디서 확인하나요?', a: scrubPriceText(f.a) || PRICE_NOTE })),
	};
}
