"""Optional real Chromium smoke test, invoked by v71-host-test.cjs on a disposable local client.
Never uses the owner's browser/account. Pass synthetic host URL, head hash, browser binary, optional output directory.
"""
from pathlib import Path
from urllib.parse import urlsplit
import sys
from playwright.sync_api import sync_playwright, expect
url, head, executable = sys.argv[1:4]
out=Path(sys.argv[4]) if len(sys.argv)>4 else None
assert urlsplit(url).hostname == '127.0.0.1'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-features=Translate','--no-first-run'])
    page=browser.new_page(viewport={'width':1600,'height':980},device_scale_factor=1)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(url+'/') else route.abort())
    page.goto(url,wait_until='domcontentloaded')
    expect(page.locator('#input')).to_be_visible(timeout=10000)
    expect(page.locator('#v7-launcher')).to_have_count(1)
    expect(page.locator('#dsopen')).to_have_count(0)
    expect(page.locator('#v7-desk #ds')).to_have_count(1)
    expect(page.locator('#v7-desk')).not_to_be_visible()
    page.locator('#v7-launcher').click()
    expect(page.locator('#v7-desk')).to_be_visible()
    expect(page.locator('#v7-pane-0 [data-k=pick]')).to_be_visible()
    page.locator('#v7-tab-4').click()
    expect(page.locator('#v7-pane-4 [data-k=repo]')).to_be_visible()
    expect(page.locator('#v7-pane-4 [data-k=find]')).to_be_visible()
    page.locator('#v7-tab-5').click()
    expect(page.locator('#v7-pane-5 [data-k=edit]')).to_be_visible()
    expect(page.locator('#v7-pane-5 [data-k=save]')).to_be_visible()
    page.locator('#v7-tab-6').click()
    expect(page.locator('#v7-pane-6 textarea').first).to_be_visible()
    page.locator('#v7-tab-1').click()
    expect(page.locator('#v7git .vg-row[data-commit="'+head+'"]')).to_be_visible(timeout=15000)
    page.locator('#v7git .vg-row[data-commit="'+head+'"]').click()
    expect(page.locator('#v7git .vg-commit-info')).to_contain_text(head)
    expect(page.locator('#v7git .vg-side')).to_contain_text('feature')
    expect(page.locator('#v7git .vg-row svg').first).to_be_visible()
    assert page.locator('#v7git .vg-row svg').first.bounding_box()['width']>17
    page.locator('#v7git .vg-commit-files summary').click()
    expect(page.locator('#v7git .vg-commit-file')).not_to_have_count(0)
    page.locator('#v7git .vg-divider').focus()
    page.keyboard.press('ArrowUp')
    page.keyboard.press('ArrowUp')
    page.keyboard.press('ArrowUp')
    page.locator('#v7git .vg-commit-info').evaluate('(el)=>el.scrollTop=0')
    if out: page.screenshot(path=str(out/'DotChat-V71-Commit.png'),animations='disabled')
    page.locator('#v7git .vg-commit-file').first.click()
    expect(page.locator('#v7git .vg-diff [data-line=add]').first).to_be_visible()
    page.locator('#v7git .vg-row[data-commit=work]').click()
    page.locator('#v7git .vg-file button[data-file="README.md"]').click()
    expect(page.locator('#v7git .vg-diff [data-line=del]').first).to_be_visible()
    expect(page.locator('#v7git .vg-changes .vg-diff')).to_contain_text('Changes stay local')
    if out: page.screenshot(path=str(out/'DotChat-V71-Git.png'),animations='disabled')
    page.get_by_role('tab',name='File Tree',exact=True).click()
    expect(page.locator('#v7git .vg-tree-entry').first).to_be_visible()
    page.locator('#v7-tab-2').click()
    expect(page.locator('.v71-shell')).to_be_visible()
    expect(page.get_by_role('button',name='启用终端',exact=True)).to_be_disabled()
    expect(page.get_by_role('button',name='运行命令',exact=True)).to_be_disabled()
    expect(page.locator('.v71-sh-info')).to_contain_text('默认未启用')
    if out: page.screenshot(path=str(out/'DotChat-V71-Shell.png'),animations='disabled')
    page.keyboard.press('Escape')
    expect(page.locator('#v7-desk')).not_to_be_visible()
    page.locator('#fileInput').set_input_files({'name':'fixture.txt','mimeType':'text/plain','buffer':b'sample document\n'})
    expect(page.locator('#v7-pane-0 [data-k=files]')).to_contain_text('fixture.txt')
    expect(page.locator('#v7-desk')).to_be_visible()
    page.set_viewport_size({'width':900,'height':720})
    page.locator('#v7-tab-1').click()
    box=page.locator('#v7-desk').bounding_box()
    assert box['x']>=0 and box['x']+box['width']<=901 and box['y']>=0 and box['y']+box['height']<=721, box
    page.keyboard.press('Escape')
    expect(page.locator('#v7-desk')).not_to_be_visible()
    assert not errors, errors
    browser.close()
print('REAL CHROMIUM PASS · one workspace, all legacy views, merge DAG, commit metadata, expanded file changes and diff, tree, shell off, responsive close')
