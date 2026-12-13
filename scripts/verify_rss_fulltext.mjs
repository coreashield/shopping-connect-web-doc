// RSS 본문 전체 싣기 시험 — REV-08 (2026-12-13). 전체 빌드 없이 한 사이트의 rss.xml 을 만들어 숫자로 확인한다.
// 왜: 이 PC 에서는 astro build 를 못 돌린다(메모리). rss.xml.js 는 astro:content 를 쓰므로 node 에서 바로 못 부른다.
//   → 글 고르기만 여기서 다시 하고(rss.xml.js·site.ts·pruned.ts·soft-dead.ts 와 같은 규칙 — 바꾸면 여기도),
//     본문 렌더는 Astro 와 같은 처리기(@astrojs/markdown-remark + astro.config.mjs 의 markdown 설정),
//     항목 만들기는 운영과 같은 함수(src/lib/rss-content.mjs feedItem), XML 은 @astrojs/rss getRssString 으로 만든다.
// 사용: SITE_CATEGORY=<빌드와 같은 값, 본체는 비움> node scripts/verify_rss_fulltext.mjs [--out 파일] [--live]
//   --live: 운영 중인 rss.xml 을 받아 항목 주소가 얼마나 겹치는지 본다(읽기만).
// 읽기 전용이다(파일은 --out 을 줄 때만 쓴다). 실패 조건에 걸리면 exit 1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMarkdownProcessor, markdownConfigDefaults, parseFrontmatter } from '@astrojs/markdown-remark';
import { getRssString } from '@astrojs/rss';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import config from '../astro.config.mjs';
import { feedItem } from '../src/lib/rss-content.mjs';
import { cleanGuideData, guideCleanOn } from '../src/lib/guide-clean.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : '';
const SITE = config.site;
const SITE_CATEGORY = (process.env.SITE_CATEGORY || '').trim();
const NEW_ITEMS = 120, REFRESHED_ITEMS = 30;   // rss.xml.js 와 같은 값

// ── 글 고르기 (site.ts belongsHere · pruned.ts listed · soft-dead.ts isSoftDead 와 같은 규칙) ──
const GROUP_SINCE = '2026-11-09';
const SUBS = [
	{ cats: ['디지털/가전'] }, { cats: ['식품'] },
	{ cats: ['화장품/미용', '패션의류', '패션잡화'], since: GROUP_SINCE },
	{ cats: ['출산/육아', '여가/생활편의'], since: GROUP_SINCE },
	{ cats: ['스포츠/레저', '가구/인테리어'], since: GROUP_SINCE },
];
const CURRENT = SUBS.find((s) => s.cats.join(',') === SITE_CATEGORY) ?? null;
if (SITE_CATEGORY && !CURRENT) { console.error(`모르는 SITE_CATEGORY: ${SITE_CATEGORY}`); process.exit(1); }
const topOf = (c) => String(c || '').split('>')[0].trim();
const belongsHere = (category, pubDate) => {
	const day = pubDate.toISOString().slice(0, 10);
	const owner = SUBS.find((s) => s.cats.includes(topOf(category)) && (!s.since || day >= s.since)) ?? null;
	return SITE_CATEGORY ? owner !== null && owner === CURRENT : owner === null;
};
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch { return d; } };
const PRUNED = new Set(readJson('src/data/pruned_posts.json', { ids: [] }).ids || []);
const IMP = readJson('src/data/naver_impressions.json', {}).impressions || {};
const softDead = (id, fm, hasSiblings) => fm.saleStatus === 'discontinued' && !hasSiblings && !['디지털/가전', '식품'].includes(topOf(fm.category)) && !(IMP[id] > 0);

function load(dir) {
	const base = path.join(ROOT, 'src/content', dir);
	const out = [];
	for (const file of fs.readdirSync(base).filter((f) => f.endsWith('.md'))) {
		const filePath = path.join(base, file);
		const { frontmatter, content } = parseFrontmatter(fs.readFileSync(filePath, 'utf8'));
		const pubDate = new Date(frontmatter.pubDate);
		if (!Number.isFinite(pubDate.valueOf()) || !belongsHere(frontmatter.category, pubDate)) continue;
		const updatedDate = frontmatter.updatedDate ? new Date(frontmatter.updatedDate) : undefined;
		// 콘텐츠 로더는 파일명을 소문자로 바꿔 id 로 쓴다
		out.push({ id: file.replace(/\.md$/, '').toLowerCase(), raw: frontmatter, body: content.trim(), filePath, data: { ...frontmatter, pubDate, updatedDate } });
	}
	return out;
}

