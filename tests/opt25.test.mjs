// OPT-25 (12/18 TASK-036) 구글 핵심 페이지만 색인 대상으로 — 네이버·빙 무영향 증명 테스트. 실행: node --test tests/opt25.test.mjs
//   DB·네트워크 없음. BaseHead.astro 는 @astrojs/compiler 로 변환만 한다(전체 빌드 안 함).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { isGoogleCorePath, googleMetaFor, googleSitemapPaths, normGuideId, GOOGLE_CORE_ON } from '../src/lib/google-core.mjs';
import { selectCore, MIXED } from '../scripts/build_google_core.mjs';

const core = JSON.parse(fs.readFileSync(new URL('../src/data/google_core.json', import.meta.url), 'utf8'));
const GUIDES = new Set(core.guides.map(normGuideId));
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('① 핵심 목록: 혼입 17편 0개, 약 100편, 선별 규칙이 ON 4개 미만·BLOCKED·분류 밖을 뺀다', () => {
	assert.equal(MIXED.size, 17);
	assert.equal(core.guides.filter((g) => MIXED.has(normGuideId(g))).length, 0);
	assert.ok(core.guides.length >= 80 && core.guides.length <= 100, `${core.guides.length}편`);
	assert.equal(new Set(core.guides).size, core.guides.length);
	const have = new Set(fs.readdirSync(new URL('../src/content/guides/', import.meta.url)).map((f) => normGuideId(f.replace(/\.mdx?$/, ''))));
	assert.deepEqual(core.guides.filter((g) => !have.has(g)), [], '저장소에 없는 가이드');
	// 선별 규칙(가짜 데이터)
	const P = (n, status = 'ON', category = 'a>b') => Array.from({ length: n }, () => ({ status, category }));
	const mk = (id, ps) => ({ id, category: 'a>b', productIds: ps.map((_, i) => `${id}-${i}`), _ps: ps });
	const gs = [
		mk('clicked-ok', P(4)), mk('clicked-on3', [...P(3), ...P(3, 'OFF')]), mk(MIXED.values().next().value, P(8)),
		mk('blocked', [...P(5), ...P(1, 'BLOCKED')]), mk('catoff', [...P(5), ...P(1, 'ON', 'z>y')]), mk('fill-on5', P(5)), mk('fill-on4', P(4)),
	];
	const db = new Map(gs.flatMap((g) => g._ps.map((p, i) => [`${g.id}-${i}`, p])));
	const stats = new Map([['clicked-ok', { maxClicks: 3, clicks: 10, imps: 100 }], ['clicked-on3', { maxClicks: 9, clicks: 99, imps: 999 }], [[...MIXED][0], { maxClicks: 50, clicks: 500, imps: 9 }], ['catoff', { maxClicks: 9, clicks: 50, imps: 1 }]]);
	const r = selectCore(gs.map(({ _ps, ...g }) => g), stats, db, 100);
	assert.deepEqual(r.picked.map((x) => x.id), ['clicked-ok', 'fill-on5']);
	assert.deepEqual(r.why, { mixed: 1, onUnder4: 1, blocked: 1, catOff: 1 });
	assert.equal(selectCore(gs.map(({ _ps, ...g }) => g), stats, db, 1).picked.length, 1, 'TARGET 상한');
});

test('② 핵심 페이지는 googlebot 허용, 비핵심은 googlebot noindex 이면서 robots noindex 는 절대 안 만든다', () => {
	assert.equal(GOOGLE_CORE_ON, true);
	const coreGuide = core.guides[0];
	for (const p of ['/', '/about/', '/guide/', '/data/', `/data/${encodeURI('가습기-가격')}/`, '/travel/', '/travel/x/', `/guide/${encodeURI(coreGuide)}/`, `/guide/${coreGuide}/`, '/privacy/']) {
		const m = googleMetaFor({ pathname: p, guides: GUIDES });
		assert.deepEqual(m, { robotsNoindex: false, googlebotNoindex: false }, p);
	}
	const nonCoreGuide = fs.readdirSync(new URL('../src/content/guides/', import.meta.url)).map((f) => normGuideId(f.replace(/\.mdx?$/, ''))).find((g) => !GUIDES.has(g));
	for (const p of ['/blog/abc-123/', '/blog/', '/blog/2/', '/category/digital/', '/topic/x/', '/video/', `/guide/${nonCoreGuide}/`, `/guide/${[...MIXED][0]}/`]) {
		const m = googleMetaFor({ pathname: p, guides: GUIDES });
		assert.equal(m.googlebotNoindex, true, p);
		assert.equal(m.robotsNoindex, false, `${p} — 네이버·빙 무영향`);
	}
	// robots noindex 는 들어온 값 그대로, 그때 googlebot 은 중복으로 안 붙인다
	assert.deepEqual(googleMetaFor({ pathname: '/blog/2/', noindex: true, guides: GUIDES }), { robotsNoindex: true, googlebotNoindex: false });
	// 기존 글별 googleNoindex 는 핵심 경로여도 유지
	assert.equal(googleMetaFor({ pathname: '/about/', googleNoindex: true, guides: GUIDES }).googlebotNoindex, true);
	// 끄기
	assert.equal(googleMetaFor({ pathname: '/blog/x/', guides: GUIDES, on: false }).googlebotNoindex, false);
	assert.equal(isGoogleCorePath('/guide/없는-가이드/', GUIDES), false);
});

