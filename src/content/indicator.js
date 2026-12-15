import { STATUS } from '../shared/protocol.js';

const STATUS_COLORS = {
  downloading: '#2563eb',
  success: '#15803d',
  duplicate: '#64748b',
  error: '#dc2626'
};

const STATUS_LABELS = {
  downloading: '正在下载图片',
  success: '图片下载成功',
  duplicate: '图片已存在',
  error: '图片下载失败'
};

const ICONS = {
  downloading: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="38 18"/>',
  success: '<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  duplicate: '<path d="M8 8h11v11H8z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M5 16V5h11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  error: '<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>'
};

const SHADOW_STYLES = `
  :host {
    all: initial;
    position: fixed;
    inset: auto;
    width: 30px;
    height: 30px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
    pointer-events: none;
    z-index: 2147483647;
    contain: layout style;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  .badge {
    box-sizing: border-box;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    color: var(--status-color, #15803d);
    background: #ffffff;
    border: 1.5px solid color-mix(in srgb, var(--status-color, #15803d) 58%, #ffffff);
    border-radius: 50%;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.22), 0 1px 3px rgba(15, 23, 42, 0.14);
    animation: id-pop-in 150ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  svg {
    width: 17px;
    height: 17px;
    display: block;
  }
  .badge[data-status="downloading"] svg {
    animation: id-spin 750ms linear infinite;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  @keyframes id-pop-in {
    from { opacity: 0; transform: scale(0.62); }
    to { opacity: 1; transform: scale(1); }
  }
  @keyframes id-spin {
    to { transform: rotate(360deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .badge, .badge svg { animation: none !important; }
  }
`;

const REMOVE_DELAYS = {
  [STATUS.SUCCESS]: 950,
  [STATUS.DUPLICATE]: 1150,
  [STATUS.ERROR]: 1900
};

export class StatusIndicator {
  constructor() {
    this.indicators = new Map();
  }

  showDownloading(requestId, x, y) {
    this.remove(requestId);
    const host = this.#createHost(requestId, x, y);
    this.indicators.set(requestId, { host, timer: null });
    this.#render(host, 'downloading');
  }

  finish(requestId, status, message = '') {
    const entry = this.indicators.get(requestId);
    if (!entry) return;
    this.#render(entry.host, status, message);

    if (entry.timer) clearTimeout(entry.timer);
    const delay = REMOVE_DELAYS[status] ?? 1000;
    entry.timer = setTimeout(() => this.remove(requestId), delay);
  }

  remove(requestId) {
    const entry = this.indicators.get(requestId);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.host.remove();
    this.indicators.delete(requestId);
  }

  clear() {
    for (const requestId of [...this.indicators.keys()]) this.remove(requestId);
  }

  #createHost(requestId, x, y) {
    const host = document.createElement('div');
    host.setAttribute('data-image-downloader-status', 'true');
    host.setAttribute('data-request-id', requestId);
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');

    const viewportWidth = window.innerWidth || 0;
    const viewportHeight = window.innerHeight || 0;
    const margin = 18;
    const left = Math.min(Math.max(x, margin), Math.max(margin, viewportWidth - margin));
    const top = Math.min(Math.max(y, margin), Math.max(margin, viewportHeight - margin));
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
    host.style.transform = 'translate(-50%, -50%)';

    if (typeof host.showPopover === 'function') {
      host.setAttribute('popover', 'manual');
    }

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${SHADOW_STYLES}</style><div class="badge"></div>`;

    const parent = document.documentElement || document.body;
    parent.appendChild(host);

    if (host.hasAttribute('popover')) {
      try {
        host.showPopover();
      } catch {
        host.removeAttribute('popover');
      }
    }

    return host;
  }

  #render(host, status, message = '') {
    const color = STATUS_COLORS[status] || STATUS_COLORS.error;
    const label = message
      ? `${STATUS_LABELS[status] || STATUS_LABELS.error}：${message}`
      : (STATUS_LABELS[status] || STATUS_LABELS.error);

    host.setAttribute('data-status', status);
    host.setAttribute('aria-label', label);
    host.style.setProperty('--status-color', color);

    const badge = host.shadowRoot?.querySelector('.badge');
    if (!badge) return;
    badge.setAttribute('data-status', status);
    badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[status] || ICONS.error}</svg><span class="sr-only"></span>`;
    const srOnly = badge.querySelector('.sr-only');
    if (srOnly) srOnly.textContent = label;
  }
}

export const indicatorInternals = Object.freeze({ STATUS_COLORS, STATUS_LABELS, ICONS });
