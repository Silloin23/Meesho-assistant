/**
 * background.js — Manifest V3 Service Worker
 * Coordinates multi-account switching (with OTP/CAPTCHA pause & resume),
 * order scraping, cross-account waterfall allocation, selective download,
 * and chrome.downloads post-download verification.
 */

const TAB_DISPLAY_NAMES = {
  on_hold: 'On Hold',
  pending: 'Pending',
  ready_to_ship: 'Ready to Ship'
};

const TAB_SLUGS = {
  on_hold: 'hold',
  pending: 'pending',
  ready_to_ship: 'ready-to-ship'
};

const LOGIN_URL = 'https://supplier.meesho.com/panel/v3/new/root/login';

let isRunning = false;
let stopRequested = false;
let activeTabId = null;
let keepAliveTimer = null;

// Incremental batch accumulator for active scrape runs (prevents giant IPC payloads)
let activeRunCollection = {
  itemMap: new Map(),
  items: [],
  accountErrors: [],
  lastCheckpointCount: 0
};

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    chrome.runtime.getPlatformInfo().catch(() => {});
  }, 20000);
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

function resetRunCollection() {
  activeRunCollection = {
    itemMap: new Map(),
    items: [],
    accountErrors: [],
    lastCheckpointCount: 0
  };
}

function appendRunBatch(batchItems) {
  let added = 0;
  for (const item of batchItems || []) {
    const key = item.subOrderId
      ? `${item.accountId || item.accountName}|${item.tabKey}|sub:${item.subOrderId}`
      : `${item.accountId || item.accountName}|${item.tabKey}|row:${item.productName}|${item.sku}|${item.size}|${item.qty}`;
    if (!activeRunCollection.itemMap.has(key)) {
      activeRunCollection.itemMap.set(key, item);
      activeRunCollection.items.push(item);
      added += 1;
    }
  }
  return added;
}

// Download tracking for post-download verification
const trackedDownloads = new Map();

chrome.downloads.onCreated.addListener((item) => {
  if (!item || item.id == null) return;
  trackedDownloads.set(item.id, {
    id: item.id,
    filename: item.filename || '',
    url: item.url || '',
    state: item.state || 'in_progress',
    fileSize: item.fileSize || 0,
    error: item.error || '',
    createdAt: Date.now()
  });
});

function toFileUrl(filePath) {
  if (!filePath) return '';
  const normalized = filePath.replace(/\\/g, '/');
  if (normalized.startsWith('/')) {
    return `file://${encodeURI(normalized)}`;
  }
  return `file:///${encodeURI(normalized)}`;
}

async function recordCompletedLabelPdf(downloadId) {
  try {
    const [item] = await chrome.downloads.search({ id: downloadId });
    if (!item || item.state !== 'complete' || !item.filename) return;
    const shortName = item.filename.split(/[\\/]/).pop() || '';
    if (!/\.pdf$/i.test(shortName)) return;
    if (/^meesho_(labels_merged|manifest)_/i.test(shortName)) return;

    const { collectedLabelPdfs = [] } = await chrome.storage.local.get('collectedLabelPdfs');
    if (collectedLabelPdfs.some((p) => p.id === item.id || p.filename === item.filename)) {
      return;
    }

    const next = [
      {
        id: item.id,
        filename: item.filename,
        shortName,
        fileUrl: toFileUrl(item.filename),
        sourceUrl: item.url || '',
        fileSize: item.fileSize || 0,
        completedAt: new Date().toISOString()
      },
      ...collectedLabelPdfs
    ].slice(0, 50);

    await chrome.storage.local.set({ collectedLabelPdfs: next });
    chrome.runtime.sendMessage({ type: 'COLLECTED_PDFS_UPDATED', collectedLabelPdfs: next }).catch(() => {});
  } catch (_) {}
}

