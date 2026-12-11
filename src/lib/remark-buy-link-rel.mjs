// 본문 마크다운의 구매 링크([👉 …](/go/…))에 rel="nofollow sponsored" 를 붙인다.
// 레이아웃 구매 버튼은 이미 붙어 있는데 발행기가 본문에 넣는 링크는 맨 링크라
// 검색엔진에 제휴 링크임을 알리지 못하고 크롤러가 따라갔다(10/3).
import { visit } from 'unist-util-visit';

// 12/12 REV-03(PM B 결재): 본문 구매 링크 문구를 레이아웃 버튼과 같은 말로 맞춘다(한 글에 문구 5종 → 2종).
//   발행기가 넣은 문구는 두 가지뿐이다(12/12 전수: "네이버에서 현재 가격 보기" 9,004 · "상품 최저가·구매하러 가기" 2,304).
//   뒤쪽은 "최저가" 단정이라 쓰면 안 된다(실제 최저가 비교가 아님, 대표 결정 11/8). 본문에서는 할인 여부를 모르므로
//   언제나 사실인 "현재 가격 확인하기"로 쓴다. md 파일은 고치지 않고 렌더 시점에만 바꾼다 — 되돌리기 = 이 블록 삭제.
const OLD_LABEL = /^(👉\s*)?(네이버에서 현재 가격 보기|상품 최저가·구매하러 가기)\s*$/;
const NEW_LABEL = '👉 현재 가격 확인하기';

export default function remarkBuyLinkRel() {
	return (tree) => {
		visit(tree, 'link', (node) => {
			if (typeof node.url !== 'string' || !node.url.startsWith('/go/')) return;
			const only = node.children?.length === 1 && node.children[0].type === 'text' ? node.children[0] : null;
			if (only && OLD_LABEL.test(only.value)) only.value = NEW_LABEL;
			// 10/5: 버튼 위치 측정 — 본문 링크는 pos=body (functions/go 가 slug#body 로 기록)
			if (!/[?&]pos=/.test(node.url)) node.url += (node.url.includes('?') ? '&' : '?') + 'pos=body';
			node.data = node.data || {};
			node.data.hProperties = { ...(node.data.hProperties || {}), rel: 'nofollow sponsored noopener', target: '_blank' };
		});
	};
}
