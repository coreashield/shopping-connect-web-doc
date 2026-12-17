// Cloudflare 함수(Workers·Pages Functions) 오늘 사용량 확인 — 무료 한도 하루 10만(계정 전체 공유, UTC 0시=한국 9시 초기화).
//   6만(주의)·8만(긴급)을 넘으면 텔레그램 보고 봇으로 알린다. 단계마다 하루 한 번만 알린다(표시 파일로 중복 방지).
//   필요 권한: "Account Analytics: Read" — packages/.env CLOUDFLARE_ANALYTICS_TOKEN(usage-monitor-analytics-read, 읽기 전용).
//   실행: node review_site/scripts/cf_usage_check.mjs [--dry-run] [--print]
//     --dry-run  알림·파일 쓰기 없이 사용량, 보낼 단계, 메시지 미리보기만 출력
//     --print    사용량 한 줄만 출력
//   env: CLOUDFLARE_*(packages/.env), TELEGRAM_TOKEN_REPORT|TELEGRAM_TOKEN, TELEGRAM_CHAT_ID (라이브 클론 .env)
//   12/16 CF-ALERT: 9만 한 단계 → 6만·8만. 12/5 는 9만 알림이 한도를 넘긴 뒤(119,825)에야 나갔다.
//     라이브 클론이 E: 로 바뀌어 F: 만 읽던 텔레그램 설정을 못 찾던 것도 고침.
//   12/17 OPS-24: 경보 5회 연속 발송 실패 → 연결 대기 2초, 연결 실패만 최대 3회 시도, 실패 사유를 .cf_usage_error.log 에 남김.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Node 22 는 주소 하나에 0.25초만 기다린다. 이 PC 의 텔레그램 연결은 0.25~0.28초라 절반쯤 실패했다(12/17).
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);

export const LIMIT = 100000;
export const LEVELS = [{ at: 60000, name: '주의', icon: '⚠️' }, { at: 80000, name: '긴급', icon: '🚨' }];
const ENV_FILES = ['D:/shopping_connect/packages/.env', 'E:/기타/새 폴더/shopping_connect/.env', 'F:/기타/새 폴더/shopping_connect/.env'];
const REVIEW_HOST = 'review.shopping-log.com';
const REVIEW = 'pages-worker--21979978-production';
// 스크립트 이름 → 사이트 (10/22 기준. 21979978 은 10/21 리뷰 사이트 개설과 함께 생긴 것, 14321877 은 /go/ 쓰는 본체)
const NAMES = { [REVIEW]: '리뷰 사이트', 'pages-worker--14321877-production': '본체' };
const n = (v) => v.toLocaleString('en-US');

// 이번에 보낼 단계와, 보낸 뒤 '보냄' 표시할 단계들. 한 번에 8만을 넘겼으면 긴급만 보내고 주의도 보낸 것으로 친다.
export function pickAlert(total, sent = []) {
	const reached = LEVELS.filter((l) => total >= l.at);
	const top = reached.at(-1);
	if (!top || sent.includes(top.at)) return null;
	return { level: top, mark: reached.map((l) => l.at).filter((at) => !sent.includes(at)) };
}

