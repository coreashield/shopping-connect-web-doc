// IndexNow 제출 — 공개 상품 페이지 주소를 api.indexnow.org·네이버로.
//   node review_site/scripts/indexnow.mjs [--since YYYY-MM-DD] [--dry-run]
//     --since   : 그날 한국 자정 뒤에 처음 만든(built_at) 공개 페이지만 (기본 전체). 시각까지 적으면 적은 그대로 쓴다.
//     --dry-run : 제출하지 않고 조건·건수·예시 주소만 출력
//   키 파일: review_site/public/<key>.txt (scripts/indexnow_key.txt 와 같은 값)
//   OPS-12 (2026-12-15, PM 승인 12/7): 네이버가 10/22부터 매일 422 인데 본문을 안 읽어 이유를 몰랐다.
//   비정상 응답은 본문을 로그에 남기고, 네이버 제출 실패·네트워크 오류면 종료 코드 1 (배치의 다음 단계는 그대로 돈다).
//   OPS-15 (2026-12-16, PM 승인): 날짜만 넘기면 DB 가 UTC 자정(한국 09:00)으로 읽어 06:10 실행은 늘 0건이었고,
//   홈 1개만 보낸 요청은 네이버가 54회 모두 422 "Invalid urls" 로 거절했다 → 한국 자정 기준, 홈 제외, 0건이면 제출 생략.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST = 'review.shopping-log.com';
const ENDPOINTS = ['https://api.indexnow.org/indexnow', 'https://searchadvisor.naver.com/indexnow'];
const BATCH = 10000;   // IndexNow 1회 한도

/** --since 값 → PostgREST 조건. 날짜만 있으면 한국 자정으로 본다. 값이 없거나 날짜가 아니면 전체 제출로 새지 않게 멈춘다. */
export function sinceFilter(since) {
  if (Number.isNaN(Date.parse(since))) throw new Error(`--since 값이 날짜가 아님: ${since}`);
  const at = /^\d{4}-\d{2}-\d{2}$/.test(since) ? `${since}T00:00:00+09:00` : since;
  return `&built_at=gte.${encodeURIComponent(at)}`;
}

export const pageUrls = (ids) => ids.map((id) => `https://${HOST}/p/${id}/`);

export function batches(urls, size = BATCH) {
  const out = [];
  for (let j = 0; j < urls.length; j += size) out.push(urls.slice(j, j + size));
  return out;
}

async function fetchIds({ filter, env, fetchFn }) {
  const ids = [];
  for (let from = 0; ; from += 1000) {
    const q = `product_pages?published=eq.true&select=product_id${filter}&order=product_id`;
    const r = await fetchFn(`${env.SUPABASE_URL}/rest/v1/${q}`, { headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`product_pages 읽기 ${r.status}`);
    const rows = await r.json();
    for (const x of rows) ids.push(x.product_id);
    if (rows.length < 1000) return ids;
  }
}

// OPT-13 비교 페이지(build_vs.mjs 산출물). 서치어드바이저 수집 요청 목록에는 넣지 않는다 — IndexNow·사이트맵만.
export const vsUrls = (file) => (fs.existsSync(file) ? Object.values(JSON.parse(fs.readFileSync(file, 'utf8'))).map((v) => `https://${HOST}${v.href}`) : []);

/** 종료 코드를 돌려준다. extra = 상품 외에 함께 보낼 주소(비교 페이지) */
export async function run({ argv, env, key, extra = [], fetchFn = fetch, log = console.log }) {
  const i = argv.indexOf('--since');
  const filter = i >= 0 ? sinceFilter(argv[i + 1]) : '';
  const dry = argv.includes('--dry-run');
  const urls = [...extra, ...pageUrls(await fetchIds({ filter, env, fetchFn }))];
  if (dry) log(`[dry-run] 조건: ${filter ? decodeURIComponent(filter.slice(1)) : '전체'} · 대상 ${urls.length}개`);
  if (!urls.length) { log('새 상품 0건, 제출 생략'); return 0; }
  const payload = (urlList) => ({ host: HOST, key, keyLocation: `https://${HOST}/${key}.txt`, urlList });
  if (dry) {
    urls.slice(0, 3).forEach((u) => log(`  ${u}`));
    const summary = batches(urls).map((b) => ({ ...payload(b), urlList: `${b.length}개` }));
    log(`  요청 내용: ${JSON.stringify(summary).replaceAll(key, '<key>')}`);
    log(`  제출하지 않음 (보낼 곳 ${ENDPOINTS.map((e) => new URL(e).host).join(', ')})`);
    return 0;
  }
  let code = 0;
  for (const ep of ENDPOINTS) {
    let sent = 0;
    for (const b of batches(urls)) {
      sent += b.length;
      const tag = `IndexNow ${new URL(ep).host} ${sent}/${urls.length}`;
      try {
        const r = await fetchFn(ep, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload(b)) });
        log(`${tag} → ${r.status}`);
        if (r.ok) continue;
        const body = await r.text().catch((e) => `(본문 읽기 실패: ${e.message})`);
        log(`  응답 본문: ${body.replaceAll(key, '<key>').replace(/\s+/g, ' ').trim().slice(0, 500) || '(비어 있음)'}`);
        if (ep.includes('naver.com')) code = 1;
      } catch (e) {
        log(`${tag} → 네트워크 오류: ${e.cause?.code || e.message}`);
        code = 1;
      }
    }
  }
  return code;
}

// 직접 실행할 때만 돈다(테스트에서 불러올 때는 안 돎). 드라이브 문자 대소문자가 달라도 같은 파일로 본다.
const real = (p) => fs.realpathSync(p).toLowerCase();
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const key = fs.readFileSync(path.join(HERE, 'indexnow_key.txt'), 'utf8').trim();
  process.exitCode = await run({ argv: process.argv.slice(2), env: process.env, key, extra: vsUrls(path.join(HERE, '../public/_data/vs.json')) });
}
