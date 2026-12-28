// CONV-01 (2026-12-28): 비교 가이드(GuidePost) 첫 화면 카드·모바일 하단 바에 쓰는 문구. 순수 함수만 — tests/conv01.test.mjs.
//   근거: 가이드 구매 클릭 → 주문 2.3%(review 7.8%). 카드에 사진·평점이 없고 하단 바는 비교표로 내려가기만 했다.
//   가짜 긴급성·"최저가" 같은 문구는 만들지 않는다. 금액·평점은 화면의 다른 칸과 같은 값을 그대로 쓴다.

/** 판매처 평점 한 줄. 표와 같은 규칙 — 소수점 없는 값(5.0·4.0 등)은 기본값일 수 있어 빈 문자열 */
export function ratingLabel(p) {
	if (!p || typeof p.rating !== 'number' || !p.rating || Number.isInteger(p.rating)) return '';
	return `평점 ${p.rating.toFixed(1)}${p.reviewCount ? ` · 리뷰 ${Number(p.reviewCount).toLocaleString('ko-KR')}` : ''}`;
}

/** 추천 카드의 신뢰 정보: 평점·리뷰 수(있을 때) · 판매처(있을 때). 둘 다 없으면 빈 문자열 */
export function trustLine(p) {
	return [ratingLabel(p), p && p.store ? `판매처 ${p.store}` : ''].filter(Boolean).join(' · ');
}

/** 모바일 하단 바 상품: 판매 중인 첫 추천 → 없으면 비교표에서 판매 중인 첫 상품 → 없으면 null(예전처럼 비교표로 이동) */
export function topProduct(pickRows = [], tableRows = []) {
	return pickRows.find((x) => x && x.p && !x.p.discontinued)?.p ?? tableRows.find((p) => p && !p.discontinued) ?? null;
}

/** 하단 바 상품명: 앞의 [대괄호] 꼬리표를 떼고, max 자를 넘으면 줄인다(화면에서는 한 줄 말줄임도 함께) */
export function shortName(name, max = 26) {
	const full = String(name ?? '').trim();
	const s = full.replace(/^(\[[^\]]*\]\s*)+/, '').trim() || full;
	const chars = [...s];
	return chars.length > max ? `${chars.slice(0, max).join('')}…` : s;
}

/** 하단 바 둘째 줄. 여행 가격 숨김(hidePrice)이거나 금액이 없으면 금액 없이 */
export function stickyAction(p, hidePrice) {
	const price = !hidePrice && p && typeof p.price === 'number' && p.price > 0 ? `${p.price.toLocaleString('ko-KR')}원 · ` : '';
	return `${price}네이버 가격 보기`;
}

/** 사진 주소를 보이는 크기에 맞춘 네이버 축소본으로(QA 실측: 표 사진 12장 원본 7,522KB → f300_300 196KB).
 *  shop-phinf 주소만 바꾸고(앞 물음표 뒤는 버림), 다른 주소는 그대로. 종류는 화면에서 이미 쓰는 것만:
 *  카드 'w640' = 가로 640 비율 유지(본문 사진과 같음 — f640_640 은 가운데를 정사각으로 잘라 세로 사진 위아래가 잘림),
 *  표 'f300_300' = 가운데 정사각(48×48 칸이 어차피 cover 로 자름). f96_96 은 404. */
export function sizedPhoto(u, type) {
	if (typeof u !== 'string' || !/^https:\/\/shop-phinf\.pstatic\.net\//.test(u)) return u;
	return `${u.replace(/\?.*$/, '')}?type=${type}`;
}