chrome.downloads.onChanged.addListener((delta) => {
  if (!delta || delta.id == null) return;
  const entry = trackedDownloads.get(delta.id) || {
    id: delta.id,
    filename: '',
    url: '',
    state: 'in_progress',
    fileSize: 0,
    error: '',
    createdAt: Date.now()
  };
  if (delta.filename && delta.filename.current) entry.filename = delta.filename.current;
  if (delta.state && delta.state.current) entry.state = delta.state.current;
  if (delta.error && delta.error.current) entry.error = delta.error.current;
  if (delta.fileSize && delta.fileSize.current != null) entry.fileSize = delta.fileSize.current;
  trackedDownloads.set(delta.id, entry);

  if (delta.state && delta.state.current === 'complete') {
    recordCompletedLabelPdf(delta.id);
  }
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractSupplierCode(url) {
  const match = (url || '').match(
    /\/panel\/v3\/new\/(?:fulfillment|growth|catalog|inventory|payments|analytics)\/([a-z0-9]+)\//i
  );
  return match ? match[1] : null;
}

function buildOrderTabUrl(supplierCode, tabKey) {
  const slug = TAB_SLUGS[tabKey] || 'pending';
  return `https://supplier.meesho.com/panel/v3/new/fulfillment/${supplierCode}/orders/${slug}`;
}

async function updateScrapeState(patch) {
  const { scrapeState = {} } = await chrome.storage.local.get('scrapeState');
  const next = { ...scrapeState, ...patch, updatedAt: Date.now() };
  await chrome.storage.local.set({ scrapeState: next });
  chrome.runtime.sendMessage({ type: 'STATE_UPDATED', scrapeState: next }).catch(() => {});
  return next;
}

async function waitForTabComplete(tabId, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (stopRequested) throw new Error('Stopped by user.');
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') {
      await sleep(700);
      return tab;
    }
    await sleep(300);
  }
  throw new Error('Timed out waiting for Meesho tab to finish loading.');
}

async function navigateTab(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  await waitForTabComplete(tabId);
}

async function ensureContentScript(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'PING' });
    if (res && res.ok) return true;
  } catch (_) {}

  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js']
  });
  await sleep(300);
  return true;
}

function isChannelClosedError(err) {
  const msg = (err && err.message) ? err.message : String(err || '');
  return (
    msg.includes('message channel closed') ||
    msg.includes('Receiving end does not exist') ||
    msg.includes('context invalidated')
  );
}

async function sendToTab(tabId, payload) {
  await ensureContentScript(tabId);
  return chrome.tabs.sendMessage(tabId, payload);
}

async function getOrCreateMeeshoTab() {
  const existing = await chrome.tabs.query({ url: 'https://supplier.meesho.com/*' });
  if (existing && existing.length > 0) {
    return existing[0].id;
  }
  const created = await chrome.tabs.create({
    url: LOGIN_URL,
    active: false
  });
  await waitForTabComplete(created.id);
  return created.id;
}

async function clearMeeshoCookies() {
  if (!chrome.cookies) return;
  try {
    const cookies = await chrome.cookies.getAll({ domain: 'meesho.com' });
    for (const c of cookies) {
      const protocol = c.secure ? 'https:' : 'http:';
      const domain = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
      const url = `${protocol}//${domain}${c.path || '/'}`;
      await chrome.cookies.remove({ url, name: c.name, storeId: c.storeId }).catch(() => {});
    }
  } catch (_) {}
}

