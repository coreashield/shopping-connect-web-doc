// 상품 글 비교표에 판매 종료 상품(src/data/off_products.json)을 넣을지 정하는 규칙 — src/lib/compare.ts 가 부른다(시험하려고 순수 함수로 뺐다).
//   12/25 OPS-32(PM B 조건부 승인): 살 수 없는 상품이 다른 글의 표에 가격·"가격 보기"와 함께 나오던 것을 고친다.
//   1차는 life 만(겹치는 시험이 없는 사이트). 본(INCA-01)·digital(REV-02)·food·style·family 는 1/6 확인 뒤 따로 결재받아 넣는다.
//   표의 행만 바꾼다. 개수·순위·중간값·최저·최고는 거르기 전 그대로라, 상품이 빠진 표에는 OFF_DROP_NOTE 한 줄을 넣는다.
//   켜기·되돌리기: 아래 목록에 사이트 slug 를 넣거나 뺀다(본사이트는 'main'). 빈 목록이면 모든 사이트가 전과 같다.
export const OFF_DROP_SITES = new Set(['life']);
export const OFF_DROP_NOTE = '판매가 끝난 상품은 표에서 뺐습니다. 개수·순위·중간값·최저·최고 가격에는 들어 있습니다.';

/**
 * 표에 넣을 "다른 상품"을 앞에서부터 limit 개 고른다. 순서는 바꾸지 않는다.
 * @template T
 * @param {T[]} sorted 가까운 순으로 정렬한 후보
 * @param {{ limit: number, site: string | null | undefined, off: Set<string>, pidOf: (p: T) => string }} opt site 는 서브사이트 slug(본사이트는 null)
 * @returns {{ near: T[], dropped: number }} dropped = 표에 나올 자리였는데 판매 종료라 뺀 수(0 이면 안내 줄도 없다)
 */
export function pickNear(sorted, { limit, site, off, pidOf }) {
	const near = sorted.slice(0, limit);
	if (!OFF_DROP_SITES.has(site || 'main')) return { near, dropped: 0 };
	const isOff = (p) => off.has(pidOf(p));
	return { near: sorted.filter((p) => !isOff(p)).slice(0, limit), dropped: near.filter(isOff).length };
}
