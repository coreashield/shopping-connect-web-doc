import { getGuides, getPosts } from '../lib/site';
import { listed } from '../lib/pruned';
import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';

// 네이버 서치어드바이저는 RSS 를 "중요한 콘텐츠만, 본문 크기에 따라 제한"으로 받는다(RSS 제출 도움말).
// 12/4: 최신 수정순이라 고쳐 쓴 옛 글이 절반을 차지했고(디지털 첫 항목이 9월 글) 비교 가이드는 아예 없었다.
//   → 새로 쓴 글·가이드 120개를 먼저, 최근 고쳐 쓴 글은 30개까지만 싣는다.
const NEW_ITEMS = 120;
const REFRESHED_ITEMS = 30;

export async function GET(context) {
	const byPub = (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf();
	const posts = listed(await getPosts());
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
