@echo off
rem review.shopping-log.com daily: rebuild product_pages (price, sale end) - deploy - IndexNow - exposure probe
rem PUBLISH_WAVE = published range (1=top 5000 by reviews, 2=reviews 100+, 3=all)
setlocal
set PUBLISH_WAVE=3
set ENVFILE=D:\shopping_connect\packages\.env
set LOG=D:\shopping_connect\web_doc\review_site\daily.log
cd /d D:\shopping_connect\web_doc
echo ==== %DATE% %TIME% >> "%LOG%"
rem CONV-07 (2026-12-29): pull first, so last night's posts get product_facts today. Keep the pull below.
git pull --ff-only -q >> "%LOG%" 2>&1
node --env-file=%ENVFILE% review_site\scripts\build_product_pages.mjs --publish-wave %PUBLISH_WAVE% >> "%LOG%" 2>&1 || goto :eof
rem main site product cards read src/data/product_facts.json - push it ([skip ci]: next publish build picks it up)
git pull --ff-only -q >> "%LOG%" 2>&1
rem OPT-23/TASK-051 (2026-12-19): guide prices + sale end (OFF) for main-site guides, DB read only. AFTER git pull. On failure the old file stays (no goto).
node --env-file=%ENVFILE% scripts\build_guide_prices.mjs >> "%LOG%" 2>&1
if exist src\data\guide_prices.json git add src/data/guide_prices.json
git add src/data/product_facts.json
rem OPT-33/TASK-057 (2026-12-21): sale-end (OFF) ids of blog products, written by build_product_pages. Separate add.
if exist src\data\off_products.json git add src/data/off_products.json
rem REV-06 (2026-12-12): price_history.json = append-only price history, same commit. Separate add: a missing file must not block product_facts.
if exist src\data\price_history.json git add src/data/price_history.json
git diff --cached --quiet || (git commit -q -m "data: product_facts+guide_prices %DATE% [skip ci]" && git push -q origin main) >> "%LOG%" 2>&1
cd /d D:\shopping_connect\web_doc\review_site
rem OPT-13 /vs/ compare pages: static files, on failure yesterday's files stay (keep this line AFTER git pull)
node --env-file=%ENVFILE% scripts\build_vs.mjs >> "%LOG%" 2>&1
rem OPT-26 (2026-12-19): static /rss.xml (latest 150), no CF function. On failure yesterday's rss.xml stays.
node --env-file=%ENVFILE% scripts\build_rss.mjs >> "%LOG%" 2>&1
for /f "usebackq tokens=1,* delims==" %%a in (`findstr /b "CLOUDFLARE_API_TOKEN= CLOUDFLARE_ACCOUNT_ID=" "%ENVFILE%"`) do set "%%a=%%b"
call npx wrangler pages deploy --branch main --commit-dirty=true >> "%LOG%" 2>&1
node --env-file=%ENVFILE% scripts\indexnow.mjs --since %DATE:~0,4%-%DATE:~5,2%-%DATE:~8,2% >> "%LOG%" 2>&1
node --env-file=%ENVFILE% scripts\exposure_probe.mjs --n 50 >> "%LOG%" 2>&1
