// Window creation order is not window identity. Never use firstWindow as main.
export async function shellWindow(app, compact, timeout = 25000) {
  const matches = url => {
    const parsed = new URL(url);
    return parsed.protocol === 'file:' && parsed.pathname.endsWith('/desktop/index.html') &&
      parsed.hash === (compact ? '#panel' : '');
  };
  const page = await new Promise((resolve, reject) => {
    const pending = new Set();
    const finish = (error, page) => {
      clearTimeout(timer);
      app.off('window', watch);
      error ? reject(error) : resolve(page);
    };
    const watch = page => {
      if (pending.has(page)) return;
      pending.add(page);
      page.waitForURL(matches, { timeout, waitUntil: 'domcontentloaded' })
        .then(() => finish(null, page), () => {});
    };
    const timer = setTimeout(() => finish(new Error(`Missing ${compact ? 'panel' : 'main'} shell; URLs: ${app.windows().map(p => p.url()).join(', ')}`)), timeout);
    app.on('window', watch);
    for (const page of app.windows()) watch(page);
  });
  // Handler installation occurs synchronously before the initial draw. Do not
  // wait for the expected hidden value: the assertion must still catch bad UI.
  await page.waitForFunction(() => typeof document.querySelector('#swap')?.onclick === 'function');
  return page;
}

export async function shellIdentity(app, page, label) {
  console.log('SMOKE_WINDOW', JSON.stringify({ label,
    selected: await page.evaluate(() => ({ url: location.href, readyState: document.readyState,
      initialized: typeof document.querySelector('#swap')?.onclick === 'function',
      swap: { hidden: document.querySelector('#swap').hidden, text: document.querySelector('#swap').textContent },
      heading: document.querySelector('h1')?.textContent })),
    windows: await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => ({
      id: w.id, url: w.webContents.getURL(), visible: w.isVisible(), loading: w.webContents.isLoading()
    }))) }));
}
