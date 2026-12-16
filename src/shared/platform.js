const LAZY_ATTRIBUTES = ['data-original', 'data-src', 'data-lazy-src', 'data-url', 'data-image'];

export function processPlatformUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const hostname = url.hostname.toLowerCase();

    if (hostname === 'pbs.twimg.com' || hostname.endsWith('.twimg.com')) {
      url.searchParams.set('name', 'orig');
      const lastPart = url.pathname.split('/').filter(Boolean).pop() || '';
      const dotIndex = lastPart.lastIndexOf('.');
      let baseName = lastPart;
      let extension = url.searchParams.get('format');

      if (dotIndex > 0) {
        baseName = lastPart.slice(0, dotIndex);
        if (!extension) extension = lastPart.slice(dotIndex + 1);
      }

      if (!baseName) return { url: url.toString(), filename: null };
      return {
        url: url.toString(),
        filename: `${baseName}.${(extension || 'jpg').toLowerCase()}`
      };
    }

    if (hostname.endsWith('sinaimg.cn') || hostname.endsWith('weibocdn.com')) {
      const upgraded = url.pathname.replace(
        /\/(thumbnail|bmiddle|mw\d+|orj\d+)\//i,
        '/large/'
      );
      if (upgraded !== url.pathname) {
        url.pathname = upgraded;
        return { url: url.toString(), filename: null };
      }
    }

    if (hostname.endsWith('douyinpic.com') || hostname.endsWith('douyinstatic.com')) {
      const segment = url.pathname.split('/').filter(Boolean).pop() || '';
      const templated = segment.match(/^(.+?)~tplv-[^/]*?\.([a-z0-9]+)$/i);
      const plain = segment.match(/^(.+)\.([a-z0-9]+)$/i);
      const nameMatch = templated || plain;
      if (nameMatch) {
        return {
          url: url.toString(),
          filename: `${nameMatch[1]}.${nameMatch[2].toLowerCase()}`
        };
      }
      return { url: url.toString(), filename: null };
    }
  } catch {
    return null;
  }
  return null;
}

export function getDomFilename(element) {
  if (!element) return null;

  const alt = typeof element.alt === 'string' ? element.alt.trim() : '';
  if (alt && !/^https?:\/\//i.test(alt) && !/^data:/i.test(alt)) return alt;

  const title = typeof element.title === 'string' ? element.title.trim() : '';
  if (title && !/^https?:\/\//i.test(title)) return title;

  const anchor = typeof element.closest === 'function' ? element.closest('a[download]') : null;
  if (anchor) {
    const download = anchor.getAttribute('download')?.trim();
    if (download) return download;
  }

  return null;
}

function isUsableUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  return !/^(about:|javascript:|mailto:|tel:)/i.test(value.trim());
}

export function resolveImageUrl(img, baseUrl = globalThis.location?.href) {
  if (!img) return null;

  const currentSrc = img.currentSrc || '';
  const src = img.src || img.getAttribute?.('src') || '';
  let candidate = isUsableUrl(currentSrc) ? currentSrc : isUsableUrl(src) ? src : '';

  if (!candidate || /^data:/i.test(candidate)) {
    let lazyCandidate = '';
    for (const attribute of LAZY_ATTRIBUTES) {
      const lazyValue = img.getAttribute?.(attribute)?.trim();
      if (isUsableUrl(lazyValue) && !/^data:/i.test(lazyValue)) {
        lazyCandidate = lazyValue;
        break;
      }
    }

    const networkSrc = isUsableUrl(src) && !/^data:/i.test(src) ? src : '';
    candidate = lazyCandidate || networkSrc || candidate;
  }

  if (!candidate) return null;

  try {
    const resolved = new URL(candidate, baseUrl || undefined);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:' &&
        resolved.protocol !== 'data:' && resolved.protocol !== 'blob:') {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}
