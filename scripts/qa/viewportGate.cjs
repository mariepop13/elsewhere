/* Isolated production-artifact acceptance. No real backend or provider is used. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { makeDatabase, encodeDatabase } = require('./nativeUiFixtures.cjs');

const options = {};
for (let i = 2; i < process.argv.length; i += 2) {
    assert(['--dist', '--manifest', '--report', '--origin', '--tree'].includes(process.argv[i]), 'Unknown gate option');
    assert(process.argv[i + 1], 'Missing gate option value');
    options[process.argv[i].slice(2)] = process.argv[i + 1];
}
assert(options.dist && options.manifest && options.report && options.tree, 'Pass --dist, --manifest, --report and --tree');
const dist = fs.realpathSync(options.dist), report = path.resolve(options.report);
const manifest = JSON.parse(fs.readFileSync(options.manifest));
assert.equal(manifest.candidate_tree, options.tree, 'Wrong source identity');
assert(manifest.built_files?.length, 'Build hashes are required');
for (const file of manifest.built_files) {
    const relative = file.path.replace(/^build-private\//, '');
    const local = path.resolve(dist, relative);
    assert(local.startsWith(dist + path.sep), 'Unsafe manifest path');
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(local)).digest('hex'), file.sha256, relative);
}
const origin = new URL(options.origin || manifest.build_preview_origin);
assert(['http:', 'https:'].includes(origin.protocol));
assert(origin.port, 'Use a dedicated fixture port');
fs.mkdirSync(report, { recursive: true });
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const errors = [], unexpected = [], passed = [], providerRequests = [], downloads = [], requests = [];
const servedWorkers = [];
let serveOldWorker = !!process.env.QA_UPGRADE_WORKER;
const fixture = makeDatabase();
fixture.characters[0].chats[0].message = Array.from({length:60}, (_,i) => ({role:i%2?'char':'user', data:'Viewport fixture '+i+' '+('A long fixture line for scrolling. '.repeat(8)), chatId:'scroll-'+i, time:i+1}));
const saved = new Map([['database/database.bin', encodeDatabase(fixture)]]);
let writes = 0, browser, server, tlsDirectory, failure, activePage;
const observedDownloads = [], cleanupErrors = [];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
function respond(res, status, body, type = 'application/json') {
    res.writeHead(status, { 'content-type': type, 'content-security-policy': "connect-src 'self'; worker-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'self'" });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function handler(req, res) {
    try {
        const url = new URL(req.url, origin);
        requests.push({ method: req.method, path: url.pathname });
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks);
        const key = Buffer.from(req.headers['file-path'] || '', 'hex').toString('utf8');
        if (url.pathname === '/api/test_auth') return respond(res, 200, { status: 'success' });
        if (url.pathname === '/api/read') return respond(res, 200, saved.get(key) || Buffer.alloc(0), 'application/octet-stream');
        if (url.pathname === '/api/write') { saved.set(key, body); writes++; return respond(res, 200, { success: true }); }
        if (url.pathname === '/api/list') return respond(res, 200, { content: [...saved.keys()] });
        if (url.pathname === '/api/remove') { for (const item of key.split('$$')) saved.delete(item); return respond(res, 200, { success: true }); }
        if (url.pathname === '/proxy2') {
            res.setHeader('x-elsewhere-proxy', '1');
            const payload = JSON.parse(body.toString() || '{}');
            if (!payload.messages) return respond(res, 200, { data: [] });
            providerRequests.push(payload); await new Promise(resolve => setTimeout(resolve, 2500));
            return respond(res, 200, { choices: [{ message: { content: 'Fixture regenerated reply' }, finish_reason: 'stop' }], usage: { prompt_tokens: 30, completion_tokens: 10 } });
        }
        if (req.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/proxy')) {
            unexpected.push(`${req.method} ${url.pathname}`); return respond(res, 503, { error: 'Unexpected fixture route' });
        }
        if (url.pathname.endsWith('/ping')) return respond(res, 200, 'pong', 'text/plain');
        const local = path.resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        if (!local.startsWith(dist + path.sep) || !fs.existsSync(local) || !fs.statSync(local).isFile()) return respond(res, 404, 'No fixture asset', 'text/plain');
        let data = fs.readFileSync(local);
        if (url.pathname === '/streamsaver/sw.js') { if (serveOldWorker) data = fs.readFileSync(process.env.QA_UPGRADE_WORKER); servedWorkers.push({ phase: serveOldWorker ? 'old' : 'new', sha256: crypto.createHash('sha256').update(data).digest('hex') }); }
        if (url.pathname === '/') data = Buffer.from(data.toString().replace('<head>', '<head><script>globalThis.__NODE__ = true</script>'));
        return respond(res, 200, data, types[path.extname(local)] || 'application/octet-stream');
    } catch (error) { unexpected.push(error.message); respond(res, 500, { error: 'Fixture handler failure' }); }
}

async function run() {
    try {
        if (origin.protocol === 'https:') {
            // A disposable certificate is used only by the owned fixture browser.
            // No user credential, OS trust store or production TLS setting is read/changed.
            tlsDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'elsewhere-native-gate-'));
            const key = path.join(tlsDirectory, 'key.pem'), cert = path.join(tlsDirectory, 'cert.pem');
            const result = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=' + origin.hostname, '-keyout', key, '-out', cert], { stdio: 'ignore' });
            assert.equal(result.status, 0, 'Could not create fixture certificate');
            server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, handler);
        } else server = http.createServer(handler);
        // Fail if loopback is busy. Never replace, stop or reconfigure an existing listener.
        await new Promise((resolve, reject) => { server.once('error', reject); server.listen(Number(origin.port), '127.0.0.1', resolve); });
        browser = await chromium.launch({ headless: true, timeout: 30000,
            ...(process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {}),
            args: [`--host-resolver-rules=MAP ${origin.hostname} 127.0.0.1`, '--no-proxy-server', ...(origin.protocol === 'https:' ? ['--ignore-certificate-errors'] : [])],
        });
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', acceptDownloads: true, ignoreHTTPSErrors: true });
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin === origin.origin) return route.continue();
            if (!['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'].includes(url.origin)) unexpected.push('External request ' + url.origin);
            return route.abort();
        });
        await context.addInitScript(() => {
            const clipboard = [];
            Object.defineProperty(navigator, 'clipboard', { value: { write: async items => { for (const item of items) clipboard.push(await (await item.getType('text/plain')).text()); }, writeText: async text => clipboard.push(text) }, configurable: true });
            globalThis.__fixtureClipboard = clipboard;
        });
        context.on('serviceworker', worker => { if (worker.url() !== origin.origin + '/streamsaver/sw.js') unexpected.push('Unexpected service worker ' + worker.url()); });
        context.on('page', p => { p.on('pageerror', e => errors.push(e.message)); p.on('download', d => observedDownloads.push(d.suggestedFilename())); });
        const page = await context.newPage(); activePage = page;
        page.setDefaultTimeout(20000);

        const checkpoint = name => { assert.deepEqual(errors, [], 'JavaScript error'); assert.deepEqual(unexpected, [], 'Unplanned network request'); passed.push(name); console.log('PASS', name); };
        const nav = async name => {
            const desktop = page.locator('.world-shell-navigation').getByRole('button', { name: new RegExp('^' + name) });
            await (await desktop.isVisible() ? desktop : page.locator('.world-shell-bottomnav').getByRole('button', { name: new RegExp('^' + name) })).click();
        };
        const privateChat = page.getByRole('region', { name: 'Private conversation', exact: true });
        const row = index => page.locator(`.world-chat-message[data-chat-index="${index}"]`);
        const menu = page.getByRole('dialog', { name: 'Message actions', exact: true });
        const action = async (index, name) => { await row(index).getByRole('button', { name: /Message actions/ }).click(); await menu.getByRole('button', { name, exact: true }).click(); };
        const ok = async () => { const button = page.getByRole('button', { name: 'OK', exact: true }); if (await button.count()) await button.click(); };
        const openJun = async () => { await nav('Messages'); await page.getByRole('region', { name: 'Private messages', exact: true }).getByRole('button', { name: /^Fixture Jun Direct conversation/ }).first().click(); await privateChat.waitFor(); };
        const libraryPanel = name => page.locator('.ew-panel').filter({ has: page.locator('strong').filter({ hasText: new RegExp('^' + name + '$') }) });
        const tools = page.getByRole('dialog', { name: 'Native Elsewhere tools', exact: true });
        const shareToolbar = async () => { await tools.locator('.world-native-panel-body > div.flex.mb-2 > button').last().click(); };
        if (serveOldWorker) {
            await page.goto(origin.origin + '/streamsaver/ping');
            await page.evaluate(async () => {
                const registration = await navigator.serviceWorker.register('/streamsaver/sw.js', { scope: '/streamsaver/' });
                if (!registration.active) await new Promise(resolve => { const worker = registration.installing || registration.waiting; worker.addEventListener('statechange', () => { if (worker.state === 'activated') resolve(); }); });
                if (!registration.active) throw new Error('Old fixture worker was not installed');
            });
            assert(servedWorkers.some(worker => worker.phase === 'old'));
            serveOldWorker = false;
            checkpoint('Previous broken worker installed in this disposable browser profile before upgrade');
        }
        await page.goto(origin.href, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Continue with local setup', exact: true }).click();
        await page.getByRole('region', { name: 'Elsewhere world', exact: true }).waitFor();
        await openJun(); await row(59).waitFor();
        const scroller = privateChat.locator('.default-chat-screen');
        const indicator = privateChat.getByRole('button', {name:'New Message',exact:true});
        const away = async () => { await scroller.evaluate(el => {el.scrollTop = -500; el.dispatchEvent(new Event('scroll'));}); };
        await action(59, 'Regenerate reply'); await away();
        await privateChat.getByText('Fixture regenerated reply',{exact:false}).waitFor();
        await indicator.waitFor();
        assert((await scroller.evaluate(el => el.scrollTop)) < -100);
        await away(); await page.waitForTimeout(400);
        assert(await indicator.isVisible(), 'Indicator disappeared while still away from bottom');
        await indicator.click();
        await page.waitForFunction(() => Math.abs(document.querySelector('.default-chat-screen').scrollTop) < 10);
        await indicator.waitFor({state:'hidden'});
        checkpoint('New-message indicator persists away from bottom and clicking it reaches the bottom');
        await action(59,'Regenerate reply'); await nav('World');
        await page.waitForTimeout(3200); await openJun();
        await privateChat.getByText('Fixture regenerated reply',{exact:false}).waitFor();
        checkpoint('Reply completed while World hid the conversation is visible on return');
        await nav('Messages');
        await page.getByRole('region',{name:'Private messages',exact:true}).getByRole('button',{name:/^Fixture Nell Direct conversation/}).click();
        await privateChat.getByText('Fixture regular reply',{exact:false}).waitFor();
        await openJun(); await privateChat.getByText('Fixture regenerated reply',{exact:false}).waitFor();
        checkpoint('Switching direct conversations restores the correct history');
        const replacement = makeDatabase();
        replacement.characters[0].chats[0].message[3].data = 'Replacement save same identifiers';
        saved.set('database/database.bin',encodeDatabase(replacement));
        await page.reload({waitUntil:'domcontentloaded'});
        await page.getByRole('region',{name:'Elsewhere world',exact:true}).waitFor(); await openJun();
        await privateChat.getByText('Replacement save same identifiers',{exact:false}).waitFor();
        assert.equal(await privateChat.getByText('Viewport fixture 58',{exact:false}).count(),0);
        checkpoint('Reload after replacement save with identical IDs shows only replacement content');
        await page.setViewportSize({width:320,height:844}); await page.reload({waitUntil:'domcontentloaded'});
        await page.getByRole('region',{name:'Elsewhere world',exact:true}).waitFor(); await openJun();
        await privateChat.getByText('Replacement save same identifiers',{exact:false}).waitFor();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({path:path.join(report,'viewport-mobile-320.png')});
        checkpoint('Mobile reload preserves replacement save with no horizontal overflow');
        await context.close();
    } catch (error) {
        failure = error;
        if (activePage && !activePage.isClosed()) { try { fs.writeFileSync(path.join(report, "failure-page.txt"), await activePage.locator("body").innerText()); await activePage.screenshot({ path: path.join(report, "failure-page.png") }); } catch {} }
    } finally {
        // Cleanup each owned resource even if an earlier cleanup step fails.
        for (const dispose of [
            async () => { if (browser) await browser.close(); },
            async () => { if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } },
            async () => { if (tlsDirectory) fs.rmSync(tlsDirectory, { recursive: true, force: true }); },
        ]) { try { await dispose(); } catch (error) { cleanupErrors.push(error.message); } }
        fs.writeFileSync(path.join(report, 'result.json'), JSON.stringify({ status: failure || cleanupErrors.length || errors.length || unexpected.length || observedDownloads.length !== downloads.length ? 'FAIL' : 'PASS', artifact_tree: options.tree, verified_build_files: manifest.built_files.length, passed, errors, unexpected, failure: failure?.message, fixture_provider_requests: providerRequests.length, downloads: downloads.map(file => path.basename(file)), observed_downloads: observedDownloads, storage_writes: writes, worker_upgrade: { requested: !!process.env.QA_UPGRADE_WORKER, served: servedWorkers }, streamsaver_requests: requests.filter(r => r.path.startsWith('/streamsaver/')), isolation: 'Disposable database; same-origin fixture CSP and browser external-route denial; owned loopback listener.', limitations: ['Physical device, Tauri/OS save dialog, real providers and exhaustive feature coverage remain outside this gate.'], cleanup: { status: cleanupErrors.length ? 'FAIL' : 'PASS', errors: cleanupErrors } }, null, 2));
    }
    if (failure) throw failure;
    assert.deepEqual(cleanupErrors, [], 'Owned fixture cleanup failed');
    assert.deepEqual(errors, [], 'Late JavaScript error');
    assert.deepEqual(unexpected, [], 'Late unexpected request');
    assert.equal(observedDownloads.length, downloads.length, 'Unexpected or late download');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
