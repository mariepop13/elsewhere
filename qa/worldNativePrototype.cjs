// Run against the opt-in prototype build, with disposable storage and local fixtures.
const assert = require('node:assert/strict')
const { lookup } = require('node:dns/promises')
const { chromium } = require('playwright')
const { fixture } = require('./worldEventsGate.cjs')

async function startFixture(server) {
    const { address } = await lookup('localhost', { family: 4 })
    await new Promise(resolve => server.listen(0, address, resolve))
    return 'http://' + address + ':' + server.address().port
}

function authoredFixture(prepare = () => {}) {
    return fixture(db => {
        db.username = db.personas[0].name = 'Player'
        db.personas[1].name = 'Casey'
        db.socialFeed.publicWorld = 'A fictional neighborhood by the quay.'
        db.characters[0].name = db.socialFeed.cast[0].name = 'Neighbor'
        db.socialFeed.cast[0].publicProfile = 'A neighbor who helps at the market.'
        prepare(db)
    })
}

const paths = [
    {
        german: 'Die Brücke mit der Nachbarschaft reparieren.',
        choice: 'Organize a repair with the neighbors.',
        first: 'The neighbors carry spare boards down to the quay.',
        firstPost: 'We have spare boards for the bridge repair. Meet us at the quay.',
        second: 'The repaired bridge passes its first inspection. Neighbors cross to reopen the market.',
        secondPost: 'The footbridge is open again. The market is back on the quay this morning.',
    },
    {
        german: 'Bis zum Morgen einen sicheren Umweg markieren.',
        choice: 'Mark a safe detour until morning.',
        first: 'The neighbors put up signs and agree to check the bridge in the morning.',
        firstPost: 'Follow the detour signs tonight. We will check the bridge in the morning.',
        second: 'The bridge is still closed. Neighbors carry the market stalls along the marked detour.',
        secondPost: 'The bridge is still closed. Follow the detour to the market in the square.',
    },
]

async function verify(browser, path, other, startGerman) {
    const { server, storage, calls } = authoredFixture()
    const origin = await startFixture(server)
    const context = await browser.newContext({ viewport: { width: 475, height: 638 }, isMobile: true, hasTouch: true })
    let page
    try {
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
        page = await context.newPage()
        const button = name => page.getByRole('button', { name, exact: true })
        const tap = name => button(name).tap()
        const nav = page.getByRole('navigation', { name: 'Mobile world navigation' })
        const navigate = name => nav.getByRole('button', { name, exact: true }).tap()
        const dialog = page.getByRole('dialog', { name: 'Review consequences' })
        const followUp = 'Continue at the quay'
        const marketNarrative = 'The neighbors gather at the market to thank everyone who kept it running.'
        const marketPost = 'Thanks to everyone who helped keep our market open today.'
        const share = startGerman ? 'Share the news with the neighbors.' : 'Der Nachbarschaft Bescheid geben.'
        const thank = startGerman ? 'Thank everyone who helped.' : 'Allen danken, die geholfen haben.'
        const confirm = () => tap('Confirm & publish in Feed')

        async function preview(open, choice, narrative) {
            await tap(open)
            await tap(choice)
            await tap('Preview consequences')
            await dialog.getByText(narrative, { exact: true }).waitFor()
        }
        async function verifyRecords(expectedPosts) {
            await navigate('Journal')
            await page.locator('summary').filter({ hasText: new RegExp('Decision journal.*Player.*\\(' + expectedPosts.length + '\\)') }).waitFor()
            await navigate('World')
            const posts = page.locator('.ew-post')
            assert.equal(await posts.count(), expectedPosts.length)
            for (const post of expectedPosts) assert.equal(await posts.getByText(post, { exact: true }).count(), 1)
        }
        let locale = 'en'
        async function reloadAfterSave(narrative) {
            const saved = () => {
                const database = storage.get('database/database.bin')
                return database.includes(Buffer.from(narrative)) &&
                    database.includes(Buffer.from(JSON.stringify({ language: locale }).slice(1, -1)))
            }
            for (let i = 0; i < 100 && !saved(); i++) await page.waitForTimeout(100)
            assert.ok(saved(), 'The expected outcome and language must reach disposable storage before reload')
            await page.reload()
            await nav.waitFor()
        }

        async function changeLanguage(code) {
            await navigate('Settings')
            await tap('Open all settings')
            await page.getByRole('button', { name: /^(Language|Sprache)$/ }).tap()
            const uiLanguage = page.locator('select').filter({ has: page.locator('option[value="translang"]') })
            await uiLanguage.selectOption(code)
            await page.getByText('Close the settings to take effect', { exact: true }).waitFor()
            await tap('Back to your world')
            locale = code
        }

        await page.goto(origin)
        await tap('Continue with local setup')
        if (startGerman) await changeLanguage('de')
        await navigate('Events')
        assert.equal(await button(followUp).isDisabled(), true)
        assert.equal(await button('Visit the market').isDisabled(), true)
        await preview('Try the quay scene', startGerman ? other.german : other.choice, other.first)
        await tap('Cancel')
        assert.equal(await button(followUp).isDisabled(), true)
        await verifyRecords([])

        await navigate('Events')
        await preview('Try the quay scene', startGerman ? path.german : path.choice, path.first)
        await confirm()
        await reloadAfterSave(path.first)
        await verifyRecords([path.firstPost])

        const postAs = page.getByLabel('Post as', { exact: true })
        const mira = await postAs.inputValue()
        await postAs.selectOption({ label: 'Casey' })
        await navigate('Events')
        assert.equal(await button(followUp).isDisabled(), true)
        await navigate('World')
        await postAs.selectOption(mira)
        await changeLanguage(startGerman ? 'en' : 'de')

        await navigate('Events')
        await preview(followUp, share, path.second)
        assert.equal(await dialog.getByText(other.second, { exact: true }).count(), 0)
        await tap('Cancel')
        await verifyRecords([path.firstPost])
        await reloadAfterSave(path.first)
        await verifyRecords([path.firstPost])

        await navigate('Events')
        assert.equal(await button('Visit the market').isDisabled(), true)
        await preview(followUp, share, path.second)
        await confirm()
        await reloadAfterSave(path.second)
        await verifyRecords([path.firstPost, path.secondPost])

        await navigate('Events')
        await preview('Visit the market', thank, marketNarrative)
        await confirm()
        await reloadAfterSave(marketNarrative)
        await verifyRecords([path.firstPost, path.secondPost, marketPost])

        for (const [open, choice, narrative] of [
            ['Try the quay scene', startGerman ? other.choice : other.german, other.first],
            [followUp, share, path.second],
            ['Visit the market', thank, marketNarrative],
        ]) {
            await navigate('Events')
            await preview(open, choice, narrative)
            await confirm()
            await dialog.getByText('This scene is already recorded in your journal.', { exact: true }).waitFor()
            await tap('Cancel')
        }
        await verifyRecords([path.firstPost, path.secondPost, marketPost])
        assert.equal(calls.length, 0)
        console.log('PASS:', path.choice, 'Language switch, convergence, cancellation, reload, unique records and no provider calls.')
    } catch (error) {
        console.error((await page?.locator('body').innerText())?.slice(-950))
        throw error
    } finally {
        await context.close()
        server.closeAllConnections()
        server.close()
    }
}

