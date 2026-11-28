const { test, expect } = require('@playwright/test');
const game = '/arcade/park-builder/';
const errorsByPage = new WeakMap();

test.beforeEach(async ({ page }) => {
  const errors = [];
  errorsByPage.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(game);
  await page.evaluate(() => {
    localStorage.removeItem('placesiwent-parkbuilder-alpha01');
    localStorage.removeItem('placesiwent-parkbuilder-empire-v1');
  });
  await page.reload();
  await expect(page.locator('#startScreen')).toBeVisible();
});
test.afterEach(async ({ page }) => {
  expect(errorsByPage.get(page), 'No uncaught game script errors').toEqual([]);
});

async function buyFirstPark(page) {
  await expect(page.locator('#buyLand')).toBeEnabled();
  await page.locator('#buyLand').click();
  await expect(page.locator('#startScreen')).toBeHidden();
}

test('new game starts in the land menu and simulation advances', async ({ page }) => {
  await expect(page.locator('header .version')).toHaveText(/^Alpha \d+\.\d+(?:\.\d+)?$/);
  await expect(page.locator('#resumePark')).toBeDisabled();
  await buyFirstPark(page);
  await expect(page.locator('#cash')).toContainText('20,000');
  await page.locator('#speed').click();
  await expect(page.locator('#day')).not.toHaveText('1', {timeout: 10000});
});

test('bank, publicity, staff and saving work with an empire park', async ({ page }) => {
  await buyFirstPark(page);
  await page.locator('#hireEntertainer').click();
  await expect(page.locator('#entertainerCount')).toHaveText('1');
  await page.locator('#takeLoan').click();
  await expect(page.locator('#loanBalance')).toContainText('5,000');
  await page.locator('#advertise').click();
  await expect(page.locator('#campaignDays')).toContainText('7');
  await page.locator('#save').click();
  await page.reload();
  await expect(page.locator('#resumePark')).toBeEnabled();
  await page.locator('#resumePark').click();
  await expect(page.locator('#loanBalance')).toContainText('5,000');
  await expect(page.locator('#entertainerCount')).toHaveText('1');
});

test('country and land choice affect the first purchase', async ({ page }) => {
  await page.locator('.countryPin').filter({hasText:'Japan'}).click();
  await page.locator('.landCard').filter({hasText:'Whispering Woods'}).click();
  await expect(page.locator('#landSummary')).toContainText('$9,800');
  await buyFirstPark(page);
  const park = await page.evaluate(() => window.PiwGameAdapters['park-builder'].exportSave());
  expect(park.countryId).toBe('japan');
  expect(park.landId).toBe('woodland');
  expect(park.cash).toBe(15200);
  expect(park.tiles.some(t => t && t.type === 'burger')).toBe(false);
});

test('two parks remain separate and can be switched', async ({ page }) => {
  await buyFirstPark(page);
  await page.locator('#mainMenu').click();
  await page.locator('#buyLand').click();
  await expect(page.locator('#cash')).toContainText('5,000');
  await page.locator('#mainMenu').click();
  await expect(page.locator('.empirePark')).toHaveCount(2);
  await page.locator('.empirePark button').click();
  await expect(page.locator('#cash')).toContainText('10,000');
});

test('rendering shops and larger rides produces no browser errors', async ({ page }, testInfo) => {
  await buyFirstPark(page);
  await page.evaluate(() => {
    const a=window.PiwGameAdapters['park-builder'];
    const s=JSON.parse(JSON.stringify(a.exportSave()));
    s.tiles[18*22+2]={type:'burger',condition:100,price:6,stock:30,stockCapacity:100,autoRestock:true};
    s.tiles[16*22+2]={type:'wheel',condition:100,price:5,reliability:100};
    s.tiles[16*22+3]={type:'footprint',anchorX:2,anchorY:16};
    s.tiles[17*22+2]={type:'footprint',anchorX:2,anchorY:16};
    s.tiles[17*22+3]={type:'footprint',anchorX:2,anchorY:16};
    a.importSave(s);
  });
  await page.waitForTimeout(500);
  const canvas=page.locator('#world');
  await expect(canvas).toBeVisible();
  const painted=await canvas.evaluate(c=>{const d=c.getContext('2d').getImageData(c.width/2|0,c.height/2|0,1,1).data;return d[3]>0});
  expect(painted).toBe(true);
  await testInfo.attach('park-render', {body:await page.screenshot(),contentType:'image/png'});
});

