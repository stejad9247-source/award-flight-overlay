/**
 * MV3 service worker — Phase 1 empty shell.
 * No Google Flights parsing, no content scripts, no host permissions.
 */

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'ping') {
    sendResponse({ ok: true, phase: 1, shell: true });
    return true;
  }
  return false;
});
