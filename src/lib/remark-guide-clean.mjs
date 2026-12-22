// 가이드 본문의 지시문 문구 정리 — 렌더 시점 (CON-07 (나), 2026-12-07 PM B 결재·INC-01 조치 2)
// 규칙·켜는 사이트·되돌리는 법은 src/lib/guide-clean.mjs 머리 주석. 여기서는 본문 AST 텍스트 노드에만 적용한다.
// 가이드(프론트매터에 query·products 가 있는 글)만 대상이다. 상품 글(blog)은 범위 밖(별도 업무 후보).
// 코드 블록·링크 주소는 건드리지 않는다(text 노드만).
// CON-12 (12/21): 생성기 메모 문단("(작성자 메모, 글 외부) …")은 본문 어디에 있든 문단째 뺀다.
//   생성기는 이 메모를 "---" 구분선 바로 뒤에 붙였다 → 바로 앞 형제가 구분선이면 그것도 같이 뺀다(글 끝에 빈 선이 남지 않게).
import { visit } from 'unist-util-visit';
import { cleanGuideText, guideCleanOn, isWriterMemo, GUIDE_CLEAN_SITES } from './guide-clean.mjs';

// 문단의 보이는 글자(강조·링크 안 글자 포함)
const plain = (node) => (typeof node.value === 'string' ? node.value : (node.children || []).map(plain).join(''));

/** 트리에서 메모 문단(+ 바로 앞 구분선)을 뺀다. 뺀 문단 수를 돌려준다. */
export function dropWriterMemos(tree) {
	let dropped = 0;
	const walk = (parent) => {
		if (!Array.isArray(parent.children)) return;
		for (let i = 0; i < parent.children.length; i++) {
			const node = parent.children[i];
			if (node.type === 'paragraph' && isWriterMemo(plain(node))) {
				const start = i > 0 && parent.children[i - 1].type === 'thematicBreak' ? i - 1 : i;
				parent.children.splice(start, i - start + 1);
				i = start - 1;
				dropped++;
			} else walk(node);
		}
	};
	walk(tree);
	return dropped;
}

export default function remarkGuideClean(options = {}) {
	const sites = options.sites ?? GUIDE_CLEAN_SITES;
	return (tree, file) => {
		const fm = file.data?.astro?.frontmatter;
		if (!fm || typeof fm.query !== 'string' || !Array.isArray(fm.products)) return;
		if (!guideCleanOn(fm.category, fm.pubDate, sites)) return;
		dropWriterMemos(tree);
		visit(tree, 'text', (node) => {
			node.value = cleanGuideText(node.value, fm.products);
		});
	};
}
