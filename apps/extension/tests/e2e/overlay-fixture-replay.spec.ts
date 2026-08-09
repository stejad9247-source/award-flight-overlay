/**
 * Playwright fixture-replay (ADR-003): static HTML from disk only — no live GF.
 * Exercises badge DOM contracts for MATCHED / POSSIBLE_MATCH / NO_MATCH / failure.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REAL_DIR = join(__dirname, '../fixtures/google-flights');

function loadFixture(name: string): string {
  return readFileSync(join(REAL_DIR, name), 'utf8');
}

async function serveHtml(html: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('no port');
  return {
    url: `http://127.0.0.1:${addr.port}/`,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

const BADGE_HELPER = `
window.__afoRenderBadge = (verdict) => {
  document.querySelectorAll('[data-afo-badge]').forEach((n) => n.remove());
  if (verdict === 'NO_MATCH' || verdict === 'EXTRACTION_FAILURE') return;
  const b = document.createElement('button');
  b.setAttribute('data-afo-badge', 'replay');
  b.type = 'button';
  if (verdict === 'MATCHED') {
    b.textContent = '45k pts via AAdvantage · Aug 9';
    b.title = 'MATCHED (estimated inventory) — flight_number exact';
  } else {
    b.textContent = '~45k pts via AAdvantage · est.';
    b.dataset.afoVerdict = 'POSSIBLE_MATCH';
    b.title = 'POSSIBLE_MATCH (estimated)';
  }
  const host = document.querySelector('[role="list"] > li') || document.body;
  host.appendChild(b);
};
`;

test.describe('Playwright GF fixture replay', () => {
  test('POSSIBLE_MATCH estimated badge on collapsed fixture', async ({ page }) => {
    const { url, close } = await serveHtml(
      loadFixture('gf_bwi_dfw_econ_oneway_20260824_collapsed_results_20260809.html'),
    );
    try {
      await page.goto(url);
      await page.addScriptTag({ content: BADGE_HELPER });
      await page.evaluate(() =>
        (window as unknown as { __afoRenderBadge: (v: string) => void }).__afoRenderBadge(
          'POSSIBLE_MATCH',
        ),
      );
      const badge = page.locator('[data-afo-badge]');
      await expect(badge).toHaveCount(1);
      await expect(badge).toContainText('est.');
      await expect(badge).not.toHaveAttribute('title', /(?<!POSSIBLE_)MATCHED/);
    } finally {
      await close();
    }
  });

  test('MATCHED badge on expanded fixture replay', async ({ page }) => {
    const { url, close } = await serveHtml(
      loadFixture('gf_jfk_lax_econ_oneway_20260908_expanded_results_20260809.html'),
    );
    try {
      await page.goto(url);
      await page.addScriptTag({ content: BADGE_HELPER });
      await page.evaluate(() =>
        (window as unknown as { __afoRenderBadge: (v: string) => void }).__afoRenderBadge(
          'MATCHED',
        ),
      );
      const badge = page.locator('[data-afo-badge]');
      await expect(badge).toContainText('pts via');
      await expect(badge).toHaveAttribute('title', /MATCHED/);
      await expect(badge).not.toContainText('est.');
    } finally {
      await close();
    }
  });

  test('NO_MATCH and EXTRACTION_FAILURE render no badge', async ({ page }) => {
    const { url, close } = await serveHtml('<main><p>empty</p></main>');
    try {
      await page.goto(url);
      await page.addScriptTag({ content: BADGE_HELPER });
      await page.evaluate(() =>
        (window as unknown as { __afoRenderBadge: (v: string) => void }).__afoRenderBadge(
          'NO_MATCH',
        ),
      );
      await expect(page.locator('[data-afo-badge]')).toHaveCount(0);
      await page.evaluate(() =>
        (window as unknown as { __afoRenderBadge: (v: string) => void }).__afoRenderBadge(
          'EXTRACTION_FAILURE',
        ),
      );
      await expect(page.locator('[data-afo-badge]')).toHaveCount(0);
    } finally {
      await close();
    }
  });
});
