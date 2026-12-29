"""Verify the published standalone project with an empty browser profile."""
import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome', headless=True)
    page=browser.new_page()
    page.set_default_timeout(15000)
    page.goto('https://everyday-kit.github.io/SchemaDiff/')
    page.wait_for_selector('textarea#current')
    assert page.locator('.brand').inner_text()=='Everyday Kit'
    assert page.locator('.brand').get_attribute('href')=='https://github.com/Everyday-Kit'
    page.click('#lang')
    page.click('#theme')
    theme=page.locator('html').get_attribute('data-theme')
    page.reload()
    page.wait_for_selector('textarea#current')
    assert page.locator('html').get_attribute('lang')=='zh-CN'
    assert page.locator('html').get_attribute('data-theme')==theme
    version=json.load(open('package.json'))['version']
    assert page.locator('main').get_attribute('data-version')==version
    print('Verified bilingual preferences and preview',version,page.url)
    browser.close()
