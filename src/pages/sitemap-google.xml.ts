import type { APIRoute } from 'astro';
import { getGuides, getPosts, getTravel, getTravelGuides } from '../lib/site';
import { travelCompareNoindex, TRAVEL_COMPARE_BASE, ENDED_TRIPS } from '../lib/travel-compare.mjs';
import { isPruned } from '../lib/pruned';
import { categoryList, topicHubs } from '../lib/categories';
import { isGoogleIndexable, GOOGLE_CORE_GUIDES } from '../lib/google-index';
import { googleSitemapPaths, GOOGLE_CORE_ON } from '../lib/google-core.mjs';
import { comparePrimary, pidOf } from '../lib/canonical';
import { SITE_URL } from '../consts';
import { SITE_CATEGORY } from '../lib/site';
import { contentModified } from '../lib/modified';
import market from '../data/market_reports.json';
import { getTravelHotels } from '../lib/site';
import { HOTEL_BASE, hotelNoindex } from '../lib/travel-hotel-post.mjs';

// /sitemap-google.xml — 구글 Search Console 전용 사이트맵 (2026-09-29)
//   구글에만 noindex(googlebot)를 건 옛 형식 글은 빼고, 색인 대상만 싣는다.
//   네이버 서치어드바이저는 기존 /sitemap-index.xml(전체 글)을 그대로 쓴다.
//   같은 상품 글이 여러 개면 canonical 대표 글만 넣는다. 대표는 [...slug].astro 와 같은 규칙(src/lib/canonical.ts comparePrimary:
//   네이버 노출 많은 글 → 먼저 쓴 글)이다. 10/5 에 대표 규칙이 "최신 글"에서 바뀌었는데 이 사이트맵만 최신 글을 싣고 있어,
//   제출한 URL 의 canonical 이 다른 글을 가리키는 충돌이 났다(2026-10-08 조사: 구글 사이트맵 글 1,891개 중 약 559개).
//   canonical 이 가리키는 대표 글이 구글 noindex 면 그 상품은 사이트맵에서 뺀다(대표가 색인 불가인 글을 제출하지 않는다).
//   12/18 OPT-25: 마지막에 핵심 페이지(src/lib/google-core.mjs)만 남긴다 → 글·분류·토픽·비핵심 가이드는 빠진다.
//     robots noindex 글(판매 종료+노출 0 등)이 섞이던 문제(TASK-001, 15개)도 /blog/ 가 통째로 빠지며 사라진다.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const day = (d?: Date) => (d ? d.toISOString().slice(0, 10) : undefined);

export const GET: APIRoute = async () => {
	const posts = await getPosts();
	// [...slug].astro 가 canonical 대표를 고르는 것과 같은 정렬·같은 productId 규칙
	const primary = new Map<string, (typeof posts)[number]>();
	for (const p of [...posts].sort(comparePrimary)) {
		const k = pidOf(p) ?? p.id;
		if (!primary.has(k)) primary.set(k, p);
	}

	let entries: { path: string; loc: string; lastmod?: string }[] = [];
	const add = (path: string, lastmod?: string) => entries.push({ path, loc: new URL(path, SITE_URL).href, lastmod });

	add('/');
	add('/blog/');
	add('/about/');
	add('/category/');
	for (const c of categoryList(posts)) add(`/category/${c.slug}/`);
	for (const h of topicHubs(posts, 15)) add(`/topic/${encodeURI(h.slug)}/`);
	for (const g of await getGuides()) add(`/guide/${g.id}/`, day(g.data.updatedDate ?? g.data.pubDate));
	// 11/11 가격 데이터 리포트(구글 색인 시험) — 본체에만 있다
	if (!SITE_CATEGORY) {
		add('/data/', market.builtAt);
		for (const r of market.reports) add(`/data/${encodeURI(r.slug)}/`, market.builtAt);
	}
	const trips = await getTravel();
	if (trips.length) {
		add('/travel/');
		for (const t of trips) if (!ENDED_TRIPS.has(t.id)) add(`/travel/${t.id}/`);
	}
	// TASK-047: 여행 비교 가이드(/travel/compare/, OPT-29) — 살 수 있는 상품이 없는(noindex) 글은 넣지 않는다
	for (const g of await getTravelGuides()) if (!travelCompareNoindex(g.data.products)) add(`${TRAVEL_COMPARE_BASE}${g.id}/`, day(g.data.updatedDate ?? g.data.pubDate));
	for (const p of primary.values()) {
		const url = new URL(`/blog/${p.id}/`, SITE_URL).href;
		if (!isPruned(p.id) && isGoogleIndexable(url, p.body)) entries.push({ path: `/blog/${p.id}/`, loc: url, lastmod: day(contentModified(p.data) ?? p.data.pubDate) });   // 12/12 REV-01: 본문을 다시 쓴 날 또는 발행일(가격 확인만으로는 안 움직인다)
	}

	// HTL-02: 호텔 비교 글(/travel/hotel/) — 숙소가 모두 꺼진(noindex) 글은 넣지 않는다
	for (const h of await getTravelHotels()) if (!hotelNoindex(h.data.hotels)) add(`${HOTEL_BASE}${h.id}/`, day(h.data.updatedDate ?? h.data.pubDate));
	if (GOOGLE_CORE_ON) entries = googleSitemapPaths(entries, GOOGLE_CORE_GUIDES);
	const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
		+ entries.map((e) => `<url><loc>${esc(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`).join('\n')
		+ '\n</urlset>\n';
	return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
