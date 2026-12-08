import { getGuides, getPosts } from '../lib/site';
import { listed } from '../lib/pruned';
import { isSoftDead } from '../lib/soft-dead';
import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';

// 네이버 서치어드바이저는 RSS 를 "중요한 콘텐츠만, 본문 크기에 따라 제한"으로 받는다(RSS 제출 도움말).
// 12/4: 최신 수정순이라 고쳐 쓴 옛 글이 절반을 차지했고(디지털 첫 항목이 9월 글) 비교 가이드는 아예 없었다.
//   → 새로 쓴 글·가이드 120개를 먼저, 최근 고쳐 쓴 글은 30개까지만 싣는다.
const NEW_ITEMS = 120;
const REFRESHED_ITEMS = 30;

export async function GET(context) {
	const byPub = (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf();
	// 12/7 INC-01 ⓓ(INCA-01 에 묶음): 판매 종료 noindex 글(soft-dead)도 RSS 에서 뺀다 — 정리 글만 빼고 있어 noindex 글이 실렸다.
	//   글 페이지([...slug].astro)와 같은 규칙: 같은 productId 글이 여럿이면 soft-dead 아님. 목록(listed)은 건드리지 않는다
	const all = await getPosts();
	const pidOf = (p) => p.data.productId ?? p.id.match(/-(\d{6,})-\d{8}$/)?.[1];
	const pidCount = new Map();
	for (const p of all) { const k = pidOf(p); if (k) pidCount.set(k, (pidCount.get(k) || 0) + 1); }
	const posts = listed(all).filter((p) => !isSoftDead(p.id, p.data.saleStatus, p.data.category, (pidCount.get(pidOf(p)) || 0) > 1));
	const entries = [...posts.map((p) => ({ data: p.data, link: `/blog/${p.id}/` })), ...(await getGuides()).map((g) => ({ data: g.data, link: `/guide/${g.id}/` }))].sort(byPub);
	const fresh = entries.slice(0, NEW_ITEMS);
	const refreshed = entries.slice(NEW_ITEMS).filter((e) => e.data.updatedDate)
		.sort((a, b) => b.data.updatedDate.valueOf() - a.data.updatedDate.valueOf()).slice(0, REFRESHED_ITEMS);
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: context.site,
		items: [...fresh, ...refreshed].map(({ data, link }) => ({ title: data.title, description: data.description, pubDate: data.pubDate, link })),
	});
}
