"""Run against a local static server using Playwright and Chromium SwiftShader."""
import shutil
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8020/playground/'
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=shutil.which('chromium'),
        args=['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    )
    page = browser.new_page()
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    downloads = []
    page.context.on('request', lambda req: downloads.append(req.url) if req.url.endswith('.bin') else None)
    page.route('**/core-*.bin', lambda route: route.fulfill(status=503), times=1)
    page.goto(url)
    page.locator('#loading.failed button').wait_for()
    page.fill('#code', '// saved draft')
    page.click('#loading.failed button')
    page.locator('#btnApply:enabled').wait_for()
    assert page.input_value('#code') == '// saved draft'
    assert not any('/extra-' in name for name in downloads)
    print('Retry and preview passed')
    origin = page.evaluate('performance.timeOrigin')
    page.select_option('#exampleSel', index=1)
    page.fill('#code', page.input_value('#code') + '\nprint("QA_721_OK\\n");\n')
    page.press('#code', 'Control+Enter')
    marker = 'document.querySelector("#log").innerText.includes("QA_721_OK")'
    page.wait_for_function(marker)
    assets = downloads.copy()
    for i, shortcut in enumerate(['Control+s', 'Control+Enter']):
        page.fill('#code', page.input_value('#code') + f'\nprint("EDIT_{i}\\n");\n')
        page.press('#code', shortcut)
        page.wait_for_function(f'document.querySelector("#log").innerText.includes("EDIT_{i}")')
        assert page.evaluate('performance.timeOrigin') == origin
        assert downloads == assets
        assert page.locator('#loading').is_hidden()
    print('Repeated edits passed')
    page.click('#btnShot')
    page.locator('#shotOverlay').wait_for(timeout=30000)
    print('Hot reload and screenshot passed')
    page.reload()
    page.wait_for_function(marker)
    assert sum('/extra-' in name for name in downloads) == 1, downloads
    assert sum('/core-' in name for name in downloads) == 2, downloads
    assert not errors, errors
    print('Cached restore passed')
    browser.close()
