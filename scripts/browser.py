"""Run against dist on localhost:8123 or the published project with SITE."""
from playwright.sync_api import sync_playwright
import os

examples = {
    'expand': 'ALTER TABLE [dbo].[Customer] ALTER COLUMN [Name] VARCHAR(200) NULL;',
    'index': 'CREATE NONCLUSTERED INDEX [IX_Customer]',
    'check': 'WITH CHECK ADD CONSTRAINT [CK_Id]',
    'drift': 'VARCHAR(200) NULL;',
    'partial': None, 'same': None,
    'keys': 'DEPENDENCIES', 'aligned': 'COLUMNSTORE_DISABLED',
    'rename': 'POSSIBLE_RENAME', 'cci': 'MANUAL_ONLY'
}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/chromium"), args=["--no-sandbox"])
    page = b.new_page(viewport={"width": 1320, "height": 960}, permissions=['clipboard-write','clipboard-read'])
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    page.on('dialog',lambda d:(errors.append(d.type),d.dismiss()))
    page.set_default_timeout(15000)
    page.goto(os.getenv('SITE','http://127.0.0.1:8123/'))
    def tab(i):
        page.locator('#tabs button').nth(i).click()
    def ready():
        page.wait_for_selector('#summary button')
    def exports(enabled):
        assert page.is_enabled('#copy')==page.is_enabled('#download')==enabled, page.inner_text('#out')[:350]
    def check_files(tag):
        sql=page.text_content('#out pre')
        page.click('#copy')
        page.wait_for_function("() => document.getElementById('copy').textContent==='Copied'")
        assert page.evaluate("navigator.clipboard.readText()")==sql
        with page.expect_download() as download:
            page.click('#download')
        assert tag in download.value.suggested_filename and download.value.suggested_filename.endswith('.sql')
        assert download.value.path().read_text()==sql
    def load(name):
        replace=bool(page.input_value('#current'))
        page.focus('#examples')
        page.select_option('#examples',name)
        if replace:
            page.click('[role=dialog] .primary')
            assert page.evaluate("document.activeElement.id")=='run'
            assert not page.locator('[role=dialog]').count()
        ready()
        tab(1)
        assert page.get_attribute('#basic-mode','aria-pressed')=='true'
    for name,want in examples.items():
        load(name)
        review=page.inner_text('#out')
        available=bool(want and ' ' in want)
        exports(available)
        assert (want or 'No migration needed') in review, (name,review)
        if name=='expand':
            check_files('basic-review')
            page.screenshot(path='/tmp/sd.png',full_page=True)
            page.set_viewport_size({"width":390,"height":844})
        page.click('#migration-mode')
        exports(False)
        assert page.evaluate('document.documentElement.scrollWidth')<=390
        if want is None:
            assert 'No migration needed' in page.inner_text('#out')
        elif name=='cci':
            assert 'MANUAL_ONLY' in page.inner_text('#out')
            assert not page.get_by_text('Set up synthetic example').count()
        else:
            assert 'CONFIRM_DATABASE' in page.inner_text('#out')
            if name=='expand':
                page.screenshot(path='/tmp/sdm.png',full_page=True)
                page.click('#basic-mode')
                exports(True)
                page.click('#migration-mode')
                page.get_by_text('Set up synthetic example').click()
                page.keyboard.press('Escape')
                assert not page.locator('[role=dialog]').count()
                exports(False)
            page.get_by_text('Set up synthetic example').click()
            assert 'SchemaDiff_Demo' in page.inner_text('[role=dialog]')
            page.click('[role=dialog] .primary')
            ready()
            exports(True)
            assert 'BEGIN TRANSACTION' in page.inner_text('#out') and 'SchemaDiff_Demo' in page.inner_text('#out')
            if name=='expand':
                check_files('guarded')
                for i in (2,3):
                    tab(i)
                    exports(True)
                    assert 'THROW' in page.inner_text('#out')
                page.fill('#target',page.input_value('#target')+' ')
                exports(False)
                page.click('#run')
                ready()
                tab(1)
                exports(False)
                assert not page.get_by_text('Set up synthetic example').count()
                assert 'SchemaDiff_Demo' not in page.inner_text('#results')
            if name=='keys':
                page.select_option('[name=version]','2019')
                exports(False)
                page.click('#run')
                ready()
                assert 'DEPENDENCIES' in page.inner_text('#out')
                assert 'SchemaDiff_Demo' not in page.inner_text('#results')
        tab(5)
        exports(True)
        print(name,'passed',flush=True)
    load('expand')
    page.click('#reset')
    page.keyboard.press('Escape')
    exports(True)
    page.fill('#target',page.input_value('#target').replace('200','20'))
    exports(False)
    page.click('#run')
    ready()
    assert 'CONVERSION_DISABLED' in page.inner_text('#out')
    page.get_by_text('Open comparison & safety').click()
    page.check('[name=convert]')
    page.click('#run')
    ready()
    assert 'DATALENGTH([Name]) > 20' in page.inner_text('#out')
    page.click('#migration-mode')
    exports(False)
    page.fill('[name=database]','Trial')
    page.fill('[name=collation]','Latin1_General_100_BIN2')
    for name in ['convert','completeColumns','completeIndexes','completeConstraints','maintenance','confirmDatabase']:
        page.check('[name='+name+']')
    page.keyboard.press('Control+Enter')
    ready()
    assert 'THROW' in page.inner_text('#out') and 'Trial' in page.inner_text('#out')
    exports(True)
    page.click('#lang')
    page.click('#theme')
    assert '受保护 SQL 已就绪' in page.inner_text('#status')
    page.focus('#target')
    page.keyboard.press('Control+a')
    page.evaluate("navigator.clipboard.writeText('EXEC bad')")
    page.keyboard.press('Control+v')
    page.wait_for_function("document.getElementById('target').value==='EXEC bad'")
    exports(False)
    assert not page.is_checked('[name=confirmDatabase]')
    page.click('#run')
    page.wait_for_selector('#notices button')
    page.click('#notices button')
    assert page.evaluate('document.activeElement.id')=='target'
    assert page.evaluate('document.documentElement.scrollWidth')<=390
    assert set(page.evaluate('Object.keys(localStorage)'))=={'dwk-lang','dwk-theme'}
    page.select_option('[name=scope]','full')
    exports(False)
    page.select_option('[name=scope]','partial')
    page.fill('[name=renames]','dbo.Customer.Name -> dbo.Customer.FullName')
    page.check('[name=allowRename]')
    page.check('[name=referencesReviewed]')
    page.fill('[name=renames]','dbo.Customer.Name -> dbo.Customer.Other')
    assert not page.is_checked('[name=allowRename]')
    assert not page.is_checked('[name=referencesReviewed]')
    assert not errors,errors
    print('Both modes, clipboard, downloads, dialogs, invalidation, EN/ZH and mobile layout passed')
    b.close()