test('saved guests off the road rejoin a connected walkway', async ({ page }) => {
  await buyFirstPark(page);
  await page.evaluate(() => {
    const a=window.PiwGameAdapters['park-builder'];
    const s=JSON.parse(JSON.stringify(a.exportSave()));
    s.peeps=[{x:13,y:13,fromX:13,fromY:13,toX:13,toY:13,progress:1,activity:'exploring',target:null,color:'#f6c96c'}];
    a.importSave(s);
  });
  await expect.poll(async()=>page.evaluate(()=>{
    const p=window.PiwGameAdapters['park-builder'].exportSave().peeps[0];
    return p && p.toX===1 && p.toY>=17 && p.toY<=21;
  }),{timeout:4000}).toBeTruthy();
});

test('guests leave a queue when a stand closes or runs out of stock', async ({ page }) => {
  await buyFirstPark(page);
  await page.evaluate(() => {
    const a=window.PiwGameAdapters['park-builder'];
    const s=JSON.parse(JSON.stringify(a.exportSave()));
    s.tiles[18*22+2]={type:'burger',condition:100,price:6,stock:0,autoRestock:false};
    s.peeps=[{x:1,y:18,fromX:1,fromY:18,toX:1,toY:18,progress:1,activity:'queue',target:[2,18],wait:6,color:'#f6c96c'}];
    a.importSave(s);
  });
  await expect.poll(async()=>page.evaluate(()=>{
    const p=window.PiwGameAdapters['park-builder'].exportSave().peeps[0];
    return p && p.activity==='exploring' && p.target===null;
  }),{timeout:4000}).toBeTruthy();
});

test('importing an account save changes the active empire park', async ({ page }) => {
  await buyFirstPark(page);
  await page.evaluate(()=>{
    const a=window.PiwGameAdapters['park-builder'];
    const s=JSON.parse(JSON.stringify(a.exportSave()));
    s.cash=12345;
    a.importSave(s);
  });
  await expect(page.locator('#cash')).toContainText('12,345');
  await page.locator('#save').click();
  await page.reload();
  await page.locator('#resumePark').click();
  await expect(page.locator('#cash')).toContainText('12,345');
});

test('reset removes every local park and disables continuing on reload', async ({ page }) => {
  await buyFirstPark(page);
  await page.locator('#mainMenu').click();
  await page.locator('#buyLand').click();
  await page.locator('#mainMenu').click();
  await expect(page.locator('.empirePark')).toHaveCount(2);
  await page.locator('#resetPlaythroughs').click();
  await expect(page.locator('.empirePark')).toHaveCount(0);
  await expect(page.locator('#resumePark')).toBeDisabled();
  expect(await page.evaluate(()=>[
    localStorage.getItem('placesiwent-parkbuilder-alpha01'),
    localStorage.getItem('placesiwent-parkbuilder-empire-v1')
  ])).toEqual([null,null]);
  await page.reload();
  await expect(page.locator('#resumePark')).toBeDisabled();
});

test('music starts disabled and can change track without autoplay', async ({page})=>{
  await buyFirstPark(page);
  await expect(page.locator('#musicToggle')).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('#musicVolume')).toHaveValue('45');
  await page.locator('#musicStyle').click();
  await expect(page.locator('#musicStyle')).toContainText('Promenade');
});

test('research, suppliers and financial charts are present',async ({page})=>{
  await buyFirstPark(page);
  await page.locator('#premiumSupplier').click();
  await expect(page.locator('#supplierName')).toContainText('Golden Goods');
  await expect(page.locator('#financeChart')).toHaveAttribute('width','300');
  await expect(page.locator('#performanceReport')).toContainText('Queue walkouts:');
});
