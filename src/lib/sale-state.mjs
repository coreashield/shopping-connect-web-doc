// 12/21 OPT-34(TASK-058): 글 머리말 판매 상태와 DB 판매 상태가 어긋난 글 바로잡기(렌더 시점만, md 파일은 그대로).
//   ① 되살림: 머리말 saleStatus=discontinued 인데 DB 는 판매 중(사실값 product_facts.json 에 있고 off_products.json 에 없음)
//      → 구매 버튼·판매 중 표시·본문 구매 링크를 다시 보인다. 검색용 head·JSON-LD·메타 설명은 그대로(MKT-11 보호).
//   ② 본문 구제: DB 판매 종료(OPT-33 offRescue 대상) 글의 본문 구매 링크(/go/<상품번호>… · 머리말 제휴 주소)를
//      레이아웃 버튼과 같은 대체 링크(비교 가이드 → 판매 중 관련 글 → /guide/)로.
export const isRevived = ({ productId, saleStatus, hasFacts, off }) =>
	saleStatus === 'discontinued' && !!productId && !!hasFacts && !off.has(String(productId));

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// html: 렌더된 본문. 이 상품의 구매 링크 <a …>…</a> 를 통째로 대체 링크로 바꾼다. 다른 상품 링크는 그대로.
export function rescueBodyHtml(html, { productId, affiliateUrl, rescue }) {
	if (!rescue || !productId || typeof html !== 'string') return html;
	const hrefs = [`/go/${esc(String(productId))}(?:[?#][^"]*)?`];
	if (affiliateUrl) hrefs.push(esc(attr(affiliateUrl)));
	const re = new RegExp(`<a\\b[^>]*\\bhref="(?:${hrefs.join('|')})"[^>]*>[\\s\\S]*?</a>`, 'g');
	return html.replace(re, `<a href="${attr(rescue.href)}" data-pos="off_body">👉 ${rescue.label}</a>`);
}
