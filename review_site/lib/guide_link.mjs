// GROW-03 (TASK-087, 2027-01-01 PM 지시 · REV-15b 대표 승인 12/30 09:56): 상품 → 같은 품목 비교 가이드 연결(빌드 전용).
//   규칙은 TASK-072 트랙 D 3절: ① 가이드에 실린 상품 ② 상품명이 세부 가이드 검색어와 맞음 ③ 분류 이름 그대로의 가이드.
//   한 단계 위 분류에만 있는 가이드·다른 품목 가이드로는 보내지 않는다(null) — 엉뚱한 비교로 보내느니 카드를 안 낸다.
//   ②·③ 은 분류 경로 전체가 같을 때만 본다(최하위 이름만 같은 다른 분류 — 예: 여러 곳의 "기타" — 를 막는다).
//   가이드가 실리는 호스트는 src/lib/site.ts SUB_SITES·ownerOf 와 같은 규칙이다(.ts 라 못 불러와 복제 — 바꾸면 build_product_pages.mjs 의 SUB_HOSTS 까지 셋 다).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROMO_EXCLUDED_GUIDES } from '../../src/lib/guide-promo.mjs';
import { ALLOWED_GUIDE_RE } from './guide_card.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SUB_HOSTS = [
  { tops: ['디지털/가전'], host: 'digital.shopping-log.com' },
  { tops: ['식품'], host: 'food.shopping-log.com' },
  { tops: ['화장품/미용', '패션의류', '패션잡화'], since: '2026-11-09', host: 'style.shopping-log.com' },
  { tops: ['출산/육아', '여가/생활편의'], since: '2026-11-09', host: 'family.shopping-log.com' },
  { tops: ['스포츠/레저', '가구/인테리어'], since: '2026-11-09', host: 'life.shopping-log.com' },
];
const catOf = (c) => String(c || '').split('>').map((s) => s.trim()).filter(Boolean);
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

export function guideUrl(id, category, pubDate) {
  const top = catOf(category)[0] || '';
  const sub = SUB_HOSTS.find((s) => s.tops.includes(top) && (!s.since || String(pubDate || '') >= s.since));
  return `https://${sub ? sub.host : 'shopping-log.com'}/guide/${id}/`;
}

/** 가이드 md 머리말에서 필요한 칸만 읽는다(따옴표 값 한 줄 + products 묶음의 productId) */
export function parseGuide(text) {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] || '';
  const val = (k) => { const m = new RegExp(`^${k}:\\s*"?(.*?)"?\\s*$`, 'm').exec(head); return m ? m[1].replace(/\\"/g, '"') : ''; };
  const block = /^products:\s*\r?\n((?:[ \t-].*\r?\n?)*)/m.exec(head)?.[1] || '';
  const products = [...block.matchAll(/productId:\s*"?(\d+)"?/g)].map((m) => m[1]);
  return { title: val('title'), query: val('query'), category: val('category'), pubDate: val('pubDate'), products };
}

/**
 * 살아 있는 가이드 인덱스. 조건: 판매 중(guide_prices.json status=ON) 상품 3개 이상, 제외 목록(guide-promo.mjs)에 없음, 주소가 허용 형식.
 * @returns {{ byProduct: Map, narrow: Map, byLeaf: Map, size: number }}
 */
export function buildGuideIndex(guidesDir = path.join(ROOT, 'src/content/guides'), guidePrices = null, excludeSlugs = PROMO_EXCLUDED_GUIDES) {
  const prices = guidePrices || JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/guide_prices.json'), 'utf8'));
  const idx = { byProduct: new Map(), narrow: new Map(), byLeaf: new Map(), size: 0 };
  const better = (a, b) => !a || b.count > a.count || (b.count === a.count && b.pubDate > a.pubDate);
  for (const f of fs.readdirSync(guidesDir).filter((x) => x.endsWith('.md')).sort()) {
    const id = f.slice(0, -3).toLowerCase();
    if (excludeSlugs.has(id)) continue;
    const g = parseGuide(fs.readFileSync(path.join(guidesDir, f), 'utf8'));
    const cats = catOf(g.category);
    const on = g.products.filter((p) => prices[p]?.status === 'ON');
    const url = guideUrl(id, g.category, g.pubDate);
    if (on.length < 3 || !g.title || !g.query || !cats.length || !ALLOWED_GUIDE_RE.test(url)) continue;
    const entry = { url, title: g.title, query: g.query, count: on.length, pubDate: g.pubDate };
    idx.size++;
    for (const p of on) if (better(idx.byProduct.get(p), entry)) idx.byProduct.set(p, entry);
    const catPath = cats.join('>');
    if (norm(g.query) === norm(cats[cats.length - 1])) { if (better(idx.byLeaf.get(catPath), entry)) idx.byLeaf.set(catPath, entry); }
    else (idx.narrow.get(catPath) || idx.narrow.set(catPath, []).get(catPath)).push({ ...entry, key: norm(g.query) });
  }
  // 세부 검색어는 긴 것부터 본다("텐트"보다 "경량텐트"가 먼저)
  for (const list of idx.narrow.values()) list.sort((a, b) => b.key.length - a.key.length || b.count - a.count);
  return idx;
}

const pick = (e, step) => (e ? { url: e.url, title: e.title, query: e.query, count: e.count, ...(step ? { step } : {}) } : null);

/**
 * @param {{ product_id: string|number, name?: string, cat_path?: string }} product
 * @param {ReturnType<typeof buildGuideIndex>} idx
 * @param {{ withStep?: boolean }} [opt] withStep 은 집계용(어느 단계로 붙었는지) — data.guide 에는 넣지 않는다
 * @returns {{ url: string, title: string, query: string, count: number } | null}
 */
export function matchGuideForProduct(product, idx, { withStep = false } = {}) {
  const hit = idx.byProduct.get(String(product.product_id));
  if (hit) return pick(hit, withStep && 1);
  const catPath = catOf(product.cat_path).join('>');
  if (!catPath) return null;
  // ② 상품명의 한 낱말이 세부 검색어와 똑같을 때만(낱말 일부가 겹치는 것은 다른 품목일 수 있어 안 붙인다)
  const words = new Set(String(product.name || '').split(/[\s\[\]()\/,·+_|]+/).map(norm).filter(Boolean));
  const narrow = (idx.narrow.get(catPath) || []).find((g) => words.has(g.key));
  if (narrow) return pick(narrow, withStep && 2);
  // ③ "기타…" 분류는 여러 품목이 섞인 묶음이라 분류 이름만으로는 붙이지 않는다(1/1 실측: 폴드 힌지 커버 → 스마트태그·카드지갑 가이드)
  if (/^기타/.test(catPath.split('>').pop())) return null;
  return pick(idx.byLeaf.get(catPath), withStep && 3);
}
