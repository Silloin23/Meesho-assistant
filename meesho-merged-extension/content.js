/**
 * content.js — Meesho Supplier Panel DOM Scraper, Login Automation & Selective Downloader
 * Injected into https://supplier.meesho.com/*
 */

(() => {
  if (window.__meeshoExtractorLoaded) return;
  window.__meeshoExtractorLoaded = true;

  // =========================================================================
  // CONFIGURABLE SELECTORS (Isolated for resilience against React SPA updates)
  // =========================================================================
  const SELECTORS = {
    login: {
      idInput: [
        'input[name="emailOrPhone"]',
        'input[name="email"]',
        'input[name="mobile"]',
        'input[name="username"]',
        'input[type="email"]',
        'input[type="tel"]',
        'input[aria-label*="Email" i]',
        'input[placeholder*="Email" i]',
        'input[placeholder*="Mobile" i]',
        'input[placeholder*="Phone" i]',
        'form input[type="text"]'
      ],
      passwordInput: [
        'input[name="password"]',
        'input[type="password"]',
        'input[aria-label*="Password" i]',
        'input[placeholder*="Password" i]'
      ],
      submitButton: [],
      switchToLoginLink: [
        'a:has-text("Log in")',
        'button:has-text("Log in")',
        'a:has-text("Login")',
        'button:has-text("Login")',
        'a[href*="/login"]'
      ],
      otpIndicators: [
        'input[name="otp"]',
        'input[placeholder*="OTP" i]',
        'input[aria-label*="OTP" i]',
        'input[autocomplete="one-time-code"]',
        'iframe[src*="recaptcha" i]',
        'iframe[src*="captcha" i]',
        '[class*="captcha" i]'
      ]
    },

    auth: {
      profileTrigger: [
        'img[alt="shop-profile"]',
        '[data-testid="profile-menu"]',
        '[data-testid="user-menu"]',
        'nav [class*="profile" i]',
        '[class*="profile" i]',
        'header button[aria-haspopup="true"]'
      ],
      logoutButton: [
        '[data-testid="logout"]',
        'button',
        'a',
        'li[role="menuitem"]',
        'div[role="menuitem"]'
      ]
    },

    orders: {
      sidebarOrdersLink: [
        'nav a:has-text("Orders")',
        'nav button:has-text("Orders")',
        'a[href*="/orders"]',
        '[role="navigation"] a:has-text("Orders")',
        '[role="navigation"] div:has-text("Orders")'
      ],
      tabRoutes: {
        on_hold: 'hold',
        pending: 'pending',
        ready_to_ship: 'ready-to-ship'
      },
      tabLabels: {
        on_hold: ['on hold', 'on-hold', 'hold'],
        pending: ['pending'],
        ready_to_ship: ['ready to ship', 'ready-to-ship']
      },
      virtualTableRegion: [
        '[aria-label*="virtualised sticky table" i]',
        '[role="region"][aria-label*="table" i]',
        'table',
        '[role="table"]'
      ],
      loadingIndicators: [
        '[role="progressbar"]',
        '.MuiCircularProgress-root',
        '[class*="spinner" i]',
        '[class*="loader" i]',
        '[class*="loading" i]'
      ],
      nextPageButton: [
        'button[aria-label*="next" i]',
        'a[aria-label*="next" i]',
        '[data-testid*="next-page" i]',
        'ul.pagination li.next a',
        'ul.pagination li.next button'
      ],
      bulkDownloadButtons: [
        'button:has-text("Download Selected")',
        'button:has-text("Download Labels")',
        'button:has-text("Download Label")',
        'button:has-exact-text("Label")',
        'button:has-text("Accept & Download")',
        'button:has-text("Accept Selected Orders")',
        'button:has-text("Accept Selected")'
      ],
      acceptConfirmButtons: [
        '[role="dialog"] button:has-text("Accept Order")',
        '.MuiDialog-root button:has-text("Accept Order")',
        'button:has-exact-text("Accept Order")',
        '[role="dialog"] button:has-exact-text("Accept")',
        '[role="dialog"] button:has-text("Confirm")',
        '[role="dialog"] button:has-text("Yes")',
        '.MuiDialog-root button:has-exact-text("Accept")',
        '.MuiDialog-root button:has-text("Confirm")'
      ],
      acceptDoneButtons: [
        '[role="dialog"] button:has-exact-text("Got it")',
        '.MuiDialog-root button:has-exact-text("Got it")',
        'button:has-exact-text("Got it")'
      ],
      labelModalDownloadButtons: [
        '[role="dialog"] button:has-text("Label")',
        '.MuiDialog-root button:has-text("Label")',
        '[role="dialog"] button[aria-label*="download label" i]',
        '.MuiDialog-root button[aria-label*="download label" i]'
      ],
      rowActionButtons: [
        'button:has-text("Download Label")',
        'button:has-text("download Label")',
        'button:has-text("Accept & Download")',
        'button:has-text("Accept")',
        'button:has-text("Label")'
      ],
      errorToasts: [
        '[role="alert"]',
        '.MuiAlert-root',
        '.MuiSnackbar-root',
        '[class*="toast" i]',
        '[class*="error" i]'
      ]
    }
  };

  // Editable color keyword map for SKU / title normalization
  const COLOR_KEYWORD_MAP = {
    'navy blue': 'Navy Blue',
    'sky blue': 'Sky Blue',
    'skyblue': 'Sky Blue',
    'royal blue': 'Royal Blue',
    'dark green': 'Dark Green',
    'baby pink': 'Baby Pink',
    'hot pink': 'Hot Pink',
    'black': 'Black',
    'white': 'White',
    'red': 'Red',
    'blue': 'Blue',
    'green': 'Green',
    'olive': 'Olive',
    'yellow': 'Yellow',
    'mustard': 'Mustard',
    'mustar': 'Mustard',
    'pink': 'Pink',
    'rani': 'Pink',
    'magenta': 'Magenta',
    'purple': 'Purple',
    'lavender': 'Lavender',
    'labender': 'Lavender',
    'violet': 'Violet',
    'orange': 'Orange',
    'peach': 'Peach',
    'brown': 'Brown',
    'beige': 'Beige',
    'biege': 'Beige',
    'cream': 'Cream',
    'grey': 'Grey',
    'gray': 'Grey',
    'charcoal': 'Charcoal',
    'silver': 'Silver',
    'gold': 'Gold',
    'golden': 'Gold',
    'maroon': 'Maroon',
    'wine': 'Wine',
    'teal': 'Teal',
    'turquoise': 'Turquoise',
    'multicolor': 'Multicolor',
    'multi': 'Multicolor'
  };

  let stopRequested = false;

  // =========================================================================
  // DOM & REACT HELPERS
  // =========================================================================
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  function queryFirst(selectorList, root = document, requireEnabled = false) {
    for (const sel of selectorList) {
      if (sel.includes(':has-exact-text(') || sel.includes(':has-text(')) {
        const isExact = sel.includes(':has-exact-text(');
        const match = sel.match(/^(.+?):has-(?:exact-)?text\("(.+)"\)$/);
        if (match) {
          const [, baseSel, text] = match;
          const targetLower = text.toLowerCase();
          try {
            const candidates = root.querySelectorAll(baseSel);
            for (const el of candidates) {
              const elText = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
              const matched = isExact ? elText === targetLower : elText.includes(targetLower);
              if (
                matched &&
                isVisible(el) &&
                (!requireEnabled || (!el.disabled && el.getAttribute('aria-disabled') !== 'true'))
              ) {
                return el;
              }
            }
          } catch (_) {}
        }
        continue;
      }
      try {
        const els = root.querySelectorAll(sel);
        for (const el of els) {
          if (
            isVisible(el) &&
            (!requireEnabled || (!el.disabled && el.getAttribute('aria-disabled') !== 'true'))
          ) {
            return el;
          }
        }
      } catch (_) {}
    }
    return null;
  }

  function findInputByLabelText(phrases) {
    const labels = document.querySelectorAll('label');
    for (const label of labels) {
      const txt = (label.textContent || '').trim().toLowerCase();
      if (phrases.some((p) => txt.includes(p.toLowerCase()))) {
        const forId = label.getAttribute('for');
        if (forId) {
          const target = document.getElementById(forId);
          if (target && isVisible(target)) return target;
        }
        const parentControl = label.closest('.MuiFormControl-root, div, form');
        if (parentControl) {
          const input = parentControl.querySelector('input:not([type="hidden"])');
          if (input && isVisible(input)) return input;
        }
      }
    }
    return null;
  }

  function setNativeInputValue(input, value) {
    input.focus();
    const descriptor =
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value') ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  async function waitForElement(selectorList, timeoutMs = 15000, labelFallbackPhrases = null) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      let el = queryFirst(selectorList);
      if (!el && labelFallbackPhrases) {
        el = findInputByLabelText(labelFallbackPhrases);
      }
      if (el && isVisible(el)) return el;
      await sleep(300);
    }
    return null;
  }

  async function waitForLoadingToFinish(timeoutMs = 15000) {
    const start = Date.now();
    await sleep(350);
    while (Date.now() - start < timeoutMs) {
      const spinner = queryFirst(SELECTORS.orders.loadingIndicators);
      if (!spinner || !isVisible(spinner)) {
        return;
      }
      await sleep(300);
    }
  }

  /**
   * MutationObserver + idle timeout helper for React SPA order list loading.
   */
  function waitForDomIdle(targetNode = document.body, idleMs = 600, maxWaitMs = 8000) {
    return new Promise((resolve) => {
      if (!targetNode) {
        resolve();
        return;
      }
      let idleTimer = null;
      let maxTimer = null;
      const done = () => {
        if (idleTimer) clearTimeout(idleTimer);
        if (maxTimer) clearTimeout(maxTimer);
        observer.disconnect();
        resolve();
      };
      const observer = new MutationObserver(() => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(done, idleMs);
      });
      observer.observe(targetNode, { childList: true, subtree: true });
      idleTimer = setTimeout(done, idleMs);
      maxTimer = setTimeout(done, maxWaitMs);
    });
  }

  function triggerClick(el) {
    if (!el) return;
    try {
      // Never dispatch MouseEvent('click') AND call el.click() — that triggers two clicks!
      if (typeof el.click === 'function') {
        el.click();
      } else {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    } catch (_) {}
  }

  // =========================================================================
  // AUTHENTICATION HELPERS
  // =========================================================================
  function isSignupPage() {
    return location.href.toLowerCase().includes('/auth/signup');
  }

  function isLoginPage() {
    const href = location.href.toLowerCase();
    if (href.includes('/root/login') || href.includes('/login') || href.includes('/signin')) {
      return true;
    }
    if (isSignupPage()) {
      return true;
    }
    const pwd =
      queryFirst(SELECTORS.login.passwordInput) ||
      findInputByLabelText(['password']);
    const id =
      queryFirst(SELECTORS.login.idInput) ||
      findInputByLabelText(['email id or mobile', 'email', 'mobile']);
    return Boolean(pwd && id && isVisible(pwd));
  }

  function detectLoggedInIdentifier() {
    try {
      const loggedIn = !isLoginPage();
      let storedEmailOrPhone = '';
      for (const k of Object.keys(localStorage)) {
        if (/user|supplier|profile|auth|email|phone/i.test(k)) {
          const val = localStorage.getItem(k) || '';
          const emailMatch = val.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/i);
          if (emailMatch) {
            storedEmailOrPhone = emailMatch[0];
            break;
          }
          const phoneMatch = val.match(/\b[6-9]\d{9}\b/);
          if (phoneMatch) {
            storedEmailOrPhone = phoneMatch[0];
            break;
          }
        }
      }
      return {
        isLoggedIn: loggedIn,
        isSignup: isSignupPage(),
        identifier: storedEmailOrPhone || ''
      };
    } catch (_) {
      return { isLoggedIn: !isLoginPage(), isSignup: isSignupPage(), identifier: '' };
    }
  }

  function checkLoginStatus() {
    if (!isLoginPage()) {
      return { ok: true, state: 'logged_in', ...detectLoggedInIdentifier() };
    }
    const otpField = queryFirst(SELECTORS.login.otpIndicators);
    if (otpField && isVisible(otpField)) {
      return {
        ok: true,
        state: 'otp',
        error: 'Waiting for OTP/CAPTCHA verification...'
      };
    }
    const bodyTxt = (document.body?.innerText || '').toLowerCase();
    if (/\benter\s+otp\b|\bverify\s+otp\b|\bcaptcha\b/i.test(bodyTxt)) {
      return {
        ok: true,
        state: 'otp',
        error: 'Waiting for OTP/CAPTCHA verification...'
      };
    }
    const alertEl = document.querySelector('[role="alert"], [class*="error" i]');
    if (alertEl && isVisible(alertEl)) {
      const errTxt = alertEl.textContent.trim();
      if (/invalid|incorrect|wrong|failed|not found/i.test(errTxt)) {
        return { ok: true, state: 'error', error: `Meesho login error: ${errTxt}` };
      }
    }
    return { ok: true, state: 'on_login', isSignup: isSignupPage() };
  }

  function findPasswordLoginButton() {
    const buttons = document.querySelectorAll('button');
    for (const btn of buttons) {
      if (!isVisible(btn)) continue;
      const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim();
      if (/otp|forgot/i.test(txt)) continue;
      if (/^log\s*in$|^sign\s*in$/i.test(txt)) {
        return btn;
      }
    }
    return null;
  }

  async function performLogin(loginId, password) {
    stopRequested = false;
    if (!isLoginPage()) {
      return { ok: true, alreadyLoggedIn: true };
    }

    if (isSignupPage()) {
      const loginLink = queryFirst(SELECTORS.login.switchToLoginLink);
      if (loginLink) {
        loginLink.click();
        return { ok: true, clickedSwitchToLogin: true };
      }
      return { ok: true, needsNavigateToLogin: true };
    }

    const idInput = await waitForElement(
      SELECTORS.login.idInput,
      12000,
      ['email id or mobile', 'email', 'mobile number']
    );
    const pwdInput = await waitForElement(
      SELECTORS.login.passwordInput,
      12000,
      ['password']
    );

    if (!idInput || !pwdInput) {
      return {
        ok: false,
        error: 'Could not locate Meesho login input fields on ' + location.pathname
      };
    }

    setNativeInputValue(idInput, loginId);
    await sleep(250);
    setNativeInputValue(pwdInput, password);
    await sleep(300);

    const submitBtn = findPasswordLoginButton();
    if (!submitBtn) {
      return { ok: false, error: 'Could not locate the exact password "Log in" button.' };
    }

    // Poll up to 5 seconds until the exact password "Log in" button is enabled
    const enableStart = Date.now();
    while (
      Date.now() - enableStart < 5000 &&
      (submitBtn.disabled || submitBtn.getAttribute('aria-disabled') === 'true')
    ) {
      await sleep(150);
    }

    if (submitBtn.disabled || submitBtn.getAttribute('aria-disabled') === 'true') {
      return { ok: false, error: 'Password "Log in" button remained disabled after filling credentials.' };
    }

    submitBtn.click();
    return { ok: true, submitted: true };
  }

  function findLogoutElement() {
    const selectors = [...SELECTORS.auth.logoutButton, 'li', 'span', 'p', 'div'];
    const seen = new Set();
    for (const sel of selectors) {
      let nodes;
      try {
        nodes = document.querySelectorAll(sel);
      } catch (_) {
        continue;
      }
      for (const el of nodes) {
        if (seen.has(el)) continue;
        seen.add(el);
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (
          (txt === 'logout' || txt === 'log out' || txt === 'sign out') &&
          isVisible(el) &&
          el.children.length <= 2
        ) {
          return el;
        }
      }
    }
    return null;
  }

  async function performLogout() {
    if (isLoginPage()) {
      return { ok: true, alreadyLoggedOut: true };
    }

    const profileImg = queryFirst(SELECTORS.auth.profileTrigger);
    if (profileImg) {
      const rowContainer =
        profileImg.closest('nav > div, [role="navigation"] > div, header') ||
        profileImg.parentElement?.parentElement ||
        profileImg.parentElement;

      const targets = [];
      if (rowContainer) {
        rowContainer.querySelectorAll('svg, button, [role="button"]').forEach((t) => targets.push(t));
        if (rowContainer.lastElementChild) targets.push(rowContainer.lastElementChild);
        targets.push(rowContainer);
      }
      targets.push(profileImg.closest('button, [role="button"], div') || profileImg);

      for (const target of targets) {
        triggerClick(target);
        await sleep(350);
        const logoutEl = findLogoutElement();
        if (logoutEl) {
          triggerClick(logoutEl);
          return { ok: true, clickedLogout: true };
        }
      }
    }

    const directLogout = findLogoutElement();
    if (directLogout) {
      triggerClick(directLogout);
      return { ok: true, clickedLogout: true };
    }

    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch (_) {}
    return { ok: true, needsNavigateToLogin: true };
  }

  // =========================================================================
  // DATA NORMALIZATION & ROW PARSING
  // =========================================================================
  function cleanProductName(rawName) {
    if (!rawName) return 'Unknown Product';
    return String(rawName)
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[•\-\s]+/, '')
      .trim() || 'Unknown Product';
  }

  function inferColorFromText(text) {
    if (!text) return '';
    const lower = String(text).replace(/[_\-]+/g, ' ').toLowerCase();
    // Match multi-word colors first
    const keys = Object.keys(COLOR_KEYWORD_MAP).sort((a, b) => b.length - a.length);
    for (const key of keys) {
      const regex = new RegExp(`\\b${key}\\b`, 'i');
      if (regex.test(lower)) {
        return COLOR_KEYWORD_MAP[key];
      }
    }
    return '';
  }

  function normalizeColor(rawColor, sku, productName) {
    const cleaned = (rawColor || '').replace(/\s+/g, ' ').trim();
    if (cleaned && cleaned !== '-' && cleaned.toLowerCase() !== 'n/a') {
      const mapped = COLOR_KEYWORD_MAP[cleaned.toLowerCase()];
      return mapped || cleaned;
    }
    return inferColorFromText(sku) || inferColorFromText(productName) || '-';
  }

  function normalizeOrderItem(raw, accountId, accountName, tabKey) {
    const productName = cleanProductName(raw.productName);
    const sku = (raw.sku || 'N/A').replace(/\s+/g, ' ').trim();
    const size = (raw.size || 'Free Size').replace(/\s+/g, ' ').trim();
    const color = normalizeColor(raw.color, sku, productName);
    const parsedQty = parseInt(String(raw.qty || '1').replace(/[^\d]/g, ''), 10);
    const qty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;

    return {
      accountId: accountId || '',
      accountName: accountName || '',
      accountLabel: accountName || '',
      tabKey,
      orderStatus: tabKey,
      labelStatus: raw.labelStatus || '',
      orderId: raw.orderId || '',
      subOrderId: raw.subOrderId || '',
      productName,
      sku,
      size,
      color,
      qty
    };
  }

  function getTableColumnMap(tableEl) {
    const map = {};
    const headers = tableEl.querySelectorAll('thead th, [role="columnheader"]');
    headers.forEach((th, idx) => {
      const txt = (th.textContent || '').trim().toLowerCase();
      if (txt.includes('product') || txt.includes('item') || txt.includes('title')) map.product = idx;
      else if (txt.includes('sub-order') || txt.includes('sub order')) map.subOrderId = idx;
      else if (txt === 'sku id' || txt.includes('sku')) map.sku = idx;
      else if (txt.includes('size')) map.size = idx;
      else if (txt.includes('color') || txt.includes('colour')) map.color = idx;
      else if (txt.includes('qty') || txt.includes('quantity')) map.qty = idx;
      else if (txt.includes('action')) map.action = idx;
    });
    return map;
  }

  function extractFieldsByHeuristics(rowEl) {
    const text = (rowEl.innerText || '').trim();
    const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

    const extractLabel = (patterns) => {
      for (const pat of patterns) {
        const match = text.match(pat);
        if (match && match[1]) return match[1].trim();
      }
      return '';
    };

    const sku = extractLabel([
      /SKU\s*(?:ID|Code)?\s*(?:[:\-]\s*|\r?\n+\s*)([^\r\n|]+)/i,
      /Seller\s*SKU\s*(?:[:\-]\s*|\r?\n+\s*)([^\r\n|]+)/i
    ]);
    const size = extractLabel([/Size\s*(?:[:\-]\s*|\r?\n+\s*)([^\r\n|,]+)/i]);
    const color = extractLabel([/Colou?r\s*(?:[:\-]\s*|\r?\n+\s*)([^\r\n|,]+)/i]);
    const qty = extractLabel([/(?:Qty|Quantity)\s*(?:[:\-]\s*|\r?\n+\s*)(\d+)/i]);

    const subOrderMatch = text.match(/\b(\d{12,24}_\d+)\b/);
    const subOrderId = subOrderMatch ? subOrderMatch[1] : '';
    const orderIdMatch = text.match(/Order\s*(?:ID|No\.?)\s*(?:[:\-]\s*|\r?\n+\s*)(\d{10,24})/i);
    const orderId = orderIdMatch ? orderIdMatch[1] : (subOrderId ? subOrderId.split('_')[0] : '');

    let productName = '';
    const titleEl = rowEl.querySelector(
      '[data-testid*="product-name" i], [class*="productName" i], [class*="product-name" i], [class*="ProductTitle" i], a[href*="catalog"], a[href*="product"]'
    );
    if (titleEl && titleEl.textContent.trim()) {
      productName = titleEl.textContent.trim();
    } else {
      for (const line of lines) {
        if (
          line.length > 6 &&
          !/^(sub[\s\-]*order|order\s*(?:id|no)|sku|size|colou?r|qty|quantity|accept|cancel|download|label|delivery\s*partner|dispatch\s*date|sla|meesho\s*id|₹|\d+$)/i.test(line)
        ) {
          productName = line;
          break;
        }
      }
    }

    return { productName, sku, size, color, qty, subOrderId, orderId };
  }

  function extractRowsFromContainer(container, colMap, accountId, accountName, tabKey, withElements = false) {
    const results = [];
    const rows = container.querySelectorAll('tbody tr, [role="row"]');

    for (const row of rows) {
      if (!isVisible(row)) continue;
      if (row.querySelector('th, [role="columnheader"]')) continue;

      const cells = row.querySelectorAll('td, [role="cell"], [role="gridcell"]');
      if (cells.length === 0) continue;

      const heuristic = extractFieldsByHeuristics(row);
      const getCellText = (idx) => {
        if (idx === undefined || !cells[idx]) return '';
        const cellLines = cells[idx].innerText
          .split(/\n+/)
          .map((l) => l.trim())
          .filter((l) => l && !/^order\s*id\s*:/i.test(l));
        return cellLines[0] || '';
      };

      let orderId = heuristic.orderId;
      if (colMap.product !== undefined && cells[colMap.product]) {
        const m = cells[colMap.product].innerText.match(/Order\s*ID\s*[:\-]\s*(\d{10,24})/i);
        if (m) orderId = m[1];
      }

      const rawText = row.innerText || '';
      let labelStatus = '';
      if (tabKey === 'ready_to_ship') {
        if (/\bnot\s+downloaded\b/i.test(rawText)) {
          labelStatus = 'Not Downloaded';
        } else if (/\bdownloaded\b/i.test(rawText)) {
          labelStatus = 'Downloaded';
        }
      }

      const raw = {
        productName: getCellText(colMap.product) || heuristic.productName,
        sku: getCellText(colMap.sku) || heuristic.sku,
        size: getCellText(colMap.size) || heuristic.size,
        color: getCellText(colMap.color) || heuristic.color,
        qty: getCellText(colMap.qty) || heuristic.qty || '1',
        subOrderId: getCellText(colMap.subOrderId) || heuristic.subOrderId,
        orderId,
        labelStatus
      };

      if (raw.productName || raw.sku) {
        const item = normalizeOrderItem(raw, accountId, accountName, tabKey);
        if (withElements) {
          results.push({ item, rowEl: row });
        } else {
          results.push(item);
        }
      }
    }
    return results;
  }

  /**
   * Fallback for Meesho's mobile/responsive card layout (narrow viewport),
   * where orders render as vertical <div> cards instead of <table> / [role="row"].
   */
  function scrapeCardRows(accountId, accountName, tabKey, withElements = false) {
    const results = [];
    const seenCardEls = new Set();
    const seenSubOrders = new Set();

    // Walk text nodes / leaf elements containing a Sub-order ID (e.g. 368256180583414336_1)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue || '';
      const m = val.match(/\b(\d{12,24}_\d+)\b/);
      if (!m) continue;
      const subId = m[1];
      if (seenSubOrders.has(subId)) continue;

      // Walk up to the order card container (largest ancestor that still contains only 1 sub-order ID and has SKU/Order info)
      let el = node.parentElement;
      let cardEl = null;
      while (el && el !== document.body && el !== document.documentElement) {
        const txt = el.innerText || '';
        const matches = txt.match(/\b\d{12,24}_\d+\b/g) || [];
        const uniqueSubs = new Set(matches);
        if (uniqueSubs.size > 1) break;
        if (/sku|quantity|qty|size|order\s*no/i.test(txt)) {
          cardEl = el;
        }
        el = el.parentElement;
      }

      if (!cardEl || !isVisible(cardEl) || seenCardEls.has(cardEl)) continue;
      seenCardEls.add(cardEl);
      seenSubOrders.add(subId);

      const heuristic = extractFieldsByHeuristics(cardEl);
      const rawText = cardEl.innerText || '';
      let labelStatus = '';
      if (tabKey === 'ready_to_ship') {
        if (/\bnot\s+downloaded\b/i.test(rawText)) labelStatus = 'Not Downloaded';
        else if (/\bdownloaded\b/i.test(rawText)) labelStatus = 'Downloaded';
      }

      const raw = {
        productName: heuristic.productName,
        sku: heuristic.sku,
        size: heuristic.size,
        color: heuristic.color,
        qty: heuristic.qty || '1',
        subOrderId: heuristic.subOrderId || subId,
        orderId: heuristic.orderId,
        labelStatus
      };

      if (raw.productName || raw.sku) {
        const item = normalizeOrderItem(raw, accountId, accountName, tabKey);
        results.push(withElements ? { item, rowEl: cardEl } : item);
      }
    }

    return results;
  }

  function scrapeVisibleRows(accountId, accountName, tabKey, withElements = false) {
    const results = [];
    const tables = document.querySelectorAll(SELECTORS.orders.virtualTableRegion.join(','));

    for (const table of tables) {
      if (!isVisible(table)) continue;
      const colMap = getTableColumnMap(table);
      results.push(...extractRowsFromContainer(table, colMap, accountId, accountName, tabKey, withElements));
    }

    if (results.length === 0) {
      const docColMap = getTableColumnMap(document);
      results.push(...extractRowsFromContainer(document, docColMap, accountId, accountName, tabKey, withElements));
    }

    // Mobile/responsive card layout fallback
    if (results.length === 0) {
      results.push(...scrapeCardRows(accountId, accountName, tabKey, withElements));
    }

    return results;
  }

  // =========================================================================
  // NAVIGATION & TAB HELPERS
  // =========================================================================
  function clickOrdersSidebar() {
    if (location.href.includes('/orders/')) {
      return { ok: true, alreadyOnOrders: true };
    }
    const sidebarLink = queryFirst(SELECTORS.orders.sidebarOrdersLink);
    if (sidebarLink) {
      sidebarLink.click();
      return { ok: true, clicked: true };
    }
    return { ok: false, clicked: false };
  }

  function normalizeTabLabel(rawText) {
    return (rawText || '')
      .replace(/\(\s*\d+\s*\)/g, '')
      .replace(/[\s\n\r]*\d+\s*$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  const ALLOWED_TAB_KEYS = new Set(['on_hold', 'pending', 'ready_to_ship']);

  async function switchToOrderTab(tabKey) {
    if (!ALLOWED_TAB_KEYS.has(tabKey)) {
      throw new Error(`Unsupported order tab: ${tabKey}`);
    }

    const targetSlug = SELECTORS.orders.tabRoutes[tabKey];
    const targetLabels = SELECTORS.orders.tabLabels[tabKey] || [];

    await waitForElement(['[role="tablist"]', '[role="tab"]'], 6000);

    const tabCandidates = document.querySelectorAll(
      '[role="tablist"] [role="tab"], [role="tab"], [role="tablist"] button, [role="tablist"] a'
    );
    for (const el of tabCandidates) {
      if (!isVisible(el)) continue;
      const txt = normalizeTabLabel(el.textContent);
      if (targetLabels.some((lbl) => txt === lbl || txt.startsWith(lbl + ' '))) {
        if (el.getAttribute('aria-selected') !== 'true') {
          el.click();
          await waitForDomIdle(document.body, 500, 6000);
        }
        await waitForLoadingToFinish(12000);
        return true;
      }
    }

    return location.href.includes(`/${targetSlug}`);
  }

  async function waitForOrdersTableOrEmpty(accountId, accountName, tabKey, timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (stopRequested) return;
      const rows = scrapeVisibleRows(accountId, accountName, tabKey);
      if (rows.length > 0) return;

      const bodyText = (document.body?.innerText || '').toLowerCase();
      if (
        /no\s+orders?\s*(found|yet|available|here|to\s+display)?|nothing\s+to\s+show|0\s+orders?/i.test(bodyText)
      ) {
        await sleep(300);
        if (scrapeVisibleRows(accountId, accountName, tabKey).length === 0) return;
      }
      await sleep(350);
    }
  }

  function findNextPageButton() {
    for (const sel of SELECTORS.orders.nextPageButton) {
      try {
        const btn = document.querySelector(sel);
        if (btn && isVisible(btn)) {
          const isDisabled =
            btn.disabled ||
            btn.getAttribute('aria-disabled') === 'true' ||
            btn.classList.contains('disabled') ||
            btn.classList.contains('Mui-disabled') ||
            btn.closest('li')?.classList.contains('disabled');
          return isDisabled ? null : btn;
        }
      } catch (_) {}
    }
    return null;
  }

  function isScrollableY(el) {
    if (!el || el.scrollHeight <= el.clientHeight + 20) return false;
    const style = window.getComputedStyle(el);
    return style.overflowY === 'auto' || style.overflowY === 'scroll' || el === document.scrollingElement;
  }

  function findScrollableTableContainer() {
    const region = queryFirst(SELECTORS.orders.virtualTableRegion);
    if (region) {
      if (isScrollableY(region)) return region;
      for (const el of region.querySelectorAll('div, section')) {
        if (isScrollableY(el)) return el;
      }
      let parent = region.parentElement;
      while (parent && parent !== document.documentElement) {
        if (isScrollableY(parent)) return parent;
        parent = parent.parentElement;
      }
    }
    if (document.scrollingElement && document.scrollingElement.scrollHeight > window.innerHeight + 20) {
      return document.scrollingElement;
    }
    return null;
  }

  // =========================================================================
  // SCRAPE WORKFLOW
  // =========================================================================
  async function scrapeOrderTab({ accountId, accountName, accountLabel, tabKey, tabDisplayName, accountIndex, totalAccounts }) {
    stopRequested = false;
    const storeName = accountName || accountLabel || 'Account';

    if (isLoginPage()) {
      return { ok: false, needsLogin: true, error: 'Not logged in.' };
    }

    await switchToOrderTab(tabKey);
    await waitForLoadingToFinish(12000);
    await waitForOrdersTableOrEmpty(accountId, storeName, tabKey, 10000);

    const uniqueMap = new Map();
    const pendingBatch = [];
    const BATCH_SIZE = 50;

    const flushBatch = async () => {
      if (pendingBatch.length === 0) return;
      const batch = pendingBatch.splice(0, pendingBatch.length);
      try {
        await chrome.runtime.sendMessage({
          type: 'SCRAPE_BATCH',
          accountId,
          accountName: storeName,
          tabKey,
          items: batch
        });
      } catch (err) {
        console.warn(`[MeeshoScraper] Failed to stream batch for ${storeName}/${tabKey}:`, err?.message || err);
      }
    };

    const recordItems = (rows) => {
      let added = 0;
      for (const item of rows) {
        const dedupKey = item.subOrderId
          ? `sub:${item.subOrderId}`
          : `row:${item.productName}|${item.sku}|${item.size}|${item.qty}`;
        if (!uniqueMap.has(dedupKey)) {
          uniqueMap.set(dedupKey, item);
          pendingBatch.push(item);
          added += 1;
        }
      }
      return added;
    };

    let page = 1;
    const MAX_PAGES = 1000;
    let stopReason = 'completed';

    console.log(`[MeeshoScraper] Start scraping ${storeName} (${accountIndex}/${totalAccounts}) | tab=${tabDisplayName}`);

    while (page <= MAX_PAGES) {
      if (stopRequested) {
        stopReason = 'stopped_by_user';
        await flushBatch();
        return { ok: false, stopped: true, streamedBatches: true, orderCount: uniqueMap.size, reason: stopReason };
      }

      chrome.runtime.sendMessage({
        type: 'SCRAPE_PROGRESS',
        message: `[${storeName} ${accountIndex}/${totalAccounts}] Reading ${tabDisplayName} — Page ${page} (${uniqueMap.size} orders)...`
      }).catch(() => {});

      recordItems(scrapeVisibleRows(accountId, storeName, tabKey));
      if (pendingBatch.length >= BATCH_SIZE) {
        await flushBatch();
      }

      const scrollContainer = findScrollableTableContainer();
      if (scrollContainer) {
        const isDocScroll = scrollContainer === document.scrollingElement;
        const viewHeight = isDocScroll ? window.innerHeight : scrollContainer.clientHeight;
        if (scrollContainer.scrollHeight > viewHeight + 20) {
          scrollContainer.scrollTop = 0;
          await sleep(300);
          recordItems(scrapeVisibleRows(accountId, storeName, tabKey));

          let stagnantScrolls = 0;
          let scrollCount = 0;
          const MAX_SCROLLS = 5000;
          const stepPx = Math.max(250, Math.floor(viewHeight * 0.6));

          while (stagnantScrolls < 12 && scrollCount < MAX_SCROLLS && !stopRequested) {
            const prevScrollTop = scrollContainer.scrollTop;
            scrollContainer.scrollTop = prevScrollTop + stepPx;
            scrollCount += 1;

            // Progressive wait when stalled so slow lazy-load / API batches can arrive
            const waitMs = stagnantScrolls >= 3 ? 1200 : 450;
            await sleep(waitMs);
            if (stagnantScrolls >= 2) {
              await waitForLoadingToFinish(6000);
            }

            const newlyAdded = recordItems(scrapeVisibleRows(accountId, storeName, tabKey));
            if (pendingBatch.length >= BATCH_SIZE) {
              await flushBatch();
            }

            if (newlyAdded > 0) {
              chrome.runtime.sendMessage({
                type: 'SCRAPE_PROGRESS',
                message: `[${storeName} ${accountIndex}/${totalAccounts}] Reading ${tabDisplayName} — ${uniqueMap.size} order(s)...`
              }).catch(() => {});
            }

            if (scrollContainer.scrollTop === prevScrollTop && newlyAdded === 0) {
              stagnantScrolls += 1;
            } else {
              stagnantScrolls = 0;
            }

            if (scrollCount % 25 === 0) {
              console.log(`[MeeshoScraper] ${storeName} | ${tabDisplayName} | page=${page} scroll=${scrollCount} total=${uniqueMap.size}`);
            }
          }

          if (scrollCount >= MAX_SCROLLS) {
            stopReason = `hit_max_scrolls_${MAX_SCROLLS}`;
            console.warn(`[MeeshoScraper] ${storeName} | ${tabDisplayName}: reached MAX_SCROLLS=${MAX_SCROLLS} at ${uniqueMap.size} orders.`);
          }
        }
      }

      await flushBatch();

      const nextBtn = findNextPageButton();
      if (!nextBtn) break;

      nextBtn.click();
      page += 1;
      await waitForDomIdle(document.body, 600, 8000);
      await waitForLoadingToFinish(12000);
    }

    await flushBatch();
    console.log(`[MeeshoScraper] Finished ${storeName} | ${tabDisplayName} | total=${uniqueMap.size} | reason=${stopReason}`);

    return {
      ok: true,
      streamedBatches: true,
      orderCount: uniqueMap.size,
      reason: stopReason
    };
  }

  // =========================================================================
  // SELECTIVE DOWNLOAD AUTOMATION
  // =========================================================================
  function detectErrorToast() {
    for (const sel of SELECTORS.orders.errorToasts) {
      try {
        const els = document.querySelectorAll(sel);
        for (const el of els) {
          if (!isVisible(el)) continue;
          const txt = (el.textContent || '').trim();
          if (/fail|error|unable|cannot|invalid|limit|try again/i.test(txt)) {
            return txt.slice(0, 140);
          }
        }
      } catch (_) {}
    }
    return '';
  }

  async function selectAndDownloadSku({ sku, size, color, targetQty, tabKey, accountId, accountName }) {
    stopRequested = false;
    const normalizedTargetSku = (sku || '').trim().toLowerCase();
    const normalizedTargetSize = (size || '').trim().toLowerCase();
    const normalizedTargetColor = (color || '').trim().toLowerCase();
    const needed = Math.max(1, Number(targetQty) || 1);

    if (isLoginPage()) {
      return { ok: false, selectedCount: 0, requestedQty: needed, reason: 'Session logged out.' };
    }

    await switchToOrderTab(tabKey);
    await waitForLoadingToFinish(12000);
    await waitForOrdersTableOrEmpty(accountId, accountName, tabKey, 8000);

    const selectedKeys = new Set();
    const matchedSingleActionButtons = [];
    let totalRowsScanned = 0;
    let skuMatchedCount = 0;
    let checkboxFailedCount = 0;

    let page = 1;
    const MAX_PAGES = 50;

    while (selectedKeys.size < needed && page <= MAX_PAGES && !stopRequested) {
      const scrollContainer = findScrollableTableContainer();
      const isDocScroll = scrollContainer === document.scrollingElement;
      const viewHeight = scrollContainer
        ? (isDocScroll ? window.innerHeight : scrollContainer.clientHeight)
        : 600;

      if (scrollContainer && scrollContainer.scrollHeight > viewHeight + 20) {
        scrollContainer.scrollTop = 0;
        await sleep(300);
      }

      let stagnant = 0;
      let scrolls = 0;
      while (selectedKeys.size < needed && stagnant < 5 && scrolls < 200 && !stopRequested) {
        const visible = scrapeVisibleRows(accountId, accountName, tabKey, true);
        totalRowsScanned += visible.length;
        let foundNewOnViewport = false;

        for (const { item, rowEl } of visible) {
          if (selectedKeys.size >= needed) break;
          if ((item.sku || '').trim().toLowerCase() !== normalizedTargetSku) continue;
          if (normalizedTargetSize && (item.size || '').trim().toLowerCase() !== normalizedTargetSize) continue;
          if (normalizedTargetColor && normalizedTargetColor !== '-' && (item.color || '').trim().toLowerCase() !== normalizedTargetColor) continue;

          skuMatchedCount += 1;
          const key = item.subOrderId || `${item.orderId}|${item.sku}|${item.size}|${rowEl.rowIndex}`;
          if (selectedKeys.has(key)) continue;

          const checkbox = rowEl.querySelector('input[type="checkbox"]');
          if (checkbox) {
            if (!checkbox.checked) {
              // Single native click only (never dispatchEvent('click') + .click(), which double-toggles!)
              checkbox.click();
              await sleep(150);
              if (!checkbox.checked) {
                const wrapper = checkbox.closest('label, span');
                if (wrapper) {
                  wrapper.click();
                  await sleep(150);
                }
              }
            }
            if (checkbox.checked) {
              selectedKeys.add(key);
              foundNewOnViewport = true;
            } else {
              checkboxFailedCount += 1;
            }
          } else {
            const actionBtn = queryFirst(SELECTORS.orders.rowActionButtons, rowEl);
            if (actionBtn) {
              selectedKeys.add(key);
              matchedSingleActionButtons.push(actionBtn);
              foundNewOnViewport = true;
            }
          }
        }

        if (selectedKeys.size >= needed || !scrollContainer || scrollContainer.scrollHeight <= viewHeight + 20) {
          break;
        }

        const prevTop = scrollContainer.scrollTop;
        scrollContainer.scrollTop = prevTop + Math.max(250, Math.floor(viewHeight * 0.6));
        scrolls += 1;
        await sleep(400);

        if (scrollContainer.scrollTop === prevTop && !foundNewOnViewport) {
          stagnant += 1;
        } else {
          stagnant = 0;
        }
      }

      if (selectedKeys.size >= needed) break;
      const nextBtn = findNextPageButton();
      if (!nextBtn) break;

      nextBtn.click();
      page += 1;
      await waitForDomIdle(document.body, 600, 6000);
      await waitForLoadingToFinish(12000);
    }

    if (selectedKeys.size === 0) {
      const detail = checkboxFailedCount > 0
        ? `Matched ${skuMatchedCount} row(s) for "${sku}" (${size}/${color}) on ${tabKey}, but checkbox did not stay checked.`
        : `No matching rows found for "${sku}" (${size || '-'} / ${color || '-'}) on ${tabKey} (scanned ${totalRowsScanned} row(s)).`;
      return {
        ok: false,
        selectedCount: 0,
        requestedQty: needed,
        reason: detail
      };
    }

    // Trigger enabled bulk action button (e.g. bottom bar "Label" on Ready to Ship, or "Accept Selected Orders" on Pending)
    await sleep(300);
    let downloadTriggered = false;
    let actionType = 'download';
    const bulkBtn = queryFirst(SELECTORS.orders.bulkDownloadButtons, document, true);
    if (bulkBtn) {
      const btnText = (bulkBtn.textContent || '').trim().toLowerCase();
      if (btnText.includes('accept') && !btnText.includes('download')) {
        actionType = 'accept';
      }
      triggerClick(bulkBtn);
      downloadTriggered = true;
    } else if (matchedSingleActionButtons.length > 0) {
      for (const btn of matchedSingleActionButtons) {
        if (isVisible(btn) && !btn.disabled) {
          const btnText = (btn.textContent || '').trim().toLowerCase();
          if (btnText.includes('accept') && !btnText.includes('download')) {
            actionType = 'accept';
          }
          triggerClick(btn);
          downloadTriggered = true;
          await sleep(400);
        }
      }
    }

    let acceptStillProcessing = false;
    await sleep(700);
    if (actionType === 'accept') {
      // 1. Click "Accept Order" in the "Accepting orders" confirmation modal
      const confirmStart = Date.now();
      let confirmClicked = false;
      while (Date.now() - confirmStart < 5000) {
        if (stopRequested) break;
        const confirmBtn = queryFirst(SELECTORS.orders.acceptConfirmButtons, document, true);
        if (confirmBtn) {
          triggerClick(confirmBtn);
          confirmClicked = true;
          break;
        }
        await sleep(300);
      }

      // 2. Wait up to 10s for "Got it"; if still "Processing..." after 10s, flag so background
      //    can switch to Ready to Ship and retry Pending if needed.
      if (confirmClicked) {
        const gotItStart = Date.now();
        let gotItDone = false;
        while (Date.now() - gotItStart < 10000) {
          if (stopRequested) break;
          const gotItBtn = queryFirst(SELECTORS.orders.acceptDoneButtons, document, true);
          if (gotItBtn) {
            triggerClick(gotItBtn);
            await sleep(800);
            gotItDone = true;
            break;
          }
          const errToast = detectErrorToast();
          if (errToast) break;
          await sleep(400);
        }
        if (!gotItDone && !stopRequested) {
          acceptStillProcessing = true;
        }
      }
    } else if (downloadTriggered) {
      // On Ready to Ship, clicking bulk "Label" opens the "Ready to Ship Labels" modal
      // which generates labels (~5-15s) and then enables "download Label" inside the modal.
      const modalStart = Date.now();
      while (Date.now() - modalStart < 25000) {
        if (stopRequested) break;
        const modalBtn = queryFirst(SELECTORS.orders.labelModalDownloadButtons, document, true);
        if (modalBtn) {
          triggerClick(modalBtn);
          await sleep(1000);
          break;
        }
        const errToast = detectErrorToast();
        if (errToast) break;
        await sleep(500);
      }
    }
    const errorToast = detectErrorToast();

    if (!downloadTriggered) {
      return {
        ok: false,
        selectedCount: selectedKeys.size,
        requestedQty: needed,
        reason: errorToast || 'Could not locate an enabled Label / Download / Accept button.'
      };
    }

    if (errorToast) {
      return {
        ok: false,
        selectedCount: selectedKeys.size,
        requestedQty: needed,
        reason: `Meesho error toast detected: ${errorToast}`
      };
    }

    return {
      ok: true,
      actionType,
      acceptStillProcessing,
      selectedCount: selectedKeys.size,
      requestedQty: needed
    };
  }

  async function triggerBatchActionAndWait(matchedSingleActionButtons = []) {
    await sleep(300);
    let downloadTriggered = false;
    let actionType = 'download';
    const bulkBtn = queryFirst(SELECTORS.orders.bulkDownloadButtons, document, true);
    if (bulkBtn) {
      const btnText = (bulkBtn.textContent || '').trim().toLowerCase();
      if (btnText.includes('accept') && !btnText.includes('download')) {
        actionType = 'accept';
      }
      triggerClick(bulkBtn);
      downloadTriggered = true;
    } else if (matchedSingleActionButtons.length > 0) {
      for (const btn of matchedSingleActionButtons) {
        if (isVisible(btn) && !btn.disabled) {
          const btnText = (btn.textContent || '').trim().toLowerCase();
          if (btnText.includes('accept') && !btnText.includes('download')) {
            actionType = 'accept';
          }
          triggerClick(btn);
          downloadTriggered = true;
          await sleep(400);
        }
      }
    }

    let acceptStillProcessing = false;
    await sleep(700);
    let labelStillProcessing = false;
    if (actionType === 'accept' && downloadTriggered) {
      const confirmStart = Date.now();
      let confirmClicked = false;
      while (Date.now() - confirmStart < 5000) {
        if (stopRequested) break;
        const confirmBtn = queryFirst(SELECTORS.orders.acceptConfirmButtons, document, true);
        if (confirmBtn) {
          triggerClick(confirmBtn);
          confirmClicked = true;
          break;
        }
        await sleep(300);
      }

      if (confirmClicked) {
        const gotItStart = Date.now();
        let gotItDone = false;
        while (Date.now() - gotItStart < 10000) {
          if (stopRequested) break;
          const gotItBtn = queryFirst(SELECTORS.orders.acceptDoneButtons, document, true);
          if (gotItBtn) {
            triggerClick(gotItBtn);
            await sleep(800);
            gotItDone = true;
            break;
          }
          const errToast = detectErrorToast();
          if (errToast) break;
          await sleep(400);
        }
        if (!gotItDone && !stopRequested) {
          acceptStillProcessing = true;
        }
      }
    } else if (downloadTriggered) {
      // Wait up to 20s for "Ready to Ship Labels" modal's download button (Meesho polls at 10s + ~3s overhead).
      const modalStart = Date.now();
      let modalBtnClicked = false;
      while (Date.now() - modalStart < 20000) {
        if (stopRequested) break;
        const modalBtn = queryFirst(SELECTORS.orders.labelModalDownloadButtons, document, true);
        if (modalBtn) {
          await sleep(250);
          triggerClick(modalBtn);
          await sleep(1500);
          modalBtnClicked = true;
          break;
        }
        const errToast = detectErrorToast();
        if (errToast) break;
        await sleep(400);
      }
      if (!modalBtnClicked && !stopRequested) {
        labelStillProcessing = true;
      }
    }

    const errorToast = detectErrorToast();
    return { downloadTriggered, actionType, acceptStillProcessing, labelStillProcessing, errorToast };
  }

  /**
   * Single-pass batch selection & download for ALL allocated SKUs on the active tab.
   */
  async function batchSelectAndDownload({ items, tabKey, accountId, accountName }) {
    stopRequested = false;
    if (isLoginPage()) {
      return { ok: false, totalSelected: 0, selectedByKey: {}, reason: 'Session logged out.' };
    }

    await switchToOrderTab(tabKey);
    await waitForLoadingToFinish(12000);
    await waitForOrdersTableOrEmpty(accountId, accountName, tabKey, 8000);

    // Mutable remaining map: key -> { sku, size, color, remaining }
    const remainingMap = new Map();
    const selectedByKey = {};
    for (const it of items || []) {
      const k = it.key || `${(it.sku || '').trim().toLowerCase()}||${(it.size || '').trim().toLowerCase()}||${(it.color || '').trim().toLowerCase()}`;
      remainingMap.set(k, {
        key: k,
        sku: (it.sku || '').trim().toLowerCase(),
        size: (it.size || '').trim().toLowerCase(),
        color: (it.color || '').trim().toLowerCase(),
        remaining: Math.max(0, Number(it.qty) || 0)
      });
      selectedByKey[k] = 0;
    }

    const hasRemaining = () => {
      for (const v of remainingMap.values()) {
        if (v.remaining > 0) return true;
      }
      return false;
    };

    const selectedRowKeys = new Set();
    let totalBatchesTriggered = 0;
    let lastActionType = 'download';
    let anyAcceptStillProcessing = false;
    let anyLabelStillProcessing = false;
    let lastError = '';

    let page = 1;
    const MAX_PAGES = 50;

    while (hasRemaining() && page <= MAX_PAGES && !stopRequested) {
      const scrollContainer = findScrollableTableContainer();
      const isDocScroll = scrollContainer === document.scrollingElement;
      const viewHeight = scrollContainer
        ? (isDocScroll ? window.innerHeight : scrollContainer.clientHeight)
        : 600;

      if (scrollContainer && scrollContainer.scrollHeight > viewHeight + 20) {
        scrollContainer.scrollTop = 0;
        await sleep(300);
      }

      let pageSelectedCount = 0;
      const pageSingleActionButtons = [];
      let stagnant = 0;
      let scrolls = 0;

      while (hasRemaining() && stagnant < 5 && scrolls < 200 && !stopRequested) {
        const visible = scrapeVisibleRows(accountId, accountName, tabKey, true);
        let foundNewOnViewport = false;

        for (const { item, rowEl } of visible) {
          if (!hasRemaining()) break;

          const itemSku = (item.sku || '').trim().toLowerCase();
          const itemSize = (item.size || '').trim().toLowerCase();
          const itemColor = (item.color || '').trim().toLowerCase();

          // Find matching allocation entry with remaining > 0
          let matchedEntry = null;
          for (const entry of remainingMap.values()) {
            if (entry.remaining <= 0) continue;
            if (entry.sku !== itemSku) continue;
            if (entry.size && entry.size !== itemSize) continue;
            if (entry.color && entry.color !== '-' && entry.color !== itemColor) continue;
            matchedEntry = entry;
            break;
          }
          if (!matchedEntry) continue;

          const rowKey = item.subOrderId || `${item.orderId}|${itemSku}|${itemSize}|${rowEl.rowIndex}`;
          if (selectedRowKeys.has(rowKey)) continue;

          const checkbox = rowEl.querySelector('input[type="checkbox"]');
          if (checkbox) {
            if (!checkbox.checked) {
              checkbox.click();
              await sleep(130);
              if (!checkbox.checked) {
                const wrapper = checkbox.closest('label, span');
                if (wrapper) {
                  wrapper.click();
                  await sleep(130);
                }
              }
            }
            if (checkbox.checked) {
              selectedRowKeys.add(rowKey);
              matchedEntry.remaining -= 1;
              selectedByKey[matchedEntry.key] = (selectedByKey[matchedEntry.key] || 0) + 1;
              pageSelectedCount += 1;
              foundNewOnViewport = true;
            }
          } else {
            const actionBtn = queryFirst(SELECTORS.orders.rowActionButtons, rowEl);
            if (actionBtn) {
              selectedRowKeys.add(rowKey);
              matchedEntry.remaining -= 1;
              selectedByKey[matchedEntry.key] = (selectedByKey[matchedEntry.key] || 0) + 1;
              pageSingleActionButtons.push(actionBtn);
              pageSelectedCount += 1;
              foundNewOnViewport = true;
            }
          }
        }

        if (!hasRemaining() || !scrollContainer || scrollContainer.scrollHeight <= viewHeight + 20) {
          break;
        }

        const prevTop = scrollContainer.scrollTop;
        scrollContainer.scrollTop = prevTop + Math.max(250, Math.floor(viewHeight * 0.6));
        scrolls += 1;
        await sleep(400);

        if (scrollContainer.scrollTop === prevTop && !foundNewOnViewport) {
          stagnant += 1;
        } else {
          stagnant = 0;
        }
      }

      // Trigger one combined download/accept for all selected rows on this page
      if (pageSelectedCount > 0) {
        const actionRes = await triggerBatchActionAndWait(pageSingleActionButtons);
        lastActionType = actionRes.actionType;
        if (actionRes.acceptStillProcessing) anyAcceptStillProcessing = true;
        if (actionRes.labelStillProcessing) anyLabelStillProcessing = true;
        if (!actionRes.downloadTriggered) {
          lastError = actionRes.errorToast || 'Could not locate an enabled Label / Accept button.';
          break;
        }
        if (actionRes.errorToast) {
          lastError = `Meesho error toast detected: ${actionRes.errorToast}`;
          break;
        }
        totalBatchesTriggered += 1;
      }

      if (!hasRemaining()) break;
      const nextBtn = findNextPageButton();
      if (!nextBtn) break;

      nextBtn.click();
      page += 1;
      await waitForDomIdle(document.body, 600, 6000);
      await waitForLoadingToFinish(12000);
    }

    const totalSelected = selectedRowKeys.size;
    if (totalSelected === 0) {
      return {
        ok: false,
        totalSelected: 0,
        selectedByKey,
        reason: lastError || `No matching rows found on ${tabKey}.`
      };
    }

    if (lastError) {
      return {
        ok: false,
        actionType: lastActionType,
        totalSelected,
        selectedByKey,
        reason: lastError
      };
    }

    return {
      ok: true,
      actionType: lastActionType,
      acceptStillProcessing: anyAcceptStillProcessing,
      labelStillProcessing: anyLabelStillProcessing,
      totalSelected,
      totalBatchesTriggered,
      selectedByKey
    };
  }

  // =========================================================================
  // MESSAGE ROUTER
  // =========================================================================
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;

    if (msg.type === 'PING') {
      sendResponse({ ok: true, url: location.href });
      return false;
    }

    if (msg.type === 'STOP_SCRAPE') {
      stopRequested = true;
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === 'CHECK_AUTH_STATE') {
      sendResponse({ ok: true, ...detectLoggedInIdentifier() });
      return false;
    }

    if (msg.type === 'CHECK_LOGIN_STATUS') {
      sendResponse(checkLoginStatus());
      return false;
    }

    if (msg.type === 'CLICK_ORDERS_SIDEBAR') {
      sendResponse(clickOrdersSidebar());
      return false;
    }

    if (msg.type === 'PERFORM_LOGOUT') {
      performLogout().then(sendResponse).catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (msg.type === 'PERFORM_LOGIN') {
      performLogin(msg.loginId, msg.password)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (msg.type === 'SCRAPE_TAB') {
      scrapeOrderTab(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (msg.type === 'SELECT_AND_DOWNLOAD_SKU') {
      selectAndDownloadSku(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, selectedCount: 0, requestedQty: msg.targetQty, reason: err.message }));
      return true;
    }

    if (msg.type === 'BATCH_SELECT_AND_DOWNLOAD') {
      batchSelectAndDownload(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, totalSelected: 0, selectedByKey: {}, reason: err.message }));
      return true;
    }

    return false;
  });
})();
