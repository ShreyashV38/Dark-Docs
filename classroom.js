(() => {
  'use strict';

  const enabledKey = 'gdocs_dark_enabled';
  const strategyKey = 'gdocs_dark_strategy';
  let enabled = false;
  let strategy = 'targeted';

  function render() {
    const classes = document.documentElement.classList;
    classes.toggle('classroom-dark-smart', enabled && strategy !== 'filter');
    classes.toggle('classroom-dark-full', enabled && strategy === 'filter');
  }

  // A setting may change while the initial storage read is in flight.
  const pending = {};
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(enabledKey in changes || strategyKey in changes)) return;
    if (enabledKey in changes) enabled = pending[enabledKey] = !!changes[enabledKey].newValue;
    if (strategyKey in changes) strategy = pending[strategyKey] = changes[strategyKey].newValue || 'targeted';
    render();
  });

  chrome.storage.local.get([enabledKey, strategyKey], (stored) => {
    enabled = pending[enabledKey] ?? stored[enabledKey] ?? false;
    strategy = pending[strategyKey] ?? stored[strategyKey] ?? 'targeted';
    render();
  });
})();