const BOTS = /ClaudeBot|Claude-\w+|GPTBot|OAI-SearchBot|ChatGPT-User|bingbot|Yeti|Googlebot|PerplexityBot|meta-\w+|SemrushBot|YandexBot|AhrefsBot|Bytespider|Amazonbot|crawler/i;
export const botName = (ua) => ua?.match(BOTS)?.[0] ?? (/Mozilla/.test(ua ?? '') ? '브라우저형' : '기타');
export const pathGroup = (p) => `/${(p ?? '').split('/')[1] ?? ''}`;
export function top3(rows, keyOf) {
	const sum = {};
	for (const r of rows) sum[keyOf(r)] = (sum[keyOf(r)] ?? 0) + r.count;
	return Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${n(v)}`).join(', ');
}

// by: { 스크립트 이름: 호출 수 }, cause: { bots, paths } (조회 실패면 null)
export function buildMessage({ total, by, level, cause }) {
	const share = total ? Math.round(((by[REVIEW] ?? 0) / total) * 100) : 0;
	return [
		`${level.icon} [${level.name}] Cloudflare 함수 하루 한도 ${Math.round((total / LIMIT) * 100)}% 사용 (${n(total)} / 10만)`,
		'한도가 차면 한국시간 오전 9시까지 리뷰 사이트(review.shopping-log.com)가 안 열리고 구매 클릭 기록도 빠집니다.',
		`리뷰 사이트 비중 ${share}%`,
		cause ? `리뷰 많이 부른 쪽(추정): ${cause.bots || '없음'} / 경로: ${cause.paths || '없음'}` : '원인 조회 실패(사용량 숫자는 정상)',
	].join('\n');
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ERROR_LOG = path.join(HERE, '.cf_usage_error.log');
export const flagFile = (day, at, dir = HERE) => path.join(dir, `.cf_usage_alerted_${day}_${at}`);

// 연결조차 안 된 실패. 이때만 다시 보낸다 — 연결된 뒤 끊기면 이미 전달됐을 수 있어 같은 경보가 두 번 간다.
const CONNECT_FAIL = new Set(['ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);

export async function sendTelegram({ token, chat, text }, { fetchFn = fetch, waitMs = 2000, tries = 3 } = {}) {
	for (let i = 1; ; i++) {
		try {
			const r = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ chat_id: chat, text }),
			});
			if (!r.ok) throw new Error(`텔레그램 실패 ${r.status}`);
			return i;
		} catch (e) {
			if (i >= tries || !CONNECT_FAIL.has(e.cause?.code)) throw e;
			await new Promise((ok) => setTimeout(ok, waitMs));
		}
	}
}

// 발송에 성공했을 때만 '보냄' 표시를 남긴다
export async function sendAndMark({ day, mark, line, dir = HERE, ...msg }, opts) {
	await sendTelegram(msg, opts);
	for (const at of mark) fs.writeFileSync(flagFile(day, at, dir), line);
}

// 실패 사유 한 줄. 비밀값·주소·봇 토큰 모양은 지운다.
export function errorLine(e, secrets = [], now = new Date()) {
	let s = `${e.message}${e.cause ? ` (${e.cause.code ?? '코드 없음'}: ${e.cause.message ?? ''})` : ''}`;
	for (const v of secrets) if (v) s = s.replaceAll(v, '[가림]');
	s = s.replace(/https?:\/\/\S+/g, '[주소]').replace(/(bot)?\d{6,}:[\w-]{20,}/g, '[가림]').replace(/\s+/g, ' ').trim();
	return `${now.toISOString()} ${s}`;
}

function loadEnv() {   // 필요한 값만 읽는다(이미 있는 환경변수가 우선)
	for (const f of ENV_FILES) {
		if (!fs.existsSync(f)) continue;
		for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
			const m = line.match(/^(CLOUDFLARE_ANALYTICS_TOKEN|CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID|CLOUDFLARE_ZONE_ID|TELEGRAM_TOKEN_REPORT|TELEGRAM_TOKEN|TELEGRAM_CHAT_ID)=(.*)$/);
			if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
		}
	}
}

async function gql(query) {
	const token = process.env.CLOUDFLARE_ANALYTICS_TOKEN || process.env.CLOUDFLARE_API_TOKEN;   // 읽기 전용 분석 토큰 우선(10/22 생성)
	const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
		method: 'POST',
		headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({ query }),
	});
	const j = await res.json();
	if (j.errors?.length) throw new Error(j.errors[0].message);
	return j.data.viewer;
}

// Pages Functions(리뷰 사이트·/go/)는 workersInvocationsAdaptive 에 안 잡혀 따로 합친다 (10/22 확인: 10/21 리뷰 사이트 121,003건)
async function usage(day) {
	const q = (k) => `${k}(limit:100,filter:{date:"${day}"}){sum{requests} dimensions{scriptName}}`;
	const v = await gql(`{viewer{accounts(filter:{accountTag:"${process.env.CLOUDFLARE_ACCOUNT_ID}"}){w:${q('workersInvocationsAdaptive')} p:${q('pagesFunctionsInvocationsAdaptiveGroups')}}}}`);
	const by = {};
	for (const r of [...(v.accounts[0]?.w ?? []), ...(v.accounts[0]?.p ?? [])]) by[r.dimensions.scriptName] = (by[r.dimensions.scriptName] ?? 0) + r.sum.requests;
	return { by, total: Object.values(by).reduce((a, b) => a + b, 0) };
}

// 리뷰 사이트에서 함수를 거친 요청(cacheStatus dynamic)의 봇·경로. 표본 추정치라 위 합계와 조금 다르다.
async function findCause(day) {
	const v = await gql(`{viewer{zones(filter:{zoneTag:"${process.env.CLOUDFLARE_ZONE_ID}"}){h:httpRequestsAdaptiveGroups(limit:10000,orderBy:[count_DESC],filter:{date:"${day}",clientRequestHTTPHost:"${REVIEW_HOST}",cacheStatus:"dynamic"}){count dimensions{userAgent clientRequestPath}}}}}`);
	const rows = v.zones[0].h;
	return { bots: top3(rows, (r) => botName(r.dimensions.userAgent)), paths: top3(rows, (r) => pathGroup(r.dimensions.clientRequestPath)) };
}

async function main() {
	const dry = process.argv.includes('--dry-run');
	loadEnv();
	const day = new Date().toISOString().slice(0, 10);   // UTC 날짜 = 한도 기준일
	const { by, total } = await usage(day);
	const detail = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${NAMES[k] ?? k} ${n(v)}`).join(', ');
	const line = `[cf_usage] ${day}(UTC) ${n(total)} / ${n(LIMIT)} (${Math.round((total / LIMIT) * 100)}%) — ${detail || '사용 없음'}`;
	console.log(line);
	if (process.argv.includes('--print')) return;

	const sent = LEVELS.map((l) => l.at).filter((at) => fs.existsSync(flagFile(day, at)));
	const alert = pickAlert(total, sent);
	if (!alert && !dry) return;
	const cause = await findCause(day).catch((e) => { console.error(`[cf_usage] 원인 조회 실패: ${e.message}`); return null; });
	const TG = process.env.TELEGRAM_TOKEN_REPORT || process.env.TELEGRAM_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID;
	if (dry) {
		console.log(`[dry-run] 경보: ${alert ? `${alert.level.name}(${n(alert.level.at)})` : '없음'} · 오늘 보낸 단계: ${sent.join(', ') || '없음'} · 텔레그램 설정: ${TG && CHAT ? '있음' : '없음'}`);
		console.log(`[dry-run] 메시지 ${alert ? '' : '예시(주의 단계)'}\n${buildMessage({ total, by, level: alert?.level ?? LEVELS[0], cause })}`);
		return;
	}
	if (!TG || !CHAT) throw new Error('텔레그램 설정 없음');
	await sendAndMark({ day, mark: alert.mark, line, token: TG, chat: CHAT, text: buildMessage({ total, by, level: alert.level, cause }) });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	await main().catch((e) => {
		const E = process.env;
		const msg = errorLine(e, [E.TELEGRAM_TOKEN_REPORT, E.TELEGRAM_TOKEN, E.TELEGRAM_CHAT_ID, E.CLOUDFLARE_ANALYTICS_TOKEN, E.CLOUDFLARE_API_TOKEN, E.CLOUDFLARE_ACCOUNT_ID, E.CLOUDFLARE_ZONE_ID]);
		console.error(`[cf_usage] ${msg}`);
		process.exitCode = 1;
		if (!process.argv.includes('--dry-run') && !process.argv.includes('--print')) fs.appendFileSync(ERROR_LOG, `${msg}\n`);
	});
}
