// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';
import remarkDiscontinued from './src/lib/remark-discontinued.mjs';
import remarkFaq from './src/lib/remark-faq.mjs';
import remarkBuyLinkRel from './src/lib/remark-buy-link-rel.mjs';
import remarkAltLink from './src/lib/remark-alt-link.mjs';
import remarkFitBox from './src/lib/remark-fit-box.mjs';
import remarkCjkBold from './src/lib/remark-cjk-bold.mjs';
import remarkDisclosure from './src/lib/remark-disclosure.mjs';
import remarkImagePerf from './src/lib/remark-image-perf.mjs';
import remarkGuideClean from './src/lib/remark-guide-clean.mjs';
import { GUIDE_CLEAN_SITES } from './src/lib/guide-clean.mjs';

// 사이트맵 <lastmod>용 URL→최종수정일 맵.
// 글이 재발행·수정되는 사이트라 lastmod가 없으면 구글이 재크롤 우선순위를 못 정한다.
// 콘텐츠 컬렉션을 config에서 못 읽으므로 md 프론트매터를 직접 훑는다.
// ⚠️ 아래 슬러그 로직은 src/lib/categories.ts와 반드시 동일해야 한다.
//    config는 astro:content를 못 읽어 부득이 복제했다. 어긋나면 허브 lastmod가 엉뚱한
//    URL에 붙는다 — 빌드 후 scripts/verify_hub_lastmod.mjs가 dist와 대조해 검증한다.
const CATEGORY_SLUGS = {
	'식품': 'food', '디지털/가전': 'digital', '패션잡화': 'fashion-acc',
	'패션의류': 'fashion', '여가/생활편의': 'leisure', '생활/건강': 'living',
	'화장품/미용': 'beauty', '스포츠/레저': 'sports', '가구/인테리어': 'interior',
	'출산/육아': 'baby',
};
const ETC_SLUG = 'etc';
const topCategoryOf = (c) => {
	const top = c?.split('>')[0]?.trim();
	return top && CATEGORY_SLUGS[top] ? top : null;
};
const topicSlugify = (s) =>
	s.replace(/[\/\s]+/g, '-').replace(/[^0-9A-Za-z가-힣-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');

function buildLastmodMap() {
	const B = SITE_BASE;
	const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/content/blog');
	const map = new Map();
	let files = [];
	try {
		files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') || f.endsWith('.mdx'));
	} catch {
		return map; // 콘텐츠 디렉터리가 없으면 lastmod 없이 진행(빌드는 깨뜨리지 않는다)
	}
	const newest = new Map(); // 집계 URL → 최신 글 날짜
	const bump = (url, iso) => {
		const cur = newest.get(url);
		if (!cur || iso > cur) newest.set(url, iso);
	};
	const topicCount = new Map(); // "대>중" → 글 수 (허브는 15건 이상만 생성됨)
	const toIso = (day) => new Date(`${day}T00:00:00Z`).toISOString();

	for (const file of files) {
		const head = fs.readFileSync(path.join(dir, file), 'utf8').slice(0, 2000);
		const pick = (key) => head.match(new RegExp(`^${key}:\\s*"?([0-9]{4}-[0-9]{2}-[0-9]{2})`, 'm'))?.[1];
		// 12/12 REV-01: lastmod = 본문을 다시 쓴 날(contentRefreshedAt) 또는 발행일. updatedDate 는 쓰지 않는다
		//   — 가격 확인일·평점 같은 머리말만 바뀌어도 움직여 7월 글이 12월 수정으로 나갔다(src/lib/modified.ts 와 같은 규칙, 바꾸면 둘 다).
		const firstPub = pick('pubDate');
		if (!firstPub) continue;
		const refreshed = pick('contentRefreshedAt');
		const iso = toIso(refreshed && refreshed > firstPub ? refreshed : firstPub);
		const pubIso = toIso(firstPub);
		const slug = file.replace(/\.mdx?$/, '');
		map.set(`${B}/blog/${slug}/`, iso);

		const category = head.match(/^category:\s*"?([^"\n]+)"?/m)?.[1]?.trim();
		const top = topCategoryOf(category);
		// 호스트 필터: 서브 빌드는 해당 카테고리만, 본체는 분리 카테고리 제외
		if (!belongsToBuild(top, firstPub)) continue;
		// 집계 페이지(홈·목록·분류·허브)는 "새 글이 실린 날"만 물려받는다 — 옛 글 수정으로는 목록이 바뀌지 않는다.
		//   12/12 REV-01: 호스트 필터 뒤로 옮겼다(다른 호스트 글이 이 호스트 홈·목록 날짜를 움직이지 않게).
		bump(`${B}/`, pubIso);
		bump(`${B}/blog/`, pubIso);
		bump(`${B}/category/`, pubIso);
		bump(`${B}/category/${top ? CATEGORY_SLUGS[top] : ETC_SLUG}/`, pubIso);

		// categories.ts의 topicHubs는 대분류가 미등록이어도 허브를 만든다(etc로 폴백).
		//   예: '도서>만화>…' → etc-만화. 여기서도 동일하게 처리해야 슬러그가 일치한다.
		const parts = category?.split('>').map((s) => s.trim()).filter(Boolean) ?? [];
		if (parts.length >= 2) {
			const key = `${parts[0]}>${parts[1]}`;
			topicCount.set(key, (topicCount.get(key) ?? 0) + 1);
			bump(`${B}/topic/${CATEGORY_SLUGS[parts[0]] ?? ETC_SLUG}-${topicSlugify(parts[1])}/`, pubIso);
		}
	}
	// 12/12 REV-01: 가이드에도 lastmod(발행일 — 가이드는 수정일 필드를 쓰지 않는다). 그동안 가이드·가이드 목록은 lastmod 가 없었다.
	//   새 가이드는 /guide/ 목록·홈(가이드 8개)·대분류 페이지(맨 위 가이드 묶음)에 실리므로 그 날짜도 물려준다.
	const guideDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/content/guides');
	let guideFiles = [];
	try { guideFiles = fs.readdirSync(guideDir).filter((f) => f.endsWith('.md') || f.endsWith('.mdx')); } catch { /* 가이드가 없으면 건너뛴다 */ }
	for (const file of guideFiles) {
		const head = fs.readFileSync(path.join(guideDir, file), 'utf8').slice(0, 2000);
		const pub = head.match(/^pubDate:\s*"?([0-9]{4}-[0-9]{2}-[0-9]{2})/m)?.[1];
		if (!pub) continue;
		const top = topCategoryOf(head.match(/^category:\s*"?([^"\n]+)"?/m)?.[1]?.trim());
		if (!belongsToBuild(top, pub)) continue;
		const pubIso = toIso(pub);
		// 가이드 주소(id)는 콘텐츠 로더가 파일명을 소문자로 바꾼 값이다(예: …-TV-… → …-tv-…)
		map.set(`${B}/guide/${file.replace(/\.mdx?$/, '').toLowerCase()}/`, pubIso);
		bump(`${B}/guide/`, pubIso);
		bump(`${B}/`, pubIso);
		bump(`${B}/category/${top ? CATEGORY_SLUGS[top] : ETC_SLUG}/`, pubIso);
	}
	// 15건 미만 토픽은 허브가 만들어지지 않으므로 사이트맵에도 없다 — 남겨둬도 매칭되지 않을 뿐이다.
	for (const [url, iso] of newest) map.set(url, iso);
	return map;
}
// 같은 상품 중복 글 사이트맵 제외 (2026-10-05 기술 진단: 표본 60개 중 22%가 최신 형제 글을 canonical 로
//   가리키는데 사이트맵엔 그대로 남아 "색인해라/하지 마라" 신호가 엇갈렸다. 약 600+ URL).
//   src/pages/blog/[...slug].astro 의 대표 글 선택과 **같은 규칙**: productId(없으면 파일명 cat-pid-YYYYMMDD) 묶음에서
//   pubDate 가장 이른 글(10/5 대표 결정 — 네이버가 노출 주는 첫 글) → 동률이면 id 사전순. 대표가 아닌 글만 뺀다.
//   301 은 _redirects 가 Pages 한도(2,000줄) 직전(1,872)이라 하지 않는다.
function buildNonCanonicalSet() {
	const B = SITE_BASE;
	const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/content/blog');
	const groups = new Map();
	// src/lib/canonical.ts 와 같은 규칙: 네이버 노출 많은 글 → 먼저 쓴 글 → id
	let IMP = {};
	try { IMP = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/data/naver_impressions.json'), 'utf8')).impressions || {}; } catch { /* 없으면 먼저 쓴 글 기준 */ }
	let files = [];
	try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') || f.endsWith('.mdx')); } catch { return new Set(); }
	for (const file of files) {
		const head = fs.readFileSync(path.join(dir, file), 'utf8').slice(0, 2000);
		const id = file.replace(/\.mdx?$/, '');
		const category = head.match(/^category:\s*"?([^"\n]+)"?/m)?.[1]?.trim();
		const top = topCategoryOf(category);
		if (!belongsToBuild(top, head.match(/^pubDate:\s*"?([0-9]{4}-[0-9]{2}-[0-9]{2})/m)?.[1] || '')) continue;
		const pid = head.match(/^productId:\s*"?([^"\n]+)"?/m)?.[1]?.trim() || id.match(/-(\d{6,})-\d{8}$/)?.[1];
		const pub = Date.parse(head.match(/^pubDate:\s*"?([^"\n]+)"?/m)?.[1]?.trim() || '');
		if (!pid || !Number.isFinite(pub)) continue;
		if (!groups.has(pid)) groups.set(pid, []);
		groups.get(pid).push({ id, pub });
	}
	const out = new Set();
	for (const list of groups.values()) {
		if (list.length < 2) continue;
		// 10/20: 정리(pruned) 글은 맨 뒤 — src/lib/canonical.ts comparePrimary 와 같은 규칙
		list.sort((a, b) => (Number(PRUNED_IDS.has(a.id)) - Number(PRUNED_IDS.has(b.id))) || ((IMP[b.id] || 0) - (IMP[a.id] || 0)) || (a.pub - b.pub) || a.id.localeCompare(b.id));   // 10/5: 노출 많은 글 → 먼저 쓴 글
		for (const x of list.slice(1)) out.add(`${B}/blog/${x.id}/`);
	}
	return out;
}
const SITE_URL_ENV = (process.env.SITE_URL || '').trim();
const SITE_CATEGORY_ENV = (process.env.SITE_CATEGORY || '').trim();
const GROUP_SINCE = '2026-11-09';
const SUB_DEFS = [   // src/lib/site.ts SUB_SITES 와 동일하게 유지
	{ cats: ['디지털/가전'], host: 'https://digital.shopping-log.com' },
	{ cats: ['식품'], host: 'https://food.shopping-log.com' },
	{ cats: ['화장품/미용', '패션의류', '패션잡화'], since: GROUP_SINCE, host: 'https://style.shopping-log.com' },
	{ cats: ['출산/육아', '여가/생활편의'], since: GROUP_SINCE, host: 'https://family.shopping-log.com' },
	{ cats: ['스포츠/레저', '가구/인테리어'], since: GROUP_SINCE, host: 'https://life.shopping-log.com' },
];
const CURRENT_DEF = SUB_DEFS.find((s) => s.cats.join(',') === SITE_CATEGORY_ENV) ?? null;
const ownerDef = (top, day) => SUB_DEFS.find((s) => s.cats.includes(top) && (!s.since || day >= s.since)) ?? null;
const belongsToBuild = (top, day) => { const o = ownerDef(top, day); return SITE_CATEGORY_ENV ? (o !== null && o === CURRENT_DEF) : o === null; };
const SITE_BASE = SITE_URL_ENV || CURRENT_DEF?.host || 'https://shopping-log.com';
const LASTMOD = buildLastmodMap();
const PRUNED_IDS = (() => { try { return new Set(JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/data/pruned_posts.json'), 'utf8')).ids || []); } catch { return new Set(); } })();
const NON_CANONICAL = buildNonCanonicalSet();
// 12/7~8 MKT-14: 판매 종료 표시를 풀 글 목록(src/data/sale_restore.json, src/lib/site.ts getPosts 와 같은 파일).
//   remark-discontinued 옵션으로 넘긴다 — 목록이 바뀌면 설정 해시가 바뀌어 콘텐츠 캐시가 비워진다(되돌리기 즉시 반영).
//   소프트 404 집합(buildSoftDeadSet)에서도 뺀다 — 페이지는 getPosts 가 on_sale 로 바꿔 noindex 가 안 붙으므로 사이트맵도 같게.
const SALE_RESTORE_IDS = (() => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/data/sale_restore.json'), 'utf8')).ids || []; } catch { return []; } })();
const SALE_RESTORE_SET = new Set(SALE_RESTORE_IDS);
// 판매 종료 + 노출 0 글(소프트 404 후보)은 사이트맵에서도 뺀다 — src/lib/soft-dead.ts 와 같은 규칙(바꾸면 둘 다).
function buildSoftDeadSet() {
	const root = path.dirname(fileURLToPath(import.meta.url));
	const dir = path.join(root, 'src/content/blog');
	let IMP = {};
	try { IMP = JSON.parse(fs.readFileSync(path.join(root, 'src/data/naver_impressions.json'), 'utf8')).impressions || {}; } catch { return new Set(); }
	if (SITE_CATEGORY_ENV) return new Set();   // 서브사이트 빌드는 노출 데이터가 없다
	let files = [];
	try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') || f.endsWith('.mdx')); } catch { return new Set(); }
	const rows = [];
	const pidCount = new Map();
	for (const file of files) {
		const head = fs.readFileSync(path.join(dir, file), 'utf8').slice(0, 2000);
		const id = file.replace(/\.mdx?$/, '');
		const category = head.match(/^category:\s*"?([^"\n]+)"?/m)?.[1]?.trim();
		const top = category?.split('>')[0]?.trim();
		const status = head.match(/^saleStatus:\s*"?([^"\n]+)"?/m)?.[1]?.trim();
		const pid = head.match(/^productId:\s*"?([^"\n]+)"?/m)?.[1]?.trim() || id.match(/-(\d{6,})-\d{8}$/)?.[1];
		if (pid) pidCount.set(pid, (pidCount.get(pid) || 0) + 1);
		rows.push({ id, top, status, pid });
	}
	const out = new Set();
	for (const r of rows) {
		if (r.status !== 'discontinued' || r.top === '디지털/가전' || r.top === '식품') continue;
		if (SALE_RESTORE_SET.has(r.id)) continue;   // MKT-14: 렌더 시점 on_sale(getPosts) — 페이지 noindex 와 같게

		if (r.pid && pidCount.get(r.pid) > 1) continue;
		if (IMP[r.id] > 0) continue;
		out.add(`${SITE_BASE}/blog/${r.id}/`);
	}
	return out;
}
const SOFT_DEAD = buildSoftDeadSet();
// 정리 대상 상품 글(10/20 대표 승인, src/lib/pruned.ts 와 같은 목록) — noindex 라 사이트맵에서도 뺀다.
function buildPrunedSet() {
	const root = path.dirname(fileURLToPath(import.meta.url));
	let ids = [];
	try { ids = JSON.parse(fs.readFileSync(path.join(root, 'src/data/pruned_posts.json'), 'utf8')).ids || []; } catch { return new Set(); }
	return new Set(ids.map((id) => `${SITE_BASE}/blog/${id}/`));
}
const PRUNED = buildPrunedSet();


// https://astro.build/config
export default defineConfig({
	site: SITE_BASE,
	markdown: {
		// 대가성 고지에서 쓰지 않는 쿠팡파트너스 언급 정정 (src/lib/remark-disclosure.mjs, 10/5)
		// 판매 종료 글의 본문 구매 링크 제거 (src/lib/remark-discontinued.mjs)
		// FAQ 섹션을 H2 + 질문별 H3 로 (src/lib/remark-faq.mjs)
		// 본문 구매 링크에 rel=nofollow sponsored (src/lib/remark-buy-link-rel.mjs)
		// 가이드 지시문 문구("재료에는…", "features", "A1 보충.", 상품 번호) 정리 (src/lib/remark-guide-clean.mjs, CON-07 (나) 12/7)
		//   사이트 목록을 옵션으로 넘긴다 — 목록이 바뀌면 설정 해시가 바뀌어 .astro 콘텐츠 캐시가 비워진다(되돌리기 즉시 반영).
		remarkPlugins: [remarkDisclosure, remarkImagePerf, [remarkDiscontinued, { restoreIds: SALE_RESTORE_IDS }], remarkFaq, remarkBuyLinkRel, remarkAltLink, remarkFitBox, remarkCjkBold, [remarkGuideClean, { sites: GUIDE_CLEAN_SITES }]],
	},
	integrations: [
		mdx(),
		sitemap({
			// /blog/2/ 이후 페이지네이션은 2026-09-10부터 noindex 다. 색인하지 말라고
			//   해놓고 사이트맵으로 제출하면 서로 어긋난 신호라 여기서도 뺀다.
			//   /blog/ 1페이지는 슬러그에 숫자가 없어 그대로 남는다.
			filter: (page) => !/\/blog\/\d+\/?$/.test(page) && !NON_CANONICAL.has(page) && !SOFT_DEAD.has(page) && !PRUNED.has(page)
				// 서브사이트의 /travel/ 은 홈으로 보내는 빈 리디렉트 페이지(여행은 본체만) — 사이트맵에서 뺀다(10/20 점검)
				&& !(SITE_CATEGORY_ENV && /\/travel\/?$/.test(page))
				// 가격 데이터 리포트(/data/)는 본체에만 있다 — 서브사이트의 /data/ 는 본체로 보내는 리디렉트 페이지(11/11)
				&& !(SITE_CATEGORY_ENV && /\/data\/?$/.test(page)),
			serialize(item) {
				// 토픽 허브 슬러그는 한글이라 사이트맵에 퍼센트 인코딩되어 들어온다.
				//   맵 키는 디코딩된 한글이므로 양쪽 다 시도해야 매칭된다.
				let lastmod = LASTMOD.get(item.url);
				if (!lastmod) {
					try {
						lastmod = LASTMOD.get(decodeURI(item.url));
					} catch {
						/* 잘못된 인코딩이면 lastmod 없이 통과 */
					}
				}
				if (lastmod) item.lastmod = lastmod;
				return item;
			},
		}),
	],
	fonts: [
		{
			provider: fontProviders.local(),
			name: 'Atkinson',
			cssVariable: '--font-atkinson',
			fallbacks: ['sans-serif'],
			options: {
				variants: [
					{
						src: ['./src/assets/fonts/atkinson-regular.woff'],
						weight: 400,
						style: 'normal',
						display: 'swap',
					},
					{
						src: ['./src/assets/fonts/atkinson-bold.woff'],
						weight: 700,
						style: 'normal',
						display: 'swap',
					},
				],
			},
		},
	],
});
