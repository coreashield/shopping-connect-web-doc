// CON-20 (2026-12-29): 비교 가이드의 "상황별 추천"이 다른 상품에 연결된 것을 화면에 그릴 때 맞는 상품으로 바꾼다.
//   왜: 생성기(app tools/guide_page_writer.js)가 상품 번호 칸에 추천 순서(1·2·3)를 적은 글이 있었다. 그래서 이유는 A 상품 이야기인데
//   이름·사진·가격·버튼은 B 상품이었다(64편 81개, 전수 감사 bridge/tasks/TASK-070). 새 글은 생성기 검사(CON-21)가 막는다.
//   글 원본(.md)은 고치지 않는다. 고칠 목록은 src/data/guide_picks_fix.json 에 한 줄 1건: slug(주소) · n(몇 번째 추천) · from(지금) · to(맞는 상품).
//   안전: n 번째 추천이 지금도 from 을 가리키고, to 가 그 글의 비교 상품에 있을 때만 바꾼다. 하나라도 다르면 그 추천은 그대로 둔다.
//   글을 새로 고쳐 써서 추천이 바뀌면 from 이 어긋나 저절로 쉰다(tests/con20.test.mjs 가 그런 줄을 알려 준다).
//   끄기: CON20_ON 을 false 로(또는 revert PR).
export const CON20_ON = true;

/**
 * @param {string} slug 가이드 주소(guide.id)
 * @param {{ productId: string, label: string, reason: string }[] | undefined} picks 프론트매터 picks
 * @param {{ productId: string }[] | undefined} products 그 글의 비교 상품
 * @param {{ slug: string, n: number, from: string, to: string }[]} fixes src/data/guide_picks_fix.json
 * @returns 바꿀 것이 없으면 받은 picks 그대로, 있으면 바꾼 새 배열(원본은 고치지 않는다)
 */
export function fixGuidePicks(slug, picks, products, fixes, on = CON20_ON) {
	if (!on || !picks?.length || !products?.length) return picks;
	const mine = fixes.filter((f) => f.slug === slug && picks[f.n - 1]?.productId === f.from && products.some((p) => p.productId === f.to));
	if (!mine.length) return picks;
	const to = new Map(mine.map((f) => [f.n - 1, f.to]));
	return picks.map((k, i) => (to.has(i) ? { ...k, productId: to.get(i) } : k));
}
