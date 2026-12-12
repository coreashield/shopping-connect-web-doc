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

// 12/12 REV-05(PM B 결재): 옛 글 397개(food 115쪽 포함)는 본문 구매 링크가 /go/ 가 아니라 제휴 주소 그대로
//   ([👉 상품 자세히 보기](https://naver.me/…))라서 아래 "/go/ 로 시작" 조건에 안 걸려 rel·클릭 위치 표시가 빠졌다.
//   주소(href)는 손대지 않는다(브랜드커넥트: 링크 무변조). rel·target 만 붙이고, 클릭 위치는 BaseHead 비콘이 읽는
//   data-go 속성에 같은 글의 /go/ 주소(pos=body)를 적어 둔다 — 레이아웃 버튼이 누르는 순간 갖게 되는 모양과 같다.
//   이 글들 대부분(397 중 298)은 머리말에 productId 가 없어 파일명(분류-상품번호-날짜)에서 꺼낸다 — blog/[...slug].astro pidOf 와 같은 규칙.
//   그래도 상품번호를 모르거나 주소 모양이 다르면 rel·target 만 붙인다. 되돌리기 = DIRECT 분기 삭제.
const DIRECT_ANY = /^https?:\/\/naver\.me\//;
const DIRECT_STRICT = /^https:\/\/naver\.me\/[A-Za-z0-9]+$/;   // BaseHead 가 직접 연결에 쓰는 것과 같은 모양

export default function remarkBuyLinkRel() {
	return (tree, file) => {
		const name = String(file?.path || file?.history?.[0] || '').split(/[\\/]/).pop() || '';
		const pid = file?.data?.astro?.frontmatter?.productId ?? name.match(/-(\d{6,})-\d{8}\.mdx?$/)?.[1];
		visit(tree, 'link', (node) => {
			if (typeof node.url !== 'string') return;
			if (DIRECT_ANY.test(node.url)) {
				const props = { ...(node.data?.hProperties || {}), rel: 'nofollow sponsored noopener', target: '_blank' };
				if (pid && DIRECT_STRICT.test(node.url)) props['data-go'] = `/go/${encodeURIComponent(String(pid))}?u=${encodeURIComponent(node.url)}&pos=body`;
				node.data = { ...(node.data || {}), hProperties: props };
				return;
			}
			if (!node.url.startsWith('/go/')) return;
			const only = node.children?.length === 1 && node.children[0].type === 'text' ? node.children[0] : null;
			if (only && OLD_LABEL.test(only.value)) only.value = NEW_LABEL;
			// 10/5: 버튼 위치 측정 — 본문 링크는 pos=body (functions/go 가 slug#body 로 기록)
			if (!/[?&]pos=/.test(node.url)) node.url += (node.url.includes('?') ? '&' : '?') + 'pos=body';
			node.data = node.data || {};
			node.data.hProperties = { ...(node.data.hProperties || {}), rel: 'nofollow sponsored noopener', target: '_blank' };
		});
	};
}
