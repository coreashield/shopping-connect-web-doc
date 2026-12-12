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
//        'd' 직접   — 가격 갱신 도구(app tools/web_doc_price_sync.js --direct)가 상품 페이지를 직접 읽은 날과 그때 읽은 가격
//                     (글 머리말 priceReadAt + priceReadPrice 짝). 날짜가 정확하다.
//
// 규칙(가짜 점 금지):
//   - 가격이 같으면 'b'·'c' 는 점을 만들지 않는다. products.updated_at 은 어떤 수정에도 옮겨지므로(INC-01-PRICE) 확인의 증거가 아니다.
//   - 가격이 같은 'd'(직접 읽음)는 "마지막 확인" 한 점만 둔다: 같은 가격의 'd' 가 이어지면 날짜만 옮긴다(파일 크기 억제).
//   - 마지막 점보다 앞선 날짜는 받지 않는다(지난 기록을 고치지 않는다).
//   - 같은 날짜에 다른 가격은 받지 않는다(하루에 점 하나). DB 가격이 같은 날 또 바뀌었으면 다음 날 실행이 'c' 로 잡는다.
//   - 'd' 점의 가격은 머리말 priceReadPrice 만 쓴다. productPrice 는 DB 동기화로도 바뀌므로 "읽은 가격"이 아니다
//     (12/12 qa: 옛 읽은 날 + 나중에 DB 로 바뀐 가격이 한 쌍이 되어 읽지 않은 'd' 점이 생겼음). 짝이 없으면 'd' 점을 만들지 않는다.
//   - 한 상품에 글이 여러 개라 같은 날 읽은 가격이 서로 다르면 그 날의 'd' 점은 만들지 않는다(어느 값이 맞는지 모름).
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
  if (date === last[0]) {
    // 같은 날: 다른 가격은 받지 않는다. 같은 가격을 직접 읽은 것이 뒤늦게 들어오면 그 날 점의 출처만 'd' 로 올린다
    //   (06:10 실행은 전날 받은 글만 보므로, DB 변화 'c' 가 먼저 찍히고 머리말의 읽은 기록이 하루 늦게 온다)
    if (src === 'd' && price === last[1] && last[2] === 'c') { last[2] = 'd'; return 'confirm'; }
    return null;
  }
  if (price !== last[1]) { points.push([date, price, src === 'd' ? 'd' : 'c']); return 'change'; }
  if (src !== 'd') return null;
  // 같은 가격을 직접 다시 읽음: 직전 점이 이미 같은 가격의 확인 점이면 날짜만 옮긴다
  const prev = points[points.length - 2];
  if (last[2] === 'd' && prev && prev[1] === price) last[0] = date;
  else points.push([date, price, 'd']);
  return 'confirm';
}

// 글 머리말(앞부분 문자열)에서 "직접 읽은 날 + 그때 읽은 가격" 짝을 꺼낸다. 둘 중 하나라도 없으면 null.
//   productPrice 는 일부러 보지 않는다(DB 동기화로 바뀌는 값).
export function readPairFromHead(head) {
  const id = head.match(/^productId:\s*"?(\d+)"?/m);
  const at = head.match(/^priceReadAt:\s*"?(\d{4}-\d{2}-\d{2})"?/m);
  const price = head.match(/^priceReadPrice:\s*"?(\d+)"?\s*$/m);
  if (!id || !at || !price || !(Number(price[1]) > 0)) return null;
  return { id: id[1], date: at[1], price: Number(price[1]) };
}

// 한 상품·같은 날의 읽은 기록을 하나로. 값이 서로 다르면 그 날 것은 버린다. { reads, conflicts }
export function collapseReads(reads) {
  const by = new Map();
  for (const r of reads) {
    const k = `${r.id}|${r.date}`;
    const cur = by.get(k);
    if (!cur) by.set(k, { id: String(r.id), date: r.date, price: Number(r.price), ok: true });
    else if (cur.price !== Number(r.price)) cur.ok = false;
  }
  const all = [...by.values()];
  return { reads: all.filter((x) => x.ok).map(({ id, date, price }) => ({ id, date, price })), conflicts: all.filter((x) => !x.ok).length };
}

// 오늘 관측을 이력에 반영한다.
//   products: [{ id, price }] — DB 현재 가격
//   reads:    [{ id, date, price }] — 글 머리말 priceReadAt·priceReadPrice 짝(직접 읽은 날과 그때 읽은 가격)
export function appendToday(history, { today, products = [], reads: rawReads = [] }) {
  const stat = { base: 0, change: 0, confirm: 0, readConflict: 0 };
  const { reads, conflicts } = collapseReads(rawReads);
  stat.readConflict = conflicts;
  const put = (id, date, price, src) => {
    const pts = (history.items[id] ||= []);
    const r = addPoint(pts, date, price, src);
    if (r) stat[r]++;
    if (!pts.length) delete history.items[id];
  };
  const seenToday = new Set();   // DB 목록에 같은 상품이 두 번 나오면 처음 것만
  // 직접 읽은 점을 먼저(날짜가 정확) — 뒤따르는 DB 값이 같으면 아무것도 덧붙지 않는다
  for (const r of [...reads].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (r.date <= today) put(String(r.id), r.date, r.price, 'd');
  }
  for (const p of products) {
    const id = String(p.id);
    if (seenToday.has(id)) continue;
    seenToday.add(id);
    put(id, today, p.price, 'c');
  }
  history._meta.v = HISTORY_VERSION;
  history._meta.startedAt ||= today;
  history._meta.updatedAt = today;
  return stat;
}

// git 기록에서 복원한 점(restored)을 이미 쌓인 점(existing) 앞에 붙인다 — 언제 몇 번 돌려도 결과가 같다.
//   복원 점은 "쌓인 첫 점보다 앞선 날짜"만 쓴다(쌓인 뒤의 기간은 매일 기록이 원본).
//   쌓인 첫 점이 기준점('b')이면: 복원의 마지막 가격과 같으면 버리고, 다르면 그 날 바뀐 것을 본 것이므로 'c' 로 바꾼다.
export function mergeRestored(existing = [], restored = []) {
  if (!existing.length) return restored.map((p) => [...p]);
  const head = restored.filter((p) => p[0] < existing[0][0]).map((p) => [...p]);
  if (!head.length) return existing.map((p) => [...p]);
  const tail = existing.map((p) => [...p]);
  if (tail[0][2] === 'b') {
    if (tail[0][1] === head[head.length - 1][1]) tail.shift();
    else tail[0][2] = 'c';
  }
  return [...head, ...tail];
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
