/**
 * Dark Mode for Google Docs & Sheets — Popup Script
 *
 * Reads and writes shared state to chrome.storage.local.
 * Sends messages to the active Docs or Sheets tab's content script
 * for immediate application without requiring a reload.
 */

(function () {
  'use strict';

  // ── Storage Keys (must match content.js) ──────────────────────────
  const STORAGE_KEYS = {
    enabled: 'gdocs_dark_enabled',
    strategy: 'gdocs_dark_strategy',
  };

  function getAppType(url) {
    if (!url) return null;
    if (url.startsWith('https://classroom.google.com/')) return 'classroom';
    if (url.startsWith('https://docs.google.com/document/')) return 'docs';
    if (url.startsWith('https://docs.google.com/spreadsheets/')) return 'sheets';
    return null;
  }

  let activeAppType = null;

  // ── DOM Elements ──────────────────────────────────────────────────
  const toggleDark = document.getElementById('toggleDark');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const cardTargeted = document.getElementById('cardTargeted');
  const cardFilter = document.getElementById('cardFilter');
  const imageNoticeText = document.getElementById('imageNoticeText');
  const notDocs = document.getElementById('notDocs');
  const mainContent = document.getElementById('mainContent');
  const reloadBanner = document.getElementById('reloadBanner');
  const reloadBannerText = document.getElementById('reloadBannerText');
  const reloadBtn = document.getElementById('reloadBtn');
  const strategyRadios = document.querySelectorAll('input[name="strategy"]');

  // ── Helpers ───────────────────────────────────────────────────────

  function updateUI(state) {
    const noun = activeAppType === 'sheets' ? 'sheet' : 'doc';

    // Toggle
    toggleDark.checked = state.enabled;
    statusDot.classList.toggle('active', state.enabled);
    statusText.textContent = state.enabled ? 'Dark mode on' : 'Dark mode off';

    // Strategy
    strategyRadios.forEach((radio) => {
      radio.checked = radio.value === state.strategy;
    });
    cardTargeted.classList.toggle('selected', state.strategy === 'targeted');
    cardFilter.classList.toggle('selected', state.strategy === 'filter');

    if (activeAppType === 'classroom') {
      imageNoticeText.textContent = state.strategy === 'filter'
        ? 'Full inversion also inverts images and attachment previews.'
        : 'Smart inversion restores colors for images, videos, and embedded previews.';
      return;
    }

    if (reloadBannerText) {
      reloadBannerText.textContent = `🔄 Reload ${noun} to refresh images`;
    }

    // Image notice
    if (state.strategy === 'filter') {
      imageNoticeText.textContent =
        'Full inversion mode — all images and media will appear inverted along with the page.';
    } else {
      imageNoticeText.textContent =
        `Smart mode restores images in natural colors. If your ${noun} is already open, reload to refresh existing images.`;
    }
  }

  function getState() {
    return {
      enabled: toggleDark.checked,
      strategy: document.querySelector('input[name="strategy"]:checked')?.value || 'targeted',
    };
  }

  function persistAndNotify() {
    const state = getState();
    const data = {};
    data[STORAGE_KEYS.enabled] = state.enabled;
    data[STORAGE_KEYS.strategy] = state.strategy;

    chrome.storage.local.set(data);

    // Update UI
    updateUI(state);

    if (activeAppType === 'classroom') return;

    // Show reload banner to prompt refreshing already-rendered images
    if (reloadBanner) {
      reloadBanner.classList.add('visible');
    }

    // Notify active tab's content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && getAppType(tabs[0].url)) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'GDOCS_DARK_UPDATE',
          enabled: state.enabled,
          strategy: state.strategy,
        });
      }
    });
  }

  // ── Event Listeners ───────────────────────────────────────────────

  toggleDark.addEventListener('change', persistAndNotify);

  strategyRadios.forEach((radio) => {
    radio.addEventListener('change', persistAndNotify);
  });

  if (reloadBtn) {
    reloadBtn.addEventListener('click', () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0] && tabs[0].id) {
          chrome.tabs.reload(tabs[0].id);
          window.close();
        }
      });
    });
  }

  // ── Initialization ────────────────────────────────────────────────

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    activeAppType = getAppType(tab && tab.url);

    if (!activeAppType) {
      notDocs.classList.add('visible');
      mainContent.classList.add('hidden');
      return;
    }

    // Load saved state
    chrome.storage.local.get(
      [STORAGE_KEYS.enabled, STORAGE_KEYS.strategy],
      (result) => {
        const state = {
          enabled: result[STORAGE_KEYS.enabled] || false,
          strategy: result[STORAGE_KEYS.strategy] || 'targeted',
        };

        updateUI(state);

        if (activeAppType === 'classroom') return;

        // Query content script for additional info
        chrome.tabs.sendMessage(
          tab.id,
          { type: 'GDOCS_DARK_GET_STATE' },
          (response) => {
            if (chrome.runtime.lastError) return;
            if (response) {
              updateUI({ ...state, ...response });
            }
          }
        );
      }
    );
  });
})();
