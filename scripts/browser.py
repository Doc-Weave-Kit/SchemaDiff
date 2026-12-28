"""Local browser check. Serve dist at localhost:8123 first."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/chromium"), args=["--no-sandbox"])
    page = b.new_page(viewport={"width": 1320, "height": 960}, permissions=['clipboard-write','clipboard-read'])
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    page.set_default_timeout(7000)
    page.goto(os.getenv('SITE','http://127.0.0.1:8123/'))
    page.on('dialog',lambda dialog:dialog.accept())
    page.select_option('#examples','expand')
    page.wait_for_selector('#summary button',timeout=6000)
    page.screenshot(path='/tmp/sd.png')
    page.click('#lang')
    page.click('#theme')
    page.click('#settings')
    page.fill('[name=database]','Trial')
    for name in ['maintenance','confirmDatabase','completeColumns','completeIndexes','completeConstraints']:
        page.check('[name='+name+']')
    page.keyboard.press('Control+Enter')
    page.wait_for_selector('#summary button')
    page.locator('#tabs button').nth(1).click()
    print('SQL',page.inner_text('#out')[:120])
    if os.getenv('EXPECT_SQL'):
        assert 'THROW' in page.inner_text('#out')
        page.click('#copy')
        assert 'THROW' in page.evaluate("navigator.clipboard.readText()")
        with page.expect_download() as download:
            page.click('#download')
        assert download.value.suggested_filename.endswith('.sql')
    page.focus('#target')
    page.keyboard.press('Control+a')
    page.evaluate("navigator.clipboard.writeText('EXEC bad')")
    page.keyboard.press('Control+v')
    page.wait_for_function("document.getElementById('target').value==='EXEC bad'")
    assert page.is_disabled('#download')
    page.click('#run')
    page.wait_for_selector('#notices button')
    page.click('#notices button')
    assert page.evaluate('document.activeElement.id')=='target'
    page.set_viewport_size({"width":390,"height":844})
    page.screenshot(path='/tmp/sdm.png',full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth')<=390
    assert set(page.evaluate('Object.keys(localStorage)'))=={'dwk-lang','dwk-theme'}
    for name in ['same','partial','keys','drift','cci','index','check','aligned','rename']:
        page.select_option('#examples',name)
        page.wait_for_selector('#summary button')
        print(name,page.inner_text('#status'))
    page.select_option('[name=scope]','full')
    assert page.is_disabled('#download')
    page.select_option('[name=scope]','partial')
    page.locator('#advanced details summary').click()
    page.fill('[name=renames]','dbo.Customer.Name -> dbo.Customer.FullName')
    page.check('[name=allowRename]')
    page.check('[name=referencesReviewed]')
    page.fill('[name=renames]','dbo.Customer.Name -> dbo.Customer.Other')
    assert not page.is_checked('[name=allowRename]')
    assert not page.is_checked('[name=referencesReviewed]')
    print(errors)
    assert not errors
    b.close()
