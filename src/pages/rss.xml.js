import { getGuides, getPosts } from '../lib/site';
import { listed } from '../lib/pruned';
import { isSoftDead } from '../lib/soft-dead';
import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { feedItem } from '../lib/rss-content.mjs';

// 네이버 서치어드바이저는 RSS 를 "중요한 콘텐츠만, 본문 크기에 따라 제한"으로 받는다(RSS 제출 도움말).
// 12/4: 최신 수정순이라 고쳐 쓴 옛 글이 절반을 차지했고(디지털 첫 항목이 9월 글) 비교 가이드는 아예 없었다.
//   → 새로 쓴 글·가이드 120개를 먼저, 최근 고쳐 쓴 글은 30개까지만 싣는다.
// 12/13 REV-08(PM B 결재): 항목 description 에 요약(93~150자) 대신 본문 전체를 싣는다 — 네이버 RSS 가이드
//   "각 item 의 본문은 일부가 아닌 모든 내용", 예제 <description>글 내용 전체</description>.
//   본문 = 글 페이지와 같은 렌더 결과(entry.rendered.html)를 피드용으로 정리한 것(src/lib/rss-content.mjs).
//   항목 수·고르는 규칙은 그대로다. 시험: SITE_CATEGORY=<대분류> node scripts/verify_rss_fulltext.mjs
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
	const entries = [...posts.map((p) => ({ data: p.data, link: `/blog/${p.id}/`, html: p.rendered?.html })), ...(await getGuides()).map((g) => ({ data: g.data, link: `/guide/${g.id}/`, html: g.rendered?.html, guide: true }))].sort(byPub);
	const fresh = entries.slice(0, NEW_ITEMS);
	const refreshed = entries.slice(NEW_ITEMS).filter((e) => e.data.updatedDate)
		.sort((a, b) => b.data.updatedDate.valueOf() - a.data.updatedDate.valueOf()).slice(0, REFRESHED_ITEMS);
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: context.site,
		items: [...fresh, ...refreshed].map((e) => feedItem(e, context.site)),
	});
}
