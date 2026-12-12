// 상품별 가격 이력(src/data/price_history.json) 읽기·덧붙이기·쓰기 (REV-06, PM B 결재 2026-12-12).
//
// 왜: 글에 "기간 최저가·가격 변동" 같은 판매처 페이지에 없는 자체 데이터를 쓰려면 가격을 날짜와 함께 쌓아 둬야 한다.
//     Supabase 에는 이력 테이블이 없고(테이블 생성은 우리 손에 수단이 없음), products 는 현재 값만 갖는다.
//     그래서 매일 도는 review_site_daily.bat(build_product_pages.mjs)이 이 파일에 덧붙인다. 화면 표시는 이 업무 범위가 아니다.
//
// 파일 모양: { "_meta": {...}, "items": { "<product_id>": [[날짜, 가격, 출처], ...] } } — 상품 한 줄씩(git 차이를 작게).
//   출처 'b' 기준점 — 기록을 시작한 날 DB(또는 발행 때 글)에 있던 가격. 그 가격을 실제로 읽은 날은 모른다.
//        'c' 바뀜   — DB(또는 글 머리말) 가격이 직전 기록과 달라진 것을 본 날. 누군가 상품 페이지를 읽어 새 값을 쓴 것이고,
//                     실제 읽은 날은 직전 관측일과 이 날 사이다.
//        'd' 직접   — 가격 갱신 도구(app tools/web_doc_price_sync.js --direct)가 상품 페이지를 직접 읽은 날(글 머리말 priceReadAt). 날짜가 정확하다.
//
// 규칙(가짜 점 금지):
//   - 가격이 같으면 'b'·'c' 는 점을 만들지 않는다. products.updated_at 은 어떤 수정에도 옮겨지므로(INC-01-PRICE) 확인의 증거가 아니다.
//   - 가격이 같은 'd'(직접 읽음)는 "마지막 확인" 한 점만 둔다: 같은 가격의 'd' 가 이어지면 날짜만 옮긴다(파일 크기 억제).
//   - 마지막 점보다 앞선 날짜는 받지 않는다(지난 기록을 고치지 않는다).
import fs from 'node:fs';

export const HISTORY_VERSION = 1;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// 한국 날짜(YYYY-MM-DD). 06:10 KST 실행을 UTC 로 자르면 전날이 된다.
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);

export function emptyHistory() {
  return { _meta: { v: HISTORY_VERSION, startedAt: null, updatedAt: null }, items: {} };
}

export function loadHistory(file) {
  if (!fs.existsSync(file)) return emptyHistory();
  const h = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!h || typeof h !== 'object' || !h.items || typeof h.items !== 'object') throw new Error(`가격 이력 파일 모양이 다름: ${file}`);
  h._meta ||= { v: HISTORY_VERSION, startedAt: null, updatedAt: null };
  return h;
}

// 점 하나를 규칙대로 덧붙인다. 무엇을 했는지 돌려준다: 'base' | 'change' | 'confirm' | null(안 씀)
export function addPoint(points, date, price, src) {
  price = Math.round(Number(price));
  if (!DATE_RE.test(String(date)) || !Number.isFinite(price) || price <= 0) return null;
  if (!points.length) { points.push([date, price, src === 'd' ? 'd' : 'b']); return 'base'; }
  const last = points[points.length - 1];
  if (date < last[0]) return null;
  if (price !== last[1]) { points.push([date, price, src === 'd' ? 'd' : 'c']); return 'change'; }
  if (src !== 'd' || date === last[0]) return null;
  // 같은 가격을 직접 다시 읽음: 직전 점이 이미 같은 가격의 확인 점이면 날짜만 옮긴다
  const prev = points[points.length - 2];
  if (last[2] === 'd' && prev && prev[1] === price) last[0] = date;
  else points.push([date, price, 'd']);
  return 'confirm';
}

// 오늘 관측을 이력에 반영한다.
//   products: [{ id, price }] — DB 현재 가격
//   reads:    [{ id, date, price }] — 글 머리말 priceReadAt(직접 읽은 날)과 그때 가격
export function appendToday(history, { today, products = [], reads = [] }) {
  const stat = { base: 0, change: 0, confirm: 0 };
  const put = (id, date, price, src) => {
    const pts = (history.items[id] ||= []);
    const r = addPoint(pts, date, price, src);
    if (r) stat[r]++;
    if (!pts.length) delete history.items[id];
  };
  // 직접 읽은 점을 먼저(날짜가 정확) — 뒤따르는 DB 값이 같으면 아무것도 덧붙지 않는다
  for (const r of [...reads].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (r.date <= today) put(String(r.id), r.date, r.price, 'd');
  }
  for (const p of products) put(String(p.id), today, p.price, 'c');
  history._meta.v = HISTORY_VERSION;
  history._meta.startedAt ||= today;
  history._meta.updatedAt = today;
  return stat;
}

// 상품 한 줄씩, id 순. 임시 파일에 쓰고 바꿔치기(쓰다 죽어도 이력 파일이 반쪽이 되지 않게).
export function saveHistory(file, history) {
  const ids = Object.keys(history.items).sort();
  const lines = ids.map((id) => `${JSON.stringify(id)}:${JSON.stringify(history.items[id])}`);
  const text = `{"_meta":${JSON.stringify(history._meta)},\n"items":{\n${lines.join(',\n')}\n}}\n`;
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
  return { products: ids.length, bytes: Buffer.byteLength(text) };
}

// 통계: 상품 수, 점 2개+·5개+, 가격이 한 번이라도 바뀐 상품, 기간
export function historyStats(history) {
  const s = { products: 0, points: 0, p2: 0, p5: 0, changed: 0, from: null, to: null };
  for (const pts of Object.values(history.items)) {
    s.products++; s.points += pts.length;
    if (pts.length >= 2) s.p2++;
    if (pts.length >= 5) s.p5++;
    if (new Set(pts.map((x) => x[1])).size > 1) s.changed++;
    for (const [d] of pts) { if (!s.from || d < s.from) s.from = d; if (!s.to || d > s.to) s.to = d; }
  }
  return s;
}
