import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'fs';

const outDir = './screenshots';
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();

// Desktop grid
const page1 = await browser.newPage({ viewport: { width: 1440, height: 1600 } });
await page1.goto('http://localhost:4182', { waitUntil: 'networkidle' });
await page1.waitForTimeout(1200);
await page1.screenshot({ path: outDir + '/grid-desktop.png', fullPage: false });
await page1.close();

// Mobile grid  
const page2 = await browser.newPage({ viewport: { width: 390, height: 1700 } });
await page2.goto('http://localhost:4182', { waitUntil: 'networkidle' });
await page2.waitForTimeout(1200);
await page2.screenshot({ path: outDir + '/grid-mobile.png', fullPage: false });
await page2.close();

// Mobile filters
const page3 = await browser.newPage({ viewport: { width: 390, height: 900 } });
await page3.goto('http://localhost:4182', { waitUntil: 'networkidle' });
await page3.waitForTimeout(800);
const filterBtn = await page3.$('button:has-text("Filtrele")');
if (filterBtn) {
  await filterBtn.click();
  await page3.waitForTimeout(500);
}
await page3.screenshot({ path: outDir + '/filters-mobile.png', fullPage: false });
await page3.close();

await browser.close();
console.log('Screenshots created');
