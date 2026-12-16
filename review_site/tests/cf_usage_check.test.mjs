// Cloudflare 사용량 경보 테스트 (CF-ALERT). 실행: node --test review_site/tests/cf_usage_check.test.mjs
//   네트워크·텔레그램·파일 쓰기 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, botName, buildMessage, flagFile, pathGroup, pickAlert, top3 } from '../scripts/cf_usage_check.mjs';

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