async function ensureAccountSession(tabId, account, isFirstAccount, isMultiMode) {
  const auth = await sendToTab(tabId, { type: 'CHECK_AUTH_STATE' });
  const currentId = (auth?.identifier || '').toLowerCase().trim();
  const targetId = (account.loginId || '').toLowerCase().trim();
  const { lastLoggedInLoginId = '' } = await chrome.storage.local.get('lastLoggedInLoginId');

  const idMatches = Boolean(
    currentId &&
    targetId &&
    (currentId === targetId || currentId.includes(targetId) || targetId.includes(currentId))
  );
  const trackedMatches = Boolean(!currentId && lastLoggedInLoginId && lastLoggedInLoginId === targetId);
  const matchesTarget = Boolean(auth?.isLoggedIn && (idMatches || trackedMatches));

  if (matchesTarget && (!isMultiMode || isFirstAccount)) {
    return;
  }

  if (auth?.isLoggedIn && (!matchesTarget || (isMultiMode && !isFirstAccount))) {
    await chrome.storage.local.remove('lastLoggedInLoginId');
    await updateScrapeState({
      progressMessage: `Logging out before switching to ${account.label}...`
    });
    let needsFallbackCookieClear = false;
    try {
      const logoutRes = await sendToTab(tabId, { type: 'PERFORM_LOGOUT' });
      if (logoutRes?.needsNavigateToLogin) {
        needsFallbackCookieClear = true;
      }
    } catch (err) {
      if (!isChannelClosedError(err)) throw err;
    }

    if (needsFallbackCookieClear) {
      await clearMeeshoCookies();
      await navigateTab(tabId, LOGIN_URL);
    }

    const logoutWaitStart = Date.now();
    while (Date.now() - logoutWaitStart < 12000) {
      if (stopRequested) throw new Error('Stopped by user.');
      await waitForTabComplete(tabId);
      try {
        const check = await sendToTab(tabId, { type: 'CHECK_AUTH_STATE' });
        if (!check?.isLoggedIn) break;
      } catch (err) {
        if (!isChannelClosedError(err)) throw err;
      }
      await sleep(500);
    }
  }

  const postLogoutAuth = await sendToTab(tabId, { type: 'CHECK_AUTH_STATE' });
  if (postLogoutAuth?.isLoggedIn) {
    await clearMeeshoCookies();
    await navigateTab(tabId, LOGIN_URL);
  }

  const preLoginAuth = await sendToTab(tabId, { type: 'CHECK_AUTH_STATE' });
  if (!preLoginAuth?.isLoggedIn) {
    await updateScrapeState({
      progressMessage: `Signing into ${account.label}...`
    });

    if (preLoginAuth?.isSignup) {
      await navigateTab(tabId, LOGIN_URL);
    }

    let loginRes = null;
    try {
      loginRes = await sendToTab(tabId, {
        type: 'PERFORM_LOGIN',
        loginId: account.loginId,
        password: account.password
      });
    } catch (err) {
      if (!isChannelClosedError(err)) throw err;
      loginRes = { ok: true, submitted: true };
    }

    if (loginRes?.needsNavigateToLogin || loginRes?.clickedSwitchToLogin) {
      if (loginRes.needsNavigateToLogin) {
        await navigateTab(tabId, LOGIN_URL);
      } else {
        await sleep(1200);
        await waitForTabComplete(tabId);
      }
      try {
        loginRes = await sendToTab(tabId, {
          type: 'PERFORM_LOGIN',
          loginId: account.loginId,
          password: account.password
        });
      } catch (err) {
        if (!isChannelClosedError(err)) throw err;
        loginRes = { ok: true, submitted: true };
      }
    }

    if (!loginRes || !loginRes.ok) {
      throw new Error(loginRes?.error || `Failed to log into account "${account.label}".`);
    }

    // Poll login status; supports OTP/CAPTCHA pause-and-resume
    const normalTimeoutMs = 25000;
    const otpTimeoutMs = 180000;
    const loginWaitStart = Date.now();
    let otpPaused = false;
    let loggedIn = false;

    while (Date.now() - loginWaitStart < (otpPaused ? otpTimeoutMs : normalTimeoutMs)) {
      if (stopRequested) throw new Error('Stopped by user.');
      await waitForTabComplete(tabId);
      try {
        const status = await sendToTab(tabId, { type: 'CHECK_LOGIN_STATUS' });
        if (status?.state === 'logged_in') {
          await sleep(1000);
          await chrome.storage.local.set({ lastLoggedInLoginId: targetId });
          loggedIn = true;
          break;
        }
        if (status?.state === 'otp') {
          if (!otpPaused) {
            otpPaused = true;
            await chrome.tabs.update(tabId, { active: true }).catch(() => {});
            await updateScrapeState({
              status: 'paused_otp',
              progressMessage: 'Waiting for OTP/CAPTCHA verification...'
            });
          }
        } else if (status?.state === 'error') {
          throw new Error(status.error);
        }
      } catch (err) {
        if (!isChannelClosedError(err)) throw err;
      }
      await sleep(700);
    }

    if (!loggedIn) {
      throw new Error(
        `Login timed out for "${account.label}". Verify credentials or complete OTP/CAPTCHA.`
      );
    }

    if (otpPaused) {
      await updateScrapeState({
        status: 'running',
        progressMessage: `OTP/CAPTCHA verified for ${account.label}. Resuming...`
      });
    }
  }
}

async function ensureTabOnOrdersUrl(tabId, tabKey) {
  let tabInfo = await chrome.tabs.get(tabId);
  if (!tabInfo.url || !tabInfo.url.includes('/orders/')) {
    try {
      await sendToTab(tabId, { type: 'CLICK_ORDERS_SIDEBAR' });
      await sleep(1200);
      await waitForTabComplete(tabId);
    } catch (err) {
      if (!isChannelClosedError(err)) throw err;
      await waitForTabComplete(tabId);
    }
    tabInfo = await chrome.tabs.get(tabId);
    if (!tabInfo.url || !tabInfo.url.includes('/orders/')) {
      const code = extractSupplierCode(tabInfo.url);
      if (code) {
        await navigateTab(tabId, buildOrderTabUrl(code, tabKey));
      }
    }
  }

  tabInfo = await chrome.tabs.get(tabId);
  const supplierCode = extractSupplierCode(tabInfo.url);
  const targetSlug = TAB_SLUGS[tabKey];
  if (supplierCode && (!tabInfo.url || !tabInfo.url.includes(`/orders/${targetSlug}`))) {
    await navigateTab(tabId, buildOrderTabUrl(supplierCode, tabKey));
  }
}