test('③ sitemap-google: 핵심만, robots noindex 글 0개', () => {
	const robotsNoindex = new Set(['/blog/dead-1/', '/data/x/']);
	const input = [
		{ path: '/' }, { path: '/blog/' }, { path: '/about/' }, { path: '/category/' }, { path: '/category/digital/' }, { path: '/topic/a/' },
		{ path: `/guide/${core.guides[1]}/` }, { path: '/guide/not-core-20260101/' }, { path: '/data/' }, { path: '/data/x/' }, { path: '/travel/a/' },
		{ path: '/blog/dead-1/' }, { path: '/blog/live-2/' }, { path: '/' },
	];
	const out = googleSitemapPaths(input, GUIDES, robotsNoindex).map((x) => x.path);
	assert.deepEqual(out, ['/', '/about/', `/guide/${core.guides[1]}/`, '/data/', '/travel/a/']);
	assert.equal(out.filter((p) => p.startsWith('/blog/')).length, 0);
	const src = read('src/pages/sitemap-google.xml.ts');
	assert.match(src, /if \(GOOGLE_CORE_ON\) entries = googleSitemapPaths\(entries, GOOGLE_CORE_GUIDES\);\r?\n\s*const xml/);
});

test('④ 네이버·빙 쪽 무변경 + BaseHead 컴파일 오류 0', async () => {
	const head = read('src/components/BaseHead.astro');
	const r = await transform(head, { filename: 'BaseHead.astro' });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
	assert.equal((head.match(/name="robots"/g) || []).length, 1, 'robots 메타는 기존 한 줄뿐');
	assert.match(head, /\{noindex && <meta name="robots" content="noindex, follow" \/>\}/);
	assert.match(head, /googleMeta\(Astro\.url\.pathname, noindex, googleNoindex\)\.googlebotNoindex && <meta name="googlebot" content="noindex, follow" \/>/);
	for (const f of ['src/lib/google-core.mjs', 'scripts/build_google_core.mjs']) assert.doesNotMatch(read(f), /name="robots"|content="noindex[^"]*" *\/?>.*robots/);
	// 일반 사이트맵(@astrojs/sitemap, sitemap-index.xml)은 google-core 를 모른다
	const cfg = read('astro.config.mjs');
	assert.doesNotMatch(cfg, /google-core|google_core|isGoogleCore/);
	// robots.txt 는 Googlebot 을 막지 않는다
	assert.doesNotMatch(read('src/pages/robots.txt.ts'), /User-agent:\s*Googlebot[\s\S]{0,40}Disallow:\s*\/\s*$/m);
});

test('TASK-047 여행 비교 가이드: 구글 핵심 경로(/travel/ 접두)·sitemap-google 에 포함', () => {
	assert.equal(isGoogleCorePath('/travel/compare/fukuoka-yufuin-beppu-bus-tour/', GUIDES), true);
	const out = googleSitemapPaths([{ path: '/travel/compare/fukuoka-yufuin-beppu-bus-tour/' }, { path: '/guide/not-core-20260101/' }], GUIDES);
	assert.deepEqual(out.map((e) => e.path), ['/travel/compare/fukuoka-yufuin-beppu-bus-tour/']);
	const s = fs.readFileSync(new URL('../src/pages/sitemap-google.xml.ts', import.meta.url), 'utf8');
	assert.match(s, /getTravelGuides\(\)\) if \(!travelCompareNoindex\(g\.data\.products\)\) add\(`\$\{TRAVEL_COMPARE_BASE\}/);
});
