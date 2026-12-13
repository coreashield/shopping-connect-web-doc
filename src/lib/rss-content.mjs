// RSS 항목 본문 만들기 — REV-08 (2026-12-13 PM B 결재, 대표 "진행해").
// 왜: 네이버 서치어드바이저 RSS 가이드는 "각 item 의 본문은 일부가 아닌 모든 내용(본문 전체 공개)"을 요구하고
//   예제는 <description>글 내용 전체</description> 이다. 그동안 description 에 93~150자 요약(data.description)만 실었다.
// 무엇: 글 페이지에 나가는 것과 같은 렌더 결과(entry.rendered.html — remark 플러그인을 모두 거친 HTML)를 피드용으로 정리해 싣는다.
//   - 뺀다: script·style·iframe 등, 주석, 허용 목록 밖 속성(class·id·style·data-*·on*·loading·target …).
//   - 본문 구매 링크(/go/…)는 글자만 남기고 링크를 푼다. 이 주소는 클릭 측정용 경유 주소(&pos=body)라 피드에 실으면
//     피드 클릭이 본문 클릭으로 잡히고 수집 로봇이 Pages 함수를 부른다. 주소를 고쳐 싣는 것은 하지 않는다(링크 무변조).
//     본문에 직접 적힌 절대 주소 링크(naver.me 등)는 주소를 한 글자도 바꾸지 않고 그대로 둔다.
//   - 사이트 안 상대 링크(#compare-title, /blog/…)만 그 글 주소 기준 절대 주소로 바꾼다(피드에서는 상대 주소가 깨진다).
//   - 고지 문구·본문 글자는 렌더 결과 그대로다. 여기서 문구를 새로 만들지 않는다.
// 순수 함수만 둔다(astro:content 를 쓰지 않는다) — scripts/verify_rss_fulltext.mjs 가 같은 함수를 불러 시험한다.
// 되돌리기: 이 파일과 rss.xml.js 변경을 revert 하면 요약 피드로 돌아간다.

const ATTR = `[^\\s"'<>\\/=]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'<>]+))?`;
const ATTRS = `((?:\\s+${ATTR})*)\\s*`;
const DROP_TAGS = 'script|style|iframe|noscript|object|embed|form|template|svg';
const DROP_BLOCK = new RegExp(`<(${DROP_TAGS})\\b${ATTRS}>[\\s\\S]*?<\\/\\1\\s*>`, 'gi');
const DROP_LONE = new RegExp(`<\\/?(?:${DROP_TAGS}|link|meta|input|button|base)\\b${ATTRS}\\/?>`, 'gi');
const ANCHOR = new RegExp(`<a\\b${ATTRS}>([\\s\\S]*?)<\\/a\\s*>`, 'gi');
const OPEN_TAG = new RegExp(`<([a-zA-Z][a-zA-Z0-9]*)\\b${ATTRS}(\\/?)>`, 'g');
const ONE_ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
const KEEP_ATTRS = new Set(['href', 'src', 'alt', 'title', 'rel', 'colspan', 'rowspan', 'width', 'height', 'align']);
// XML 1.0 에 실을 수 없는 제어 문자(탭·줄바꿈 제외) — 하나라도 있으면 피드 전체가 파싱 오류가 된다
const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

const decodeAttr = (s) => s
	.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
	.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
	.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function readAttrs(raw) {
	const out = [];
	for (const m of raw.matchAll(ONE_ATTR)) out.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? null]);
	return out;
}

/** 글 본문 HTML 을 피드에 실을 HTML 로 정리한다. pageUrl = 그 글의 절대 주소(상대 링크 기준). */
export function feedHtml(html, pageUrl) {
	if (typeof html !== 'string' || !html.trim()) return '';
	let out = html.replace(XML_BAD, '').replace(/<!--[\s\S]*?-->/g, '').replace(DROP_BLOCK, '').replace(DROP_LONE, '');
	out = out.replace(ANCHOR, (whole, rawAttrs, inner) => {
		const attrs = readAttrs(rawAttrs);
		const rawHref = attrs.find(([k]) => k === 'href')?.[1];
		if (rawHref == null) return inner;
		const href = decodeAttr(rawHref).trim();
		// 구매 경유 주소·스크립트 주소는 링크를 풀고 글자만 남긴다
		if (/^\/go\//.test(href) || /^(javascript|data|vbscript):/i.test(href)) return inner;
		// 절대 주소는 원문 그대로(한 글자도 바꾸지 않는다). 상대 주소만 글 주소 기준으로 푼다.
		if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return whole;
		let abs;
		try { abs = new URL(href, pageUrl).href; } catch { return inner; }
		const rest = attrs.filter(([k]) => k !== 'href').map(([k, v]) => (v == null ? ` ${k}` : ` ${k}="${v}"`)).join('');
		return `<a href="${escapeHtml(abs)}"${rest}>${inner}</a>`;
	});
	out = out.replace(OPEN_TAG, (whole, tag, rawAttrs, selfClose) => {
		const kept = readAttrs(rawAttrs)
			.filter(([k, v]) => KEEP_ATTRS.has(k) && !(v != null && /^\s*(javascript|vbscript):/i.test(decodeAttr(v))))
			.map(([k, v]) => (v == null ? ` ${k}=""` : ` ${k}="${v.replace(/"/g, '&quot;')}"`)).join('');
		return `<${tag}${kept}${selfClose ? ' /' : ''}>`;
	});
	return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** 가이드 페이지는 결론(verdict)·자주 묻는 질문이 프론트매터에 있다 — 페이지 순서대로 본문 앞뒤에 붙인다.
 *  상황별 추천·비교표(구매 버튼 묶음)는 싣지 않는다. 글자는 프론트매터 그대로(getGuides 가 정리한 사본). */
export function guideHtml(bodyHtml, data) {
	const parts = [];
	if (data?.verdict) parts.push(`<p>${escapeHtml(data.verdict)}</p>`);
	if (bodyHtml) parts.push(bodyHtml);
	if (Array.isArray(data?.faq) && data.faq.length) {
		parts.push('<h2>자주 묻는 질문</h2>');
		for (const f of data.faq) parts.push(`<h3>${escapeHtml(f.q)}</h3>\n<p>${escapeHtml(f.a)}</p>`);
	}
	return parts.join('\n').replace(XML_BAD, '');
}

/** RSS 항목 하나. html 이 비면(렌더 결과 없음) 예전처럼 요약(data.description)을 싣는다 — 피드가 깨지는 것보다 낫다. */
export function feedItem({ data, link, html, guide = false }, siteUrl) {
	const pageUrl = new URL(link, siteUrl).href;
	const body = feedHtml(html, pageUrl);
	const full = guide ? guideHtml(body, data) : body;
	return { title: data.title, description: full || data.description, pubDate: data.pubDate, link };
}