// =========================================================================
// SCRAPE WORKFLOW
// =========================================================================
async function runScrapeWorkflow({ accounts, selectedTabs, mode }) {
  if (isRunning) return;
  isRunning = true;
  stopRequested = false;
  resetRunCollection();
  startKeepAlive();

  const allowedTabs = (selectedTabs || []).filter((t) =>
    Object.prototype.hasOwnProperty.call(TAB_SLUGS, t)
  );
  if (allowedTabs.length === 0) {
    isRunning = false;
    stopKeepAlive();
    await updateScrapeState({
      status: 'error',
      error: 'Please select at least one of On Hold, Pending, or Ready to Ship.'
    });
    return;
  }

  try {
    await updateScrapeState({
      status: 'running',
      progressPercent: 5,
      progressMessage: 'Preparing Meesho Supplier tab...',
      error: null
    });

    activeTabId = await getOrCreateMeeshoTab();
    const totalSteps = accounts.length * allowedTabs.length;
    let completedSteps = 0;

    for (let accIdx = 0; accIdx < accounts.length; accIdx++) {
      if (stopRequested) throw new Error('Stopped by user.');
      const account = accounts[accIdx];
      const accountNumber = accIdx + 1;

      console.log(`[MeeshoBg] Starting Account ${accountNumber}/${accounts.length}: ${account.label}`);
      await updateScrapeState({
        progressMessage: `[${account.label} ${accountNumber}/${accounts.length}] Checking session...`
      });

      try {
        await ensureAccountSession(
          activeTabId,
          account,
          accIdx === 0,
          mode === 'multi' || accounts.length > 1
        );
      } catch (sessionErr) {
        console.error(`[MeeshoBg] Session setup failed for ${account.label}:`, sessionErr);
        activeRunCollection.accountErrors.push({
          accountId: account.id,
          accountName: account.label,
          tabKey: 'session',
          error: sessionErr.message || 'Session login failed.'
        });
        completedSteps += allowedTabs.length;
        continue;
      }

      for (const tabKey of allowedTabs) {
        if (stopRequested) throw new Error('Stopped by user.');
        const tabDisplayName = TAB_DISPLAY_NAMES[tabKey] || tabKey;
        const MAX_TAB_RETRIES = 3;
        let tabSucceeded = false;
        let lastTabErr = null;

        for (let attempt = 1; attempt <= MAX_TAB_RETRIES; attempt++) {
          if (stopRequested) throw new Error('Stopped by user.');
          try {
            await updateScrapeState({
              progressMessage: `[${account.label} ${accountNumber}/${accounts.length}] Reading ${tabDisplayName}${attempt > 1 ? ` (retry ${attempt}/${MAX_TAB_RETRIES})` : ''}...`
            });

            await ensureTabOnOrdersUrl(activeTabId, tabKey);

            const res = await sendToTab(activeTabId, {
              type: 'SCRAPE_TAB',
              accountId: account.id,
              accountName: account.label,
              accountLabel: account.label,
              tabKey,
              tabDisplayName,
              accountIndex: accountNumber,
              totalAccounts: accounts.length
            });

            if (!res || !res.ok) {
              if (res?.stopped) throw new Error('Stopped by user.');
              throw new Error(res?.error || `Failed scraping ${tabDisplayName} for ${account.label}.`);
            }

            // Backward-compatible: append any non-streamed items if present
            if (Array.isArray(res.items) && res.items.length > 0) {
              appendRunBatch(res.items);
            }

            tabSucceeded = true;
            console.log(`[MeeshoBg] Completed ${account.label} | ${tabDisplayName} | total accumulated=${activeRunCollection.items.length}`);
            break;
          } catch (tabErr) {
            if (stopRequested || tabErr.message === 'Stopped by user.') throw tabErr;
            lastTabErr = tabErr;
            console.warn(`[MeeshoBg] Attempt ${attempt}/${MAX_TAB_RETRIES} failed for ${account.label} (${tabDisplayName}):`, tabErr?.message || tabErr);
            if (attempt < MAX_TAB_RETRIES) {
              await sleep(2000 * attempt);
              await waitForTabComplete(activeTabId).catch(() => {});
            }
          }
        }

        if (!tabSucceeded) {
          console.error(`[MeeshoBg] Exhausted retries for ${account.label} (${tabDisplayName}):`, lastTabErr?.message);
          activeRunCollection.accountErrors.push({
            accountId: account.id,
            accountName: account.label,
            tabKey,
            error: lastTabErr?.message || `Failed scraping ${tabDisplayName} after ${MAX_TAB_RETRIES} attempts.`
          });
        }

        completedSteps += 1;
        const pct = Math.min(95, Math.round((completedSteps / totalSteps) * 90) + 5);
        await updateScrapeState({ progressPercent: pct });
      }
    }

    const totalOrdersCount = activeRunCollection.items.length;
    const scrapedResults = {
      items: activeRunCollection.items,
      totalOrders: totalOrdersCount,
      accountIds: accounts.map((a) => a.id),
      accountNames: accounts.map((a) => a.label),
      accountErrors: activeRunCollection.accountErrors,
      mode,
      selectedTabs,
      scrapedAt: new Date().toISOString()
    };

    await chrome.storage.local.set({ scrapedResults });

    const errCount = activeRunCollection.accountErrors.length;
    const summaryMsg = errCount > 0
      ? `Completed with ${errCount} incomplete tab(s). Extracted ${totalOrdersCount} order(s).`
      : `Completed! Extracted ${totalOrdersCount} order(s) across ${accounts.length} account(s).`;

    await updateScrapeState({
      status: 'done',
      progressPercent: 100,
      progressMessage: summaryMsg,
      error: errCount > 0 ? activeRunCollection.accountErrors.map((e) => `${e.accountName} (${e.tabKey}): ${e.error}`).join(' | ') : null
    });
  } catch (err) {
    // Save partial progress instead of discarding already-collected orders
    if (activeRunCollection.items.length > 0) {
      await chrome.storage.local.set({
        scrapedResults: {
          items: activeRunCollection.items,
          totalOrders: activeRunCollection.items.length,
          accountIds: accounts.map((a) => a.id),
          accountNames: accounts.map((a) => a.label),
          accountErrors: activeRunCollection.accountErrors,
          mode,
          selectedTabs,
          scrapedAt: new Date().toISOString()
        }
      }).catch(() => {});
    }

    await updateScrapeState({
      status: stopRequested ? 'idle' : 'error',
      progressMessage: stopRequested ? 'Stopped by user.' : '',
      error: stopRequested ? null : err.message || 'Unknown error occurred.'
    });
  } finally {
    stopKeepAlive();
    isRunning = false;
    stopRequested = false;
  }
}

