const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { fixture } = require('./worldEventsGate.cjs')

async function verify(browser, width, height, theme) {
    const { server, calls } = fixture()
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = 'http://127.0.0.1:' + server.address().port
    const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 2.625,
        isMobile: true,
        hasTouch: true,
    })
    try {
        await context.route('**/*', route =>
            new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
        )
        const page = await context.newPage()
        page.setDefaultTimeout(30000)
        const tap = name => page.getByRole('button', { name, exact: true }).tap()
        const navigate = title => page.locator('nav button[title="' + title + '"]:visible').tap()
        await page.goto(origin)
        await tap('Continue with local setup')
        await page.locator('.world-shell').waitFor()
        if (await page.locator('.world-shell-light').count() !== Number(theme === 'light')) {
            await tap('Switch to ' + theme + ' appearance')
        }
        await page.locator(theme === 'light' ? '.world-shell-light' : '.world-shell:not(.world-shell-light)').waitFor()
        await navigate('Profile')
        await page.getByText('0 posts', { exact: true }).waitFor()
        await navigate('World')
        await page.getByLabel('Write a post', { exact: true }).fill('A fictional afternoon')
        await tap('Post')
        await navigate('Profile')
        await page.getByText('1 post', { exact: true }).waitFor()
        await tap('View profile')
        await page.getByText('1 public post', { exact: true }).waitFor()
        await tap('Close profile')
        await navigate('World')
        await page.getByLabel('Write a post', { exact: true }).fill('A fictional evening')
        await tap('Post')
        await navigate('Profile')
        await page.getByText('2 posts', { exact: true }).waitFor()
        await navigate('Messages')
        await tap('Groups')
        await page.getByText(/^No group conversations yet/).waitFor()
        const search = page.getByLabel('Search conversations')
        await search.fill('Missing')
        await page.getByText('No matching conversations.').waitFor()
        await search.clear()
        await tap('All')
        await page.getByRole('button', { name: /Noé/ }).first().tap()
        for (const role of ['char', 'user']) {
            const bubble = page.locator('[data-world-role="' + role + '"] .world-message-bubble .chattext p').last()
            await bubble.waitFor()
            const contrast = await bubble.evaluate(p => {
                // Let the browser resolve color-mix() to sRGB before computing WCAG contrast.
                const ctx = document.createElement('canvas').getContext('2d')
                function luminance(color) {
                    ctx.fillStyle = color
                    ctx.fillRect(0, 0, 1, 1)
                    const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, channel => {
                        const c = channel / 255
                        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
                    })
                    return 0.2126 * r + 0.7152 * g + 0.0722 * b
                }
                const bg = luminance(getComputedStyle(p.closest('.world-message-bubble')).backgroundColor)
                const fg = luminance(getComputedStyle(p).color)
                return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)
            })
            console.log(width, height, theme, role, contrast.toFixed(2))
            assert.ok(contrast >= 4.5, 'Insufficient private message contrast')
        }
        assert.equal(calls.length, 0)
    } catch (error) {
        console.error((await context.pages()[0]?.locator("body").innerText())?.slice(-750))
        throw error
    } finally {
        await context.close()
        server.closeAllConnections()
        server.close()
    }
}

async function run() {
    const browser = await chromium.launch({ executablePath: process.env.QA_BROWSER_EXECUTABLE })
    try {
        for (const [width, height] of [[475, 638], [932, 553], [932, 551]]) {
            for (const theme of ['light', 'dark']) await verify(browser, width, height, theme)
        }
    } finally {
        await browser.close()
    }
}

run().catch(error => {
    console.error(error)
    process.exitCode = 1
})
