// 구글 핵심 가이드 목록 생성기 → src/data/google_core.json (src/lib/google-core.mjs · google-index.ts 가 읽음)
//   2026-12-18 OPT-25 (TASK-036). 12/4 PR #29 기준(네이버에서 클릭 받은 가이드)에 품질 거름을 더했다. DB 는 읽기만 한다.
//   ① 후보: src/content/guides 전부. 네이버 성과 = naver_url_stats 의 /guide/<id>/ (모든 사이트 합): 스냅샷 최대 클릭·클릭 합·노출 합
//   ② 제외: 앞글자 오매칭(OPS-25)으로 다른 품목이 섞인 17편(MIXED) · 판매 중(ON) 상품 4개 미만 · BLOCKED 상품이 있는 가이드
//          · 분류 밖 판매 중 상품이 하나라도 있는 가이드(ON 상품 DB 분류가 가이드 분류 안이 아님)
//   ③ 1군: 네이버 스냅샷 최대 클릭 3+ (12/4 기준 그대로) → 클릭 합 순
//   ④ 2군(빈자리 채우기): ON 5+ → 클릭 합·노출 합·ON 수 순
//   TARGET(기본 100)까지 채운다. 20편 미만이면 조회 실패로 보고 저장하지 않는다.
//   node --env-file=<SUPABASE_URL·SUPABASE_SERVICE_KEY .env> scripts/build_google_core.mjs [--dry] [--target 100]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { normGuideId } from '../src/lib/google-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, '..', 'src', 'content', 'guides');
const OUT = path.join(HERE, '..', 'src', 'data', 'google_core.json');
const DRY = process.argv.includes('--dry');
const ai = process.argv.indexOf('--target');
const TARGET = ai > 0 ? parseInt(process.argv[ai + 1], 10) : 100;
const { SUPABASE_URL: SB, SUPABASE_SERVICE_KEY: SK } = process.env;
const H = { apikey: SK, Authorization: `Bearer ${SK}` };

// TASK-028·032 감사(12/18 DB 분류 대조): 다른 품목이 뚜렷하게 섞인 가이드. OPS-25 로 다시 쓰면 지운다.
export const MIXED = new Set([
	'digital-이미용가전-면도기-20261115', 'digital-계절가전-에어컨-20260909', 'digital-주방가전-가스레인지-20261024',
	'digital-휴대폰액세서리-웨어러블-디바이스-20260924', 'sports-캠핑-텐트-20261005', 'digital-계절가전-에어컨-미니에어컨-20261208',
	'digital-음향가전-이어폰-20260920', 'sports-캠핑-텐트-경량텐트-20261031', 'interior-아동-주니어가구-책상의자-20261114',
	'digital-영상가전-프로젝터-20261206', 'interior-침구단품-토퍼-20261018', 'fashion-acc-선글라스-안경테-선글라스-20261005',
	'living-공구-페인트-20261109', 'living-공구-페인트-셀프페인트-20261028', 'living-공구-페인트-곰팡이페인트-20261117',
	'sports-캠핑-텐트-감성텐트-20261113', 'digital-주방가전-기타주방가전-20261008',
].map(normGuideId));

const inCat = (cat, guideCat) => !!cat && !!guideCat && (cat === guideCat || cat.startsWith(guideCat + '>'));

/** 순수 선별 규칙(테스트 대상). guides: [{id, category, productIds}], stats: Map id→{maxClicks,clicks,imps}, db: Map pid→{status,category} */
export function selectCore(guides, stats, db, target = 100) {
	const rows = guides.map((g) => {
		const st = stats.get(g.id) || { maxClicks: 0, clicks: 0, imps: 0 };
		const ps = g.productIds.map((pid) => db.get(String(pid))).filter(Boolean);
		const on = ps.filter((p) => p.status === 'ON');
		return { ...g, ...st, on: on.length, blocked: ps.some((p) => p.status === 'BLOCKED'), catOk: on.length > 0 && on.every((p) => inCat(p.category, g.category)) };
	});
	const why = { mixed: 0, onUnder4: 0, blocked: 0, catOff: 0 };
	const ok = rows.filter((r) => {
		if (MIXED.has(r.id)) { why.mixed++; return false; }
		if (r.blocked) { why.blocked++; return false; }
		if (r.on < 4) { why.onUnder4++; return false; }
		if (!r.catOk) { why.catOff++; return false; }
		return true;
	});
	const byPerf = (a, b) => b.clicks - a.clicks || b.imps - a.imps || b.on - a.on || (a.id < b.id ? -1 : 1);
	const tier1 = ok.filter((r) => r.maxClicks >= 3).sort(byPerf);
	const t1 = new Set(tier1.map((r) => r.id));
	const tier2 = ok.filter((r) => !t1.has(r.id) && r.on >= 5).sort(byPerf);
	const picked = [...tier1, ...tier2].slice(0, target);
	return { picked, why, nTier1: Math.min(tier1.length, target), nTier2: Math.max(0, picked.length - tier1.length), clickedTotal: rows.filter((r) => r.maxClicks >= 3).length };
}

