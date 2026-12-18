// 구글 핵심 페이지 판정 (2026-12-18 OPT-25 · TASK-036, 12/4 PR #29 를 최신 main 기준으로 다시 정리)
//   Search Console: 색인 1(홈) / 미색인 9,296 / 3개월 클릭 0. 자동 상품 글·목록이 크롤 예산을 먹고 "크롤링됨 – 색인 안 됨"으로 떨어진다.
//   → 구글에는 핵심 페이지(고정 페이지·/data/·/travel/·정예 비교 가이드 src/data/google_core.json)만 보이고
//     나머지는 <meta name="googlebot" content="noindex, follow"> 만 건다.
//   🔴 네이버(Yeti)·빙(Bingbot, ChatGPT 검색)·Perplexity 는 googlebot 메타를 읽지 않는다. robots 메타·일반 사이트맵·화면은 그대로다.
//   되돌리기: GOOGLE_CORE_ON = false (12/18 이전 규칙: 글별 googleNoindex 만).
export const GOOGLE_CORE_ON = true;

/** 구글에 남기는 고정 경로(정확히 일치) */
export const CORE_STATIC = new Set(['/', '/about/', '/contact/', '/privacy/', '/terms/', '/guide/']);
/** 이 접두어 아래는 전부 핵심(가격 데이터 리포트·여행) */
export const CORE_PREFIXES = ['/data/', '/travel/'];

export const normGuideId = (s) => String(s || '').normalize('NFC').toLowerCase();

function decodePath(pathname) {
	let p = String(pathname || '/');
	try { p = decodeURI(p); } catch {}
	p = p.normalize('NFC').split(/[?#]/)[0];
	if (!p.startsWith('/')) p = '/' + p;
	if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/';
	return p;
}

/**
 * @param {string} pathname 페이지 경로(인코딩돼 있어도 됨)
 * @param {Set<string>} guides 핵심 가이드 id(normGuideId 형태)
 */
export function isGoogleCorePath(pathname, guides) {
	const p = decodePath(pathname);
	const g = /^\/guide\/([^/]+)\/$/.exec(p);
	if (g) return guides.has(normGuideId(g[1]));
	if (CORE_STATIC.has(p)) return true;
	return CORE_PREFIXES.some((x) => p.startsWith(x));
}

/**
 * 머리 메타 결정. robots 는 들어온 noindex 그대로(이 모듈은 절대 robots noindex 를 만들지 않는다).
 * googlebot noindex = robots noindex 가 아니고, (글별 googleNoindex 이거나 핵심 페이지가 아님)
 */
export function googleMetaFor({ pathname, noindex = false, googleNoindex = false, guides, on = GOOGLE_CORE_ON }) {
	const robotsNoindex = !!noindex;
	const notCore = on ? !isGoogleCorePath(pathname, guides) : false;
	return { robotsNoindex, googlebotNoindex: !robotsNoindex && (!!googleNoindex || notCore) };
}

/** 구글 사이트맵 후보 경로 → 핵심만, 중복 없이. robots noindex 경로 집합을 주면 그것도 뺀다. */
export function googleSitemapPaths(paths, guides, robotsNoindexPaths = new Set()) {
	const seen = new Set(); const out = [];
	for (const x of paths || []) {
		const path = typeof x === 'string' ? x : x?.path;
		if (!path || seen.has(path) || robotsNoindexPaths.has(path) || !isGoogleCorePath(path, guides)) continue;
		seen.add(path); out.push(x);
	}
	return out;
}
