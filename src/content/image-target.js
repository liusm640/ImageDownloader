const INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, [role="button"], [contenteditable="true"]';

function isUsableImage(img) {
  if (!img) return false;
  if (img.complete && img.naturalWidth === 0) return false;

  const rect = typeof img.getBoundingClientRect === 'function'
    ? img.getBoundingClientRect()
    : null;

  if (rect) {
    if (rect.width < 16 || rect.height < 16) return false;
  } else {
    const width = img.width || 0;
    const height = img.height || 0;
    if (width > 0 && height > 0 && (width < 16 || height < 16)) return false;
  }

  return true;
}

function readStyle(element) {
  if (typeof getComputedStyle !== 'function' || !element) return null;
  try {
    return getComputedStyle(element);
  } catch {
    return null;
  }
}

function classNameOf(element) {
  if (!element) return '';
  if (typeof element.className === 'string') return element.className;
  if (element.getAttribute) return element.getAttribute('class') || '';
  return '';
}

function isDecorativeImage(img) {
  if (classNameOf(img).includes('backgroundCover')) return true;

  let node = img;
  for (let depth = 0; node && depth < 3; depth += 1, node = node.parentElement) {
    const style = readStyle(node);
    if (!style) continue;
    if ((style.filter || '').includes('blur(')) return true;
    if (style.display === 'none' || style.visibility === 'hidden') return true;
    if (style.opacity !== '' && Number(style.opacity) <= 0.05) return true;
  }

  return false;
}

function intersectionWithViewport(rect) {
  const hasViewport =
    typeof window !== 'undefined' &&
    Number(window.innerWidth) > 0 &&
    Number(window.innerHeight) > 0;

  if (!hasViewport || !rect) return rect;

  const left = Math.max(rect.left, 0);
  const top = Math.max(rect.top, 0);
  const right = Math.min(rect.right, window.innerWidth);
  const bottom = Math.min(rect.bottom, window.innerHeight);

  return {
    left,
    top,
    right,
    bottom,
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

function visibleArea(img) {
  const rect = img?.getBoundingClientRect?.();
  if (!rect) return (img?.width || 0) * (img?.height || 0);
  const visible = intersectionWithViewport(rect);
  return Math.max(0, visible.width) * Math.max(0, visible.height);
}

function isVisibleCandidate(img) {
  if (!isUsableImage(img)) return false;
  if (isDecorativeImage(img)) return false;

  const rect = typeof img.getBoundingClientRect === 'function'
    ? img.getBoundingClientRect()
    : null;
  if (!rect) return true;

  const hasViewport =
    typeof window !== 'undefined' &&
    Number(window.innerWidth) > 0 &&
    Number(window.innerHeight) > 0;
  if (!hasViewport) return true;

  const visible = intersectionWithViewport(rect);
  if (visible.width < 16 || visible.height < 16) return false;

  const totalArea = Math.max(0, rect.width) * Math.max(0, rect.height);
  if (totalArea > 0 && visible.width * visible.height < totalArea * 0.15) return false;

  return true;
}

function containsPoint(img, point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const rect = typeof img.getBoundingClientRect === 'function'
    ? img.getBoundingClientRect()
    : null;
  if (!rect) return false;

  return (
    point.x >= rect.left - 1 &&
    point.x <= rect.right + 1 &&
    point.y >= rect.top - 1 &&
    point.y <= rect.bottom + 1
  );
}

function chooseBestImage(root, point) {
  if (!root || typeof root.querySelectorAll !== 'function') return null;
  const candidates = [...root.querySelectorAll('img')].filter(isVisibleCandidate);
  if (!candidates.length) return null;

  const underPoint = candidates.filter((img) => containsPoint(img, point));
  const pool = underPoint.length ? underPoint : candidates;

  return pool.reduce(
    (best, img) => (visibleArea(img) > visibleArea(best) ? img : best),
    pool[0]
  );
}

export function isDouyinPage() {
  try {
    const hosts = [];
    if (window.location?.hostname) hosts.push(window.location.hostname);
    if (document.referrer) {
      try {
        hosts.push(new URL(document.referrer).hostname);
      } catch {
        // Ignore malformed referrer.
      }
    }
    try {
      if (window.top?.location?.hostname) hosts.push(window.top.location.hostname);
    } catch {
      // Cross-origin top window; ignore.
    }
    return hosts.some((hostname) =>
      hostname === 'douyin.com' || hostname.endsWith('.douyin.com')
    );
  } catch {
    return false;
  }
}

function findDouyinImageTarget(target, point) {
  const isOverlay =
    target.tagName === 'BUTTON' ||
    target.classList?.contains('sasaEzwA') ||
    (target.style?.background === 'transparent' &&
      target.offsetWidth > 0 && target.offsetHeight > 0);

  if (isOverlay) {
    const parentImage = chooseBestImage(target.parentElement, point);
    if (parentImage) return parentImage;
  }

  const childImage = chooseBestImage(target, point);
  if (childImage) return childImage;

  let node = target.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const image = chooseBestImage(node, point);
    if (image) return image;
    node = node.parentElement;
  }

  return null;
}

export function findImageTarget(target, point) {
  if (!target || typeof target.closest !== 'function') return null;

  const direct = target.closest('img');
  if (direct && isUsableImage(direct)) return direct;

  if (isDouyinPage()) return findDouyinImageTarget(target, point);

  const child = typeof target.querySelector === 'function' ? target.querySelector('img') : null;
  if (child && isUsableImage(child)) return child;

  if (target.closest(INTERACTIVE_SELECTOR)) return null;

  let node = target.parentElement;
  for (let depth = 0; node && depth < 2; depth += 1, node = node.parentElement) {
    if (node === document.body || node === document.documentElement) break;
    const images = node.querySelectorAll ? node.querySelectorAll('img') : [];
    if (images.length === 1 && isUsableImage(images[0])) return images[0];
  }

  return null;
}

export const imageTargetInternals = Object.freeze({
  isUsableImage,
  INTERACTIVE_SELECTOR,
  chooseBestImage,
  isVisibleCandidate,
  isDecorativeImage,
  visibleArea
});