// =========================================================================
// SELECTIVE DOWNLOAD & POST-DOWNLOAD VERIFICATION WORKFLOW
// =========================================================================
async function waitForNewDownloadCompletion(sinceTimestamp, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (stopRequested) throw new Error('Stopped by user.');

    // Check trackedDownloads for any download created after sinceTimestamp
    let matched = null;
    for (const d of trackedDownloads.values()) {
      if (d.createdAt >= sinceTimestamp - 500) {
        matched = d;
      }
    }

    if (!matched) {
      // Query chrome.downloads directly as fallback
      const recent = await chrome.downloads.search({
        orderBy: ['-startTime'],
        limit: 5
      });
      for (const item of recent) {
        const startMs = item.startTime ? Date.parse(item.startTime) : 0;
        if (startMs >= sinceTimestamp - 1500) {
          matched = {
            id: item.id,
            filename: item.filename || '',
            state: item.state,
            fileSize: item.fileSize || 0,
            error: item.error || ''
          };
          break;
        }
      }
    }

    if (matched) {
      if (matched.state === 'complete') {
        const [latest] = await chrome.downloads.search({ id: matched.id });
        const finalSize = latest?.fileSize ?? matched.fileSize ?? 0;
        const finalName = latest?.filename || matched.filename || 'label.pdf';
        if (finalSize > 0) {
          return { ok: true, filename: finalName.split(/[\\/]/).pop(), fileSize: finalSize };
        }
        return { ok: false, filename: finalName, reason: 'Downloaded file is empty (0 bytes).' };
      }
      if (matched.state === 'interrupted') {
        return {
          ok: false,
          filename: matched.filename,
          reason: `Download interrupted (${matched.error || 'unknown reason'}).`
        };
      }
    }

    await sleep(500);
  }

  return { ok: false, filename: '', reason: 'Download did not trigger within timeout (20s).' };
}

