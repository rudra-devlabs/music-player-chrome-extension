// Listen for extension action click (toolbar icon)
chrome.action.onClicked.addListener(() => {
  // Search for an already open player window
  chrome.windows.getAll({ populate: true }, (windows) => {
    let playerWindow = null;
    for (const win of windows) {
      if (win.tabs) {
        const hasTab = win.tabs.some(tab => tab.url && tab.url.includes('player.html'));
        if (hasTab) {
          playerWindow = win;
          break;
        }
      }
    }

    if (playerWindow) {
      // Focus existing player window
      chrome.windows.update(playerWindow.id, { focused: true });
    } else {
      // Open a new standalone player window
      chrome.windows.create({
        url: 'player.html',
        type: 'popup',
        width: 410,
        height: 700,
        focused: true
      });
    }
  });
});
