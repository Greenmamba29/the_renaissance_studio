"""OSA click-through test harness. Run against `vite dev` (not `vite preview`: Lovable builds for Cloudflare).

Usage: python3 tests/e2e_click_test.py [base_url] [screenshot_dir]

1. Fill in PROJECT CHECKS with one check per line of the OSA_SPEC.md test script.
2. The STANDARD CHECKS (M1–M6) are the same for every OSA app; set ROUTES and the tab labels.
Tips learned on Conductor:
- Mobile and desktop render the same text twice (sidebar + tabs, table + cards). Use
  page.locator("text=Foo >> visible=true") or get_by_role(...).filter(visible=True), never .first.
- Wait for "networkidle" (+~500ms) before reading persisted state: apps hydrate async from storage.
- The sandbox blocks external fonts; filter ERR_TUNNEL console errors.
"""
import re
import sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4175"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "."
ROUTES = ["/welcome", "/floor", "/live/show_live", "/quotes", "/quotes/q_100", "/approvals", "/studio", "/connections", "/activity", "/settings", "/go-live/show_live"]
TABS = ["Floor", "Quotes", "Approvals"]
results = []


def check(name, fn):
    try:
        fn()
        results.append((name, "PASS", ""))
    except Exception as e:  # noqa: BLE001
        # Keep the line that says WHY (Playwright puts "Error: strict mode violation ..." under a generic
        # first line like "Locator expected to be visible"; Cutline lost a cycle to that, 2026-10-05).
        lines = str(e).splitlines() or [""]
        why = next((ln.strip() for ln in lines[1:] if "Error:" in ln), "")
        results.append((name, "FAIL", (lines[0] + (f" | {why}" if why else ""))[:300]))