async function runSelectiveDownloadWorkflow({ accountQueue, tasks, accounts }) {
  if (isRunning) return;
  isRunning = true;
  stopRequested = false;

  const report = [];
  const accountMap = new Map((accounts || []).map((a) => [a.id, a]));

  // Normalize to Account-First queue (skipping any account with 0 total qty)
  let queue = Array.isArray(accountQueue) ? accountQueue : [];
  if (queue.length === 0 && Array.isArray(tasks) && tasks.length > 0) {
    const byAcc = new Map();
    for (const t of tasks) {
      if ((t.allocatedQty || 0) <= 0) continue;
      if (!byAcc.has(t.accountId)) {
        byAcc.set(t.accountId, { accountId: t.accountId, accountName: t.accountName, items: [], totalQty: 0 });
      }
      const qEntry = byAcc.get(t.accountId);
      const k = `${(t.sku || '').trim().toLowerCase()}||${(t.size || '').trim().toLowerCase()}||${(t.color || '').trim().toLowerCase()}`;
      qEntry.items.push({ key: k, sku: t.sku, size: t.size || '', color: t.color || '', tabKey: t.tabKey || 'ready_to_ship', qty: t.allocatedQty });
      qEntry.totalQty += t.allocatedQty;
    }
    queue = Array.from(byAcc.values());
  }
  queue = queue.filter((a) => a && a.totalQty > 0 && Array.isArray(a.items) && a.items.length > 0);

  try {
    await updateScrapeState({
      status: 'running',
      progressPercent: 5,
      progressMessage: `Starting single-pass batch download across ${queue.length} account(s)...`,
      error: null
    });

    activeTabId = await getOrCreateMeeshoTab();
    const totalAccounts = queue.length;

    for (let accIdx = 0; accIdx < totalAccounts; accIdx++) {
      if (stopRequested) throw new Error('Stopped by user.');
      const accJob = queue[accIdx];
      const account = accountMap.get(accJob.accountId);

      if (!account) {
        for (const it of accJob.items) {
          report.push({
            status: 'FAILED',
            accountId: accJob.accountId,
            accountName: accJob.accountName,
            sku: it.sku,
            size: it.size,
            color: it.color,
            tabKey: it.tabKey,
            requestedQty: it.qty,
            downloadedQty: 0,
            filename: '',
            reason: 'Account credentials not found in vault.'
          });
        }
        continue;
      }

      const uniqueSkuCount = accJob.items.length;
      await updateScrapeState({
        progressMessage: `[Account ${accIdx + 1}/${totalAccounts}: ${account.label}] Selecting all ${uniqueSkuCount} SKU(s) (${accJob.totalQty} total orders) -> Downloading once...`
      });

      // Log into this account ONCE
      await ensureAccountSession(activeTabId, account, accIdx === 0, totalAccounts > 1);

      // Bucket this account's items by tabKey
      const pendingItems = accJob.items.filter((i) => i.tabKey === 'pending').map((i) => ({ ...i }));
      const readyItemsMap = new Map();
      for (const it of accJob.items.filter((i) => i.tabKey === 'ready_to_ship' || i.tabKey === 'on_hold')) {
        const k = it.key;
        if (!readyItemsMap.has(k)) {
          readyItemsMap.set(k, { ...it, tabKey: it.tabKey === 'on_hold' ? 'on_hold' : 'ready_to_ship' });
        } else {
          readyItemsMap.get(k).qty += it.qty;
        }
      }

      // Track per-item results for this account: key -> { requestedQty, downloadedQty, filename, reason, tabKey, sku, size, color }
      const itemStatusMap = new Map();
      for (const it of accJob.items) {
        if (!itemStatusMap.has(it.key)) {
          itemStatusMap.set(it.key, {
            sku: it.sku,
            size: it.size,
            color: it.color,
            tabKey: it.tabKey,
            requestedQty: 0,
            downloadedQty: 0,
            filename: '',
            reason: ''
          });
        }
        itemStatusMap.get(it.key).requestedQty += it.qty;
      }

      // Step A: If this account has Pending orders, accept ALL of them in one pass first
      let pendingAcceptedItems = [];
      let pendingStillProcessing = false;
      if (pendingItems.length > 0) {
        await updateScrapeState({
          progressMessage: `[Account ${accIdx + 1}/${totalAccounts}: ${account.label}] Accepting ${pendingItems.length} SKU(s) on Pending...`
        });
        await ensureTabOnOrdersUrl(activeTabId, 'pending');
        const acceptRes = await sendToTab(activeTabId, {
          type: 'BATCH_SELECT_AND_DOWNLOAD',
          items: pendingItems,
          tabKey: 'pending',
          accountId: account.id,
          accountName: account.label
        });

        if (acceptRes && acceptRes.ok) {
          pendingStillProcessing = Boolean(acceptRes.acceptStillProcessing);
          for (const it of pendingItems) {
            const acceptedQty = acceptRes.selectedByKey?.[it.key] || 0;
            if (acceptedQty > 0) {
              pendingAcceptedItems.push({ ...it, qty: acceptedQty, tabKey: 'ready_to_ship' });
            } else {
              const st = itemStatusMap.get(it.key);
              if (st && st.reason === '') st.reason = 'Not found on Pending.';
            }
          }
          await sleep(1500);
        } else {
          for (const it of pendingItems) {
            const st = itemStatusMap.get(it.key);
            if (st) st.reason = acceptRes?.reason || 'Failed to accept on Pending.';
          }
        }
      }

      // Merge any accepted Pending items into Ready to Ship batch so they download in ONE pass
      for (const it of pendingAcceptedItems) {
        if (!readyItemsMap.has(it.key)) {
          readyItemsMap.set(it.key, { ...it });
        } else {
          readyItemsMap.get(it.key).qty += it.qty;
        }
      }

      // Step B: Execute combined Ready to Ship batch download
      const rtsList = Array.from(readyItemsMap.values()).filter((i) => i.tabKey === 'ready_to_ship');
      if (rtsList.length > 0) {
        let remainingRts = rtsList.map((i) => ({ ...i }));
        const MAX_ROUNDS = 3;

        for (let round = 1; round <= MAX_ROUNDS && remainingRts.length > 0; round++) {
          if (stopRequested) throw new Error('Stopped by user.');

          await updateScrapeState({
            progressMessage: `[Account ${accIdx + 1}/${totalAccounts}: ${account.label}] Selecting ${remainingRts.length} SKU(s) on Ready to Ship -> Downloading...`
          });

          await ensureTabOnOrdersUrl(activeTabId, 'ready_to_ship');
          const triggerTime = Date.now();
          const batchRes = await sendToTab(activeTabId, {
            type: 'BATCH_SELECT_AND_DOWNLOAD',
            items: remainingRts,
            tabKey: 'ready_to_ship',
            accountId: account.id,
            accountName: account.label
          });

          let shouldBounceToPending = Boolean(batchRes?.labelStillProcessing || pendingStillProcessing);

          if (batchRes && batchRes.ok && batchRes.totalSelected > 0 && !batchRes.labelStillProcessing) {
            const dlRes = await waitForNewDownloadCompletion(triggerTime, 20000);
            if (dlRes.ok) {
              for (const it of remainingRts) {
                const selQty = batchRes.selectedByKey?.[it.key] || 0;
                const st = itemStatusMap.get(it.key);
                if (selQty > 0 && st) {
                  st.downloadedQty += selQty;
                  st.filename = dlRes.filename || st.filename;
                  st.reason = 'Verified complete';
                }
              }
              remainingRts = remainingRts
                .map((it) => ({ ...it, qty: it.qty - (batchRes.selectedByKey?.[it.key] || 0) }))
                .filter((it) => it.qty > 0);
            } else {
              shouldBounceToPending = true;
              for (const it of remainingRts) {
                const st = itemStatusMap.get(it.key);
                if (st) st.reason = dlRes.reason || 'Label download did not complete.';
              }
            }
          } else if (batchRes?.labelStillProcessing) {
            for (const it of remainingRts) {
              const st = itemStatusMap.get(it.key);
              if (st) st.reason = 'Ready to Ship label still processing after 20s.';
            }
          } else {
            for (const it of remainingRts) {
              const st = itemStatusMap.get(it.key);
              if (st && !st.reason) st.reason = batchRes?.reason || 'No matching rows on Ready to Ship.';
            }
          }

          if (remainingRts.length === 0 || (!shouldBounceToPending && !pendingStillProcessing) || round === MAX_ROUNDS) {
            break;
          }

          // Bounce to Pending (re-accept if any still pending) and return to Ready to Ship
          await updateScrapeState({
            progressMessage: `[Account ${accIdx + 1}/${totalAccounts}: ${account.label}] Still processing — going to Pending & back to Ready to Ship (round ${round + 1}/${MAX_ROUNDS})...`
          });
          await ensureTabOnOrdersUrl(activeTabId, 'pending');
          if (pendingStillProcessing) {
            const retryPending = remainingRts.map((it) => ({ ...it, tabKey: 'pending' }));
            const retryAccept = await sendToTab(activeTabId, {
              type: 'BATCH_SELECT_AND_DOWNLOAD',
              items: retryPending,
              tabKey: 'pending',
              accountId: account.id,
              accountName: account.label
            });
            pendingStillProcessing = Boolean(retryAccept?.acceptStillProcessing);
          } else {
            await sleep(2500);
          }
        }
      }

      // Emit verification entries for every SKU allocated to this account
      for (const st of itemStatusMap.values()) {
        const status =
          st.downloadedQty >= st.requestedQty
            ? 'SUCCESS'
            : st.downloadedQty > 0
              ? 'PARTIAL'
              : 'FAILED';
        report.push({
          status,
          accountId: account.id,
          accountName: account.label,
          sku: st.sku,
          size: st.size,
          color: st.color,
          tabKey: st.tabKey,
          requestedQty: st.requestedQty,
          downloadedQty: st.downloadedQty,
          filename: st.filename,
          reason:
            status === 'SUCCESS'
              ? 'Verified complete'
              : st.reason || `Downloaded ${st.downloadedQty}/${st.requestedQty}.`
        });
      }

      const pct = Math.min(95, Math.round(((accIdx + 1) / totalAccounts) * 90) + 5);
      await updateScrapeState({ progressPercent: pct });
    }

    const downloadReport = {
      entries: report,
      completedAt: new Date().toISOString()
    };
    await chrome.storage.local.set({ downloadReport });
    chrome.runtime.sendMessage({ type: 'DOWNLOAD_REPORT_UPDATED', downloadReport }).catch(() => {});

    const successCount = report.filter((r) => r.status === 'SUCCESS').length;
    await updateScrapeState({
      status: 'done',
      progressPercent: 100,
      progressMessage: `Completed ${totalAccounts} account(s): ${successCount}/${report.length} SKU(s) verified.`,
      error: null
    });
  } catch (err) {
    if (report.length > 0) {
      const downloadReport = { entries: report, completedAt: new Date().toISOString() };
      await chrome.storage.local.set({ downloadReport });
      chrome.runtime.sendMessage({ type: 'DOWNLOAD_REPORT_UPDATED', downloadReport }).catch(() => {});
    }
    await updateScrapeState({
      status: stopRequested ? 'idle' : 'error',
      progressMessage: stopRequested ? 'Stopped by user.' : '',
      error: stopRequested ? null : err.message || 'Download workflow failed.'
    });
  } finally {
    isRunning = false;
    stopRequested = false;
  }
}

