"""Exercise local worker, cancellation, file input and layout on mobile WebKit."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.webkit.launch()
    page=b.new_page(**p.devices['iPhone 13'])
    errors=[]
    requests=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:requests.append(r.url))
    page.goto('http://127.0.0.1:8123/')
    page.set_default_timeout(10000)
    page.on('dialog',lambda d:(errors.append(d.type),d.dismiss()))
    page.select_option('#examples','expand')
    page.wait_for_selector('#summary button')
    assert page.evaluate('document.documentElement.scrollWidth')<=390
    assert 'modified' in page.inner_text('#summary').lower()
    # Native select focus must not be restored after accepting or cancelling.
    original=page.input_value('#target')
    page.focus('#examples')
    page.select_option('#examples','index')
    page.locator('[role=dialog] button').first.tap()
    assert page.input_value('#target')==original
    assert page.evaluate('document.activeElement.id')=='run'
    page.focus('#examples')
    page.select_option('#examples','index')
    page.locator('[role=dialog] .primary').tap()
    page.wait_for_function("document.getElementById('target').value.includes('IX_Customer')")
    assert page.evaluate('document.activeElement.id')=='run'
    assert not page.locator('[role=dialog]').count()
    page.wait_for_selector('#summary button')
    page.locator('input[type=file]').first.set_input_files({
      'name':'input.sql','mimeType':'text/plain','buffer':'CREATE TABLE T(x int NULL)'.encode('utf-16')})
    page.click('[role=dialog] .primary')
    page.wait_for_function("document.getElementById('current').value.startsWith('CREATE TABLE T(')")
    page.evaluate("""() => {
      const t = document.getElementById('target')
      t.value = Array.from({length:3000},(_,i)=>'CREATE TABLE T'+i+'(i int NULL)').join('\\n')
      document.getElementById('run').click()
      t.value = ''
      t.dispatchEvent(new Event('input'))
    }""")
    page.wait_for_timeout(800)
    assert page.inner_text('#status')==''
    assert page.is_disabled('#download')
    page.set_default_timeout(22000)
    duration=page.evaluate(r"""() => {
      const source=Array.from({length:1500},(_,i)=>
        'CREATE TABLE [dbo].[T'+i+'] ([a] int NOT NULL, [b] int NULL);\nGO\n').join('')
      for(const id of ['current','target']){
        const t=document.getElementById(id)
        t.value=id==='target'?source.replace('[a] int','[a] bigint'):source
        t.dispatchEvent(new Event('input'))
      }
      const start=performance.now()
      document.getElementById('run').click()
      return start
    }""")
    page.wait_for_selector('#summary button')
    elapsed=page.evaluate('start=>performance.now()-start',duration)
    assert 'Modified 1' in page.inner_text('#summary')
    print('WebKit iPhone 13 profile, 1500 tables per editor, elapsed ms',elapsed)
    assert page.evaluate('document.documentElement.scrollWidth')<=390
    assert not errors,errors
    assert all(url.startswith('http://127.0.0.1:8123/') for url in requests)
    print('WebKit mobile viewport, UTF-16 import, worker cancellation and local requests passed')
    b.close()
