// 가격 이력 과거분 복원 — 한 번만 돌리는 스크립트 (REV-06, PM B 결재 2026-12-12).
//
// 왜: 가격 이력은 오늘부터 쌓기 시작하지만(scripts/lib/price_history.mjs), 이 저장소 git 기록에 과거 가격이 남아 있다.
//   ① 글 머리말 productPrice — 발행 때 가격과, 가격 갱신(9/8~)이 고친 값
//   ② src/data/product_facts.json — 10/22 부터 매일 커밋된 DB 가격
// 인정하는 점: 가격이 실제로 달라진 관측만('c'), 그리고 상품마다 첫 값 하나('b' 기준점).
//   가격은 같고 checkedAt 만 옮겨진 것은 점으로 넣지 않는다 — checkedAt 은 products.updated_at 이고
//   가격을 읽지 않은 수정에도 옮겨진다(INC-01-PRICE 에서 확인). 그런 "날짜만 바뀜"은 건수만 세어 알려 준다.
// 두 출처가 겹치는 기간: 상품이 product_facts 에 처음 나온 날부터는 product_facts 만 쓴다
//   (머리말은 DB 보다 하루쯤 늦게 고쳐져서, 섞으면 없던 가격 왕복이 생긴다).
// 날짜는 그 값을 본 날(커밋 날짜)이다. 글의 첫 값만 pubDate 를 쓴다.
//
// 이미 쌓인 이력과 합친다(12/12 qa 재작업): src/data/price_history.json 이 있으면 지우지 않고,
//   복원한 점을 상품마다 "쌓인 첫 점보다 앞선 날짜"에만 붙인다(scripts/lib/price_history.mjs mergeRestored).
//   그래서 매일 쌓기가 시작된 뒤에 돌려도, 여러 번 돌려도 결과가 같다. 파일이 없으면 복원분만으로 새로 만든다.
//
// 사용: node scripts/restore_price_history.mjs [--dry]
//   --dry : 파일을 쓰지 않고 통계만.
// DB·네트워크를 쓰지 않는다. git 기록만 읽는다. 쓰는 것은 src/data/price_history.json 하나(커밋·푸시는 하지 않는다).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadHistory, addPoint, mergeRestored, saveHistory, historyStats, kstToday } from './lib/price_history.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/data/price_history.json');
const DRY = process.argv.includes('--dry');
const git = (args, opt = {}) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8', ...opt });

