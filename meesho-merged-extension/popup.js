/**
 * popup.js — Multi-Account Vault, Scan Controller, Cross-Account Waterfall
 * Allocation, Download Verification Report & Warehouse Manifest PDF Generator
 */

(() => {
  const TAB_LABELS = {
    on_hold: 'On Hold',
    pending: 'Pending',
    ready_to_ship: 'Ready to Ship'
  };

  const SIZE_ORDER = [
    'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL', '6XL', 'FREE SIZE'
  ];

  // Editable color keyword normalization map
  const COLOR_NORMALIZE_MAP = {
    biege: 'Beige',
    beige: 'Beige',
    mustar: 'Mustard',
    mustard: 'Mustard',
    rani: 'Pink',
    pink: 'Pink',
    labender: 'Lavender',
    lavender: 'Lavender',
    skyblue: 'Sky Blue',
    'sky blue': 'Sky Blue',
    gray: 'Grey',
    grey: 'Grey',
    golden: 'Gold',
    gold: 'Gold',
    multi: 'Multicolor',
    multicolor: 'Multicolor'
  };

  // State
  let accounts = [];
  let mode = 'single'; // 'single' | 'multi'
  let selectedSingleId = null;
  let selectedMultiIds = new Set();
  let scrapedResults = null;
  let downloadReport = null;

  // Map<skuKey, { sku, productName, size, color, totalAvail, byAccount: Array<{accountId, accountName, qty, tabKey}>, checked: boolean, dlQty: number }>
  let skuGroups = [];
  let currentAccountQueue = []; // [{ accountId, accountName, items: [{ key, sku, size, color, tabKey, qty }], totalQty }]

  // DOM — Main Tabs
  const mainTabBtns = document.querySelectorAll('.main-tab-btn');
  const tabPanels = {
    accounts: document.getElementById('tab-accounts'),
    scan: document.getElementById('tab-scan'),
    download: document.getElementById('tab-download'),
    merge: document.getElementById('tab-merge'),
    manifest: document.getElementById('tab-manifest'),
    labels: document.getElementById('tab-labels')
  };

  // DOM — Header & Status
  const statusBadge = document.getElementById('statusBadge');
  const licenseBadge = document.getElementById('licenseBadge');
  const upgradeProBtn = document.getElementById('upgradeProBtn');
  const refreshLicenseBtn = document.getElementById('refreshLicenseBtn');
  const LICENSE_API_BASE = 'http://127.0.0.1:4000';
  let extensionUserId = '';

  // DOM — Accounts
  const toggleAddAccountBtn = document.getElementById('toggleAddAccountBtn');
  const modeSingleBtn = document.getElementById('modeSingleBtn');
  const modeMultiBtn = document.getElementById('modeMultiBtn');
  const multiSelectControls = document.getElementById('multiSelectControls');
  const selectAllAccounts = document.getElementById('selectAllAccounts');
  const selectedCountText = document.getElementById('selectedCountText');
  const accountsList = document.getElementById('accountsList');
  const accountForm = document.getElementById('accountForm');
  const accountFormTitle = document.getElementById('accountFormTitle');
  const editAccountId = document.getElementById('editAccountId');
  const accLabel = document.getElementById('accLabel');
  const accLoginId = document.getElementById('accLoginId');
  const accPassword = document.getElementById('accPassword');
  const togglePasswordBtn = document.getElementById('togglePasswordBtn');
  const cancelAccountBtn = document.getElementById('cancelAccountBtn');

  // DOM — Scan Orders
  const startScrapeBtn = document.getElementById('startScrapeBtn');
  const stopScrapeBtn = document.getElementById('stopScrapeBtn');
  const progressBox = document.getElementById('progressBox');
  const progressBarFill = document.getElementById('progressBarFill');
  const progressMessage = document.getElementById('progressMessage');
  const errorBanner = document.getElementById('errorBanner');
  const clearDataBtn = document.getElementById('clearDataBtn');
  const metricOrders = document.getElementById('metricOrders');
  const metricProducts = document.getElementById('metricProducts');
  const metricPieces = document.getElementById('metricPieces');
  const previewMeta = document.getElementById('previewMeta');

  // DOM — Select & Download
  const selectAllSkusBtn = document.getElementById('selectAllSkusBtn');
  const resetSkuQtysBtn = document.getElementById('resetSkuQtysBtn');
  const skuSearchInput = document.getElementById('skuSearchInput');
  const toggleAllSkusCheck = document.getElementById('toggleAllSkusCheck');
  const skuSelectionBody = document.getElementById('skuSelectionBody');
  const allocationPreviewBox = document.getElementById('allocationPreviewBox');
  const startDownloadBtn = document.getElementById('startDownloadBtn');
  const stopDownloadBtn = document.getElementById('stopDownloadBtn');
  const verificationSection = document.getElementById('verificationSection');
  const retryFailedBtn = document.getElementById('retryFailedBtn');
  const clearReportBtn = document.getElementById('clearReportBtn');
  const verificationList = document.getElementById('verificationList');

  // DOM — Manifest PDF
  const pdfScopeRadios = document.querySelectorAll('input[name="pdfScope"]');
  const manifestMeta = document.getElementById('manifestMeta');
  const generatePdfBtn = document.getElementById('generatePdfBtn');
  const manifestPreviewBody = document.getElementById('manifestPreviewBody');

  // DOM — Merge & Crop Labels
  const collectedPdfsList = document.getElementById('collectedPdfsList');
  const selectAllCollectedPdfs = document.getElementById('selectAllCollectedPdfs');
  const clearCollectedPdfsBtn = document.getElementById('clearCollectedPdfsBtn');
  const pdfDropZone = document.getElementById('pdfDropZone');
  const manualPdfFilesInput = document.getElementById('manualPdfFilesInput');
  const browsePdfFilesBtn = document.getElementById('browsePdfFilesBtn');
  const manualFilesSummary = document.getElementById('manualFilesSummary');
  const sizePresetGrid = document.getElementById('sizePresetGrid');
  const customSizeRow = document.getElementById('customSizeRow');
  const customWidthInput = document.getElementById('customWidthInput');
  const customHeightInput = document.getElementById('customHeightInput');
  const customUnitSelect = document.getElementById('customUnitSelect');
  const cropModeRadios = document.querySelectorAll('input[name="cropMode"]');
  const customMarginsBox = document.getElementById('customMarginsBox');
  const trimTopInput = document.getElementById('trimTopInput');
  const trimBottomInput = document.getElementById('trimBottomInput');
  const trimLeftInput = document.getElementById('trimLeftInput');
  const trimRightInput = document.getElementById('trimRightInput');
  const scaleToFitCheck = document.getElementById('scaleToFitCheck');
  const mergeCropBtn = document.getElementById('mergeCropBtn');
  const mergeProgressBox = document.getElementById('mergeProgressBox');
  const mergeProgressFill = document.getElementById('mergeProgressFill');
  const mergeProgressText = document.getElementById('mergeProgressText');
  const mergeErrorBanner = document.getElementById('mergeErrorBanner');

  let collectedLabelPdfs = [];
  let selectedCollectedIds = new Set();
  let manualPdfFiles = [];
  let selectedPreset = '4x4';

  // =========================================================================
  // MAIN TAB NAVIGATION
  // =========================================================================
  function activateTab(tabName, persist = true) {
    const target = tabPanels[tabName] ? tabName : 'accounts';
    mainTabBtns.forEach((btn) => {
      const active = btn.dataset.tab === target;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    Object.entries(tabPanels).forEach(([key, panel]) => {
      if (panel) panel.classList.toggle('active', key === target);
    });
    if (persist) {
      chrome.storage.local.set({ activeFeatureTab: target }).catch(() => {});
    }
  }

  mainTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab, true));
  });

  // =========================================================================
  // INITIALIZATION & STORAGE SYNC
  // =========================================================================
  async function init() {
    const [data, tabs] = await Promise.all([
      chrome.storage.local.get([
        'accounts',
        'uiPrefs',
        'scrapeState',
        'scrapedResults',
        'downloadReport',
        'collectedLabelPdfs',
        'activeFeatureTab',
        'extensionUserId'
      ]),
      chrome.tabs.query({ active: true, currentWindow: true })
    ]);

    accounts = Array.isArray(data.accounts) ? data.accounts : [];
    if (data.uiPrefs) {
      mode = data.uiPrefs.mode || 'single';
      selectedSingleId = data.uiPrefs.selectedSingleId || null;
      selectedMultiIds = new Set(data.uiPrefs.selectedMultiIds || []);
    }

    if (!selectedSingleId && accounts.length > 0) {
      selectedSingleId = accounts[0].id;
    }

    scrapedResults = data.scrapedResults || null;
    downloadReport = data.downloadReport || null;
    collectedLabelPdfs = Array.isArray(data.collectedLabelPdfs) ? data.collectedLabelPdfs : [];
    selectedCollectedIds = new Set(collectedLabelPdfs.map((p) => p.id));

    if (data.extensionUserId) {
      extensionUserId = data.extensionUserId;
    } else {
      extensionUserId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      chrome.storage.local.set({ extensionUserId }).catch(() => {});
    }

    refreshLicenseStatus();

    applyModeUI();
    renderAccounts();
    rebuildSkuGroups();
    renderScanSummary();
    renderSkuSelectionTable();
    recomputeAllocationPlan();
    renderVerificationReport();
    renderManifestPreview();
    renderCollectedPdfs();

    if (data.scrapeState) {
      applyScrapeState(data.scrapeState);
    }

    const activeUrl = (tabs && tabs[0] && tabs[0].url) ? tabs[0].url.toLowerCase() : '';
    const isBusy = data.scrapeState && (data.scrapeState.status === 'running' || data.scrapeState.status === 'paused_otp');
    if (isBusy) {
      activateTab('scan', false);
    } else if (/\.pdf(\?.*)?$/i.test(activeUrl)) {
      activateTab('labels', false);
    } else if (data.activeFeatureTab && tabPanels[data.activeFeatureTab]) {
      activateTab(data.activeFeatureTab, false);
    } else {
      activateTab('accounts', false);
    }
  }

  async function saveAccounts() {
    await chrome.storage.local.set({ accounts });
  }

  async function saveUiPrefs() {
    await chrome.storage.local.set({
      uiPrefs: {
        mode,
        selectedSingleId,
        selectedMultiIds: Array.from(selectedMultiIds)
      }
    });
  }

  // =========================================================================
  // VIEW 1: ACCOUNT VAULT UI
  // =========================================================================
  function applyModeUI() {
    modeSingleBtn.classList.toggle('active', mode === 'single');
    modeMultiBtn.classList.toggle('active', mode === 'multi');
    multiSelectControls.classList.toggle('hidden', mode !== 'multi');
  }

  function updateMultiCounter() {
    const validSelected = accounts.filter((a) => selectedMultiIds.has(a.id)).length;
    selectedCountText.textContent = `${validSelected} selected`;
    selectAllAccounts.checked = accounts.length > 0 && validSelected === accounts.length;
  }

  function renderAccounts() {
    accountsList.innerHTML = '';

    if (accounts.length === 0) {
      accountsList.innerHTML =
        '<div class="empty-state">No accounts saved yet. Click "+ Add Account" to get started.</div>';
      updateMultiCounter();
      return;
    }

    for (const acc of accounts) {
      const isSelected =
        mode === 'single' ? selectedSingleId === acc.id : selectedMultiIds.has(acc.id);

      const item = document.createElement('div');
      item.className = `account-item${isSelected ? ' selected' : ''}`;

      const label = document.createElement('label');
      label.className = 'account-select-label';

      const input = document.createElement('input');
      input.type = mode === 'single' ? 'radio' : 'checkbox';
      input.name = 'accountSelector';
      input.checked = isSelected;
      input.addEventListener('change', async () => {
        if (mode === 'single') {
          selectedSingleId = acc.id;
        } else {
          if (input.checked) selectedMultiIds.add(acc.id);
          else selectedMultiIds.delete(acc.id);
        }
        await saveUiPrefs();
        renderAccounts();
      });

      const info = document.createElement('div');
      info.className = 'account-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'account-name';
      nameEl.textContent = acc.label;

      const idEl = document.createElement('span');
      idEl.className = 'account-id';
      idEl.textContent = acc.loginId;

      info.appendChild(nameEl);
      info.appendChild(idEl);
      label.appendChild(input);
      label.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'account-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-xs btn-outline';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => openAccountForm(acc));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-xs btn-ghost';
      delBtn.textContent = '✕';
      delBtn.title = 'Delete Account';
      delBtn.addEventListener('click', () => deleteAccount(acc.id));

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);

      item.appendChild(label);
      item.appendChild(actions);
      accountsList.appendChild(item);
    }

    updateMultiCounter();
  }

  function openAccountForm(account = null) {
    accountForm.classList.remove('hidden');
    if (account) {
      accountFormTitle.textContent = 'Edit Meesho Account';
      editAccountId.value = account.id;
      accLabel.value = account.label;
      accLoginId.value = account.loginId;
      accPassword.value = account.password;
    } else {
      accountFormTitle.textContent = 'Add Meesho Account';
      editAccountId.value = '';
      accLabel.value = '';
      accLoginId.value = '';
      accPassword.value = '';
    }
    accPassword.type = 'password';
    accLabel.focus();
  }

  function closeAccountForm() {
    accountForm.classList.add('hidden');
    accountForm.reset();
    editAccountId.value = '';
  }

  async function deleteAccount(id) {
    accounts = accounts.filter((a) => a.id !== id);
    selectedMultiIds.delete(id);
    if (selectedSingleId === id) {
      selectedSingleId = accounts[0]?.id || null;
    }
    await saveAccounts();
    await saveUiPrefs();
    renderAccounts();
  }

  // =========================================================================
  // VIEW 2: SCAN SUMMARY & PROGRESS
  // =========================================================================
  function cleanProductName(raw) {
    return String(raw || 'Unknown Product')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Unknown Product';
  }

  function normalizeColorValue(raw) {
    const c = String(raw || '-').replace(/\s+/g, ' ').trim();
    if (!c || c === '-') return '-';
    return COLOR_NORMALIZE_MAP[c.toLowerCase()] || c;
  }

  function compareSizes(a, b) {
    const idxA = SIZE_ORDER.indexOf(a.toUpperCase());
    const idxB = SIZE_ORDER.indexOf(b.toUpperCase());
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }

  function renderScanSummary() {
    if (!scrapedResults || !Array.isArray(scrapedResults.items) || scrapedResults.items.length === 0) {
      metricOrders.textContent = '0';
      metricProducts.textContent = '0';
      metricPieces.textContent = '0';
      previewMeta.textContent = 'No orders scanned yet.';
      return;
    }

    const items = scrapedResults.items;
    const uniqueProducts = new Set(items.map((i) => cleanProductName(i.productName).toLowerCase()));
    const totalPieces = items.reduce((s, i) => s + (Number(i.qty) > 0 ? Number(i.qty) : 1), 0);

    metricOrders.textContent = String(scrapedResults.totalOrders ?? items.length);
    metricProducts.textContent = String(uniqueProducts.size);
    metricPieces.textContent = String(totalPieces);

    const storeList = (scrapedResults.accountNames || []).join(', ') || 'Selected Accounts';
    previewMeta.textContent = `Scanned ${items.length} order(s) across ${storeList}. Go to "Select & DL" or "Manifest PDF".`;
  }

  function applyScrapeState(state) {
    const status = state.status || 'idle';
    statusBadge.className = `badge badge-${status}`;
    statusBadge.textContent =
      status === 'running'
        ? 'Running'
        : status === 'paused_otp'
          ? 'OTP / CAPTCHA'
          : status === 'done'
            ? 'Done'
            : status === 'error'
              ? 'Error'
              : 'Idle';

    const busy = status === 'running' || status === 'paused_otp';
    startScrapeBtn.disabled = busy;
    stopScrapeBtn.classList.toggle('hidden', !busy);
    stopDownloadBtn.classList.toggle('hidden', !busy);
    if (busy) startDownloadBtn.disabled = true;

    if (busy || state.progressMessage) {
      progressBox.classList.remove('hidden');
      progressBarFill.style.width = `${state.progressPercent || 0}%`;
      progressMessage.textContent = state.progressMessage || '';
    } else {
      progressBox.classList.add('hidden');
    }

    if (state.error) {
      errorBanner.textContent = state.error;
      errorBanner.classList.remove('hidden');
    } else {
      errorBanner.classList.add('hidden');
    }
  }

  // =========================================================================
  // VIEW 3: INTERACTIVE SKU SELECTION & CROSS-ACCOUNT WATERFALL ALLOCATION
  // =========================================================================
  function rebuildSkuGroups() {
    skuGroups = [];
    if (!scrapedResults || !Array.isArray(scrapedResults.items) || scrapedResults.items.length === 0) {
      return;
    }

    const map = new Map();
    const accountOrder = (scrapedResults.accountIds || []).length
      ? scrapedResults.accountIds
      : accounts.map((a) => a.id);

    for (const item of scrapedResults.items) {
      const sku = (item.sku || 'N/A').trim();
      const productName = cleanProductName(item.productName);
      const size = (item.size || 'Free Size').trim();
      const color = normalizeColorValue(item.color);
      const qty = Number(item.qty) > 0 ? Number(item.qty) : 1;
      const accountId = item.accountId || '';
      const accountName = item.accountName || item.accountLabel || 'Store';
      const tabKey = item.orderStatus || item.tabKey || 'ready_to_ship';

      const key = `${sku.toLowerCase()}||${size.toLowerCase()}||${color.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          sku,
          productName,
          size,
          color,
          totalAvail: 0,
          accountBuckets: new Map(), // accountId -> { accountId, accountName, qty, tabCounts }
          checked: true,
          dlQty: 0
        });
      }

      const group = map.get(key);
      group.totalAvail += qty;

      const bKey = `${accountId}||${tabKey}`;
      if (!group.accountBuckets.has(bKey)) {
        group.accountBuckets.set(bKey, {
          accountId,
          accountName,
          tabKey,
          qty: 0
        });
      }
      group.accountBuckets.get(bKey).qty += qty;
    }

    // Sort buckets by account order, then Ready to Ship -> Pending -> On Hold
    const tabPriority = { ready_to_ship: 0, pending: 1, on_hold: 2 };
    skuGroups = Array.from(map.values()).map((g) => {
      const byAccount = Array.from(g.accountBuckets.values()).sort((a, b) => {
        const idxA = accountOrder.indexOf(a.accountId);
        const idxB = accountOrder.indexOf(b.accountId);
        if (idxA !== idxB) return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
        return (tabPriority[a.tabKey] ?? 9) - (tabPriority[b.tabKey] ?? 9);
      });
      return {
        key: g.key,
        sku: g.sku,
        productName: g.productName,
        size: g.size,
        color: g.color,
        totalAvail: g.totalAvail,
        byAccount,
        checked: true,
        dlQty: g.totalAvail
      };
    }).sort((a, b) => {
      const bySku = a.sku.localeCompare(b.sku, undefined, { sensitivity: 'base' });
      if (bySku !== 0) return bySku;
      const bySize = compareSizes(a.size, b.size);
      if (bySize !== 0) return bySize;
      return a.color.localeCompare(b.color, undefined, { sensitivity: 'base' });
    });
  }

  function renderSkuSelectionTable() {
    skuSelectionBody.innerHTML = '';
    const query = (skuSearchInput.value || '').trim().toLowerCase();

    const visibleGroups = skuGroups.filter((g) => {
      if (!query) return true;
      return (
        g.sku.toLowerCase().includes(query) ||
        g.productName.toLowerCase().includes(query) ||
        g.size.toLowerCase().includes(query) ||
        g.color.toLowerCase().includes(query)
      );
    });

    if (visibleGroups.length === 0) {
      skuSelectionBody.innerHTML =
        '<tr><td colspan="4" class="empty-cell">No scanned SKUs match. Scan orders first.</td></tr>';
      return;
    }

    for (const group of visibleGroups) {
      const tr = document.createElement('tr');

      // Checkbox cell
      const tdCheck = document.createElement('td');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = group.checked;
      cb.addEventListener('change', () => {
        group.checked = cb.checked;
        if (!group.checked) group.dlQty = 0;
        else if (group.dlQty === 0) group.dlQty = group.totalAvail;
        qtyInput.value = String(group.dlQty);
        recomputeAllocationPlan();
        renderManifestPreview();
      });
      tdCheck.appendChild(cb);

      // SKU + Breakdown cell
      const tdInfo = document.createElement('td');
      const skuDiv = document.createElement('div');
      skuDiv.className = 'sku-title';
      skuDiv.textContent = group.sku;

      const subDiv = document.createElement('div');
      subDiv.className = 'sku-sub';
      subDiv.textContent = `${group.productName.slice(0, 40)}${group.productName.length > 40 ? '…' : ''} • ${group.size} • ${group.color}`;

      // Aggregate per account name for display: "Store 1: 60 | Store 2: 40"
      const perStore = new Map();
      for (const b of group.byAccount) {
        perStore.set(b.accountName, (perStore.get(b.accountName) || 0) + b.qty);
      }
      const breakdownStr = Array.from(perStore.entries())
        .map(([name, q]) => `${name}: ${q}`)
        .join(' | ');

      const breakDiv = document.createElement('div');
      breakDiv.className = 'sku-breakdown';
      breakDiv.textContent = breakdownStr;

      tdInfo.appendChild(skuDiv);
      tdInfo.appendChild(subDiv);
      tdInfo.appendChild(breakDiv);

      // Available cell
      const tdAvail = document.createElement('td');
      tdAvail.style.textAlign = 'center';
      tdAvail.style.fontWeight = '700';
      tdAvail.textContent = String(group.totalAvail);

      // Download Qty input cell
      const tdQty = document.createElement('td');
      tdQty.style.textAlign = 'center';
      const qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.className = 'qty-input';
      qtyInput.min = '0';
      qtyInput.max = String(group.totalAvail);
      qtyInput.value = String(group.dlQty);
      qtyInput.addEventListener('input', () => {
        let val = parseInt(qtyInput.value, 10);
        if (!Number.isFinite(val) || val < 0) val = 0;
        if (val > group.totalAvail) val = group.totalAvail;
        group.dlQty = val;
        group.checked = val > 0;
        cb.checked = group.checked;
        recomputeAllocationPlan();
        renderManifestPreview();
      });
      tdQty.appendChild(qtyInput);

      tr.appendChild(tdCheck);
      tr.appendChild(tdInfo);
      tr.appendChild(tdAvail);
      tr.appendChild(tdQty);
      skuSelectionBody.appendChild(tr);
    }
  }

  /**
   * Cross-Account Waterfall Allocation + Account-First Grouping:
   * Pre-computes all SKU allocations upfront and groups them by accountId
   * so each account is visited ONLY ONCE.
   */
  function recomputeAllocationPlan() {
    const accountOrder = (scrapedResults?.accountIds || []).length
      ? scrapedResults.accountIds
      : accounts.map((a) => a.id);

    const byAccountMap = new Map();

    for (const group of skuGroups) {
      if (!group.checked || group.dlQty <= 0) continue;
      let remaining = group.dlQty;

      for (const bucket of group.byAccount) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, bucket.qty);
        if (take > 0) {
          if (!byAccountMap.has(bucket.accountId)) {
            byAccountMap.set(bucket.accountId, {
              accountId: bucket.accountId,
              accountName: bucket.accountName,
              items: [],
              totalQty: 0
            });
          }
          const accEntry = byAccountMap.get(bucket.accountId);
          accEntry.items.push({
            key: group.key,
            sku: group.sku,
            size: group.size,
            color: group.color,
            tabKey: bucket.tabKey,
            qty: take
          });
          accEntry.totalQty += take;
          remaining -= take;
        }
      }
    }

    currentAccountQueue = Array.from(byAccountMap.values())
      .filter((a) => a.totalQty > 0)
      .sort((a, b) => {
        const idxA = accountOrder.indexOf(a.accountId);
        const idxB = accountOrder.indexOf(b.accountId);
        return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
      });

    if (currentAccountQueue.length === 0) {
      allocationPreviewBox.innerHTML =
        '<span class="muted-text">Select SKUs and enter Download Qty above to preview account split.</span>';
      startDownloadBtn.disabled = true;
      return;
    }

    allocationPreviewBox.innerHTML = '';
    for (const accJob of currentAccountQueue) {
      // Summarize per-SKU qty for this account (across tabs)
      const skuTotals = new Map();
      for (const it of accJob.items) {
        const label = `${it.sku} [${it.size}]`;
        skuTotals.set(label, (skuTotals.get(label) || 0) + it.qty);
      }
      const skuListStr = Array.from(skuTotals.entries())
        .map(([lbl, q]) => `${lbl} (${q})`)
        .join(', ');

      const line = document.createElement('div');
      line.className = 'alloc-line';
      const left = document.createElement('span');
      left.innerHTML = `<strong>${escHtml(accJob.accountName)}:</strong> ${escHtml(skuListStr)}`;
      const right = document.createElement('strong');
      right.style.whiteSpace = 'nowrap';
      right.style.marginLeft = '6px';
      right.textContent = '1 visit';
      line.appendChild(left);
      line.appendChild(right);
      allocationPreviewBox.appendChild(line);
    }

    startDownloadBtn.disabled = false;
  }

  function renderVerificationReport() {
    if (!downloadReport || !Array.isArray(downloadReport.entries) || downloadReport.entries.length === 0) {
      verificationSection.classList.add('hidden');
      return;
    }

    verificationSection.classList.remove('hidden');
    verificationList.innerHTML = '';

    let hasFailed = false;
    for (const entry of downloadReport.entries) {
      if (entry.status !== 'SUCCESS') hasFailed = true;

      const card = document.createElement('div');
      card.className = `ver-item ver-${entry.status}`;

      const top = document.createElement('div');
      top.className = 'ver-top';
      const variantLabel = entry.size ? ` (${entry.size}${entry.color && entry.color !== '-' ? ` / ${entry.color}` : ''})` : '';
      top.innerHTML = `<span>${escHtml(entry.status)}: ${escHtml(entry.accountName)} — ${escHtml(entry.sku)}${escHtml(variantLabel)}</span><span>${entry.downloadedQty}/${entry.requestedQty}</span>`;

      const reason = document.createElement('div');
      reason.className = 'ver-reason';
      const filePart = entry.filename ? `File: ${entry.filename} • ` : '';
      reason.textContent = `${filePart}${entry.reason || ''}`;

      card.appendChild(top);
      card.appendChild(reason);
      verificationList.appendChild(card);
    }

    retryFailedBtn.classList.toggle('hidden', !hasFailed);
  }

  // =========================================================================
  // VIEW 4: NORMALIZATION & EXACT MANIFEST PDF EXPORT
  // =========================================================================
  function getManifestSourceItems() {
    if (!scrapedResults || !Array.isArray(scrapedResults.items) || scrapedResults.items.length === 0) {
      return [];
    }
    const scope = document.querySelector('input[name="pdfScope"]:checked')?.value || 'all';
    if (scope === 'all') {
      return scrapedResults.items;
    }

    // Selected / Downloaded only: cap each SKU+Size+Color variant to its selected dlQty
    const selectedMap = new Map();
    for (const g of skuGroups) {
      if (g.checked && g.dlQty > 0) {
        selectedMap.set(g.key, g.dlQty);
      }
    }

    const remainingMap = new Map(selectedMap);
    const filtered = [];
    for (const item of scrapedResults.items) {
      const sku = (item.sku || 'N/A').trim().toLowerCase();
      const size = (item.size || 'Free Size').trim().toLowerCase();
      const color = normalizeColorValue(item.color).toLowerCase();
      const k = `${sku}||${size}||${color}`;
      const rem = remainingMap.get(k) || 0;
      if (rem <= 0) continue;
      const itemQty = Number(item.qty) > 0 ? Number(item.qty) : 1;
      const take = Math.min(rem, itemQty);
      filtered.push({ ...item, qty: take });
      remainingMap.set(k, rem - take);
    }
    return filtered;
  }

  function aggregateForManifest(rawItems) {
    const groupedMap = new Map();
    const uniqueProductNames = new Set();
    let totalPieces = 0;

    for (const item of rawItems) {
      const productName = cleanProductName(item.productName);
      const sku = (item.sku || 'N/A').replace(/\s+/g, ' ').trim();
      const size = (item.size || 'Free Size').replace(/\s+/g, ' ').trim();
      const color = normalizeColorValue(item.color);
      const qty = Number(item.qty) > 0 ? Number(item.qty) : 1;

      uniqueProductNames.add(productName.toLowerCase());
      totalPieces += qty;

      const key = `${sku.toLowerCase()}||${size.toLowerCase()}||${color.toLowerCase()}`;
      if (groupedMap.has(key)) {
        groupedMap.get(key).qty += qty;
      } else {
        groupedMap.set(key, { productName, sku, size, color, qty });
      }
    }

    const rows = Array.from(groupedMap.values()).sort((a, b) => {
      const bySku = a.sku.localeCompare(b.sku, undefined, { sensitivity: 'base' });
      if (bySku !== 0) return bySku;
      const bySize = compareSizes(a.size, b.size);
      if (bySize !== 0) return bySize;
      return a.color.localeCompare(b.color, undefined, { sensitivity: 'base' });
    });

    return {
      rows,
      uniqueProductsCount: uniqueProductNames.size,
      totalPieces
    };
  }

  function renderManifestPreview() {
    const sourceItems = getManifestSourceItems();
    manifestPreviewBody.innerHTML = '';

    if (sourceItems.length === 0) {
      manifestMeta.textContent = 'No orders ready for PDF.';
      generatePdfBtn.disabled = true;
      manifestPreviewBody.innerHTML = '<tr><td colspan="5" class="empty-cell">No manifest rows yet.</td></tr>';
      return;
    }

    const agg = aggregateForManifest(sourceItems);
    manifestMeta.textContent = `Total Orders: ${sourceItems.length} | Products: ${agg.uniqueProductsCount} | Total Pieces: ${agg.totalPieces}`;
    generatePdfBtn.disabled = false;

    agg.rows.forEach((row, idx) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="text-align:center; color:#64748b;">${idx + 1}</td>
        <td><div class="sku-title">${escHtml(row.sku)}</div><div class="sku-sub">${escHtml(row.productName.slice(0, 38))}${row.productName.length > 38 ? '…' : ''}</div></td>
        <td>${escHtml(row.size)}</td>
        <td>${escHtml(row.color)}</td>
        <td style="text-align:right; font-weight:700; color:#16a34a;">${row.qty}</td>
      `;
      manifestPreviewBody.appendChild(tr);
    });
  }

  function formatTimestamp(date) {
    const pad = (n) => String(n).padStart(2, '0');
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const year = date.getFullYear();
    let hours = date.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${month}/${day}/${year}, ${pad(hours)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${ampm}`;
  }

  function formatFilenameDate(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function generateManifestPdf() {
    const sourceItems = getManifestSourceItems();
    if (sourceItems.length === 0) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
      errorBanner.textContent = 'jsPDF library failed to load from libs/jspdf.umd.min.js.';
      errorBanner.classList.remove('hidden');
      return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const now = new Date();

    const agg = aggregateForManifest(sourceItems);
    const totalOrders = sourceItems.length;
    const totalProducts = agg.uniqueProductsCount;
    const totalPieces = agg.totalPieces;

    const accountScopeText = (scrapedResults?.accountNames || []).join(', ') || 'All Accounts';
    const tabsText = (scrapedResults?.selectedTabs || [])
      .map((t) => TAB_LABELS[t] || t)
      .join(', ');

    // 1. Header Block (Exact Specification)
    const leftMargin = 14;
    let y = 16;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(30, 41, 59); // #1e293b
    doc.text('Meesho Order - SKU & Variant Manifest', leftMargin, y);

    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139); // #64748b
    doc.text(`Generated: ${formatTimestamp(now)} | Warehouse Pick & Pack Manifest`, leftMargin, y);

    y += 5.5;
    doc.setTextColor(71, 85, 105); // #475569
    doc.text(`Accounts: ${accountScopeText} | Tabs: ${tabsText}`, leftMargin, y);

    y += 6.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42); // #0f172a
    doc.text(
      `Total Orders: ${totalOrders}    |    Products: ${totalProducts}    |    Total Pieces: ${totalPieces}`,
      leftMargin,
      y
    );

    // 2. Main Table (5 Columns: # 12mm, SKU 82mm, Size 32mm, Color 34mm, Qty 22mm)
    const tableBody = agg.rows.map((row, idx) => [
      String(idx + 1),
      row.sku,
      row.size,
      row.color,
      String(row.qty)
    ]);

    doc.autoTable({
      startY: y + 5,
      margin: { left: leftMargin, right: 14, bottom: 18 },
      head: [['#', 'SKU', 'Size', 'Color', 'Qty']],
      body: tableBody,
      foot: [['', 'Total', '', '', `${totalPieces} pcs`]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.4,
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
        overflow: 'linebreak'
      },
      headStyles: {
        fillColor: [44, 62, 80], // #2c3e50
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'left'
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252] // #f8fafc
      },
      footStyles: {
        fillColor: [226, 232, 240],
        textColor: [15, 23, 42],
        fontStyle: 'bold'
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { halign: 'left', cellWidth: 82 },
        2: { halign: 'left', cellWidth: 32 },
        3: { halign: 'left', cellWidth: 34 },
        4: { halign: 'right', cellWidth: 22, fontStyle: 'bold' }
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 0) data.cell.styles.halign = 'center';
        if ((data.section === 'head' || data.section === 'foot') && data.column.index === 4) {
          data.cell.styles.halign = 'right';
        }
      }
    });

    // 3. Page Footer (Page X of Y)
    const totalPages = doc.internal.getNumberOfPages();
    const pageHeight = doc.internal.pageSize.getHeight();
    const pageWidth = doc.internal.pageSize.getWidth();

    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Meesho Order SKU Extractor', leftMargin, pageHeight - 10);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 10, { align: 'right' });
    }

    doc.save(`meesho_manifest_${formatFilenameDate(now)}.pdf`);
  }

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // EVENT LISTENERS
  // =========================================================================
  toggleAddAccountBtn.addEventListener('click', () => {
    if (accountForm.classList.contains('hidden')) openAccountForm();
    else closeAccountForm();
  });

  cancelAccountBtn.addEventListener('click', closeAccountForm);

  togglePasswordBtn.addEventListener('click', () => {
    accPassword.type = accPassword.type === 'password' ? 'text' : 'password';
  });

  accountForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = accLabel.value.trim();
    const loginId = accLoginId.value.trim();
    const password = accPassword.value;
    if (!label || !loginId || !password) return;

    const existingId = editAccountId.value;
    if (existingId) {
      accounts = accounts.map((a) =>
        a.id === existingId ? { ...a, label, loginId, password } : a
      );
    } else {
      const newAcc = {
        id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label,
        loginId,
        password
      };
      accounts.push(newAcc);
      if (!selectedSingleId) selectedSingleId = newAcc.id;
      selectedMultiIds.add(newAcc.id);
    }

    await saveAccounts();
    await saveUiPrefs();
    closeAccountForm();
    renderAccounts();
  });

  modeSingleBtn.addEventListener('click', async () => {
    mode = 'single';
    applyModeUI();
    await saveUiPrefs();
    renderAccounts();
  });

  modeMultiBtn.addEventListener('click', async () => {
    mode = 'multi';
    applyModeUI();
    await saveUiPrefs();
    renderAccounts();
  });

  selectAllAccounts.addEventListener('change', async () => {
    if (selectAllAccounts.checked) selectedMultiIds = new Set(accounts.map((a) => a.id));
    else selectedMultiIds.clear();
    await saveUiPrefs();
    renderAccounts();
  });

  startScrapeBtn.addEventListener('click', async () => {
    errorBanner.classList.add('hidden');

    const selectedTabs = Array.from(
      document.querySelectorAll('input[name="orderTab"]:checked')
    ).map((el) => el.value);

    if (selectedTabs.length === 0) {
      errorBanner.textContent = 'Please select at least one order tab (On Hold, Pending, or Ready to Ship).';
      errorBanner.classList.remove('hidden');
      return;
    }

    const selectedAccounts =
      mode === 'single'
        ? accounts.filter((a) => a.id === selectedSingleId)
        : accounts.filter((a) => selectedMultiIds.has(a.id));

    if (selectedAccounts.length === 0) {
      errorBanner.textContent = 'Please add and select at least one Meesho account.';
      errorBanner.classList.remove('hidden');
      return;
    }

    await chrome.runtime.sendMessage({
      type: 'START_SCRAPE',
      payload: {
        accounts: selectedAccounts,
        selectedTabs,
        mode
      }
    });
  });

  stopScrapeBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'STOP_SCRAPE' }));
  stopDownloadBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'STOP_SCRAPE' }));

  clearDataBtn.addEventListener('click', async () => {
    scrapedResults = null;
    downloadReport = null;
    await chrome.storage.local.remove(['scrapedResults', 'scrapeState', 'downloadReport']);
    applyScrapeState({ status: 'idle', progressPercent: 0, progressMessage: '', error: null });
    rebuildSkuGroups();
    renderScanSummary();
    renderSkuSelectionTable();
    recomputeAllocationPlan();
    renderVerificationReport();
    renderManifestPreview();
  });

  skuSearchInput.addEventListener('input', renderSkuSelectionTable);

  toggleAllSkusCheck.addEventListener('change', () => {
    const on = toggleAllSkusCheck.checked;
    for (const g of skuGroups) {
      g.checked = on;
      g.dlQty = on ? g.totalAvail : 0;
    }
    renderSkuSelectionTable();
    recomputeAllocationPlan();
    renderManifestPreview();
  });

  selectAllSkusBtn.addEventListener('click', () => {
    for (const g of skuGroups) {
      g.checked = true;
      g.dlQty = g.totalAvail;
    }
    toggleAllSkusCheck.checked = true;
    renderSkuSelectionTable();
    recomputeAllocationPlan();
    renderManifestPreview();
  });

  resetSkuQtysBtn.addEventListener('click', () => {
    for (const g of skuGroups) {
      g.checked = false;
      g.dlQty = 0;
    }
    toggleAllSkusCheck.checked = false;
    renderSkuSelectionTable();
    recomputeAllocationPlan();
    renderManifestPreview();
  });

  startDownloadBtn.addEventListener('click', async () => {
    if (currentAccountQueue.length === 0) return;
    await chrome.runtime.sendMessage({
      type: 'START_SELECTIVE_DOWNLOAD',
      payload: {
        accountQueue: currentAccountQueue,
        accounts
      }
    });
  });

  retryFailedBtn.addEventListener('click', async () => {
    if (!downloadReport || !Array.isArray(downloadReport.entries)) return;
    const failedByAcc = new Map();
    for (const e of downloadReport.entries) {
      if (e.status === 'SUCCESS') continue;
      const rem = Math.max(1, e.requestedQty - (e.downloadedQty || 0));
      if (!failedByAcc.has(e.accountId)) {
        failedByAcc.set(e.accountId, {
          accountId: e.accountId,
          accountName: e.accountName,
          items: [],
          totalQty: 0
        });
      }
      const k = `${(e.sku || '').trim().toLowerCase()}||${(e.size || '').trim().toLowerCase()}||${(e.color || '').trim().toLowerCase()}`;
      const acc = failedByAcc.get(e.accountId);
      acc.items.push({
        key: k,
        sku: e.sku,
        size: e.size || '',
        color: e.color || '',
        tabKey: e.tabKey || 'ready_to_ship',
        qty: rem
      });
      acc.totalQty += rem;
    }

    const retryQueue = Array.from(failedByAcc.values()).filter((a) => a.totalQty > 0);
    if (retryQueue.length === 0) return;

    await chrome.runtime.sendMessage({
      type: 'START_SELECTIVE_DOWNLOAD',
      payload: {
        accountQueue: retryQueue,
        accounts
      }
    });
  });

  if (clearReportBtn) {
    clearReportBtn.addEventListener('click', async () => {
      downloadReport = null;
      await chrome.storage.local.remove('downloadReport');
      renderVerificationReport();
    });
  }

  pdfScopeRadios.forEach((r) => r.addEventListener('change', renderManifestPreview));
  generatePdfBtn.addEventListener('click', generateManifestPdf);

  // =========================================================================
  // VIEW 3B: MERGE & CROP LABELS
  // =========================================================================
  function renderCollectedPdfs() {
    if (!collectedPdfsList) return;
    collectedPdfsList.innerHTML = '';

    if (collectedLabelPdfs.length === 0) {
      collectedPdfsList.innerHTML =
        '<div class="empty-state">No downloaded Meesho label PDFs collected in this session yet.</div>';
      if (selectAllCollectedPdfs) selectAllCollectedPdfs.checked = false;
      return;
    }

    for (const item of collectedLabelPdfs) {
      const row = document.createElement('div');
      row.className = 'collected-pdf-item';

      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedCollectedIds.has(item.id);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedCollectedIds.add(item.id);
        else selectedCollectedIds.delete(item.id);
        if (selectAllCollectedPdfs) {
          selectAllCollectedPdfs.checked = selectedCollectedIds.size === collectedLabelPdfs.length;
        }
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'collected-pdf-name';
      nameSpan.title = item.filename;
      nameSpan.textContent = item.shortName;

      label.appendChild(cb);
      label.appendChild(nameSpan);

      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'muted-text';
      sizeSpan.textContent = item.fileSize ? `${Math.max(1, Math.round(item.fileSize / 1024))} KB` : '';

      row.appendChild(label);
      row.appendChild(sizeSpan);
      collectedPdfsList.appendChild(row);
    }

    if (selectAllCollectedPdfs) {
      selectAllCollectedPdfs.checked = selectedCollectedIds.size === collectedLabelPdfs.length;
    }
  }

  function addManualPdfFiles(fileList) {
    const incoming = Array.from(fileList || []).filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (incoming.length === 0) return;
    manualPdfFiles = [...manualPdfFiles, ...incoming];
    manualFilesSummary.textContent = `${manualPdfFiles.length} manual file(s) ready: ${manualPdfFiles.map((f) => f.name).join(', ')}`;
  }

  if (selectAllCollectedPdfs) {
    selectAllCollectedPdfs.addEventListener('change', () => {
      if (selectAllCollectedPdfs.checked) {
        selectedCollectedIds = new Set(collectedLabelPdfs.map((p) => p.id));
      } else {
        selectedCollectedIds.clear();
      }
      renderCollectedPdfs();
    });
  }

  if (clearCollectedPdfsBtn) {
    clearCollectedPdfsBtn.addEventListener('click', async () => {
      collectedLabelPdfs = [];
      selectedCollectedIds.clear();
      manualPdfFiles = [];
      manualFilesSummary.textContent = '';
      await chrome.storage.local.set({ collectedLabelPdfs: [] });
      renderCollectedPdfs();
    });
  }

  if (browsePdfFilesBtn && manualPdfFilesInput) {
    browsePdfFilesBtn.addEventListener('click', () => manualPdfFilesInput.click());
    manualPdfFilesInput.addEventListener('change', () => {
      addManualPdfFiles(manualPdfFilesInput.files);
      manualPdfFilesInput.value = '';
    });
  }

  if (pdfDropZone) {
    pdfDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      pdfDropZone.classList.add('dragover');
    });
    pdfDropZone.addEventListener('dragleave', () => pdfDropZone.classList.remove('dragover'));
    pdfDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      pdfDropZone.classList.remove('dragover');
      addManualPdfFiles(e.dataTransfer?.files);
    });
  }

  if (sizePresetGrid) {
    sizePresetGrid.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedPreset = btn.dataset.preset || '4x6';
        sizePresetGrid.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
        customSizeRow.classList.toggle('hidden', selectedPreset !== 'custom');
      });
    });
  }

  cropModeRadios.forEach((r) => {
    r.addEventListener('change', () => {
      const modeVal = document.querySelector('input[name="cropMode"]:checked')?.value || 'auto';
      customMarginsBox.classList.toggle('hidden', modeVal !== 'custom');
    });
  });

  if (mergeCropBtn) {
    mergeCropBtn.addEventListener('click', async () => {
      mergeErrorBanner.classList.add('hidden');
      const autoSources = collectedLabelPdfs.filter((p) => selectedCollectedIds.has(p.id));
      const manualSources = manualPdfFiles.map((file) => ({ name: file.name, shortName: file.name, file }));
      const sources = [...autoSources, ...manualSources];

      if (sources.length === 0) {
        mergeErrorBanner.textContent = 'Select at least one auto-collected PDF or browse/drop PDF files.';
        mergeErrorBanner.classList.remove('hidden');
        return;
      }

      mergeCropBtn.disabled = true;
      mergeProgressBox.classList.remove('hidden');
      mergeProgressFill.style.width = '5%';
      mergeProgressText.textContent = 'Starting PDF merge & crop...';

      try {
        const cropMode = document.querySelector('input[name="cropMode"]:checked')?.value || 'auto';
        const result = await window.MeeshoPdfProcessor.mergeAndCropLabelPdfs({
          sources,
          preset: selectedPreset,
          customWidth: customWidthInput.value,
          customHeight: customHeightInput.value,
          customUnit: customUnitSelect.value,
          cropMode,
          margins: {
            topPct: trimTopInput.value,
            bottomPct: trimBottomInput.value,
            leftPct: trimLeftInput.value,
            rightPct: trimRightInput.value
          },
          scaleToFit: scaleToFitCheck.checked,
          onProgress: ({ message, percent }) => {
            mergeProgressFill.style.width = `${percent || 0}%`;
            mergeProgressText.textContent = message || '';
          }
        });

        mergeProgressFill.style.width = '100%';
        mergeProgressText.textContent = `Done! Merged ${result.totalFiles} file(s) (${result.totalLabels} label(s)) -> ${result.filename}`;
      } catch (err) {
        mergeErrorBanner.textContent = err.message || 'Failed to merge & crop PDFs.';
        mergeErrorBanner.classList.remove('hidden');
      } finally {
        mergeCropBtn.disabled = false;
      }
    });
  }

  // Live updates from background.js
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'STATE_UPDATED' && msg.scrapeState) {
      applyScrapeState(msg.scrapeState);
      if (msg.scrapeState.status === 'done') {
        chrome.storage.local.get(['scrapedResults', 'downloadReport']).then((res) => {
          scrapedResults = res.scrapedResults || null;
          downloadReport = res.downloadReport || null;
          rebuildSkuGroups();
          renderScanSummary();
          renderSkuSelectionTable();
          recomputeAllocationPlan();
          renderVerificationReport();
          renderManifestPreview();
        });
      }
    } else if (msg.type === 'DOWNLOAD_REPORT_UPDATED' && msg.downloadReport) {
      downloadReport = msg.downloadReport;
      renderVerificationReport();
    } else if (msg.type === 'COLLECTED_PDFS_UPDATED' && Array.isArray(msg.collectedLabelPdfs)) {
      collectedLabelPdfs = msg.collectedLabelPdfs;
      for (const p of collectedLabelPdfs) {
        selectedCollectedIds.add(p.id);
      }
      renderCollectedPdfs();
    }
  });

  // =========================================================================
  // PRO LICENSE & UPGRADE FLOW
  // =========================================================================
  function renderLicenseUI(lic) {
    if (!licenseBadge || !upgradeProBtn) return;
    if (lic && lic.active) {
      licenseBadge.className = 'badge badge-pro';
      licenseBadge.textContent = 'Pro Active';
      licenseBadge.title = lic.expiresAt ? `Expires: ${new Date(lic.expiresAt).toLocaleDateString()}` : 'Pro Active';
      upgradeProBtn.classList.add('hidden');
    } else {
      licenseBadge.className = 'badge badge-free';
      licenseBadge.textContent = 'Free';
      licenseBadge.title = 'Free Plan';
      upgradeProBtn.classList.remove('hidden');
    }
  }

  async function refreshLicenseStatus() {
    if (!extensionUserId) return;
    try {
      const resp = await fetch(`${LICENSE_API_BASE}/api/license-status?userId=${encodeURIComponent(extensionUserId)}`);
      if (!resp.ok) return;
      const lic = await resp.json();
      renderLicenseUI(lic);
    } catch (_) {
      // Backend offline — keep current UI state silently
    }
  }

  if (upgradeProBtn) {
    upgradeProBtn.addEventListener('click', async () => {
      upgradeProBtn.disabled = true;
      const origText = upgradeProBtn.textContent;
      upgradeProBtn.textContent = 'Opening...';
      try {
        const resp = await fetch(`${LICENSE_API_BASE}/api/create-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: extensionUserId, planId: 'pro_monthly' })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.checkoutUrl) {
          throw new Error(data.error || `HTTP ${resp.status}`);
        }
        await chrome.tabs.create({ url: data.checkoutUrl });
      } catch (err) {
        if (errorBanner) {
          errorBanner.textContent = `Upgrade failed: ${err.message}`;
          errorBanner.classList.remove('hidden');
        }
      } finally {
        upgradeProBtn.disabled = false;
        upgradeProBtn.textContent = origText;
      }
    });
  }

  if (refreshLicenseBtn) {
    refreshLicenseBtn.addEventListener('click', refreshLicenseStatus);
  }

  window.addEventListener('focus', refreshLicenseStatus);

  init();
})();
