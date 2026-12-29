// CONV-08 상품 글 화면 다이어트 (2026-12-29 대표 승인, bridge TASK-071 · 시안 TASK-070)
//   켠 사이트의 상품 글만 바뀐다. 끈 사이트는 HTML 이 전과 한 글자도 다르지 않다(tests/conv08.test.mjs).
//   - 구매 전 확인·추천 대상·신중할 대상·리뷰 키워드·가격/배송·스토어 정보·가격 위치 막대: 본문 아래(맨 아래 구매 버튼 다음)로
//   - 소제목 미리보기: 접어 둔다. 상단 해시태그: 없앤다. 모양(초록 한 가지 색·흰 배경·고지 14px)은 public/r1-diet.css
//   - 대체한 결정: 10/3 노란 형광펜 → 굵은 글씨만, 11/22 본문 위 고지 → 숨기고 페이지 맨 위 고지 하나만
//   그대로 두는 것: <head>·JSON-LD·H1과 바로 아래 소개 글, 모든 구매 링크와 pos 값
//   끄기 = UX_DIET_ON 을 false 로. 넓히는 순서(진행 중인 비교를 지킨다): 1/14~ digital·본, 1/27~ food, 2/9~ 본의 INCA-01 372편
export const UX_DIET_ON = true;
export const UX_DIET_SITES = new Set(['style', 'family', 'life']);

/** @param {string | null | undefined} site 서브사이트 slug(본사이트는 null) */
export const uxDiet = (site, on = UX_DIET_ON) => on && !!site && UX_DIET_SITES.has(site);

const FAQ = '자주 묻는 질문';
const key = (s) => String(s).replace(/[^\p{L}\p{N}]+/gu, '');
// 사진 줄. 상품명에 [ ] 가 들면 plain() 이 못 지워 사진 주소가 카드에 글자로 나온다(세 사이트 348편)
const IMAGE_LINE = /^[ \t]*!\[.*\]\([^)\s]*\)[ \t]*$/gm;

/**
 * 소제목 미리보기. 원문 조각을 순서가 아니라 제목으로 찾는다.
 * FAQ 는 원문에서 '### ' 인데 화면에서는 h2 라(remark-faq), 순서로 맞추면 그 뒤 카드의 글이 한 칸씩 밀린다.
 * @param {string | undefined} body 글 원문
 * @param {{ slug: string, text: string }[]} h2s 화면의 h2 목록
 * @param {(md: string) => string} plain 마크다운을 글자로 바꾸는 함수
 */
export function sectionPreviews(body, h2s, plain) {
	const parts = `\n${body ?? ''}`.replace(/\r\n/g, '\n').split(/\n(?=#{2,3} )/).slice(1).map((x) => {
		const at = x.indexOf('\n');
		return { key: key(at < 0 ? x : x.slice(0, at)), text: at < 0 ? '' : x.slice(at + 1) };
	});
	let from = 0;
	return h2s.map((h) => {
		const i = parts.findIndex((p, n) => n >= from && p.key === key(h.text));
		if (i >= 0) from = i + 1;
		const text = i < 0 ? '' : h.text.trim() === FAQ ? parts[i].text.replace(/^\s*[QA]\d+[.)]\s*/gm, '') : parts[i].text;
		return { slug: h.slug, title: h.text, preview: plain(text.replace(IMAGE_LINE, ' ')).slice(0, 140) };
	}).filter((x) => x.title);
}
