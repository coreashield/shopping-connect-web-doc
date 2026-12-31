// indexnow.mjs --travel 이 제출할 여행 주소를 고른다 (CON-25, PM 지시 TASK-084 Track 3, 2026-12-31 dev-engineer 구현).
//
// 왜: --travel 은 로컬 dist/sitemap-N.xml 만 읽었다. 글을 내는 PC 의 dist 는 11/16 빌드라 /travel/ 주소가 0개였고,
//     새 여행 글이 제출되지 않았다(TASK-083 발견). 운영 사이트는 CI 가 빌드하므로 운영 사이트맵이 정본이다.
// 무엇: 로컬에 여행 주소가 있으면 예전처럼 로컬을 쓴다. 없거나(dist 없음 포함) --live 면 운영 사이트맵을 읽는다.
//     운영 주소는 robots.txt(src/pages/robots.txt.ts)·indexnow_live.mjs 와 같은 /sitemap-index.xml 이고, 그 안의 사이트맵을 모두 따라간다.
//     고르는 범위는 예전 --travel 과 같다(/travel/ 전체: 목록·패키지 상품·비교 글·호텔 글).
// 실패: 응답 오류·시간 초과·깨진 XML 은 던진다. 일부만 읽은 채 "제출 성공"으로 끝내지 않는다.
// 되돌리기: revert PR (이 파일을 지우고 indexnow.mjs 의 --travel 한 줄을 되돌리면 예전 동작)

/** 예전 --travel 과 같은 조건 */
export const isTravelUrl = (u) => /\/travel\//.test(u) || u.endsWith('/travel/');

const sameHost = (u, host) => { try { return new URL(u).host === host; } catch { return false; } };

async function getXml(url, fetchImpl, timeoutMs) {
	let res;
	try {
		res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
	} catch (e) {
		throw new Error(`운영 사이트맵을 못 읽음: ${url} (${e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `시간 초과 ${timeoutMs}ms` : e?.message ?? e})`);
	}
	if (!res.ok) throw new Error(`운영 사이트맵을 못 읽음: ${url} → HTTP ${res.status}`);
	return res.text();
}

/** 운영 /sitemap-index.xml → 같은 호스트의 사이트맵 전부 → 같은 호스트 주소(중복 없이, 나온 순서대로) */
export async function liveSitemapUrls(host, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
	const indexUrl = `https://${host}/sitemap-index.xml`;
	const idx = await getXml(indexUrl, fetchImpl, timeoutMs);
	const maps = /<sitemapindex[\s>]/.test(idx) && idx.includes('</sitemapindex>') ? [...idx.matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()) : [];
	const own = maps.filter((m) => sameHost(m, host));
	if (!own.length) throw new Error(`운영 사이트맵 색인이 깨졌거나 비었다: ${indexUrl}`);
	const out = new Set();
	for (const m of own) {
		const xml = await getXml(m, fetchImpl, timeoutMs);
		if (!/<urlset[\s>]/.test(xml) || !xml.includes('</urlset>')) throw new Error(`운영 사이트맵이 깨졌다: ${m}`);
		for (const u of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>/g)) if (sameHost(u[1], host)) out.add(u[1]);
	}
	return [...out];
}

/**
 * @param {{ host: string, live?: boolean, readLocal: () => { url: string }[], fetchImpl?: typeof fetch, timeoutMs?: number }} o
 *   readLocal 은 로컬 dist 사이트맵의 주소 목록(없으면 던진다 — indexnow.mjs 의 sitemapUrls)
 * @returns {Promise<{ urls: string[], source: 'local' | 'live', reason: string }>}
 */
export async function travelUrls({ host, live = false, readLocal, fetchImpl, timeoutMs }) {
	let reason = '--live';
	if (!live) {
		try {
			const local = readLocal().map((u) => u.url).filter(isTravelUrl);
			if (local.length) return { urls: local, source: 'local', reason: '' };
			reason = '로컬 사이트맵에 /travel/ 주소 0개';
		} catch (e) {
			reason = `로컬 사이트맵 없음: ${e?.message ?? e}`;
		}
	}
	const urls = (await liveSitemapUrls(host, { fetchImpl, timeoutMs })).filter(isTravelUrl);
	return { urls, source: 'live', reason };
}