// ── ① 글 머리말 ─────────────────────────────────────────
async function frontmatterEvents() {
  const ev = new Map();          // productId → [{ date, price }]
  const fileId = new Map();      // 파일 → productId (새 파일 diff 에서 얻음)
  const pending = [];            // productId 를 아직 모르는 변경
  let commits = 0;
  const child = spawn('git', ['-c', 'core.quotepath=false', 'log', '--reverse', '--format=@@C %H %ad', '--date=short', '-p', '-U0', '-G^productPrice:', '--', 'src/content/blog'], { cwd: ROOT });
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  let date = null, cur = null;
  const flush = () => {
    if (!cur || cur.plus == null) { cur = null; return; }
    if (cur.isNew && cur.id) fileId.set(cur.file, cur.id);
    const id = cur.id || fileId.get(cur.file);
    const d = cur.isNew && cur.pub && cur.pub <= date ? cur.pub : date;
    const e = { date: d, price: cur.plus };
    if (id) (ev.get(id) || ev.set(id, []).get(id)).push(e); else pending.push({ file: cur.file, ...e });
    cur = null;
  };
  for await (const line of rl) {
    if (line.startsWith('@@C ')) { flush(); date = line.slice(-10); commits++; continue; }
    if (line.startsWith('diff --git ')) { flush(); cur = { file: line.slice(line.lastIndexOf(' b/') + 3), isNew: false, id: null, pub: null, plus: null, fm: 0 }; continue; }
    if (!cur) continue;
    if (line.startsWith('new file mode')) { cur.isNew = true; continue; }
    if (cur.isNew) {             // 새 파일은 본문까지 + 로 나온다 — 머리말(두 번째 --- 앞)만 본다
      if (line === '+---') { cur.fm++; continue; }
      if (cur.fm !== 1) continue;
    }
    let m;
    if ((m = line.match(/^\+productId:\s*"?(\d+)"?/))) cur.id ||= m[1];
    else if ((m = line.match(/^\+pubDate:\s*"?(\d{4}-\d{2}-\d{2})/))) cur.pub ||= m[1];
    else if ((m = line.match(/^\+productPrice:\s*"?(\d+)/))) { if (cur.plus == null) cur.plus = Number(m[1]); }
  }
  flush();
  // 이 기록 범위보다 먼저 생긴 파일: 지금 파일에서 productId 를 읽는다
  let unresolved = 0;
  for (const p of pending) {
    let id = fileId.get(p.file);
    if (!id) {
      try { id = (fs.readFileSync(path.join(ROOT, p.file), 'utf8').slice(0, 3000).match(/^productId:\s*"?(\d+)"?/m) || [])[1]; } catch { /* 지워진 글 */ }
      if (id) fileId.set(p.file, id);
    }
    if (id) (ev.get(id) || ev.set(id, []).get(id)).push({ date: p.date, price: p.price }); else unresolved++;
  }
  return { ev, commits, files: fileId.size, unresolved };
}

// ── ② product_facts.json 커밋들 ─────────────────────────
function factsEvents() {
  const commits = git(['log', '--reverse', '--format=%H %ad', '--date=short', '--', 'src/data/product_facts.json']).trim().split('\n').filter(Boolean).map((l) => l.split(' '));
  const ev = new Map();          // productId → [{ date, price }]
  const lastSeen = new Map();    // productId → { price, checkedAt }
  let touchOnly = 0;             // 가격은 같고 checkedAt 만 옮겨진 횟수(점으로 넣지 않음)
  const touchProducts = new Set();
  for (const [hash, date] of commits) {
    let facts;
    try { facts = JSON.parse(git(['show', `${hash}:src/data/product_facts.json`])); } catch { continue; }
    for (const [id, f] of Object.entries(facts)) {
      const price = Number(f.price);
      if (!(price > 0)) continue;
      const prev = lastSeen.get(id);
      if (!prev || prev.price !== price) (ev.get(id) || ev.set(id, []).get(id)).push({ date, price });
      else if (prev.checkedAt !== f.checkedAt) { touchOnly++; touchProducts.add(id); }
      lastSeen.set(id, { price, checkedAt: f.checkedAt });
    }
  }
  return { ev, commits: commits.length, from: commits[0]?.[1], to: commits.at(-1)?.[1], touchOnly, touchProducts: touchProducts.size };
}

// ── 합치기 ──────────────────────────────────────────────
const fm = await frontmatterEvents();
const ft = factsEvents();
const history = loadHistory(OUT);   // 없으면 빈 이력
const before = historyStats(history);
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
for (const id of new Set([...fm.ev.keys(), ...ft.ev.keys()])) {
  const f = (ft.ev.get(id) || []).sort(byDate);
  const cut = f[0]?.date || '9999-99-99';
  const seq = [...(fm.ev.get(id) || []).filter((e) => e.date < cut).sort(byDate), ...f];
  const pts = [];
  for (const e of seq) addPoint(pts, e.date, e.price, 'c');
  if (pts.length) history.items[id] = mergeRestored(history.items[id], pts);
}
history._meta.restored = { at: kstToday(), factsCommits: ft.commits, factsFrom: ft.from, factsTo: ft.to, frontmatterCommits: fm.commits };

const s = historyStats(history);
console.log(`글 머리말: 커밋 ${fm.commits}개 · 글 ${fm.files}개 · 상품 ${fm.ev.size}개 (productId 못 찾은 변경 ${fm.unresolved}건)`);
console.log(`product_facts: 커밋 ${ft.commits}개 (${ft.from} ~ ${ft.to}) · 상품 ${ft.ev.size}개`);
console.log(`  점으로 넣지 않음 — 가격 같고 checkedAt 만 옮겨짐: ${ft.touchOnly}번 (상품 ${ft.touchProducts}개)`);
if (before.products) console.log(`이미 쌓인 이력: 상품 ${before.products} · 점 ${before.points} (${before.from} ~ ${before.to}) — 그 앞에만 붙임`);
console.log(`복원 뒤: 상품 ${s.products} · 점 ${s.points} · 점 2개+ ${s.p2} · 점 5개+ ${s.p5} · 가격이 한 번이라도 바뀐 상품 ${s.changed} · 기간 ${s.from} ~ ${s.to}`);
if (DRY) console.log('DRY — 파일 쓰지 않음');
else { const w = saveHistory(OUT, history); console.log(`씀: ${OUT} (${w.products}개, ${(w.bytes / 1024).toFixed(0)} KB)`); }
