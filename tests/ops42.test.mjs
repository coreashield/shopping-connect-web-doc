// OPS-42 (12/31, 대표 14:14 직접 승인·PM 지시서 TASK-085) 출처 없는 직통 /go/ 는 제휴링크로 302 하지 않는다.
//   실행: node --test tests/ops42.test.mjs
//   가짜 fetch 만 쓴다 — 네트워크·DB 접속, 실제 클릭 기록 없음. functions/go/[id].js 를 그대로 불러 부른다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/go/[id].js';

const ORIGIN = 'https://shopping-log.com';
const DEST = 'https://naver.me/abc';
const PAGE = `${ORIGIN}/blog/test`;
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Mobile Safari/604.1';
const env = { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_KEY: 'sk' };

// q: /go/123 뒤 쿼리(문자열). referer 가 없으면 헤더를 넣지 않는다.
async function hit(q, { method = 'GET', referer, ua = PHONE, country = 'KR', asn, withEnv = true } = {}) {
	const rows = [], waits = [], real = globalThis.fetch;
	globalThis.fetch = async (url, o = {}) => { rows.push({ url: String(url), row: JSON.parse(o.body) }); return new Response(null, { status: 201 }); };
	try {
		const headers = { 'user-agent': ua, 'cf-ipcountry': country, 'cf-connecting-ip': '203.0.113.7', ...(referer ? { referer } : {}) };
		const request = new Request(`${ORIGIN}/go/123${q}`, { method, headers });
		if (asn) Object.defineProperty(request, 'cf', { value: { asn } });
		const res = await (method === 'POST' ? onRequestPost : onRequestGet)({ request, params: { id: '123' }, env: withEnv ? env : {}, waitUntil: (p) => waits.push(p) });
		await Promise.all(waits);
		return { res, status: res.status, to: res.headers.get('location'), rows, row: rows[0]?.row, channel: rows[0]?.row.channel };
	} finally { globalThis.fetch = real; }
}
const u = (dest = DEST) => `?u=${encodeURIComponent(dest)}`;

test('① Referer·p·s 가 모두 없는 GET → 버튼 화면(302 아님)·no_ref 기록', async () => {
	const r = await hit(u());
	assert.deepEqual([r.status, r.to, r.channel, r.rows.length], [200, null, 'web_doc_blocked:no_ref', 1]);
	assert.deepEqual([r.row.product_id, r.row.slug, r.row.referer], ['123', null, null]);
	const html = await r.res.text();
	assert.match(html, /<button id="go" data-dest="https:\/\/naver\.me\/abc">판매 페이지 열기<\/button>/);   // 목적지 주소 그대로
	assert.doesNotMatch(html, /href="https:\/\/naver\.me/);   // 링크로 두지 않는다(수집 로봇이 못 따라감)
	assert.doesNotMatch(html, /해외에서/);                      // 한국 방문자에게 틀린 문장은 뺀다
	assert.match(html, /noindex,nofollow/);
	assert.match(r.res.headers.get('x-robots-tag'), /noindex/);
	assert.equal(r.res.headers.get('cache-control'), 'no-store');
});

test('② Referer 없는 POST 비콘도 p 가 있으면 정상 기록', async () => {
	const r = await hit(`${u()}&p=/blog/test`, { method: 'POST' });
	assert.deepEqual([r.status, r.channel, r.row.slug, r.row.referer], [204, 'web_doc', '/blog/test', null]);
	const full = await hit(`${u()}&pos=card&p=/blog/test&s=naver_m&qk=query`, { method: 'POST' });
	assert.deepEqual([full.status, full.channel, full.row.slug, full.row.referer], [204, 'web_doc', '/blog/test#card', '#s=naver_m&qk=query']);
});

test('③ Referer 가 있는 GET → 제휴링크로 302', async () => {
	const r = await hit(u(), { referer: PAGE });
	assert.deepEqual([r.status, r.to, r.channel, r.row.slug, r.row.referer], [302, DEST, 'web_doc', '/blog/test', PAGE]);
});

test('④ 목적지가 틀리면 출처가 없어도 bad_dest 가 먼저 → 홈', async () => {
	for (const q of [u('https://evil.com'), u('https://naver.me.evil.com/x'), '']) {
		const r = await hit(q);
		assert.deepEqual([r.status, r.to, r.channel], [302, `${ORIGIN}/`, 'web_doc_blocked:bad_dest'], q);
	}
});

test('s 만 있어도 정상 이동, 값이 비거나 허용 글자가 없으면 no_ref', async () => {
	const ok = await hit(`${u()}&s=chatgpt`);
	assert.deepEqual([ok.status, ok.to, ok.channel, ok.row.referer], [302, DEST, 'web_doc', '#s=chatgpt']);
	for (const q of ['&s=', '&s=%20%21', '&p=', '&pos=card', '&qk=query']) {
		const r = await hit(u() + q);
		assert.deepEqual([r.status, r.to, r.channel], [200, null, 'web_doc_blocked:no_ref'], q);
	}
});

test('출처 없는 POST 는 no_ref 로 적고 204 (이동 없음)', async () => {
	const r = await hit(u(), { method: 'POST' });
	assert.deepEqual([r.status, r.to, r.channel], [204, null, 'web_doc_blocked:no_ref']);
});

test('기존 판정(봇·데이터센터·해외)은 출처가 없어도 그대로 먼저 걸린다', async () => {
	const want = [[{ ua: '' }, 'no_ua', 302], [{ ua: 'curl/8.7.1' }, 'bot_ua', 302], [{ asn: 16509 }, 'dc_asn', 302], [{ country: 'US' }, 'geo', 200]];
	for (const [o, reason, status] of want) {
		for (const referer of [undefined, PAGE]) {
			const r = await hit(u(), { ...o, referer });
			assert.deepEqual([r.status, r.channel], [status, `web_doc_blocked:${reason}`], `${reason} ${referer}`);
			if (status === 302) assert.equal(r.to, `${ORIGIN}/`);
			else assert.match(await r.res.text(), /해외에서 접속하셨습니다\. 아래 버튼을 누르면 판매 페이지가 열립니다\./);   // 해외 화면 문구 그대로
		}
	}
});

test('DB 환경변수가 없어도 판정은 같다(기록만 건너뜀)', async () => {
	const direct = await hit(u(), { withEnv: false });
	assert.deepEqual([direct.status, direct.to, direct.rows.length], [200, null, 0]);
	const human = await hit(u(), { withEnv: false, referer: PAGE });
	assert.deepEqual([human.status, human.to, human.rows.length], [302, DEST, 0]);
});

test('목적지 주소는 한 글자도 바꾸지 않는다', async () => {
	const dest = 'https://pkgtour.naver.com/products/1?a=1&b=%ED%95%9C';
	const moved = await hit(u(dest), { referer: PAGE });
	assert.equal(moved.to, dest);
	const held = await hit(u(dest));
	assert.match(await held.res.text(), /data-dest="https:\/\/pkgtour\.naver\.com\/products\/1\?a=1&amp;b=%ED%95%9C"/);   // & 만 HTML 이스케이프
});
