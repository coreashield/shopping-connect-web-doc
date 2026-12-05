// 구글에 보여줄 비교 가이드 목록 → src/data/google_core.json (src/lib/google-index.ts 가 읽음)
//   기준: 네이버에서 실제로 클릭을 받은 가이드(naver_url_stats 스냅샷 최대 클릭 MIN_CLICKS 이상).
// 사용: node --env-file=<SUPABASE_* 가 든 .env> scripts/build_google_core.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const MIN_CLICKS = 3;
const { SUPABASE_URL: SB, SUPABASE_SERVICE_KEY: SK } = process.env;
const best = new Map();
for (let offset = 0; ; offset += 1000) {
	const r = await fetch(`${SB}/rest/v1/naver_url_stats?select=snapshot_date,url,clicks&url=like.*/guide/*&clicks=gte.${MIN_CLICKS}&order=snapshot_date,url&limit=1000&offset=${offset}`, { headers: { apikey: SK, Authorization: `Bearer ${SK}` } });
	if (!r.ok) throw new Error(`naver_url_stats ${r.status} ${await r.text()}`);
	const rows = await r.json();
	for (const x of rows) {
		const id = decodeURI(x.url).normalize('NFC').match(/\/guide\/([^/?#]+)/)?.[1];
		if (id) best.set(id, Math.max(best.get(id) ?? 0, x.clicks));
	}
	if (rows.length < 1000) break;
}
// 저장소에 실제로 있는 가이드만 (id = 파일명)
const dir = fileURLToPath(new URL('../src/content/guides/', import.meta.url));
const have = new Set(fs.readdirSync(dir).map((f) => f.replace(/\.mdx?$/, '').normalize('NFC')));
const guides = [...best.keys()].filter((id) => have.has(id)).sort();
if (guides.length < 20) throw new Error(`가이드가 ${guides.length}개뿐 — 조회 실패로 보고 저장하지 않음`);
fs.writeFileSync(fileURLToPath(new URL('../src/data/google_core.json', import.meta.url)), JSON.stringify({ guides }, null, 1) + '\n');
console.log(`clicked ${best.size} → saved ${guides.length}`);
