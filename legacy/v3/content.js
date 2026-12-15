// ================= 1. 全局状态 =================
let lastClickPos = { x: 0, y: 0 };
let toastTimer = null;
let isToastVisible = false;
const isDouyinPage = window.location.hostname.includes('douyin.com');

// ================= 2. 滚动立即隐藏逻辑 =================
document.addEventListener('wheel', function() {
    if (isToastVisible) {
        const host = document.getElementById('mouse-toast-host');
        if (host && host.shadowRoot) {
            const box = host.shadowRoot.querySelector('.icon-box');
            if (box) {
                box.style.animation = 'fadeOut 0.08s ease-in forwards';
                setTimeout(() => host.remove(), 80);
            }
        }
        clearTimeout(toastTimer);
        isToastVisible = false;
    }
}, { capture: true, passive: true });

// ================= 3. 事件拦截 =================
document.addEventListener('mousedown', function(e) {
    if (e.button === 1) {
        let target = findImgTarget(e.target);
        if (target) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            processImageClick(e, target);
        }
    }
}, true);

document.addEventListener('auxclick', function(e) {
    if (e.button === 1) {
        let target = findImgTarget(e.target);
        if (target) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); }
    }
}, true);

document.addEventListener('click', function(e) {
    if (e.button === 1) {
        let target = findImgTarget(e.target);
        if (target) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); }
    }
}, true);

document.addEventListener('click', function(e) {
    if (e.button === 1) return;
    if (!e.altKey || e.button !== 0) return;
    let target = findImgTarget(e.target);
    if (target) {
        e.preventDefault(); e.stopPropagation();
        processImageClick(e, target);
    }
}, true);

// ================= 4. 核心处理逻辑 =================
function findImgTarget(el) {
    if (el.tagName === 'IMG') return el;
    if (isDouyinPage) {
        if (el.tagName === 'BUTTON' || el.classList.contains('sasaEzwA') || 
            (el.style.background === 'transparent' && el.offsetWidth > 0 && el.offsetHeight > 0)) {
            let parent = el.parentElement;
            if (parent) { let img = parent.querySelector('img'); if (img) return img; }
        }
        let parent = el.parentElement;
        while (parent) {
            if (parent.tagName === 'IMG') return parent;
            if (parent.querySelector('img')) return parent.querySelector('img');
            if (parent.tagName === 'BODY' || parent.tagName === 'HTML') break;
            parent = parent.parentElement;
        }
        let childImg = el.querySelector('img');
        if (childImg) return childImg;
    }
    return null;
}

// 【新增】平台特定的 URL 优化与文件名提取
function processPlatformUrl(url) {
    try {
        const urlObj = new URL(url);
        const hostname = urlObj.hostname;
        
        // === Twitter / X 专属处理 ===
        if (hostname.includes('twimg.com') || hostname.includes('pbs.twimg.com')) {
            // 1. 强制请求最清晰的原图 (orig)
            urlObj.searchParams.set('name', 'orig');
            const optimizedUrl = urlObj.toString();
            
            // 2. 提取纯净的随机 ID 作为文件名
            // URL 结构通常为: /media/HMeOsT4b0AEh8hK?format=jpg&name=orig
            const pathname = urlObj.pathname; 
            const lastPart = pathname.split('/').pop(); // 获取最后一段路径
            
            let baseName = lastPart;
            let ext = urlObj.searchParams.get('format'); // 获取 format 参数 (jpg/png)
            
            // 处理路径中直接带后缀的情况 (如 /media/xxx.jpg)
            if (lastPart.includes('.')) {
                const dotIndex = lastPart.lastIndexOf('.');
                baseName = lastPart.substring(0, dotIndex);
                if (!ext) ext = lastPart.substring(dotIndex + 1);
            }
            
            // 兜底后缀
            if (!ext) ext = 'jpg'; 
            
            return {
                url: optimizedUrl,
                filename: `${baseName}.${ext}` // 将 "HMeOsT4b0AEh8hK.jpg" 作为高优先级文件名
            };
        }

        // === 微博处理 (获取大图) ===
        if (hostname.includes('weibocdn.com') || hostname.includes('sinaimg.cn')) {
             const optimizedUrl = url.replace(/(thumbnail|bmiddle|mw\d+)/, 'large');
             return { url: optimizedUrl, filename: null };
        }

    } catch (e) {
        console.error('Platform URL process error:', e);
    }
    return null;
}

