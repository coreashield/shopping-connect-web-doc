// 12/18 OPT-20 (TASK-031, PM 지시): 상품 글 첫 화면(첫 구매 버튼 바로 아래)에 같은 분류 비교 가이드 링크를 올린다.
//   왜: 12/18 TASK-030 감사(11/18~12/17 네이버 방문 1회당 구매 클릭)에서 가이드 30.1%(538 → 162), 상품 글 11.7%(2,105 → 246).
//       지금 가이드 링크는 "리뷰 기반 구매 판단" 카드 맨 아래(모바일 약 1.7~3화면)에만 있다.
//   범위: 가이드 링크가 있는 모든 상품 글에 똑같이 넣는다 — REV-02(digital 관련 글)·INCA-01(본사이트 비교표 위치)의
//       시험군·비교군을 나누지 않는다(두 군에 같은 변경이라 군 비교를 깨지 않음). 제목·설명란·h1·canonical·JSON-LD 는 그대로.
//   제외: 가이드 생성기의 앞글자 오매칭(OPS-25)으로 다른 품목이 뚜렷하게 섞인 가이드 17편(TASK-028 감사, 12/18 DB 분류 대조).
//       엉뚱한 상품 비교로 보내지 않게 첫 화면 링크만 빼고, 아래 판단 카드의 기존 링크는 그대로 둔다.
//       OPS-25 로 이 가이드들을 다시 쓰면 이 목록에서 지운다.
//   되돌리기: PROMO_ON 을 false 로(첫 화면 링크만 사라지고 나머지는 그대로).
export const PROMO_ON = true;

/** 첫 화면 링크에서 뺄 가이드 id(= src/content/guides 파일명에서 .md 를 뺀 값, 콘텐츠 로더가 소문자로 바꾼 형태) */
export const PROMO_EXCLUDED_GUIDES = new Set([
	'digital-이미용가전-면도기-20261115',
	'digital-계절가전-에어컨-20260909',
	'digital-주방가전-가스레인지-20261024',
	'digital-휴대폰액세서리-웨어러블-디바이스-20260924',
	'sports-캠핑-텐트-20261005',
	'digital-계절가전-에어컨-미니에어컨-20261208',
	'digital-음향가전-이어폰-20260920',
	'sports-캠핑-텐트-경량텐트-20261031',
	'interior-아동-주니어가구-책상의자-20261114',
	'digital-영상가전-프로젝터-20261206',
	'interior-침구단품-토퍼-20261018',
	'fashion-acc-선글라스-안경테-선글라스-20261005',
	'living-공구-페인트-20261109',
	'living-공구-페인트-셀프페인트-20261028',
	'living-공구-페인트-곰팡이페인트-20261117',
	'sports-캠핑-텐트-감성텐트-20261113',
	'digital-주방가전-기타주방가전-20261008',
].map((s) => s.toLowerCase()));

/** "/guide/<id>/" → id */
export const guideIdOf = (href) => {
	const m = /^\/guide\/([^/?#]+)\/?$/.exec(String(href || ''));
	if (!m) return null;
	try { return decodeURIComponent(m[1]).toLowerCase(); } catch { return m[1].toLowerCase(); }
};

/**
 * 첫 화면에 올릴 가이드 링크. 올리지 않으면 null.
 * @param {{ href: string, query: string, n: number } | null | undefined} guideLink
 */
export function promoGuideLink(guideLink) {
	if (!PROMO_ON || !guideLink || !guideLink.href || !guideLink.query) return null;
	const id = guideIdOf(guideLink.href);
	if (!id || PROMO_EXCLUDED_GUIDES.has(id)) return null;
	const n = Number(guideLink.n) || 0;
	return { href: guideLink.href, label: n >= 2 ? `${guideLink.query} ${n}종 한눈에 비교하기` : `${guideLink.query} 비교 가이드 보기` };
}
