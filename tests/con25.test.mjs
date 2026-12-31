// CON-25 (PM 지시 TASK-084 Track 3, 2026-12-31): ① indexnow.mjs --travel 이 운영 사이트맵을 읽는 폴백 ② 비교 가이드 문구 2곳.
//   실행: node --test tests/con25.test.mjs (빌드·네트워크 없음 — 가져오기는 모두 가짜 fetch, IndexNow 전송 0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { isTravelUrl, liveSitemapUrls, travelUrls } from '../scripts/lib/indexnow_travel.mjs';
import { ratingLabel } from '../src/lib/guide-conv.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const HOST = 'shopping-log.com';
const B = `https://${HOST}`;
const index = (...locs) => `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>`;
const urlset = (...locs) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<url><loc>${l}</loc><lastmod>2026-12-31</lastmod></url>`).join('')}</urlset>`;
/** pages: { 주소: 본문 | 숫자(HTTP 상태) | 'hang'(시간 초과까지 대기) } */
function fakeFetch(pages) {
	const calls = [];
	const f = async (url, opt = {}) => {
		calls.push(url);
		const v = pages[url];
		// AbortSignal.timeout 의 타이머는 프로세스를 붙잡지 않는다 → 실제 fetch 처럼 대기 중인 일이 있게 타이머를 하나 둔다
		if (v === 'hang') return new Promise((_, rej) => { const keep = setTimeout(() => {}, 5000); opt.signal.addEventListener('abort', () => { clearTimeout(keep); rej(opt.signal.reason); }); });
		if (v === undefined || typeof v === 'number') return { ok: false, status: v ?? 404, text: async () => '' };
		return { ok: true, status: 200, text: async () => v };
	};
	f.calls = calls;
	return f;
}
const TRAVEL = [`${B}/travel/`, `${B}/travel/kaolak-5d/`, `${B}/travel/compare/bali-tour/`, `${B}/travel/hotel/haeundae-oncheon-hotel/`];
const LIVE = { [`${B}/sitemap-index.xml`]: index(`${B}/sitemap-0.xml`), [`${B}/sitemap-0.xml`]: urlset(`${B}/`, `${B}/blog/a-2026-12-31/`, ...TRAVEL) };
const local = (...urls) => () => urls.map((url) => ({ url, lastmod: null }));
const noDist = () => { throw new Error('dist/sitemap-N.xml 이 없다 — 먼저 astro build 를 돌려라'); };

test('로컬에 여행 주소가 있으면 로컬을 쓰고 운영 사이트는 읽지 않는다', async () => {
	const f = fakeFetch(LIVE);
	const r = await travelUrls({ host: HOST, readLocal: local(`${B}/`, `${B}/travel/`, `${B}/travel/compare/old/`), fetchImpl: f });
	assert.deepEqual(r, { urls: [`${B}/travel/`, `${B}/travel/compare/old/`], source: 'local', reason: '' });
	assert.equal(f.calls.length, 0);
});

test('로컬에 여행 주소 0개 · dist 없음 · --live → 운영 사이트맵(색인 파일부터)', async () => {
	for (const [o, why] of [[{ readLocal: local(`${B}/`, `${B}/blog/x/`) }, /0개/], [{ readLocal: noDist }, /로컬 사이트맵 없음/], [{ live: true, readLocal: () => assert.fail('--live 는 로컬을 읽지 않는다') }, /^--live$/]]) {
		const f = fakeFetch(LIVE);
		const r = await travelUrls({ host: HOST, fetchImpl: f, ...o });
		assert.equal(r.source, 'live');
		assert.match(r.reason, why);
		assert.deepEqual(r.urls, TRAVEL);
		assert.deepEqual(f.calls, [`${B}/sitemap-index.xml`, `${B}/sitemap-0.xml`]);
	}
});

test('범위는 예전 --travel 과 같다: /travel/ 전체(목록·패키지 상품·비교·호텔), 그 밖은 뺀다', () => {
	const old = (u) => /\/travel\//.test(u) || u.endsWith('/travel/');   // main 의 indexnow.mjs --travel 조건 그대로
	const sample = [...TRAVEL, `${B}/`, `${B}/blog/travel-bag-2026-12-01/`, `${B}/guide/x/`, `${B}/travel`, `${B}/topic/travel/`];
	for (const u of sample) assert.equal(isTravelUrl(u), old(u), u);
	assert.deepEqual(sample.filter(isTravelUrl), [...TRAVEL, `${B}/topic/travel/`]);
});

test('색인 파일이 사이트맵 여러 개를 가리키면 모두 읽고 중복은 한 번만', async () => {
	const f = fakeFetch({
		[`${B}/sitemap-index.xml`]: index(`${B}/sitemap-0.xml`, `${B}/sitemap-1.xml`, `${B}/sitemap-2.xml`),
		[`${B}/sitemap-0.xml`]: urlset(`${B}/`, `${B}/travel/`),
		[`${B}/sitemap-1.xml`]: urlset(`${B}/travel/compare/a/`, `${B}/travel/`),
		[`${B}/sitemap-2.xml`]: urlset(`${B}/travel/hotel/b/`),
	});
	const r = await travelUrls({ host: HOST, live: true, readLocal: noDist, fetchImpl: f });
	assert.deepEqual(r.urls, [`${B}/travel/`, `${B}/travel/compare/a/`, `${B}/travel/hotel/b/`]);
	assert.equal(f.calls.length, 4);
});

