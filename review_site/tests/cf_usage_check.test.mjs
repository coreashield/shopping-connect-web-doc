// Cloudflare 사용량 경보 테스트 (CF-ALERT). 실행: node --test review_site/tests/cf_usage_check.test.mjs
//   네트워크·텔레그램 없음. 파일은 임시 폴더에만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { LEVELS, botName, buildMessage, errorLine, flagFile, pathGroup, pickAlert, sendAndMark, top3 } from '../scripts/cf_usage_check.mjs';

const pick = (total, sent) => { const a = pickAlert(total, sent); return a && [a.level.name, a.mark]; };
const REVIEW = 'pages-worker--21979978-production';

test('6만 미만은 경보 없음', () => {
	assert.equal(pick(0), null);
	assert.equal(pick(59999), null);
});

test('6만 주의, 8만 긴급', () => {
	assert.deepEqual(pick(60000), ['주의', [60000]]);
	assert.deepEqual(pick(79999), ['주의', [60000]]);
	assert.deepEqual(pick(80000, [60000]), ['긴급', [80000]]);
});

test('이미 보낸 단계는 다시 보내지 않는다', () => {
	assert.equal(pick(79999, [60000]), null);
	assert.equal(pick(120000, [60000, 80000]), null);
});

test('한 번에 8만을 넘기면 긴급만 보내고 주의도 보낸 것으로 친다', () => {
	assert.deepEqual(pick(95000), ['긴급', [60000, 80000]]);
	assert.equal(pick(95000, [80000]), null);
});

test('단계·날짜마다 표시 파일이 다르다', () => {
	const f = [flagFile('2026-12-16', 60000, 'x'), flagFile('2026-12-16', 80000, 'x'), flagFile('2026-12-17', 60000, 'x')];
	assert.equal(new Set(f).size, 3);
	assert.match(f[0], /\.cf_usage_alerted_2026-12-16_60000$/);   // .gitignore 의 .cf_usage_alerted_* 에 걸린다
});

test('봇 이름·경로 묶기와 상위 3개', () => {
	assert.equal(botName('meta-webindexer/1.1 (+https://x)'), 'meta-webindexer');
	assert.equal(botName('Mozilla/5.0 (iPhone)'), '브라우저형');
	assert.equal(botName(''), '기타');
	assert.equal(pathGroup('/go/1/'), '/go');
	assert.equal(pathGroup('/'), '/');
	const rows = [['a', 5], ['b', 9], ['a', 6], ['c', 1], ['d', 2]].map(([k, count]) => ({ k, count }));
	assert.equal(top3(rows, (r) => r.k), 'a 11, b 9, d 2');
});

test('메시지에 단계·사용량·비중·원인이 들어간다', () => {
	const by = { [REVIEW]: 60000, other: 20000 };
	const m = buildMessage({ total: 80000, by, level: LEVELS[1], cause: { bots: 'ClaudeBot 34,390', paths: '/go 10,612' } });
	for (const s of ['긴급', '80%', '80,000', '비중 75%', 'ClaudeBot 34,390', '/go 10,612']) assert.ok(m.includes(s), s);
	assert.match(buildMessage({ total: 60000, by, level: LEVELS[0], cause: null }), /원인 조회 실패/);
});

// --- OPS-24: 발송 재시도·실패 기록 ---
const TOKEN = '1234567890:AAfakeFAKEfakeFAKEfakeFAKEfakeFAKE123';
const netErr = (code) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(`connect ${code}`), { code }) });
// results 를 차례로 돌려주는 가짜 fetch 로 한 번 보내 보고, 시도 횟수·오류·표시 파일 이름을 돌려준다
async function trySend(t, results) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-usage-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	let calls = 0, error = null;
	const fetchFn = async () => { const r = results[calls++]; if (r instanceof Error) throw r; return r; };
	await sendAndMark({ day: '2026-12-17', mark: [60000, 80000], line: 'x', dir, token: TOKEN, chat: '1', text: 't' }, { fetchFn, waitMs: 0 }).catch((e) => { error = e; });
	return { calls, error, flags: fs.readdirSync(dir).sort() };
}

test('연결 대기 시간이 2초로 늘어나 있다', () => {
	assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), 2000);
});

test('두 번 연결 실패 뒤 세 번째에 성공하면 표시 파일을 남긴다', async (t) => {
	const r = await trySend(t, [netErr('ETIMEDOUT'), netErr('ENETUNREACH'), { ok: true, status: 200 }]);
	assert.equal(r.calls, 3);
	assert.equal(r.error, null);
	assert.deepEqual(r.flags, ['.cf_usage_alerted_2026-12-17_60000', '.cf_usage_alerted_2026-12-17_80000']);
});

test('세 번 모두 실패하면 멈추고 표시 파일을 만들지 않는다', async (t) => {
	const r = await trySend(t, [netErr('ETIMEDOUT'), netErr('ETIMEDOUT'), netErr('ETIMEDOUT'), { ok: true, status: 200 }]);
	assert.equal(r.calls, 3);
	assert.equal(r.error.cause.code, 'ETIMEDOUT');
	assert.deepEqual(r.flags, []);
});

test('이미 전달됐을 수 있는 실패는 다시 보내지 않는다', async (t) => {
	for (const first of [{ ok: false, status: 500 }, netErr('ECONNRESET')]) {
		const r = await trySend(t, [first, { ok: true, status: 200 }]);
		assert.equal(r.calls, 1);
		assert.ok(r.error);
		assert.deepEqual(r.flags, []);
	}
});

test('실패 기록은 한 줄이고 토큰·주소가 없다', () => {
	const e = Object.assign(new Error(`실패 https://api.telegram.org/bot${TOKEN}/sendMessage\n채팅 987654`), { cause: Object.assign(new Error(`connect ${TOKEN}`), { code: 'ETIMEDOUT' }) });
	for (const secrets of [[TOKEN, '987654', undefined], []]) {   // 비밀값 목록이 비어도 토큰 모양은 지운다
		const s = errorLine(e, secrets);
		assert.ok(s.includes('ETIMEDOUT'));
		assert.ok(!s.includes('\n'));
		assert.ok(!s.includes(TOKEN.split(':')[1]) && !s.includes('api.telegram.org'));
	}
	assert.ok(!errorLine(e, ['987654']).includes('987654'));
});
