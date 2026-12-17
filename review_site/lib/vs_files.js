// OPT-13 비교 페이지 산출물 쓰기·정리 — scripts/build_vs.mjs 전용(화면 함수에서는 부르지 않는다).
//   지우는 곳은 review_site/public 아래 vs/ · _data/vs.json · _redirects(첫 줄이 MARK 인 것만) 세 곳으로 고정. 먼저 전부 검사하고, 예상 밖의 것이 하나라도
//   있으면 아무것도 지우지 않고 오류를 낸다. 통째 삭제(recursive) 없이 우리가 만든 파일만 하나씩 지운다.
import fs from 'node:fs';
import path from 'node:path';
import { catHref } from './render.js';

const MARK = '# OPT-13 build_vs.mjs';

// 어제 파일을 지킬 이유(없으면 ''). 12/13: 고정 300의 절반과 비교하면 정상 감소 뒤에도 옛 파일이 계속 남는다.
//   공개가 내려간 것이 행으로 확인된 짝은 정상 감소로 보고, 행이 안 왔거나 값이 빈 짝(unknown)만 직전 쪽 수(prev)와 견준다.
export const keepReason = ({ made, unknown, prev }) => (made === 0 ? '만든 쪽 0' : unknown * 2 >= prev ? `상태를 확인 못 한 짝 ${unknown} — 직전 ${prev}쪽의 절반 이상` : '');

// 내려간 실험군 짝 → 그 분류 /c/ 로 302(되살아날 수 있어 301 아님, PM 12/13). 공개 상품이 있는 분류(cats.json)일 때만, 아니면 줄을 안 만들어 404.
export function redirectLines(gone, tree) {
  const has = (cats) => { let k = tree; return cats.every((c) => { const n = k && Object.hasOwn(k, c) ? k[c] : null; k = n?.k; return n && !c.includes('·'); }); };
  return gone.flatMap(({ href, paths }) => {
    const cats = paths.filter(Boolean).map((p) => p.split('>')).find(has);
    return cats ? [`${href} ${catHref(cats)} 302`] : [];
  });
}

const stat = (p) => fs.lstatSync(p, { throwIfNoEntry: false });   // 링크·정션은 따라가지 않는다

function plan(pub) {
  const bad = (m) => { throw new Error(`예상과 다른 경로 — 지우지 않음: ${m}`); };
  if (!path.isAbsolute(pub) || path.basename(pub) !== 'public' || path.basename(path.dirname(pub)) !== 'review_site' || !stat(path.join(pub, '_routes.json'))?.isFile()) bad(pub);
  for (const d of [pub, path.join(pub, '_data')]) if (stat(d) && !stat(d).isDirectory()) bad(d);
  const files = [], dirs = [], root = path.join(pub, 'vs'), json = path.join(pub, '_data', 'vs.json');
  if (stat(root)) {
    if (!stat(root).isDirectory()) bad(root);
    for (const n of fs.readdirSync(root)) {
      const p = path.join(root, n), s = stat(p);
      if (s.isFile() && (n === '404.html' || n === 'sitemap.xml')) { files.push(p); continue; }
      if (!s.isDirectory() || !/^\d+-\d+$/.test(n)) bad(p);
      for (const f of fs.readdirSync(p)) { const q = path.join(p, f); if (f !== 'index.html' || !stat(q).isFile()) bad(q); files.push(q); }
      dirs.push(p);
    }
    dirs.push(root);
  }
  if (stat(json)) { if (!stat(json).isFile()) bad(json); files.push(json); }
  const redir = path.join(pub, '_redirects');
  if (stat(redir)) { if (!stat(redir).isFile() || !fs.readFileSync(redir, 'utf8').startsWith(MARK)) bad(redir); files.push(redir); }
  return { files, dirs };
}

export function cleanVs(pub, { dry = false } = {}) {
  const { files, dirs } = plan(pub);
  if (!dry) { files.forEach((f) => fs.unlinkSync(f)); dirs.forEach((d) => fs.rmdirSync(d)); }
  return { files: files.length, dirs: dirs.length };
}

// pages = [{ href: '/vs/A-B/', html }], redirects = redirectLines() 결과
export function writeVs(pub, { pages, notFound, sitemap, links, redirects = [] }) {
  cleanVs(pub);
  for (const p of pages) {
    fs.mkdirSync(path.join(pub, p.href), { recursive: true });
    fs.writeFileSync(path.join(pub, p.href, 'index.html'), p.html);
  }
  fs.writeFileSync(path.join(pub, 'vs', '404.html'), notFound);
  fs.writeFileSync(path.join(pub, 'vs', 'sitemap.xml'), sitemap);
  fs.mkdirSync(path.join(pub, '_data'), { recursive: true });
  fs.writeFileSync(path.join(pub, '_data', 'vs.json'), JSON.stringify(links));
  if (redirects.length) fs.writeFileSync(path.join(pub, '_redirects'), `${[MARK, ...redirects].join('\n')}\n`);
}
