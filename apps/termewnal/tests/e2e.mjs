import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const puppeteer = require(process.env.HALLMARK_PUPPETEER || '/tmp/hallmark-puppeteer/node_modules/puppeteer-core');

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME_PATH = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
};

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const fullPath = path.resolve(ROOT, rel);
      if (!fullPath.startsWith(ROOT) || !fs.existsSync(fullPath)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.setHeader('Content-Type', MIME[path.extname(fullPath)] || 'application/octet-stream');
      fs.createReadStream(fullPath).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` });
    });
  });
}

async function run() {
  const { srv, url } = await startServer();
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    const viewports = [
      { name: 'desktop-1920', width: 1920, height: 1080 },
      { name: 'desktop-1440', width: 1440, height: 900 },
      { name: 'desktop-1280', width: 1280, height: 800 },
      { name: 'laptop-1024', width: 1024, height: 768 },
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'mobile-375', width: 375, height: 812 },
      { name: 'mobile-320', width: 320, height: 568 },
    ];

    for (const vp of viewports) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await page.goto(url, { waitUntil: 'networkidle0' });
      await page.evaluate(async () => {
        for (const id of ['architecture', 'workspace', 'security', 'downloads']) {
          document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForNetworkIdle({ idleTime: 100, timeout: 2000 }).catch(() => {});
      const check = await page.evaluate(() => {
        const docEl = document.documentElement;
        const headerInner = document.querySelector('[data-header-inner]');
        const brokenImgs = [...document.querySelectorAll('img')]
          .filter((img) => {
            const panel = img.closest('[role="tabpanel"]');
            const panelVisible = !panel || !panel.hidden;
            return panelVisible && (!img.complete || img.naturalWidth === 0);
          })
          .map((img) => img.src);

        const missingTargets = [...document.querySelectorAll('a[href^="#"]')]
          .map((a) => a.getAttribute('href').slice(1))
          .filter((id) => id && !document.getElementById(id));

        const tbl = document.querySelector('.table-wrap')?.getBoundingClientRect();
        const gr = document.querySelector('.graphite')?.getBoundingClientRect();

        return {
          scrollW: docEl.scrollWidth,
          innerW: window.innerWidth,
          headerScrollW: headerInner ? Math.round(headerInner.scrollWidth) : 0,
          headerClientW: headerInner ? Math.round(headerInner.clientWidth) : 0,
          tableRight: tbl ? Math.round(tbl.right) : 0,
          graphiteRight: gr ? Math.round(gr.right) : 0,
          brokenImgs,
          missingTargets,
        };
      });

      assert.ok(
        check.scrollW <= check.innerW,
        `${vp.name} horizontal overflow: scrollWidth=${check.scrollW} > innerWidth=${check.innerW}`
      );
      assert.ok(
        check.graphiteRight <= check.tableRight + 1,
        `${vp.name} graphite right overshoot: graphiteRight=${check.graphiteRight} > tableRight=${check.tableRight}`
      );
      assert.ok(
        check.headerScrollW <= check.headerClientW + 1,
        `${vp.name} header overflow: ${check.headerScrollW} > ${check.headerClientW}`
      );
      assert.deepEqual(check.brokenImgs, [], `${vp.name} broken visible images`);
      assert.deepEqual(check.missingTargets, [], `${vp.name} missing hash targets`);
    }

    // Check switcher keyboard navigation + image load on all tabs at 1440x900
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(url, { waitUntil: 'networkidle0' });
    await page.focus('#tab-workspace');
    await page.keyboard.press('ArrowRight');
    await new Promise((r) => setTimeout(r, 150));

    const tab2 = await page.evaluate(() => {
      const sshPanel = document.getElementById('panel-ssh');
      const img = sshPanel?.querySelector('img');
      return {
        selected: document.getElementById('tab-ssh')?.getAttribute('aria-selected'),
        focusedId: document.activeElement?.id,
        panel1Hidden: document.getElementById('panel-workspace')?.hidden,
        panel2Hidden: sshPanel?.hidden,
        imgLoaded: Boolean(img && img.complete && img.naturalWidth > 0),
      };
    });
    assert.equal(tab2.selected, 'true');
    assert.equal(tab2.focusedId, 'tab-ssh');
    assert.equal(tab2.panel1Hidden, true);
    assert.equal(tab2.panel2Hidden, false);
    assert.equal(tab2.imgLoaded, true);

    await page.keyboard.press('End');
    assert.equal(await page.$eval('#tab-protocols', (el) => el.getAttribute('aria-selected')), 'true');
    await page.keyboard.press('Home');
    assert.equal(await page.$eval('#tab-workspace', (el) => el.getAttribute('aria-selected')), 'true');

    // Check copy button feedback (allow clipboard permission on localhost)
    const context = browser.defaultBrowserContext();
    await context.overridePermissions(url, ['clipboard-read', 'clipboard-write']);
    await page.locator('[data-copy-target="sha-manifest"]').scroll().catch(() => {});
    await page.$eval('[data-copy-target="sha-manifest"]', (el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }));
    const btnBefore = await page.$eval('[data-copy-target="sha-manifest"]', (el) => el.getBoundingClientRect().x);
    await page.click('[data-copy-target="sha-manifest"]');
    await new Promise((r) => setTimeout(r, 100));
    const btnAfter = await page.$eval('[data-copy-target="sha-manifest"]', (el) => el.getBoundingClientRect().x);
    assert.ok(Math.abs(btnBefore - btnAfter) <= 1, `Copy button shifted horizontally: ${btnBefore} -> ${btnAfter}`);
    const copyStatus = await page.$eval('[data-copy-status="sha-manifest"]', (el) => el.textContent.trim());
    assert.equal(copyStatus, 'Copied');

    // Check light/dark toggle persistence + idle dark captures
    await page.click('[data-theme-toggle]');
    await page.reload({ waitUntil: 'networkidle0' });
    const darkState = await page.evaluate(() => ({
      modeAttr: document.documentElement.dataset.mode,
      metaScheme: document.querySelector('meta[name="color-scheme"]')?.content,
      stored: localStorage.getItem('termewnal.mode'),
    }));
    assert.equal(darkState.modeAttr, 'dark');
    assert.equal(darkState.metaScheme, 'dark');
    assert.equal(darkState.stored, 'dark');

    await page.evaluate(() => window.scrollTo(0, 0));
    await new Promise((r) => setTimeout(r, 80));
    await page.screenshot({
      path: path.join(ROOT, '.hallmark/shots/index-1440-full-dark.png'),
      fullPage: true,
    });

    // Check mobile popover navigation & dark mobile shot
    await page.setViewport({ width: 375, height: 812 });
    await page.reload({ waitUntil: 'networkidle0' });
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await page.$eval('html', (el) => el.dataset.mode), 'dark');
    await page.screenshot({
      path: path.join(ROOT, '.hallmark/shots/index-375-dark.png'),
      fullPage: true,
    });

    await page.click('.menu-button');
    await new Promise((r) => setTimeout(r, 60));
    const popoverOpen = await page.$eval('#site-menu', (el) => el.matches(':popover-open'));
    assert.equal(popoverOpen, true);

    assert.deepEqual(errors, [], `Browser errors recorded: ${errors.join('; ')}`);
    console.log('E2E PASS: 7 viewports (320px..1920px), keyboard switcher, copy key, dark toggle persistence, mobile popover, 0 errors.');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