// =========================================================================
// MESSAGE ROUTER
// =========================================================================
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'START_SCRAPE') {
    runScrapeWorkflow(msg.payload);
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'START_SELECTIVE_DOWNLOAD') {
    runSelectiveDownloadWorkflow(msg.payload);
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'STOP_SCRAPE') {
    stopRequested = true;
    if (activeTabId) {
      chrome.tabs.sendMessage(activeTabId, { type: 'STOP_SCRAPE' }).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'SCRAPE_PROGRESS') {
    if (isRunning && msg.message) {
      updateScrapeState({ progressMessage: msg.message });
    }
    return false;
  }

  if (msg.type === 'SCRAPE_BATCH') {
    if (isRunning && Array.isArray(msg.items)) {
      const added = appendRunBatch(msg.items);
      const totalNow = activeRunCollection.items.length;
      if (added > 0) {
        console.log(`[MeeshoBg] Batch from ${msg.accountName}/${msg.tabKey}: +${added} (total: ${totalNow})`);
        if (totalNow - activeRunCollection.lastCheckpointCount >= 200) {
          activeRunCollection.lastCheckpointCount = totalNow;
          chrome.storage.local.set({
            scrapedCheckpoint: {
              items: activeRunCollection.items,
              totalOrders: totalNow,
              updatedAt: Date.now()
            }
          }).catch(() => {});
        }
      }
    }
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
