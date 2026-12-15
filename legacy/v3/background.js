console.log('[Background] Service worker loaded');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'downloadUrl') {
        fetchAndDownload(message, sender.tab?.id);
    }
    return true;
});

async function fetchAndDownload(message, tabId) {
    const { url, domFilename, urlFilename } = message;
    try {
        const response = await fetch(url, {
            headers: {
                'Referer': 'https://www.douyin.com/', // 兼容抖音防盗链
                'Origin': 'https://www.douyin.com'
            }
        });
        
        if (!response.ok) throw new Error('HTTP ' + response.status);
        
        const buffer = await response.arrayBuffer();
        const contentType = response.headers.get('content-type') || 'image/jpeg';
        const mimeType = contentType.split(';')[0].trim();
        
        // 【核心】：多级文件名提取策略
        // 优先级 1：HTTP 响应头 Content-Disposition (服务器指定的真实文件名)
        let finalName = getFilenameFromHeaders(response);
        
        // 优先级 2：网页 DOM 属性 (alt / title / a[download])
        if (!finalName) finalName = domFilename;
        
        // 优先级 3：URL 路径中的名字
        if (!finalName) finalName = urlFilename;
        
        // 优先级 4：终极兜底
        if (!finalName) finalName = 'image_' + Date.now();

        // 【关键】：严格清洗文件名，去除 Windows 非法字符（解决抖音冒号导致下载失败的问题）
        finalName = sanitizeFilename(finalName);

        // 确保有正确的后缀名
        finalName = ensureExtension(finalName, mimeType);

        // 转为 Base64 下载
        const base64 = arrayBufferToBase64(buffer);
        const dataUrl = `data:${mimeType};base64,${base64}`;
        
        chrome.downloads.download({
            url: dataUrl,
            filename: finalName,
            saveAs: false,
            conflictAction: 'uniquify' // 同名自动加 (1)
        }, (downloadId) => {
            if (chrome.runtime.lastError) {
                console.error('[Background] Download error:', chrome.runtime.lastError);
                if (tabId) chrome.tabs.sendMessage(tabId, { action: 'showStatus', status: 'error' });
            }
        });
    } catch (error) {
        console.error('[Background] Fetch error:', error);
        if (tabId) chrome.tabs.sendMessage(tabId, { action: 'showStatus', status: 'error' });
    }
}

// 【新增】从 HTTP 响应头提取文件名
function getFilenameFromHeaders(response) {
    const disposition = response.headers.get('content-disposition');
    if (!disposition) return null;

    // 匹配 filename*=UTF-8''xxx (支持中文)
    let match = disposition.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\n]+)/i);
    if (match && match[1]) {
        return decodeURIComponent(match[1].trim());
    }

    // 匹配 filename="xxx" 或 filename=xxx
    match = disposition.match(/filename\s*=\s*"?([^";\n]+)"?/i);
    if (match && match[1]) {
        return decodeURIComponent(match[1].trim());
    }

    return null;
}

// 【优化】严格清洗文件名
function sanitizeFilename(name) {
    // 1. 移除 URL 编码中残留的非法字符，替换 Windows 非法字符 ( \ / : * ? " < > | )
    name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    // 2. 移除控制字符和首尾的点/空格
    name = name.replace(/^\.+|\.+$/g, '').trim();
    // 3. 限制长度
    if (name.length > 150) name = name.substring(0, 150);
    // 4. 如果清洗后为空，给个默认值
    if (!name) name = 'image_' + Date.now();
    
    return name;
}

// 【新增】确保文件有正确的后缀
function ensureExtension(filename, mimeType) {
    // 检查是否已经有合法的图片后缀
    const hasExt = filename.match(/\.(png|jpe?g|webp|gif|bmp|svg)$/i);
    if (hasExt) return filename;

    // 如果没有，根据 MIME 类型补充
    if (mimeType.includes('png')) return filename + '.png';
    if (mimeType.includes('webp')) return filename + '.webp';
    if (mimeType.includes('gif')) return filename + '.gif';
    if (mimeType.includes('svg')) return filename + '.svg';
    
    // 默认补充 jpg
    return filename + '.jpg';
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}