async function main() {
	if (!SB || !SK) { console.error('SUPABASE_URL / SUPABASE_SERVICE_KEY 필요'); process.exit(1); }
	const guides = [];
	for (const f of fs.readdirSync(DIR).filter((x) => /\.mdx?$/.test(x)).sort()) {
		const m = fs.readFileSync(path.join(DIR, f), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
		if (!m) continue;
		const d = yaml.load(m[1]) || {};
		guides.push({ id: normGuideId(f.replace(/\.mdx?$/, '')), category: String(d.category || ''), productIds: (d.products || []).map((p) => String(p.productId)).filter((x) => /^\d+$/.test(x)) });
	}
	const stats = new Map();
	for (let offset = 0; ; offset += 1000) {
		const r = await fetch(`${SB}/rest/v1/naver_url_stats?select=snapshot_date,url,clicks,impressions&url=like.*/guide/*&order=snapshot_date,url&limit=1000&offset=${offset}`, { headers: H, signal: AbortSignal.timeout(60000) });
		if (!r.ok) throw new Error(`naver_url_stats ${r.status}`);
		const rows = await r.json();
		for (const x of rows) {
			let u = x.url; try { u = decodeURI(u); } catch {}
			const id = u.match(/\/guide\/([^/?#]+)/)?.[1]; if (!id) continue;
			const k = normGuideId(id); const s = stats.get(k) || { maxClicks: 0, clicks: 0, imps: 0 };
			s.maxClicks = Math.max(s.maxClicks, x.clicks || 0); s.clicks += x.clicks || 0; s.imps += x.impressions || 0; stats.set(k, s);
		}
		if (rows.length < 1000) break;
	}
	const ids = [...new Set(guides.flatMap((g) => g.productIds))];
	const db = new Map();
	for (let i = 0; i < ids.length; i += 150) {
		const r = await fetch(`${SB}/rest/v1/products?select=product_id,status,category,channel&product_id=in.(${ids.slice(i, i + 150).join(',')})`, { headers: H, signal: AbortSignal.timeout(30000) });
		if (!r.ok) throw new Error(`products ${r.status}`);
		for (const p of await r.json()) { const k = String(p.product_id); if (!db.has(k) || p.channel === 'naver_brand_connect') db.set(k, p); }
	}
	if (db.size < ids.length * 0.95) throw new Error(`상품을 ${db.size}/${ids.length} 만 읽음 — 저장하지 않음`);
	const { picked, why, nTier1, nTier2, clickedTotal } = selectCore(guides, stats, db, TARGET);
	console.log(`가이드 ${guides.length} · 네이버 클릭 3+ ${clickedTotal} · 제외 ${JSON.stringify(why)} → 핵심 ${picked.length}(1군 ${nTier1} · 2군 ${nTier2})`);
	const bySite = {}; for (const r of picked) { const s = r.id.split('-')[0]; bySite[s] = (bySite[s] || 0) + 1; }
	console.log('분류별', JSON.stringify(bySite));
	if (picked.length < 20) { console.error(`핵심 ${picked.length}편 — 조회 실패로 보고 저장하지 않음`); process.exit(2); }
	if (DRY) { for (const r of picked.slice(0, 5)) console.log(' ', r.id, `클릭합 ${r.clicks} · ON ${r.on}`); console.log('dry — 파일 안 씀'); return; }
	const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
	fs.writeFileSync(OUT, JSON.stringify({ builtAt: kst, rule: 'OPT-25: 제외(MIXED 17·ON<4·BLOCKED·분류 밖) → 네이버 클릭 3+ → ON 5+ 로 채움', guides: picked.map((r) => r.id).sort() }, null, 1) + '\n');
	console.log(`→ src/data/google_core.json ${picked.length}편`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error('fatal:', e.message); process.exit(1); });
