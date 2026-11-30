// E2E ciblé : tableau de bord de maintenance Sagas dans la console admin.
// Artefacts : captures desktop/tablette/mobile + rapport JSON reproductible.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';

const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/seasonal-e2e-runtime/node_modules';
const { chromium } = createRequire(path.join(runtimeModules, 'noop.js'))('playwright-core');

const repo = process.cwd();
const artifactRoot = path.join(repo, 'docs/audits/saga-catalogue-quality/e2e');
const reportPath = path.join(artifactRoot, 'saga-maintenance-admin-report.json');
await fs.mkdir(artifactRoot, { recursive: true });

const dist = path.join(repo, 'dist');
await fs.access(path.join(dist, 'index.html'));
const snapshot = JSON.parse(await fs.readFile(
  path.join(repo, 'docs/saga-universe/audit/saga-maintenance-snapshot.json'),
  'utf8',
));

const getFreePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});
const port = await getFreePort();
const origin = `http://127.0.0.1:${port}`;
const preview = spawn(process.execPath, [
  path.join(repo, 'node_modules/vite/bin/vite.js'),
  'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], {
  cwd: repo,
  env: { ...process.env, VITE_SITE_URL: origin },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let previewLog = '';
preview.stdout.on('data', (chunk) => { previewLog += chunk.toString(); });
preview.stderr.on('data', (chunk) => { previewLog += chunk.toString(); });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitForPreview = async () => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (preview.exitCode !== null) throw new Error(`vite preview terminé : ${previewLog.slice(-1000)}`);
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* pas encore prêt */ }
    await sleep(100);
  }
  throw new Error(`vite preview invariant : ${previewLog.slice(-1000)}`);
};