// 从 DOM 中提取潜在的文件名
function getDomFilename(target) {
    if (target.alt && target.alt.trim() && !target.alt.startsWith('http')) return target.alt.trim();
    if (target.title && target.title.trim()) return target.title.trim();
    let aTag = target.closest('a[download]');
    if (aTag && aTag.download.trim()) return aTag.download.trim();
    return null;
}

// 从 URL 提取基础文件名
function getFilenameFromUrl(url) {
    try {
        const urlObj = new URL(url);
        let name = urlObj.pathname.split('/').pop();
        if (name) return decodeURIComponent(name);
    } catch (e) {}
    return null;
}

function processImageClick(event, target) {
    lastClickPos = { x: event.clientX, y: event.clientY };
    let url = target.currentSrc || target.src;
    if (!url) return;

    try { url = new URL(url, window.location.href).href; } catch (e) { return; }

    // 1. 尝试平台特定处理 (如 Twitter 提取 ID 并转原图)
    const platformResult = processPlatformUrl(url);
    let finalUrl = url;
    
    // 2. 确定传给 background 的文件名候选
    // 优先级：平台提取名(Twitter ID) > DOM 属性名(alt) > URL 提取名
    let domFilename = platformResult?.filename || getDomFilename(target);
    let urlFilename = getFilenameFromUrl(platformResult?.url || url);

    if (platformResult?.url) {
        finalUrl = platformResult.url;
    }

    showMouseToast(lastClickPos.x, lastClickPos.y, 'downloading');

    chrome.runtime.sendMessage({ 
        action: 'downloadUrl', 
        url: finalUrl,
        domFilename: domFilename,
        urlFilename: urlFilename
    });
}

chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'showStatus' && lastClickPos.x !== 0) {
        showMouseToast(lastClickPos.x, lastClickPos.y, message.status);
    }
});

// ================= 5. 鼠标跟随提示框 =================
function showMouseToast(x, y, status = 'downloading') {
    const oldHost = document.getElementById('mouse-toast-host');
    if (oldHost) { clearTimeout(toastTimer); oldHost.remove(); }

    const host = document.createElement('div');
    host.id = 'mouse-toast-host';
    const isRight = x + 50 < window.innerWidth;
    host.style.cssText = `position: fixed; left: ${isRight ? x + 16 : x - 40}px; top: ${y - 12}px; z-index: 2147483647; pointer-events: none;`;
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    let strokeColor = '#10b981', iconPath = 'M20 6L9 17L4 12';
    if (status === 'exists') { strokeColor = '#9ca3af'; iconPath = 'M18 6L6 18M6 6l12 12'; }
    else if (status === 'error') { strokeColor = '#ef4444'; iconPath = 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z'; }

    shadow.innerHTML = `
        <style>
            .icon-box { width: 24px; height: 24px; background: rgba(255,255,255,0.95); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 1px solid ${strokeColor}33; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.06); opacity: 0; transform: scale(0.5); animation: popIn 0.15s cubic-bezier(0.34,1.56,0.64,1) forwards; }
            svg { width: 14px; height: 14px; }
            @keyframes popIn { to { opacity: 1; transform: scale(1); } }
            @keyframes fadeOut { to { opacity: 0; transform: scale(0.8); } }
        </style>
        <div class="icon-box"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="${iconPath}" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;

    isToastVisible = true;
    toastTimer = setTimeout(() => {
        const box = shadow.querySelector('.icon-box');
        if (box) {
            box.style.animation = 'fadeOut 0.15s ease-in forwards';
            setTimeout(() => host.remove(), 150);
        }
        isToastVisible = false;
    }, 600);
}