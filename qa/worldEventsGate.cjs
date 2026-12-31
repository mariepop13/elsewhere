// Run with a fresh pnpm build and PLAYWRIGHT_MODULE, optionally QA_BROWSER_EXECUTABLE.
// Full application, disposable storage, local provider responses, no real credentials.
const http = require('node:http')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { makeDatabase, encodeDatabase } = require('../scripts/qa/nativeUiFixtures.cjs')
const dist = path.resolve(__dirname, '../dist')
const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.png': 'image/png',
    '.webp': 'image/webp',
}

function fixture(prepare = () => {}) {
    const db = makeDatabase()
    db.username = db.personas[0].name = 'Mira'
    db.personas.push({ id: 'fixture-jo', name: 'Jo', icon: '', personaPrompt: '' })
    db.socialFeed.publicWorld = 'Les Écluses, au café du quai.'
    db.characters[0].name = db.socialFeed.cast[0].name = 'Noé'
    db.socialFeed.cast[0].publicProfile = 'Musicien au café.'
    prepare(db)
    const storage = new Map([['database/database.bin', encodeDatabase(db)]])
    const calls = []
    const actions = ['Je chante avec Noé.', 'Je décline son invitation.', 'Je propose une répétition.']
    const reactions = [
        ['Le café applaudit.', 'Notre premier duo au café!', 'Mira et Noé sont partenaires de scène.'],
        ['Noé range son micro.', 'Ce sera un solo pour ce soir.', 'Noé respecte les limites de Mira.'],
        ['Noé réserve le studio.', 'Répétition demain au quai!', 'Mira et Noé préparent un concert.'],
        ['Noé écoute avant de répondre.', 'Un échange qui donne à réfléchir au café.', 'Le dialogue reste ouvert.'],
    ]
    const server = http.createServer(async (req, res) => {
        const expected = '127.0.0.1:' + server.address().port
        if (
            req.headers.host !== expected ||
            (req.headers.origin && req.headers.origin !== 'http://' + expected) ||
            (req.headers['sec-fetch-site'] === 'cross-site' && req.method !== 'GET')
        ) {
            res.writeHead(403)
            res.end()
            return
        }
        function send(value, type = 'application/json', status = 200) {
            res.writeHead(status, {
                'content-type': type,
                'cache-control': 'no-store',
                'content-security-policy':
                    "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'",
            })
            res.end(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
        }
        try {
            const url = new URL(req.url, 'http://localhost')
            if (url.pathname.endsWith('/ping')) return send('pong', 'text/plain')
            const key = Buffer.from(req.headers['file-path'] || '', 'hex').toString()
            const chunks = []
            for await (const chunk of req) chunks.push(chunk)
            const body = Buffer.concat(chunks)
            if (url.pathname === '/api/test_auth') return send({ status: 'success' })
            if (url.pathname === '/api/read')
                return send(storage.get(key) || Buffer.alloc(0), 'application/octet-stream')
            if (url.pathname === '/api/list') return send({ content: [...storage.keys()] })
            if (url.pathname === '/api/write') {
                storage.set(key, body)
                return send({ success: true })
            }
            if (url.pathname === '/api/remove') {
                for (const item of key.split('$$')) storage.delete(item)
                return send({ success: true })
            }
            if (url.pathname === '/proxy2') {
                res.setHeader('x-elsewhere-proxy', '1')
                const payload = JSON.parse(body.toString())
                if (!payload.messages) return send({ data: [] })
                const data = JSON.parse(payload.messages.at(-1).content)
                calls.push(data)
                const index = actions.indexOf(data.decision?.response)
                const [narrative, post, relationship] = reactions[index < 0 ? 3 : index]
                const result = data.decision
                    ? {
                          narrative,
                          post: post + ' #' + (data.recentPosts.length + 1),
                          relationship: relationship.replace('Mira', data.player),
                          state: index === 1 ? 'defer' : 'pursue',
                      }
                    : {
                          situation:
                              (data.publicRelationship || 'Le café ouvre ses portes.') +
                              ' Noé te tend le micro. Que fais-tu?',
                          choices: actions,
                      }
                return send({
                    choices: [{ message: { content: JSON.stringify(result) }, finish_reason: 'stop' }],
                    usage: { prompt_tokens: 80, completion_tokens: 40 },
                })
            }
            const file = path.resolve(
                dist,
                '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname),
            )
            if (
                req.method !== 'GET' ||
                !file.startsWith(dist + path.sep) ||
                file.endsWith('.map') ||
                !fs.existsSync(file) ||
                !fs.statSync(file).isFile()
            )
                return send('Missing', 'text/plain', 404)
            let data = fs.readFileSync(file)
            if (file === path.join(dist, 'index.html'))
                data = data.toString().replace('<head>', '<head><script>globalThis.__NODE__ = true</script>')
            send(data, types[path.extname(file)] || 'application/octet-stream')
        } catch {
            send('Fixture rejected request', 'text/plain', 400)
        }
    })
    return { server, storage, calls, actions, reactions }
}
module.exports = { fixture }

module.exports = { fixture }

async function run() {
    const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
    const { server, storage, calls, actions, reactions } = fixture()
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const origin = 'http://127.0.0.1:' + server.address().port
    let browser, page
    const errors = []
    try {
        browser = await chromium.launch({ executablePath: process.env.QA_BROWSER_EXECUTABLE })
        const context = await browser.newContext({
            viewport: { width: 390, height: 840 },
            isMobile: true,
            hasTouch: true,
        })
        await context.route('**/*', (route) =>
            new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
        )
        page = await context.newPage()
        page.setDefaultTimeout(12000)
        page.on('pageerror', (e) => errors.push(e.message))
        const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
        const nav = page.getByRole('navigation', { name: 'Mobile world navigation', exact: true })
        const navigate = (name) => nav.getByRole('button', { name, exact: true }).tap()
        await page.goto(origin)
        await tap('Continue with local setup')
        await navigate('Events')
        await tap('Generate event')
        await tap(actions[0])
        await tap('Generate consequences')
        const relation = page.getByRole('checkbox', { name: /public relationship update/ })
        assert.equal(await relation.isChecked(), false)
        await relation.check()
        await tap('Cancel')
        await navigate('World')
        assert.equal(await page.locator('.ew-post').count(), 0)
        await navigate('Events')
        await tap('Generate event')
        await tap(actions[0])
        await tap('Generate consequences')
        await relation.check()
        const before = storage.get('database/database.bin')
        await tap('Confirm & publish in Feed')
        await navigate('World')
        await page
            .getByText(reactions[0][1] + ' #1', { exact: true })
            .first()
            .waitFor()
        for (let i = 0; i < 60 && before === storage.get('database/database.bin'); i++) await page.waitForTimeout(100)
        assert.notEqual(storage.get('database/database.bin'), before)
        // The manual relationship view is intentionally hidden in immersive mode.
        await navigate('Settings')
        const immersive = page.getByRole('checkbox', { name: 'Immersive mode', exact: true })
        assert.equal(await immersive.isChecked(), true)
        await immersive.uncheck()
        await navigate('World')
        await tap("View Noé's profile")
        await page.locator('.relationship-details .description')
            .and(page.getByText(reactions[0][2], { exact: true }))
            .waitFor()
        await tap('Close profile')
        await page.reload()
        const start = page.getByRole('button', { name: 'Continue with local setup', exact: true })
        await start
            .or(nav.getByRole('button', { name: 'Events', exact: true }))
            .first()
            .waitFor()
        if (await start.isVisible()) await start.tap()
        await navigate('Journal')
        await page
            .locator('summary')
            .filter({ hasText: /Decision journal.*Mira.*\(1\)/ })
            .waitFor()
        await navigate('Events')
        await tap('Generate event')
        await tap(actions[1])
        assert.equal(calls.at(-1).publicRelationship, reactions[0][2])
        assert.equal(calls.at(-1).recentPosts[0].text, reactions[0][1] + ' #1')
        await tap('Cancel')
        await navigate('World')
        await page.getByLabel('Post as', { exact: true }).selectOption({ label: 'Jo' })
        await navigate('Journal')
        await page
            .locator('summary')
            .filter({ hasText: /Decision journal.*Jo.*\(0\)/ })
            .waitFor()
        await navigate('Events')
        await tap('Generate event')
        await tap(actions[2])
        assert.equal(calls.at(-1).publicRelationship, undefined)
        await page.locator('dialog[open] textarea').fill('Je propose un festival.')
        await tap('Generate consequences')
        await tap('Cancel')
        assert.equal(calls.at(-1).decision.response, 'Je propose un festival.')
        assert.equal(calls.length, 7)
        assert.doesNotMatch(
            JSON.stringify(calls),
            /Fixture-only private|Fixture legacy reply|Fixture question|worldEventJournal/,
        )
        assert.deepEqual(errors, [])
        console.log(
            'PASS full app: cancel, publish, relationship profile, reload, continuity, alternate persona, free response',
        )
    } catch (error) {
        console.error(errors, 'calls', calls.length, (await page?.locator('body').innerText())?.slice(-1100))
        throw error
    } finally {
        await browser?.close()
        server.closeAllConnections()
        server.close()
    }
}
if (require.main === module) {
    if (process.argv[2] === '--play') {
        const { server } = fixture()
        server.listen(0, '127.0.0.1', () =>
            console.log('Disposable full-app trial at http://127.0.0.1:' + server.address().port),
        )
    } else
        run().catch((error) => {
            console.error(error)
            process.exitCode = 1
        })
}
