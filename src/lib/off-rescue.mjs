// 12/21 OPT-33(TASK-057): DB 에서 판매 종료(status=OFF)인데 글 머리말은 판매 중으로 남은 상품 글의 구매 버튼 대체 링크.
//   죽은 /go/ 구매 링크 대신 ① 같은 세부 분류 비교 가이드 ② 없으면 판매 중인 관련 글 ③ 그것도 없으면 /guide/ 로 보낸다.
//   머리말 saleStatus=discontinued 글은 기존 처리(버튼 없음·안내 문장) 그대로 — 여기서는 null.
//   판매 종료 번호는 src/data/off_products.json(review_site/scripts/build_product_pages.mjs 가 매일 DB 에서 읽어 씀).
//   번호 집합은 src/lib/off-products.ts 가 만들어 넘긴다(이 파일은 node --test 로 바로 시험하도록 순수 함수만).
export const OFF_GUIDE_LABEL = '이 상품은 판매 종료 · 같은 종류 인기 상품 비교하기';
export const OFF_ALT_LABEL = '이 상품은 판매 종료 · 판매 중인 대안 상품 보기';
export const OFF_NOTICE = '현재 판매가 종료된 상품입니다. 아래 판매 중인 대안 상품을 확인해 보세요.';

export const isDbOff = (productId, off) => !!productId && off.has(String(productId));

// alts: [{ href, productId, on }] — on = 사실값(판매 중 상품만 생김)이 있는 글
export function offRescue({ productId, saleStatus, guideLink, alts = [], off }) {
	if (saleStatus === 'discontinued' || !isDbOff(productId, off)) return null;
	if (guideLink?.href) return { href: guideLink.href, label: OFF_GUIDE_LABEL, notice: null };
	const alt = alts.find((a) => a.on && !isDbOff(a.productId, off));
	return { href: alt ? alt.href : '/guide/', label: OFF_ALT_LABEL, notice: OFF_NOTICE };
}
