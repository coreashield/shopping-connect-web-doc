// 12/29 CONV-07: 상품 글 화면의 할인율이, 같은 화면에 적힌 가격으로 계산한 값보다 크게 나오지 않게 한다.
//   정가·할인율(product_facts.json)은 매일 06:53 에 새 값이 되는데 글 가격(머리말 productPrice)은 그날 낮 회차에야 바뀐다.
//   그 사이에 배포되면 "89,000원 · 정가 89,000원 · 16% 할인"처럼 보였다(12/29 실측 239편, 그중 부풀려진 글 80편. bridge TASK-068).
//   규칙: 사실값과 화면 가격으로 다시 계산한 값 중 작은 쪽만 쓴다(올리지는 않는다). 0% 이하면 정가·할인율을 숨긴다.
//   가격 줄·이유 카드·하단 바·버튼 문구·상품 정보 표가 모두 이 값 하나를 쓰므로 BlogPost.astro 는 고치지 않는다.
//   food 는 #84 반반 시험(판정 2027-01-26)이 끝날 때까지 그대로 둔다.
//   끄기: CONV07_ON = false. 시험: tests/conv07.test.mjs
export const CONV07_ON = true;
export const CONV07_SKIP_SITE = 'food';

// 사실값을 만드는 쪽(review_site/scripts/build_product_pages.mjs)이 할인율을 넣어 쓰는 두 문장. 기준(20%·50%)도 그쪽과 같다
const FIT = '할인 시점을 노리던 분 — ';
const UNFIT = '할인율만 보고 고르는 분 — ';

/**
 * @template {{ orig: number | null, discount: number | null, fit: string[], unfit: string[], leaf: string, brand: string }} T
 * @param {T | null} facts 상품 사실값
 * @param {number | null | undefined} shownPrice 화면에 적는 가격(글 머리말 productPrice)
 * @param {string | null | undefined} site 서브사이트 slug(본사이트는 null)
 * @returns {T | null} 고칠 것이 없으면 받은 값을 그대로 돌려준다
 */
export function factsFor(facts, shownPrice, site) {
	if (!CONV07_ON || site === CONV07_SKIP_SITE || !facts?.orig || !shownPrice) return facts;
	const pct = Math.max(0, Math.round((1 - shownPrice / facts.orig) * 100));
	if (pct >= (facts.discount ?? 0)) return facts;
	const fit = facts.fit.flatMap((x) => (!x.startsWith(FIT) ? [x] : pct >= 20 ? [`${FIT}표시 정가 대비 ${pct}% 낮음`] : []));
	const unfit = facts.unfit.flatMap((x) => (!x.startsWith(UNFIT) ? [x] : pct >= 50 ? [x.replace(/\d+%/, `${pct}%`)] : []));
	// 할인 문장뿐이던 목록이 비면 만드는 쪽의 빈 목록 문장을 쓴다
	if (!fit.length) fit.push(`${facts.leaf}을(를) 찾으면서 ${facts.brand ? `${facts.brand} 제품을` : '이 구성을'} 고려 중인 분`);
	return { ...facts, orig: pct ? facts.orig : null, discount: pct || null, fit, unfit };
}
