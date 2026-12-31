// GROW-03 (TASK-087, 2027-01-01 PM 지시): review 의 핵심 주소(상위 분류 /c/ + 리뷰 많은 공개 상품 /p/)만 골라 IndexNow 로 낸다.
//   왜: review 구매 클릭의 큰 몫이 ChatGPT·Copilot 유입인데 이들이 읽는 Bing 색인에 핵심 주소를 먼저 알리는 도구가 없었다.
//   node review_site/scripts/indexnow_review_top.mjs --input <json> [--apply] [--max-c 200] [--max-p 100]
//     기본은 --dry(전송 0, 대상만 출력). --apply 를 적었을 때만 보낸다.
//     --input : 주소 목록. 배열이거나 { c: [...], p: [...] }. 항목은 문자열(주소·경로) 또는 { url, ended, moved, noindex, published }.
//               적힌 순서가 우선순위다(이 도구는 DB 를 읽지 않는다 — 목록은 부르는 쪽이 만든다).
//   거르는 것: review.shopping-log.com 의 /c/…/ · /p/<숫자>/ 가 아닌 주소, ended·moved·noindex·published=false 항목, 중복. 한 번에 최대 500개.
//   키: scripts/indexnow_key.txt 를 읽는다(indexnow.mjs 와 같은 파일, 코드에 적지 않고 로그에는 <key> 로 가린다).
//   실패(읽기 오류·보낼 주소 0·비정상 응답·네트워크 오류)면 종료 코드 1. review_site_daily.bat 에는 아직 연결하지 않았다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST = 'review.shopping-log.com';
const ENDPOINTS = ['https://api.indexnow.org/indexnow', 'https://searchadvisor.naver.com/indexnow'];
export const MAX_TOTAL = 500;

/** 항목 하나 → 정규화한 주소. 받을 수 없으면 null */
export function normalize(item) {
  const o = typeof item === 'string' ? { url: item } : item;
  if (!o || typeof o !== 'object' || o.ended || o.moved || o.noindex || o.published === false) return null;
  const raw = String(o.url || o.path || '').trim();
  if (!raw || /[\s<>"\\]/.test(raw)) return null;
  let u;
  try { u = new URL(raw, `https://${HOST}/`); } catch { return null; }
  if (u.protocol !== 'https:' || u.host !== HOST || u.username || u.password) return null;
  const p = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
  if (!/^\/p\/\d{6,20}\/$/.test(p) && !/^\/c\/[^/]+(?:\/[^/]+){0,3}\/$/.test(p)) return null;
  if (p.includes('..') || p.includes('//')) return null;
  return `https://${HOST}${p}`;
}

/** 입력 → { urls, skipped }. /c/ 먼저, 그다음 /p/. 종류별 상한과 전체 상한(500)을 지킨다. */
export function selectUrls(input, { maxC = 200, maxP = 100 } = {}) {
  const items = Array.isArray(input) ? input : [...(input?.c || []), ...(input?.p || [])];
  const c = new Set(), p = new Set();
  let skipped = 0;
  for (const it of items) {
    const u = normalize(it);
    if (!u) { skipped++; continue; }
    (u.includes('/c/') ? c : p).add(u);
  }
  const urls = [...[...c].slice(0, Math.max(0, maxC)), ...[...p].slice(0, Math.max(0, maxP))].slice(0, MAX_TOTAL);
  return { urls, skipped, found: { c: c.size, p: p.size } };
}

/** 종료 코드를 돌려준다 */
export async function run({ argv, key, readFile = (f) => fs.readFileSync(f, 'utf8'), fetchFn = fetch, log = console.log }) {
  const opt = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
  const apply = argv.includes('--apply') && !argv.includes('--dry');
  const file = opt('--input', '');
  if (!file) { log('--input <json> 이 필요합니다'); return 1; }
  let input;
  try { input = JSON.parse(readFile(file)); } catch (e) { log(`입력 파일을 읽지 못함: ${e.message}`); return 1; }
  const { urls, skipped, found } = selectUrls(input, { maxC: Number(opt('--max-c', 200)) || 0, maxP: Number(opt('--max-p', 100)) || 0 });
  log(`대상 ${urls.length}개 (분류 ${found.c} · 상품 ${found.p} 중 상한 적용, 제외 ${skipped})`);
  if (!urls.length) { log('보낼 주소 0개'); return 1; }
  if (!apply) {
    urls.slice(0, 5).forEach((u) => log(`  ${decodeURI(u)}`));
    log(`[dry] 전송하지 않음 — 보내려면 --apply (보낼 곳 ${ENDPOINTS.map((e) => new URL(e).host).join(', ')})`);
    return 0;
  }
  if (!/^[a-f0-9]{8,128}$/i.test(String(key || ''))) { log('IndexNow 키를 읽지 못함(scripts/indexnow_key.txt)'); return 1; }
  let code = 0;
  for (const ep of ENDPOINTS) {
    const tag = `IndexNow ${new URL(ep).host} ${urls.length}개`;
    try {
      const r = await fetchFn(ep, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${key}.txt`, urlList: urls }) });
      log(`${tag} → ${r.status}`);
      if (r.ok) continue;
      const body = await r.text().catch(() => '');
      log(`  응답 본문: ${body.replaceAll(key, '<key>').replace(/\s+/g, ' ').trim().slice(0, 300) || '(비어 있음)'}`);
      code = 1;
    } catch (e) {
      log(`${tag} → 네트워크 오류: ${e.cause?.code || e.message}`);
      code = 1;
    }
  }
  return code;
}

// 직접 실행할 때만 돈다(테스트에서 불러올 때는 안 돎)
const real = (p) => fs.realpathSync(p).toLowerCase();
if (process.argv[1] && fs.existsSync(process.argv[1]) && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  const key = argv.includes('--apply') ? fs.readFileSync(path.join(HERE, 'indexnow_key.txt'), 'utf8').trim() : '';
  process.exitCode = await run({ argv, key });
}