async function verifyLegacy(browser) {
    const { server, calls } = authoredFixture(db => {
        db.language = 'de'
        const personaId = db.personas[0].id
        const entry = (id, response) => ({
            id: JSON.stringify(['authored-scene', id, personaId]), personaId, response,
            createdAt: 1, choice: 'resolve', situation: 'Saved prototype decision',
            outcome: { narrative: 'Saved outcome', postId: id, actorName: 'Neighbor' },
        })
        db.socialFeed.worldEventJournal = [
            entry('quay-footbridge-v1', paths[0].choice),
            entry('quay-dawn-v1', 'Share the news with the neighbors.'),
        ]
    })
    const origin = await startFixture(server)
    const context = await browser.newContext({ viewport: { width: 475, height: 638 }, isMobile: true, hasTouch: true })
    try {
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
        const page = await context.newPage()
        const tap = name => page.getByRole('button', { name, exact: true }).tap()
        await page.goto(origin)
        await tap('Continue with local setup')
        const nav = page.getByRole('navigation', { name: 'Mobile world navigation' })
        await nav.getByRole('button', { name: 'Events', exact: true }).tap()
        await tap('Continue at the quay')
        await tap('Der Nachbarschaft Bescheid geben.')
        await tap('Preview consequences')
        await page.getByText(paths[0].second, { exact: true }).waitFor()
        await tap('Cancel')
        await tap('Visit the market')
        await tap('Allen danken, die geholfen haben.')
        await tap('Preview consequences')
        await tap('Cancel')
        await nav.getByRole('button', { name: 'Journal', exact: true }).tap()
        await page.locator('summary').filter({ hasText: /Decision journal.*Player.*\(2\)/ }).waitFor()
        assert.equal(calls.length, 0)
        console.log('PASS: English-only legacy journal opens both continuations in German without duplicate entries.')
    } finally {
        await context.close()
        server.closeAllConnections()
        server.close()
    }
}

async function run() {
    const browser = await chromium.launch({ executablePath: process.env.QA_BROWSER_EXECUTABLE })
    try {
        await verify(browser, paths[0], paths[1], false)
        await verify(browser, paths[1], paths[0], true)
        await verifyLegacy(browser)
    } finally {
        await browser.close()
    }
}

run().catch(error => {
    console.error(error)
    process.exitCode = 1
})