test('다른 호스트: 사이트맵은 따라가지 않고, 섞여 있는 주소는 제출 대상에서 뺀다', async () => {
	const f = fakeFetch({
		[`${B}/sitemap-index.xml`]: index(`${B}/sitemap-0.xml`, 'https://digital.shopping-log.com/sitemap-0.xml', 'https://evil.example/sitemap-0.xml'),
		[`${B}/sitemap-0.xml`]: urlset(`${B}/travel/compare/a/`, 'https://digital.shopping-log.com/travel/', 'https://evil.example/travel/compare/a/', `http://${HOST}.evil.example/travel/`, 'not a url/travel/'),
	});
	assert.deepEqual(await liveSitemapUrls(HOST, { fetchImpl: f }), [`${B}/travel/compare/a/`]);
	assert.deepEqual(f.calls, [`${B}/sitemap-index.xml`, `${B}/sitemap-0.xml`]);
	// --host 를 바꾸면 그 호스트의 색인 파일을 읽는다
	const g = fakeFetch({});
	await assert.rejects(liveSitemapUrls('digital.shopping-log.com', { fetchImpl: g }), /HTTP 404/);
	assert.deepEqual(g.calls, ['https://digital.shopping-log.com/sitemap-index.xml']);
});

test('읽기 실패는 0건 성공이 아니라 오류: 404·500·시간 초과·깨진 XML·일부 사이트맵 실패', async () => {
	const I = `${B}/sitemap-index.xml`, S0 = `${B}/sitemap-0.xml`, S1 = `${B}/sitemap-1.xml`, ok = urlset(`${B}/travel/`);
	const cases = [
		[{ [I]: 404 }, /HTTP 404/],
		[{ [I]: 500 }, /HTTP 500/],
		[{ [I]: 'hang' }, /시간 초과/],
		[{ [I]: '<html><body>잠시 후 다시</body></html>' }, /색인이 깨졌거나 비었다/],
		[{ [I]: index() }, /색인이 깨졌거나 비었다/],
		[{ [I]: index(S0).replace('</sitemapindex>', '') }, /색인이 깨졌거나 비었다/],
		[{ [I]: index('https://other.example/sitemap-0.xml') }, /색인이 깨졌거나 비었다/],
		[{ [I]: index(S0, S1), [S0]: ok }, /sitemap-1\.xml → HTTP 404/],
		[{ [I]: index(S0, S1), [S0]: ok, [S1]: 'hang' }, /시간 초과/],
		[{ [I]: index(S0), [S0]: ok.replace('</urlset>', '') }, /사이트맵이 깨졌다/],
		[{ [I]: index(S0), [S0]: '<html>오류</html>' }, /사이트맵이 깨졌다/],
	];
	for (const [pages, msg] of cases) await assert.rejects(travelUrls({ host: HOST, readLocal: noDist, fetchImpl: fakeFetch(pages), timeoutMs: 30 }), msg, JSON.stringify(Object.keys(pages)));
	// 네트워크 오류(던짐)도 같은 꼴의 오류로
	await assert.rejects(travelUrls({ host: HOST, live: true, readLocal: noDist, fetchImpl: async () => { throw new Error('ECONNRESET'); } }), /못 읽음.*ECONNRESET/);
	// 멀쩡히 읽었는데 여행 주소가 없으면 빈 목록 → indexnow.mjs 가 "제출할 URL 이 없다"로 종료 코드 1
	const r = await travelUrls({ host: HOST, readLocal: noDist, fetchImpl: fakeFetch({ [I]: index(S0), [S0]: urlset(`${B}/`) }) });
	assert.deepEqual(r.urls, []);
});

