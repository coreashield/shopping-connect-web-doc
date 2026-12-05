import type { APIRoute } from 'astro';
import { getGuides, getTravel, SITE_CATEGORY } from '../lib/site';
import { isGoogleCore } from '../lib/google-index';
import { SITE_URL } from '../consts';
import market from '../data/market_reports.json';

// /sitemap-google.xml — 구글 Search Console 전용 사이트맵. 구글 색인 대상(src/lib/google-index.ts)만 싣는다.
//   네이버 서치어드바이저는 기존 /sitemap-index.xml(전체 글)을 그대로 쓴다.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const day = (d?: Date) => (d ? d.toISOString().slice(0, 10) : undefined);

export const GET: APIRoute = async () => {
	const entries: { loc: string; lastmod?: string }[] = [];
	const add = (path: string, lastmod?: string) => entries.push({ loc: new URL(path, SITE_URL).href, lastmod });

	add('/');
	add('/about/');
	add('/guide/');
	for (const g of await getGuides()) if (isGoogleCore(`/guide/${g.id}/`)) add(`/guide/${g.id}/`, day(g.data.updatedDate ?? g.data.pubDate));
	// 11/11 가격 데이터 리포트(구글 색인 시험) — 본체에만 있다
	if (!SITE_CATEGORY) {
		add('/data/', market.builtAt);
		for (const r of market.reports) add(`/data/${encodeURI(r.slug)}/`, market.builtAt);
	}
	const trips = await getTravel();
	if (trips.length) {
		add('/travel/');
		for (const t of trips) add(`/travel/${t.id}/`);
	}
	const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
		+ entries.map((e) => `<url><loc>${esc(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`).join('\n')
		+ '\n</urlset>\n';
	return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
