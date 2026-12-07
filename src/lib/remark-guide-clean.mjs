// 가이드 본문의 지시문 문구 정리 — 렌더 시점 (CON-07 (나), 2026-12-07 PM B 결재·INC-01 조치 2)
// 규칙·켜는 사이트·되돌리는 법은 src/lib/guide-clean.mjs 머리 주석. 여기서는 본문 AST 텍스트 노드에만 적용한다.
// 가이드(프론트매터에 query·products 가 있는 글)만 대상이다. 상품 글(blog)은 범위 밖(별도 업무 후보).
// 코드 블록·링크 주소는 건드리지 않는다(text 노드만).
import { visit } from 'unist-util-visit';
import { cleanGuideText, guideCleanOn, GUIDE_CLEAN_SITES } from './guide-clean.mjs';

export default function remarkGuideClean(options = {}) {
	const sites = options.sites ?? GUIDE_CLEAN_SITES;
	return (tree, file) => {
		const fm = file.data?.astro?.frontmatter;
		if (!fm || typeof fm.query !== 'string' || !Array.isArray(fm.products)) return;
		if (!guideCleanOn(fm.category, fm.pubDate, sites)) return;
		visit(tree, 'text', (node) => {
			node.value = cleanGuideText(node.value, fm.products);
		});
	};
}
