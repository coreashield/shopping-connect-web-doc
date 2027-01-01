// 2027-01-01 CON-23 추가(PM B 결재 12/31 21:5x·1/1 09:5x): 뒤섞인 상품(DB 이름과 구매 링크·사진·가격이 서로 다른 상품)을
//   ① 분류 모음(/topic/)에서 빼고 ② 그 상품 글의 구매 버튼·본문 구매 링크를 화면에서만 숨긴다.
//   왜: 글은 두피 토닉인데 버튼은 식탁 판매 페이지로 가고, 모음의 가격 통계에도 식탁 가격이 들어갔다.
//   번호는 src/data/mixed_products.json 하나만 본다. 상품을 바로잡고 번호를 지우면 모음·버튼·링크가 저절로 돌아온다(글 파일은 고치지 않았다).
//   이 파일은 node --test 로 바로 시험하도록 순수 함수만 둔다(ids = mixed_products.json 의 ids).
export const isMixed = (productId, ids) => !!productId && Object.hasOwn(ids, String(productId));

// 판정은 pidOf(머리말 productId 먼저) — 파일 이름 번호로 보면 다른 상품으로 고쳐 살린 글 2편까지 걸린다
export const dropMixed = (posts, ids, pidOf) => posts.filter((p) => !isMixed(pidOf(p), ids));

// 머리말 판매 종료 글은 이미 버튼·링크가 없다 → 손대지 않는다
export const hidesBuy = ({ productId, saleStatus }, ids) => isMixed(productId, ids) && saleStatus !== 'discontinued';

const BUY_A = '<a\\b[^>]*\\bhref="(?:/go/|https?://(?:naver\\.me|smartstore\\.naver\\.com|brand\\.naver\\.com)/)[^"]*"[^>]*>((?:(?!</a>)[\\s\\S])*)</a>';
// 링크만 있는 문단은 문단째 빼고, 문장 속 링크는 글자만 남긴다
export const stripBuyLinks = (html) => html
	.replace(new RegExp(`<p>\\s*${BUY_A}\\s*</p>\\n?`, 'g'), '')
	.replace(new RegExp(BUY_A, 'g'), '$1');

// 글 항목(entry)의 완성된 본문만 바꾼 복사본. 본문이 없으면 원래 항목 그대로(본문을 비우지 않는다)
export const withoutBuyLinks = (entry) => entry.rendered?.html ? { ...entry, rendered: { ...entry.rendered, html: stripBuyLinks(entry.rendered.html) } } : entry;
