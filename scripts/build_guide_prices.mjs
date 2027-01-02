// 비교 가이드 가격·판매 상태 데이터 파일 생성기 (2026-12-18, OPT-23 · TASK-034)
//   가이드 md 에 쓰인 상품 번호를 모아 DB products(가격·상태)를 읽기만 하고 src/data/guide_prices.json 을 만든다.
//   화면은 src/layouts/GuidePost.astro 가 src/lib/guide-prices.mjs 로 덮어써 그린다(md 파일은 고치지 않는다).
//   TRV-03 (12/30): 여행 비교 글(src/content/travel-guides) 상품은 꺼진 것(OFF·BLOCKED)만 싣는다. 여행 글은 가격을 보이지 않고, 다시 켜지면 줄이 빠져 버튼이 돌아온다.
//   DB 가격은 OPS-19 2단계(브랜드커넥트 가격 매일 반영)를 켠 뒤에야 날마다 맞는 값이다 → 연결은 그 뒤에.
//
//   node --env-file=<SUPABASE_URL·SUPABASE_SERVICE_KEY 있는 .env> scripts/build_guide_prices.mjs [--dry]
//     --dry : 파일을 쓰지 않고 요약과 재작성 후보(판매 중 4개 미만 · 가격 1위가 바뀜)만 출력
//   안전: 읽은 상품이 필요한 상품의 95% 미만이면 파일을 쓰지 않는다(일부만 덮어쓰지 않게).
//         여행 상품만 못 읽었으면 여행 줄은 어제 것을 그대로 두고 가이드 가격은 갱신한다(⚠ 줄이 로그에 남는다).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { applyGuidePrices, blockMixed, entriesFromRows, endedOnly, cheapestId } from '../src/lib/guide-prices.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, '..', 'src', 'content', 'guides');
const TRAVEL_DIR = path.join(HERE, '..', 'src', 'content', 'travel-guides');
const OUT = path.join(HERE, '..', 'src', 'data', 'guide_prices.json');
const DRY = process.argv.includes('--dry');
const SB = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
if (!SB || !KEY) { console.error('SUPABASE_URL / SUPABASE_SERVICE_KEY 필요'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function readGuides(dir) {
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => /\.mdx?$/.test(x)).sort()) {
    const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!m) continue;
    const d = yaml.load(m[1]) || {};
    out.push({ id: f.replace(/\.mdx?$/, ''), products: d.products || [], picks: d.picks || [], priceCheckedAt: d.priceCheckedAt });
  }
  return out;
}

async function readRows(ids) {
  const rows = [];
  for (let i = 0; i < ids.length; i += 150) {
    const list = ids.slice(i, i + 150).join(',');
    const r = await fetch(`${SB}/rest/v1/products?select=product_id,price_numeric,status,channel&product_id=in.(${list})`, { headers: H, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`products 읽기 ${r.status}`);
    rows.push(...(await r.json()));
  }
  return rows;
}

const idsOf = (list) => [...new Set(list.flatMap((g) => g.products.map((p) => String(p.productId))))].filter((x) => /^\d+$/.test(x));
const guides = readGuides(DIR);
const ids = idsOf(guides);
const day = kstDay();
// CON-23: 이름과 상세가 다른 상품은 BLOCKED. 목록을 못 읽어도 매일 갱신은 계속한다
let mixedIds = [];
try { mixedIds = Object.keys(JSON.parse(fs.readFileSync(path.join(HERE, '..', 'src', 'data', 'mixed_products.json'), 'utf8')).ids || {}); } catch (e) { console.error(`mixed_products.json 을 못 읽음 — 빼지 않고 계속: ${e.message}`); }
const prices = blockMixed(entriesFromRows(await readRows(ids), day), mixedIds);
const got = Object.keys(prices).length;

let gChanged = 0; let gOff = 0; let gBlocked = 0; let cells = 0; let cOff = 0; let cBlocked = 0;
const rewrite = [];
for (const g of guides) {
  const r = applyGuidePrices(g, prices);
  cells += r.nChanged; cOff += r.nOff; cBlocked += r.nBlocked;
  if (r.nChanged) gChanged++; if (r.nOff) gOff++; if (r.nBlocked) gBlocked++;
  const live = r.products.filter((p) => !p.discontinued).length;
  const before = cheapestId(g.products); const after = cheapestId(r.products);
  if (live < 4 || (before && after !== before)) rewrite.push({ id: g.id, live, cheapestBefore: before, cheapestAfter: after });
}
console.log(`가이드 ${guides.length} · 상품 ${ids.length} · DB 에서 읽음 ${got}`);
console.log(`가격 바뀜 ${cells}칸/${gChanged}편 · 판매 종료(OFF) ${cOff}칸/${gOff}편 · 숨김(BLOCKED) ${cBlocked}칸/${gBlocked}편`);
console.log(`재작성 후보 ${rewrite.length}편 (판매 중 4개 미만 ${rewrite.filter((x) => x.live < 4).length} · 가격 1위 바뀜 ${rewrite.filter((x) => x.cheapestBefore && x.cheapestAfter !== x.cheapestBefore).length})`);
const trips = readGuides(TRAVEL_DIR);
const tripIds = idsOf(trips).filter((x) => !prices[x]);
const tripRows = entriesFromRows(await readRows(tripIds).catch((e) => { console.error(e.message); return []; }), day);
const tripsRead = Object.keys(tripRows).length >= tripIds.length * 0.95;
const old = tripsRead ? {} : JSON.parse(fs.readFileSync(OUT, 'utf8'));
const ended = endedOnly(tripsRead ? tripRows : Object.fromEntries(tripIds.filter((x) => old[x]).map((x) => [x, old[x]])));
console.log(`여행 비교 글 ${trips.length} · 상품 ${tripIds.length} · DB 에서 읽음 ${Object.keys(tripRows).length} · 꺼짐 ${Object.keys(ended).length}`);
if (!tripsRead) console.error('⚠ 여행 상품을 95% 미만으로 읽어 여행 줄은 어제 것을 그대로 쓴다');
if (got < ids.length * 0.95) { console.error(`읽은 상품이 ${got}/${ids.length} — 95% 미만이라 파일을 쓰지 않는다`); process.exit(2); }
if (DRY) { console.log('dry — 파일 안 씀'); process.exit(0); }
Object.assign(prices, ended);
const sorted = Object.fromEntries(Object.keys(prices).sort().map((k) => [k, prices[k]]));
fs.writeFileSync(OUT, JSON.stringify(sorted) + '\n');
fs.writeFileSync(path.join(HERE, '..', 'src', 'data', 'guide_rewrite_candidates.json'), JSON.stringify({ date: day, rewrite }, null, 1) + '\n');
console.log(`→ ${path.relative(process.cwd(), OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
