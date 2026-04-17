/* ================== PhishSense Background Service Worker ================== */

// Badge update — called from content.js via sendMessage
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'updateBadge') {
    const count = msg.riskyCount || 0;
    if (count > 0) {
      chrome.action.setBadgeText({ text: count > 99 ? '99+' : String(count) });
      chrome.action.setBadgeBackgroundColor({ color: '#ff3b3b' });
      chrome.action.setBadgeTextColor({ color: '#ffffff' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }
});

// Clear badge when the Gmail tab is closed or navigated away
chrome.tabs.onRemoved.addListener(() => {
  chrome.action.setBadgeText({ text: '' });
});
