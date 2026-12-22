// 판매 종료(saleStatus: discontinued) 글의 본문에서 구매 링크를 렌더 시점에 제거한다.
// 발행기가 본문 끝에 "[👉 상품 최저가·구매하러 가기](/go/…)" 같은 문단을 넣는데,
// 판매처 페이지가 삭제된 글에서는 레이아웃 CTA 를 숨겨도 이 본문 링크가 남아 죽은 링크가 된다.
// 프론트매터를 고쳐 쓰지 않고 마크다운 AST 에서 지우므로, 상태가 바뀌면 자동으로 되돌아온다.
import fs from 'node:fs';
import path from 'node:path';
import { visit } from 'unist-util-visit';

// 12/21 OPT-34(TASK-058): 머리말은 discontinued 인데 DB 는 판매 중(사실값 있음·판매 종료 목록에 없음)인 글은 지우지 않는다.
//   사실값(product_facts.json)은 판매 중 상품만 들어간다. 빌드 한 번에 한 번만 읽고 번호만 남긴다. 못 읽으면 예전처럼 다 지운다.
let REVIVABLE = null;
function revivable() {
	if (REVIVABLE) return REVIVABLE;
	try {
		const on = new Set(Object.keys(JSON.parse(fs.readFileSync(path.resolve('src/data/product_facts.json'), 'utf8'))));
		for (const id of JSON.parse(fs.readFileSync(path.resolve('src/data/off_products.json'), 'utf8'))) on.delete(String(id));
		REVIVABLE = on;
	} catch { REVIVABLE = new Set(); }
	return REVIVABLE;
}

const BUY_LINK = /^\/go\/|naver\.me\/|smartstore\.naver\.com|brand\.naver\.com/;
const REMOVED_NOTE = '판매처 상품 페이지가 삭제되어 구매 링크를 제거했습니다.';

const isBuyLink = (node) => node.type === 'link' && typeof node.url === 'string' && BUY_LINK.test(node.url);
const isBlank = (node) => node.type === 'text' && node.value.trim() === '';

export default function remarkDiscontinued(opts = {}) {
	return (tree, file) => {
		const fm = file.data?.astro?.frontmatter;
		if (!fm || fm.saleStatus !== 'discontinued') return;
		const name = String(file?.path || file?.history?.[0] || '').split(/[\\/]/).pop() || '';
		const pid = String(fm.productId ?? name.match(/-(\d{6,})-\d{8}\.mdx?$/)?.[1] ?? '');
		if (pid && (opts.revivable ?? revivable()).has(pid)) return;   // OPT-34: DB 판매 중 → 본문 구매 링크 유지

		visit(tree, 'paragraph', (node) => {
			if (!node.children?.some(isBuyLink)) return;
			const onlyLink = node.children.every((c) => isBuyLink(c) || isBlank(c));
			if (onlyLink) {
				// 링크만 있는 문단(구매 CTA 줄) → 안내 한 줄로 교체
				node.children = [{ type: 'text', value: REMOVED_NOTE }];
				return;
			}
			// 문장 안에 섞인 링크 → 링크만 벗기고 앵커 텍스트는 남긴다
			node.children = node.children.flatMap((c) => (isBuyLink(c) ? c.children ?? [] : [c]));
		});
	};
}
