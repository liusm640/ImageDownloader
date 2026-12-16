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

function imageArea(img) {
  const rect = typeof img.getBoundingClientRect === 'function'
    ? img.getBoundingClientRect()
    : null;
  const width = rect ? rect.width : (img.width || 0);
  const height = rect ? rect.height : (img.height || 0);
  return Math.max(0, width) * Math.max(0, height);
}

function largestUsableImage(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return null;
  const images = [...root.querySelectorAll('img')].filter(isUsableImage);
  if (!images.length) return null;
  return images.reduce(
    (best, img) => (imageArea(img) > imageArea(best) ? img : best),
    images[0]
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

function findDouyinImageTarget(target) {
  const isOverlay =
    target.tagName === 'BUTTON' ||
    target.classList?.contains('sasaEzwA') ||
    (target.style?.background === 'transparent' &&
      target.offsetWidth > 0 && target.offsetHeight > 0);

  if (isOverlay) {
    const parentImage = largestUsableImage(target.parentElement);
    if (parentImage) return parentImage;
  }

  const childImage = largestUsableImage(target);
  if (childImage) return childImage;

  let node = target.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const image = largestUsableImage(node);
    if (image) return image;
    node = node.parentElement;
  }

  return null;
}

export function findImageTarget(target) {
  if (!target || typeof target.closest !== 'function') return null;

  const direct = target.closest('img');
  if (direct && isUsableImage(direct)) return direct;

  if (isDouyinPage()) return findDouyinImageTarget(target);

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
  largestUsableImage
});
