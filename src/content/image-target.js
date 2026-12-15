const INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, [role="button"], [contenteditable="true"]';

function isUsableImage(img) {
  if (!img) return false;
  if (img.complete && img.naturalWidth === 0) return false;

  const rect = typeof img.getBoundingClientRect === 'function'
    ? img.getBoundingClientRect()
    : null;
  const width = rect ? rect.width : (img.width || 0);
  const height = rect ? rect.height : (img.height || 0);
  if (width > 0 && height > 0 && (width < 16 || height < 16)) return false;

  return true;
}

export function findImageTarget(target) {
  if (!target || typeof target.closest !== 'function') return null;

  const direct = target.closest('img');
  if (direct && isUsableImage(direct)) return direct;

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

export const imageTargetInternals = Object.freeze({ isUsableImage, INTERACTIVE_SELECTOR });