with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []

    def watch(pg):
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errors.append(m.text))

    # ---------------- PROJECT CHECKS (desktop) ----------------
    page = b.new_page(viewport={"width": 1440, "height": 1000})
    watch(page)
    V = lambda pg, role, name: pg.get_by_role(role, name=name).filter(visible=True)

    def onboard(pg, name="Miquel McDonald", company="Harbor Lane Wholesale"):
        pg.goto(BASE + "/floor", wait_until="networkidle")
        pg.wait_for_url("**/welcome")
        V(pg, "radio", "I sell wholesale").click()
        V(pg, "button", "Continue").click()
        V(pg, "button", "Food service").click()
        V(pg, "button", "$10k–$50k").click()
        V(pg, "button", "Continue").click()
        pg.get_by_label("Your name").fill(name)
        pg.get_by_label("Company").fill(company)
        V(pg, "button", "Enter the floor").click()
        pg.wait_for_url("**/floor")

    def t1():
        onboard(page)
        expect(page.get_by_role("heading", name="Welcome back, Miquel")).to_be_visible()
    check("1. Three-step onboarding lands on the floor with the user's name", t1)
    page.screenshot(path=f"{SHOTS}/01-floor.png", full_page=True)

    def t2():
        page.get_by_role("link", name=re.compile("Food service restock")).click()
        page.wait_for_url("**/live/show_live")
        expect(page.get_by_text("Now selling", exact=True)).to_be_visible()
        expect(page.get_by_text("LIVE", exact=True)).to_be_visible()
    check("2. Opening a live show shows the stage and the lot being sold", t2)

    def t3():
        V(page, "button", "Need 2,000 stainless bottles under $3.20").click()
        card = page.get_by_role("article", name=re.compile("Sourcing results"))
        expect(card).to_contain_text("$2.48")
        expect(card).to_contain_text("Shown to the room")
        expect(page.get_by_text(re.compile("3 factory options for 2,000"))).to_be_visible()
    check("3. Agent hears a buyer ask, finds factories, posts price to beat $2.48", t3)
    page.screenshot(path=f"{SHOTS}/03-live.png", full_page=True)

    def t4():
        page.goto(BASE + "/approvals", wait_until="networkidle")
        req = page.get_by_role("article", name=re.compile("Send quote Q-"))
        req.get_by_role("button", name="Approve").click()
        expect(req.get_by_role("alert")).to_contain_text("Add a note")
        req.get_by_label(re.compile("Note")).fill("Margin checked against the factory price")
        req.get_by_role("button", name="Approve").click()
        V(page, "tab", re.compile("History")).click()
        expect(page.get_by_role("article", name=re.compile("Send quote Q-")).get_by_text("Approved", exact=True)).to_be_visible()
        page.goto(BASE + "/quotes", wait_until="networkidle")
        expect(page.get_by_role("link", name=re.compile("Q-1003.*Sent"))).to_be_visible()
    check("4. Quote waits for a human: no note blocks it, approve with note sends it", t4)

    def t5():
        page.goto(BASE + "/live/show_live", wait_until="networkidle")
        V(page, "button", "Make an offer").click()
        page.get_by_label("Quantity").fill("500")
        page.get_by_label(re.compile("Price per")).fill("2.10")
        V(page, "button", "Send offer").click()
        page.goto(BASE + "/approvals", wait_until="networkidle")
        expect(page.get_by_role("article", name=re.compile("Counter Harbor Lane Wholesale"))).to_contain_text("Medium risk")
    check("5. An offer below the floor gets a counter proposal, never an accept", t5)

    def t6():
        req = page.get_by_role("article", name=re.compile("Accept midtown_eats"))
        req.get_by_role("button", name="Deny").click()
        expect(req.get_by_role("alert")).to_contain_text("Say why")
        req.get_by_label(re.compile("Note")).fill("Holding stock for a bigger buyer")
        req.get_by_role("button", name="Deny").click()
        V(page, "tab", re.compile("History")).click()
        expect(page.get_by_role("article", name=re.compile("Accept midtown_eats")).get_by_text("Denied", exact=True)).to_be_visible()
    check("6. Deny needs a reason and lands in History", t6)

    def t7():
        page.goto(BASE + "/quotes", wait_until="networkidle")
        V(page, "button", "Sent").click()
        page.get_by_role("link", name=re.compile("Q-1001")).click()
        V(page, "button", "Accept as buyer").click()
        expect(page.get_by_text("Accepted", exact=True)).to_be_visible()
        page.goto(BASE + "/quotes/q_101", wait_until="networkidle")
        V(page, "button", "Request a sample").click()
        expect(page.get_by_text("Sample requested")).to_be_visible()
    check("7. Quotes: filter, buyer accepts a sent quote, request a sample", t7)

    def t8():
        page.goto(BASE + "/studio", wait_until="networkidle")
        page.get_by_label("What you're selling").fill("12 oz paper bowls, case of 500")
        page.get_by_label("List price ($/unit)").fill("0.20")
        page.get_by_label("Floor price ($/unit)").fill("0.30")
        page.get_by_label("Units available").fill("50000")
        page.get_by_label("Minimum order").fill("5000")
        V(page, "button", "Add lot").click()
        expect(page.get_by_role("alert")).to_contain_text("floor price")
        page.get_by_label("Floor price ($/unit)").fill("0.16")
        V(page, "button", "Add lot").click()
        expect(page.get_by_role("cell", name="12 oz paper bowls, case of 500")).to_be_visible()
        page.get_by_label("Show title").fill("Paper bowls launch")
        V(page, "button", "12 oz paper bowls").click()
        V(page, "button", "Schedule show").click()
        page.goto(BASE + "/floor", wait_until="networkidle")
        expect(page.get_by_text("Paper bowls launch")).to_be_visible()
    check("8. Studio: bad lot rejected, lot added, show scheduled onto the floor", t8)

    def t9():
        page.goto(BASE + "/connections", wait_until="networkidle")
        for n in ["Zoom (via Accio bridge)", "Accio Work sourcing agent", "LiveKit Cloud", "Mercur on Medusa Cloud", "Stripe Connect"]:
            expect(page.get_by_role("heading", name=n)).to_be_visible()
        expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    check("9. Connections lists the five services with their status", t9)

    def t10():
        page.goto(BASE + "/live/show_live", wait_until="networkidle")
        expect(page.get_by_role("article", name=re.compile("Sourcing results"))).to_have_count(1)
        page.get_by_label("Workspace").filter(visible=True).select_option(label="Brightline Foodservice")
        expect(page.get_by_role("article", name=re.compile("Sourcing results"))).to_have_count(0)
        page.get_by_label("Workspace").filter(visible=True).select_option(label="Harbor Lane Wholesale")
    check("10. Workspaces are isolated", t10)

    def t11():
        page.goto(BASE + "/activity", wait_until="networkidle")
        expect(page.get_by_text(re.compile("Margin checked")).first).to_be_visible()
        expect(page.get_by_text("Guardian").first).to_be_visible()
    check("11. Activity log records proposals, checks and decisions", t11)

    def t12():
        page.goto(BASE + "/settings", wait_until="networkidle")
        V(page, "button", "Reset demo data").click()
        V(page, "button", "Yes, reset").click()
        page.goto(BASE + "/live/show_live", wait_until="networkidle")
        expect(page.get_by_role("article", name=re.compile("Sourcing results"))).to_have_count(0)
        expect(page.get_by_role("heading", name=re.compile("Food service restock"))).to_be_visible()
    check("12. Reset restores the demo and keeps the profile", t12)

    def t13():
        page.goto(BASE + "/live/show_live", wait_until="networkidle")
        V(page, "link", "Broadcast").click()
        page.wait_for_url("**/go-live/show_live")
        expect(page.get_by_text("Demo mode.", exact=True)).to_be_visible()
        V(page, "button", "Zoom meeting").click()
        expect(page.get_by_label("Your stream URL")).to_have_value("rtmps://demo.livekit.invalid/x")
        expect(page.get_by_label("Your stream key (shown once)")).to_have_value(re.compile("^ren_"))
        # Add Twitch; a private address is refused first.
        page.get_by_label("Platform", exact=True).select_option("twitch")
        page.get_by_label("Platform stream URL").fill("rtmp://127.0.0.1/app")
        page.get_by_label("Platform stream key").fill("live_test_9876")
        V(page, "button", "Add platform").click()
        expect(page.get_by_role("alert").filter(visible=True)).to_contain_text("private network")
        page.get_by_label("Platform stream URL").fill("rtmp://live.twitch.tv/app")
        V(page, "button", "Add platform").click()
        expect(page.get_by_text("key ••••9876")).to_be_visible()
        V(page, "button", re.compile("^YouTube")).click()
        V(page, "button", re.compile("^Twitch")).click()
        V(page, "button", "Restream to 2 platforms").click()
        req = page.get_by_role("article", name=re.compile("Restream .* to YouTube and Twitch"))
        expect(req).to_be_visible()
        expect(req.get_by_role("button", name="Approve")).to_be_disabled()
        expect(req).to_contain_text("Approve is locked")
        V(page, "button", "Simulate feed arriving").click()
        expect(page.get_by_role("status").filter(has_text="Your feed is arriving")).to_be_visible()
        req.get_by_label(re.compile("Note")).fill("Launch show, approved to go wide")
        req.get_by_role("button", name="Approve").click()
        expect(page.get_by_text("Also on YouTube and Twitch")).to_be_visible()
        page.get_by_role("list", name="Restreaming now").get_by_role("button", name="Stop").first.click()
        expect(page.get_by_text("Also on Twitch")).to_be_visible()
        page.goto(BASE + "/live/show_live", wait_until="networkidle")
        expect(page.get_by_text(re.compile("now also streaming on YouTube and Twitch")).first).to_be_visible()
    check("13. Go Live: Zoom source, add Twitch, restream waits for feed + note, stop one", t13)
    page.screenshot(path=f"{SHOTS}/13-go-live.png", full_page=True)

    def t14():
        # Regression: a component redirect on "/" raced the onboarding redirect and froze the tab.
        ctx2 = b.new_context()
        p2 = ctx2.new_page()
        p2.goto(BASE + "/", wait_until="networkidle", timeout=20000)
        p2.wait_for_url("**/welcome", timeout=5000)
        assert p2.evaluate("1+1") == 2
        ctx2.close()
        page.goto(BASE + "/", wait_until="networkidle")
        page.wait_for_url("**/floor", timeout=5000)
    check("14. The root URL sends new visitors to /welcome and members to /floor", t14)

    # ---------------- STANDARD CHECKS (mobile + PWA) ----------------
    m = b.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    watch(m)
    onboard(m)

    def m1():
        for r in ROUTES:
            m.goto(BASE + r, wait_until="load")
            over = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert over <= 1, f"{r} scrolls sideways by {over}px"
    check("M1. No horizontal scroll at 390px", m1)

    def m2():
        m.goto(BASE, wait_until="load")
        tabs = m.get_by_role("navigation", name="Tabs")
        for t in TABS:
            # By role: a tab's accessible name includes its badge ("4 Approvals"), so exact text fails (Rosa).
            expect(tabs.get_by_role("link", name=re.compile(rf"\b{t}\b"))).to_be_visible()
        expect(m.get_by_role("navigation", name="Primary")).to_be_hidden()
    check("M2. Bottom tabs on phones, sidebar hidden", m2)

    def m3():
        # Every route (it used to check only the last page M2 left open). A checkbox/radio is measured by its
        # <label> (the real tap target); inline links in prose may opt out with data-allow-small (WCAG 2.5.8).
        bad = []
        for r in ROUTES:
            m.goto(BASE + r, wait_until="networkidle")
            m.wait_for_timeout(300)
            small = m.evaluate("""() => [...document.querySelectorAll('button, a[href], input, select, textarea')]
              .filter(e => e.offsetParent && !e.closest('[data-allow-small]'))
              .map(e => [e, (e.type === 'checkbox' || e.type === 'radio') && e.closest('label') ? e.closest('label') : e, getComputedStyle(e)])
              .map(([e, box, s]) => [e, box.getBoundingClientRect(), s])
              .filter(([e, r, s]) => r.height < 43.5 || (['INPUT','SELECT','TEXTAREA'].includes(e.tagName) && !['checkbox','radio','file'].includes(e.type) && parseFloat(s.fontSize) < 16))
              .map(([e, r, s]) => `${e.tagName} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.height)}px/${s.fontSize}`)""")
            bad += [f"{r}: {x}" for x in small]
        assert not bad, f"{len(bad)} small targets: {bad[:5]}"
    check("M3. 44px tap targets, 16px inputs (every route)", m3)

    def m4():
        m.goto(BASE, wait_until="load")
        assert "viewport-fit=cover" in (m.locator('meta[name="viewport"]').get_attribute("content") or "")
        # Exactly one: TanStack's HeadContent keeps only the last meta per name, so a light/dark pair
        # silently renders the dark color for everyone (found on Rosa and Conductor). Set it at runtime instead.
        expect(m.locator('meta[name="theme-color"]')).to_have_count(1)
        assert m.locator('meta[name="theme-color"]').get_attribute("content"), "empty theme-color"
        href = m.locator('link[rel="manifest"]').get_attribute("href")
        for path in (href, "/icons/icon-192.png", "/icons/maskable-512.png", "/offline.html", "/sw.js"):
            assert m.request.get(BASE + path).ok, f"{path} not served"
    check("M4. PWA manifest, icons, offline page served", m4)

    def m5():
        m.goto(BASE, wait_until="networkidle")
        m.wait_for_timeout(500)  # async hydration applies the saved theme after load
        before = m.evaluate("document.documentElement.classList.contains('dark')")
        m.get_by_role("button", name="Toggle dark mode").click()
        want = "true" if not before else "false"
        m.wait_for_function(f"document.documentElement.classList.contains('dark') === {want}", timeout=3000)
        m.wait_for_timeout(300)  # let the store persist
        m.reload(wait_until="load")
        # the class is applied after async hydration, so poll instead of reading once
        m.wait_for_function(f"document.documentElement.classList.contains('dark') === {want}", timeout=5000)
    check("M5. Dark mode toggles and persists", m5)
    m.screenshot(path=f"{SHOTS}/mobile.png", full_page=True)

    check("M6. No console errors", lambda: (_ for _ in ()).throw(AssertionError(errors[:3])) if errors else None)
    b.close()

w = max(len(n) for n, _, _ in results)
for n, s, why in results:
    print(f"{s}  {n:{w}}  {why}")
passed = sum(s == "PASS" for _, s, _ in results)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
