import { ACTIONS } from '../shared/protocol.js';

const list = document.getElementById('recent-list');
const empty = document.getElementById('empty');
const clearButton = document.getElementById('clear');
const version = document.getElementById('version');

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
});

function formatTime(timestamp) {
  try {
    return timeFormatter.format(new Date(timestamp));
  } catch {
    return '';
  }
}

function render(items) {
  const recent = Array.isArray(items) ? items.slice(0, 5) : [];
  list.replaceChildren();
  empty.hidden = recent.length > 0;
  empty.textContent = recent.length > 0 ? '' : '还没有下载记录';
  clearButton.disabled = recent.length === 0;

  for (const item of recent) {
    const row = document.createElement('li');
    row.className = 'recent-item';

    const mark = document.createElement('span');
    mark.className = 'item-mark';
    mark.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'item-name';
    name.textContent = item.filename;
    name.title = item.filename;

    const time = document.createElement('time');
    time.className = 'item-time';
    const date = new Date(item.at);
    if (!Number.isNaN(date.getTime())) {
      time.dateTime = date.toISOString();
      time.textContent = formatTime(item.at);
    }

    row.append(mark, name, time);
    list.append(row);
  }
}

async function load() {
  try {
    const response = await chrome.runtime.sendMessage({ action: ACTIONS.GET_RECENT });
    render(response?.recent || []);
  } catch {
    render([]);
    empty.textContent = '暂时无法读取下载记录';
  }
}

clearButton.addEventListener('click', async () => {
  clearButton.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ action: ACTIONS.CLEAR_RECENT });
    if (!response?.ok) throw new Error('清除失败');
    render([]);
  } catch {
    clearButton.disabled = false;
    empty.hidden = false;
    empty.textContent = '清除失败，请重试';
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.recentDownloads) load();
});

version.textContent = chrome.runtime.getManifest().version;
void load();
