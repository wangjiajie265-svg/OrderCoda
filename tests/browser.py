from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("path", type=Path, nargs="?", default=Path("dist/OrderCoda.html"))
parser.add_argument("--channel")
parser.add_argument("--screens", type=Path)
args = parser.parse_args()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=args.channel)
    page = browser.new_page(offline=True, viewport={"width": 1400, "height": 950})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
    page.goto(args.path.resolve().as_uri())
    loc = page.locator
    for width in (1400, 1024, 820, 320, 390):
        page.set_viewport_size({"width":width, "height":844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        if args.screens and width in (1400,390):
            args.screens.mkdir(exist_ok=True, parents=True)
            img = "preview.png" if width == 1400 else "mobile.png"
            page.screenshot(path=args.screens / img, full_page=True)
    import subprocess
    assert loc("#of").inner_text()=="/ 8"
    assert loc(".list1 button").count()==10
    assert "Night Ferry → Blue Soda" in loc("#why").inner_text()
    cli=["node","tools/ordercoda.js","examples/base.m3u8","examples/A.m3u8","examples/B.m3u8","--rank","1"]
    for k,filename in [("download","OrderCoda.m3u8"),("audit","OrderCoda.json")]:
        with page.expect_download() as event:
            loc("#"+k).click()
        d=event.value
        assert d.suggested_filename==filename
        content=d.path().read_bytes()
        if k=="download":
            assert content==subprocess.check_output(cli)
        else:
            assert json.loads(content)==json.loads(subprocess.check_output(cli+["--explain"]))
    loc("#next").click()
    assert loc("#rank").input_value()=="2"
    loc("#prev").click()
    loc("#baseTab").click()
    assert "Tape Glow" in loc(".list1 button").nth(1).inner_text()
    loc("#resultTab").click()
    loc(".list0 button").nth(6).click()
    assert loc(".cue.on").count()==3 and "Neon Hour" in loc("#selected").inner_text()
    loc("[data-inspect='0']").click()
    loc("[data-add='0']").click()
    assert loc("#of").inner_text()=="/ 4"
    assert loc("[data-add='0']").is_disabled()
    assert "锁定" in loc("#why").inner_text()
    loc("[data-remove='0']").click()
    loc("#wa").select_option("3")
    assert loc("#of").inner_text()=="/ 1"
    assert loc("#next").is_disabled()
    loc("#import").click()
    loc("#source1").fill("x\nx")
    loc("#apply").click()
    assert "重复" in loc("#problem").inner_text()
    for i,value in enumerate(["x\ny\n<img src=a>","y\nx\n<img src=a>","x\n<img src=a>\ny"]):
        loc("#file"+str(i)).set_input_files({"name":"songs.txt","mimeType":"text/plain","buffer":value.encode()})
        page.wait_for_function("a=>document.getElementById('source'+a[0]).value===a[1]",arg=[i,value])
    loc("#apply").click()
    assert loc("#tracks img").count()==0
    assert loc("#of").inner_text()=="/ 2"
    loc("#rank").fill("2")
    loc("#rank").press("Enter")
    assert "y" in loc(".list1 button").first.inner_text()
    loc("#demo").click()
    assert loc("#of").inner_text()=="/ 8"
    assert not errors, errors
    browser.close()
    print("PASS offline desktop, mobile, interactions and exports")