const all = load('blog');
const pidOf = (p) => p.data.productId ?? p.id.match(/-(\d{6,})-\d{8}$/)?.[1];
const pidCount = new Map();
for (const p of all) { const k = pidOf(p); if (k) pidCount.set(k, (pidCount.get(k) || 0) + 1); }
const posts = all.filter((p) => !PRUNED.has(p.id)).filter((p) => !softDead(p.id, p.data, (pidCount.get(pidOf(p)) || 0) > 1));
const guides = load('guides').map((g) => (guideCleanOn(g.data.category, g.data.pubDate) ? { ...g, data: cleanGuideData(g.data) } : g));
const byPub = (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf();
const entries = [...posts.map((p) => ({ ...p, link: `/blog/${p.id}/` })), ...guides.map((g) => ({ ...g, link: `/guide/${g.id}/`, guide: true }))].sort(byPub);
const fresh = entries.slice(0, NEW_ITEMS);
const refreshed = entries.slice(NEW_ITEMS).filter((e) => e.data.updatedDate)
	.sort((a, b) => b.data.updatedDate.valueOf() - a.data.updatedDate.valueOf()).slice(0, REFRESHED_ITEMS);
const picked = [...fresh, ...refreshed];

// ── 본문 렌더 (Astro glob 로더와 같은 호출: 원본 프론트매터 + 파일 주소) ──
const processor = await createMarkdownProcessor({ ...markdownConfigDefaults, ...config.markdown });
const textOf = (html) => html.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const items = [];
const pageTextLen = [];
for (const e of picked) {
	const html = (await processor.render(e.body, { frontmatter: e.raw, fileURL: pathToFileURL(e.filePath) })).code;
	pageTextLen.push(textOf(html).length);
	items.push(feedItem({ data: e.data, link: e.link, html, guide: e.guide }, SITE));
}
const xml = await getRssString({ title: 'verify', description: 'verify', site: SITE, items });
if (OUT) fs.writeFileSync(OUT, xml);

// ── 확인 ──
const valid = XMLValidator.validate(xml);
const parsed = new XMLParser({ ignoreAttributes: false }).parse(xml);
const feedItems = [].concat(parsed?.rss?.channel?.item ?? []);
const descs = feedItems.map((i) => String(i.description ?? ''));
const VOID = new Set(['img', 'br', 'hr', 'col', 'wbr']);
function unbalanced(html) {   // 여닫는 태그 짝이 안 맞는 수
	const stack = []; let bad = 0;
	for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g)) {
		const tag = m[2].toLowerCase();
		if (VOID.has(tag) || m[0].endsWith('/>')) continue;
		if (!m[1]) stack.push(tag); else if (stack.pop() !== tag) bad++;
	}
	return bad + stack.length;
}
const count = (re) => descs.reduce((n, d) => n + (d.match(re) || []).length, 0);
const sorted = (a) => [...a].sort((x, y) => x - y);
const median = (a) => { const s = sorted(a); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const lens = descs.map((d) => textOf(d).length);
const result = {
	site: SITE,
	candidates: entries.length,
	items: feedItems.length,
	expectedItems: picked.length,
	guidesInFeed: picked.filter((e) => e.guide).length,
	xmlValid: valid === true,
	bytes: Buffer.byteLength(xml),
	mb: +(Buffer.byteLength(xml) / 1048576).toFixed(2),
	textLen: { median: median(lens), min: sorted(lens)[0] ?? 0, max: sorted(lens).at(-1) ?? 0 },
	pageBodyTextMedian: median(pageTextLen),   // 글 페이지 본문(같은 렌더 결과)의 글자 수 중앙값 — 가이드는 결론·FAQ 가 더 붙는다
	summaryFallback: items.filter((it, i) => it.description === picked[i].data.description).length,
	unbalancedTags: descs.reduce((n, d) => n + unbalanced(d), 0),
	left: {
		script: count(/<\s*(script|style|iframe)\b/gi),
		eventAttr: count(/<[^>]*\son[a-z]+\s*=/gi),
		dataAttr: count(/<[^>]*\sdata-[a-z-]+\s*=/gi),
		classIdStyle: count(/<[^>]*\s(class|id|style)\s*=/gi),
		goLinks: count(/href="[^"]*\/go\//gi),
		relativeHref: count(/href="(?![a-z][a-z0-9+.-]*:)/gi),
		javascriptHref: count(/(href|src)="\s*javascript:/gi),
	},
	kept: { links: count(/<a\s/gi), directBuyLinks: count(/href="https:\/\/naver\.me\//gi), images: count(/<img\s/gi), disclosure: descs.filter((d) => /수수료/.test(d)).length },
};
if (args.includes('--live')) {
	try {
		const live = await (await fetch(`${SITE}/rss.xml`, { headers: { 'user-agent': 'rss-verify' } })).text();
		const liveLinks = new Set([...live.matchAll(/<link>([^<]+)<\/link>/g)].map((m) => m[1]));
		const mine = feedItems.map((i) => i.link);
		result.live = { bytes: Buffer.byteLength(live), items: (live.match(/<item>/g) || []).length, sameLinks: mine.filter((l) => liveLinks.has(l)).length };
	} catch (err) { result.live = { error: String(err.message || err) }; }
}
console.log(JSON.stringify(result));
const fail = !result.xmlValid || result.items !== result.expectedItems || result.bytes >= 10 * 1048576 || result.unbalancedTags > 0
	|| Object.values(result.left).some((n) => n > 0);
process.exit(fail ? 1 : 0);