test('indexnow.mjs: --travel 갈래와 사용법·import 만 바뀌고, 되돌리면 main 과 같다(주소 직접·--since·전송은 그대로)', () => {
	const s = read('scripts/indexnow.mjs');
	const NEW_BRANCH = s.slice(s.indexOf('\t// CON-25:'), s.indexOf('} else if (flag(\'--since\'))'));
	assert.equal(NEW_BRANCH.split('\n').length, 8, '주석 1 + 코드 6 + 끝');
	const back = s
		.replace(NEW_BRANCH, "\turls = sitemapUrls(host).map((u) => u.url).filter((u) => /\\/travel\\//.test(u) || u.endsWith('/travel/'));\n")
		.replace("import { travelUrls } from './lib/indexnow_travel.mjs';\n", '')
		.replace(/(\/travel\/ 전체 제출) \(로컬 dist [^\n]*\n\/\/   node scripts\/indexnow\.mjs --travel --live [^\n]*\n/, '$1\n');
	assert.equal(sha(back), 'b9d39f5369b94fa8df1dd3a5af709ed0cef55d70dfffb4d154de92a16c8e1849');   // origin/main ec98556f3 의 scripts/indexnow.mjs (CRLF→LF)
	assert.match(NEW_BRANCH, /travelUrls\(\{ host, live: argv\.includes\('--live'\), readLocal: \(\) => sitemapUrls\(host\) \}\)/);
	// 폴백 모듈은 파일·전송을 직접 건드리지 않는다(읽기 전용 GET 만)
	const lib = read('scripts/lib/indexnow_travel.mjs');
	for (const k of ['node:fs', 'api.indexnow.org', 'searchadvisor', "method: 'POST'", 'cpSync']) assert.ok(!lib.includes(k), k);
	// 운영 사이트맵 주소는 robots.txt·indexnow_live.mjs 와 같은 색인 파일
	assert.match(lib, /`https:\/\/\$\{host\}\/sitemap-index\.xml`/);
	assert.match(read('src/pages/robots.txt.ts'), /Sitemap: \$\{SITE_URL\}\/sitemap-index\.xml/);
	assert.match(read('scripts/indexnow_live.mjs'), /`https:\/\/\$\{host\}\/sitemap-index\.xml`/);
});

// ── 문구 2곳 (GuidePost.astro, </head> 뒤 본문만)
const G = read('src/layouts/GuidePost.astro');
const OFF_OLD = 'p.discontinued ? <span class="soldout">판매 종료</span>';
const OFF_NEW = `p.discontinued ? <span class="soldout">{isTravel ? '판매 종료' : '판매가 끝났거나 제휴에서 빠진 상품'}</span>`;
const RATE_OLD = '<p>평점은 판매처 평점이며, 소수점 없이 표시된 값(5.0·4.0 등)은 기본값일 수 있어 표시하지 않습니다. 이 사이트는';
const RATE_NEW = `<p>{isTravel ? '평점은 판매처 평점입니다. 비교표와 추천 카드의 평점 칸에는 소수점 없이 표시된 값(5.0·4.0 등)을 기본값일 수 있어 적지 않았고, 결론·추천 이유·본문에 적힌 평점은 판매처 표시를 그대로 옮긴 값입니다.' : '평점은 판매처 평점이며, 소수점 없이 표시된 값(5.0·4.0 등)은 기본값일 수 있어 표시하지 않습니다.'} 이 사이트는`;

test('GuidePost: 바뀐 3줄을 되돌리면 main 과 같고, 바뀐 곳은 모두 </head> 뒤다(head·구조화 자료·스타일 0)', async () => {
	assert.equal(G.split(OFF_NEW).length - 1, 2, '표·카드');
	assert.equal(G.split(RATE_NEW).length - 1, 1);
	const back = G.split(OFF_NEW).join(OFF_OLD).replace(RATE_NEW, RATE_OLD);
	assert.equal(sha(back), 'fd5c311ecbf271433d29a30d52c030cc5bda7d1a06df0f071ae8946c32966373');   // origin/main ec98556f3 의 GuidePost.astro (CRLF→LF)
	assert.equal(G.slice(0, G.indexOf('</head>')), back.slice(0, back.indexOf('</head>')));
	const [a, b] = await Promise.all([back, G].map((s) => transform(s, { filename: 'GuidePost.astro' })));
	assert.deepEqual(b.diagnostics.filter((d) => d.severity === 1), []);
	const head = (c) => { const k = c.indexOf('<html'); return c.slice(c.indexOf('<head>', k), c.indexOf('</head>', k) + 7); };
	assert.equal(head(b.code), head(a.code));
	assert.equal(b.css.join(''), a.css.join(''));
	assert.equal(b.scope, a.scope);
});

test('일반 가이드: 판매 종료 글자만 바뀌고 평점 안내는 글자 그대로, 여행 글: 판매 종료 그대로·평점 안내만 사실대로', () => {
	// 일반 가이드(isTravel=false) 갈래의 평점 안내 = 예전 문장 그대로
	assert.ok(RATE_NEW.includes(`: '${RATE_OLD.slice(3, RATE_OLD.indexOf(' 이 사이트는'))}'} 이 사이트는`));
	// 평점 안내의 근거(코드): 비교표 칸과 추천 카드 줄은 소수점 없는 평점을 숨기고, 결론·추천 이유·본문은 글에 적힌 문장을 그대로 그린다
	assert.match(G, /<td class="num">\{p\.rating && !Number\.isInteger\(p\.rating\) \? /);
	assert.equal(ratingLabel({ rating: 5, reviewCount: 570 }), '');
	assert.equal(ratingLabel({ rating: 4.9, reviewCount: 140 }), '평점 4.9 · 리뷰 140');
	assert.match(G, /<section class="verdict" aria-label="결론"><p>\{verdict\}<\/p><\/section>/);
	assert.match(G, /<div class="pick-reason">\{pick\.reason\}<\/div>/);
});