const browser = await chromium.launch({
  executablePath: process.env.SAGAS_E2E_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const results = [];
const consoleErrors = [];

const withPage = async (name, viewport, run) => {
  const context = await browser.newContext({ viewport, locale: 'fr-FR' });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${name}: ${message.text()}`);
  });
  await page.addInitScript(() => localStorage.setItem('auth_token', 'valid-admin'));
  await page.route('**/api/admin/check', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      success: true,
      admin: { role: 'admin', userId: 'e2e-admin', userType: 'admin', adminId: 1 },
    }),
  }));
  let currentSnapshot = snapshot;
  const state = { decisionRequest: null };
  await page.route('**/api/admin/sagas/maintenance', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, snapshot: currentSnapshot, generatedAt: currentSnapshot.updatedAt }),
  }));
  await page.route('**/api/admin/sagas/maintenance/decision', async (route) => {
    const decision = route.request().postDataJSON();
    state.decisionRequest = decision;
    const next = structuredClone(currentSnapshot);
    const list = decision.scope === 'missingWorks' ? next.missingWorks : next.suggestions;
    const target = list.find((entry) => entry.key === decision.key && entry.slug === decision.slug);
    assert.ok(target, 'décision E2E ciblant une entrée présente');
    target.status = decision.status;
    next.history.push({
      at: new Date().toISOString(),
      slug: decision.slug,
      kind: 'validation',
      message: `Décision ${decision.status} enregistrée par e2e-admin pour ${decision.key} [${decision.scope}]`,
    });
    currentSnapshot = next;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, snapshot: next, generatedAt: next.updatedAt }),
    });
  });
  try {
    return await run(page, state);
  } finally {
    await context.close();
  }
};

try {
  await waitForPreview();
  const desktopFlow = await withPage('desktop', { width: 1440, height: 900 }, async (page, state) => {
    await page.goto(`${origin}/admin?section=sagas-maintenance`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="admin-saga-maintenance"]').waitFor({ timeout: 30000 });
    await page.screenshot({ path: path.join(artifactRoot, 'saga-maintenance-desktop.png'), fullPage: true });
    const stats = await page.locator('[data-testid^="admin-saga-stat-"]').allInnerTexts();
    const rows = await page.locator('[data-testid="admin-saga-suggestion"]').count();
    results.push({ viewport: '1440x900', stats, rows });
    assert.ok(stats.length >= 6, 'compteurs affichés');
    assert.ok(stats.some((value) => value.includes('603')), 'base protégée 603 œuvres affichée');

    await page.locator('[data-testid="admin-saga-filter-status"]').selectOption('review');
    const reviewRows = await page.locator('[data-testid="admin-saga-suggestion"]').count();
    assert.equal(reviewRows, snapshot.suggestions.filter((item) => item.status === 'review').length);
    await page.screenshot({ path: path.join(artifactRoot, 'saga-maintenance-filter-review.png'), fullPage: true });

    await page.locator('[data-testid="admin-saga-filter-status"]').selectOption('rejected');
    const rejectedRows = await page.locator('[data-testid="admin-saga-suggestion"]').count();
    assert.equal(rejectedRows, snapshot.suggestions.filter((item) => item.status === 'rejected').length);

    await page.locator('[data-testid="admin-saga-filter-status"]').selectOption('all');
    await page.locator('[data-testid="admin-saga-filter-media"]').selectOption('tv');
    const tvRows = await page.locator('[data-testid="admin-saga-suggestion"]').count();
    assert.equal(tvRows, snapshot.suggestions.filter((item) => item.mediaType === 'tv').length);

    await page.locator('[data-testid="admin-saga-filter-media"]').selectOption('all');
    await page.locator('[data-testid="admin-saga-refresh"]').click();
    await page.locator('[data-testid="admin-saga-maintenance"]').waitFor();
    await page.screenshot({ path: path.join(artifactRoot, 'saga-maintenance-before-decision.png'), fullPage: true });

    const reviewRow = page.locator('tr[data-testid="admin-saga-suggestion"]:has([data-status="review"])').first();
    const targetKey = (await reviewRow.locator('code').innerText()).trim();
    await reviewRow.locator('[data-testid="admin-saga-decision-note"]').fill('Rejet E2E : doublon documenté');
    await reviewRow.locator('[data-testid="admin-saga-decision-reject"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rejeter' }).click();
    await page.locator('[data-testid="admin-saga-action-notice"]').waitFor();
    const notice = await page.locator('[data-testid="admin-saga-action-notice"]').innerText();
    const historyTop = await page.locator('[data-testid="admin-saga-history"] li').first().innerText();
    const decidedRow = page.locator('tr[data-testid="admin-saga-suggestion"]')
      .filter({ hasText: targetKey });
    await page.screenshot({ path: path.join(artifactRoot, 'saga-maintenance-after-decision.png'), fullPage: true });
    assert.match(notice, /historique/i);
    assert.match(historyTop, /validation|Décision rejected/i);
    assert.equal(await decidedRow.locator('[data-status="rejected"]').count(), 1);
    const suggestionDecisionRequest = state.decisionRequest;

    const missingRow = page.locator('li[data-testid="admin-saga-missing"]:has([data-status="review"])').first();
    const missingKey = (await missingRow.locator('code').innerText()).trim();
    await missingRow.locator('[data-testid="admin-saga-missing-note"]').fill('Confirmation E2E ciblée');
    await missingRow.locator('[data-testid="admin-saga-missing-confirm"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="admin-saga-history"] li')
      ?.textContent?.includes('[missingWorks]'));
    const missingNotice = await page.locator('[data-testid="admin-saga-action-notice"]').innerText();
    const missingHistoryTop = await page.locator('[data-testid="admin-saga-history"] li').first().innerText();
    const decidedMissingRow = page.locator('li[data-testid="admin-saga-missing"]')
      .filter({ hasText: missingKey });
    await page.screenshot({ path: path.join(artifactRoot, 'saga-maintenance-after-missing-decision.png'), fullPage: true });
    assert.match(missingNotice, /historique/i);
    assert.match(missingHistoryTop, /Décision confirmed.*\[missingWorks\]/i);
    assert.equal(await decidedMissingRow.locator('[data-status="confirmed"]').count(), 1);
    return {
      decisionRequest: suggestionDecisionRequest,
      missingDecisionRequest: state.decisionRequest,
      targetKey,
      missingKey,
      notice,
      historyTop,
      missingNotice,
      missingHistoryTop,
    };
  });

  for (const [name, viewport] of [
    ['laptop', { width: 1024, height: 768 }],
    ['tablet', { width: 768, height: 1024 }],
    ['mobile', { width: 390, height: 844 }],
  ]) {
    await withPage(name, viewport, async (page) => {
      await page.goto(`${origin}/admin?section=sagas-maintenance`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-testid="admin-saga-maintenance"]').waitFor({ timeout: 30000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.screenshot({ path: path.join(artifactRoot, `saga-maintenance-${name}.png`), fullPage: true });
      results.push({ viewport: `${viewport.width}x${viewport.height}`, overflow });
      assert.ok(overflow <= 1, `${name}: aucun débordement horizontal`);
    });
  }

  const appSource = await fs.readFile(path.join(repo, 'API/Mainapi/app.js'), 'utf8');
  const routeSource = await fs.readFile(path.join(repo, 'API/Mainapi/routes/adminSagaMaintenance.js'), 'utf8');
  await fs.writeFile(reportPath, `${JSON.stringify({
    command: 'node tests/sagaMaintenanceAdmin.browser.mjs',
    prerequisites: ['npm run build', 'snapshot de maintenance présent'],
    data: 'snapshot réel lu depuis docs/saga-universe/audit/saga-maintenance-snapshot.json',
    staticChecks: {
      routeMounted: appSource.includes("app.use('/api/admin/sagas', require('./routes/adminSagaMaintenance'))"),
      serverAuthorization: routeSource.includes('router.use(isAdmin)'),
      decisionRoute: routeSource.includes("router.post('/maintenance/decision'"),
      noStore: routeSource.includes("res.set('Cache-Control', 'no-store')"),
      scopedDecision: routeSource.includes('scope: body.scope'),
      noPublicRoute: !appSource.includes("app.use('/sagas/maintenance'"),
    },
    decisionFlow: desktopFlow,
    results,
    consoleErrors,
  }, null, 2)}\n`);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}

assert.deepEqual(consoleErrors, [], 'aucune erreur console');
process.stdout.write(`${JSON.stringify({ results, reportPath }, null, 2)}\n`);
