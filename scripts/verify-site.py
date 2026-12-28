"""Follow the public core project card with an empty browser profile."""
import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome', headless=True)
    page=browser.new_page()
    page.set_default_timeout(15000)
    page.goto('https://doc-weave-kit.github.io/')
    card=page.locator('article.project').filter(has_text='SchemaDiff')
    assert card.count()==1
    assert 'Rowstore and columnstore indexes' in card.inner_text()
    assert card.locator('a[href$="/docs/coverage.md"]').count()==1
    link=card.locator('a[href="/SchemaDiff/"]')
    assert link.is_visible()
    page.click('#lang')
    page.click('#theme')
    assert '打开预览' in link.inner_text()
    assert '行存与列存索引比较' in card.inner_text()
    theme=page.locator('html').get_attribute('data-theme')
    link.click()
    page.wait_for_url('https://doc-weave-kit.github.io/SchemaDiff/')
    page.wait_for_selector('textarea#current')
    assert page.locator('html').get_attribute('lang')=='zh-CN'
    assert page.locator('html').get_attribute('data-theme')==theme
    version=json.load(open('package.json'))['version']
    assert page.locator('main').get_attribute('data-version')==version
    print('Verified bilingual project card, preferences and preview',version,page.url)
    browser.close()
