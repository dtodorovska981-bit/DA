#!/usr/bin/env python3
"""Broker finder: builds an Excel list of Quebec mortgage brokers from the
public "find a broker" directories of the brokerage networks.

It only reads pages the networks publish for the public, identifies itself
with an honest user agent, obeys robots.txt, waits between requests, and
records the page each contact came from (useful as a CASL consent record).

Run:   python3 find_brokers.py
Output: brokers_greater_montreal.xlsx (next to this script)

Pages are cached in ./cache so a second run is fast and can resume. Delete
the cache folder (or pass --refresh) to collect fresh data.
"""
import argparse
import datetime as dt
import hashlib
import json
import re
import sys
import threading
import time
import unicodedata
import urllib.robotparser
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import requests
from bs4 import BeautifulSoup
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent
CACHE = HERE / "cache"
OUT = HERE / "brokers_greater_montreal.xlsx"
UA = "GuardianBrokerListBot/1.0 (public broker directory research)"
DELAY = 0.6          # seconds between requests to the same host
MAX_PASSES = 6       # safety limit for the "loop until nothing new" search
TODAY = dt.date.today().isoformat()

# ----------------------------------------------------------------- fetching

_session = requests.Session()
_session.headers.update({"User-Agent": UA, "Accept-Language": "en-CA,en;q=0.9,fr-CA;q=0.8"})
_host_locks, _host_last, _robots = {}, {}, {}
_guard = threading.Lock()
REFRESH = False
failed = set()       # cache keys that failed, retried on the next pass


def _allowed(url):
    p = urlparse(url)
    with _guard:
        rp = _robots.get(p.netloc)
    if rp is None:
        rp = urllib.robotparser.RobotFileParser()
        try:
            r = _session.get(f"{p.scheme}://{p.netloc}/robots.txt", timeout=30)
            rp.parse(r.text.splitlines() if r.status_code == 200 else [])
        except requests.RequestException:
            rp.parse([])
        with _guard:
            _robots[p.netloc] = rp
    return rp.can_fetch(UA, url)


def fetch(url, data=None, headers=None, key_extra=""):
    """GET (or POST when data is given) with cache, robots check and delay.
    Returns the response text, or None if blocked or failed."""
    key = hashlib.sha1((url + json.dumps(data, sort_keys=True) + key_extra).encode()).hexdigest()
    path = CACHE / urlparse(url).netloc / key
    if path.exists() and not REFRESH:
        return path.read_text(encoding="utf-8")
    if not _allowed(url):
        print(f"  robots.txt disallows {url} - skipped")
        return None
    host = urlparse(url).netloc
    with _guard:
        lock = _host_locks.setdefault(host, threading.Lock())
    for attempt in range(3):
        with lock:
            wait = DELAY - (time.time() - _host_last.get(host, 0))
            if wait > 0:
                time.sleep(wait)
            _host_last[host] = time.time()
        try:
            if data is None:
                r = _session.get(url, headers=headers, timeout=45)
            else:
                r = _session.post(url, data=data, headers=headers, timeout=45)
            if r.status_code == 200:
                r.encoding = r.encoding if r.encoding and r.encoding.lower() != "iso-8859-1" else "utf-8"
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(r.text, encoding="utf-8")
                failed.discard(key)
                return r.text
            if r.status_code in (403, 404, 410):
                break                     # refused or gone: do not insist
        except requests.RequestException:
            pass
        time.sleep(2 * (attempt + 1))
    failed.add(key)
    return None


# ------------------------------------------------------------------ helpers

def clean(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


def fold(s):
    s = unicodedata.normalize("NFKD", clean(s).lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def split_name(full):
    full = clean(re.sub(r"\(.*?\)", "", str(full or "")).split(",")[0])
    parts = full.split(" ")
    return (parts[0], " ".join(parts[1:])) if len(parts) > 1 else (full, "")


def phone(s):
    d = re.sub(r"\D", "", str(s or "").split("::")[0].split(",")[0])
    if len(d) == 11 and d.startswith("1"):
        d = d[1:]
    return f"({d[:3]}) {d[3:6]}-{d[6:]}" if len(d) == 10 else clean(s)


def postal(s):
    m = re.search(r"\b([A-Za-z]\d[A-Za-z])\s?(\d[A-Za-z]\d)\b", str(s or ""))
    return f"{m.group(1)} {m.group(2)}".upper() if m else ""


def linkedin(s):
    s = clean(s)
    return s if "linkedin.com/in/" in s.lower() else ""


EMAIL_RE = re.compile(r"^[\w.+\-']+@[\w\-]+(\.[\w\-]+)+$")

# Greater Montreal, by the first letters of the postal code.
ZONES = [
    (r"H7", "Laval"),
    (r"H", "Montreal (island)"),
    (r"J4", "South Shore"),
    (r"J3[EGHLNVXY]", "South Shore"),
    (r"J5[ABCR]", "South Shore"),
    (r"J6[JK]", "South Shore"),
    (r"J7[TVW]", "West (Vaudreuil / Ile-Perrot)"),
    (r"J5[WXYZ]|J6[AVWXYZ]", "North Shore"),
    (r"J7[A-HJ-NPR]|J0N", "North Shore"),
]
CITIES = {  # used when a record has a city but no postal code
    "montreal": "Montreal (island)", "laval": "Laval", "longueuil": "South Shore",
    "brossard": "South Shore", "boucherville": "South Shore", "saint-lambert": "South Shore",
    "st-lambert": "South Shore", "saint-hubert": "South Shore", "chateauguay": "South Shore",
    "candiac": "South Shore", "la prairie": "South Shore", "saint-bruno": "South Shore",
    "terrebonne": "North Shore", "repentigny": "North Shore", "blainville": "North Shore",
    "mascouche": "North Shore", "saint-eustache": "North Shore", "boisbriand": "North Shore",
    "sainte-therese": "North Shore", "rosemere": "North Shore", "mirabel": "North Shore",
    "pointe-claire": "Montreal (island)", "dollard-des-ormeaux": "Montreal (island)",
    "kirkland": "Montreal (island)", "saint-laurent": "Montreal (island)",
    "westmount": "Montreal (island)", "dorval": "Montreal (island)", "lasalle": "Montreal (island)",
    "verdun": "Montreal (island)", "anjou": "Montreal (island)", "saint-leonard": "Montreal (island)",
    "mont-royal": "Montreal (island)", "outremont": "Montreal (island)", "lachine": "Montreal (island)",
    "pierrefonds": "Montreal (island)", "vaudreuil-dorion": "West (Vaudreuil / Ile-Perrot)",
}
SERVES_RE = re.compile(r"montreal|laval|rive-sud|rive-nord|south shore|north shore|west island|monteregie|lanaudiere|laurentides")
ALT_RE = re.compile(r"alternative lending|pret(eur)?s? alternatif|pret(eur)?s? prive|private (lend|mortgage|loan)|"
                    r"b[- ]lend|bridge|pret[- ]relais|bad credit|mauvais credit|second(e)? (mortgage|hypotheque)|"
                    r"deuxieme hypotheque|equity")


def zone_of(pc, city):
    pc = pc.replace(" ", "")
    if pc:
        for pat, z in ZONES:
            if re.match(pat, pc):
                return z
        return "Outside Greater Montreal"
    c = fold(city).replace("st-", "saint-").replace("ste-", "sainte-")
    for name, z in CITIES.items():
        if c == name or c.startswith(name + " ") or c.startswith(name + "-"):
            return z
    return "Unknown" if not c else "Outside Greater Montreal"


def record(**kw):
    r = dict.fromkeys(("first_name", "last_name", "title", "network", "company", "email", "phone",
                       "mobile", "city", "address", "regions_served", "languages", "specialties",
                       "website", "linkedin", "email_basis", "source_url"), "")
    r.update((k, clean(v)) for k, v in kw.items())
    r["email"] = r["email"].lower()
    if not EMAIL_RE.match(r["email"]):
        r["email"] = ""
    r["postal_code"] = postal(r.get("postal_code") or r.get("address"))
    r["zone"] = zone_of(r["postal_code"], r.get("city", ""))
    text = fold(" ".join([r.get("specialties", ""), r.get("bio", ""), r.get("title", "")]))
    r["alt_lending"] = "Yes" if ALT_RE.search(text) else ""
    serves = fold(r.get("regions_served", ""))
    in_gm = r["zone"] not in ("Outside Greater Montreal", "Unknown")
    r["greater_montreal"] = "Yes" if in_gm else ("Serves it" if SERVES_RE.search(serves) else "No")
    r["collected"] = TODAY
    r.pop("bio", None)
    return r


# ------------------------------------------------------------------ sources
# Each source takes the set of city names found so far and returns records.

def src_multiprets(cities):
    xml = fetch("https://www.multi-prets.com/broker-sitemap.xml")
    if not xml:
        return []
    urls = sorted(set(re.findall(r"<loc>(https://www\.multi-prets\.com/en/mortgage-broker/[^<]+)</loc>", xml)))
    print(f"  Multi-Prets: {len(urls)} broker profiles in the sitemap")

    def one(url):
        html = fetch(url)
        m = html and re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
        if not m:
            return None
        try:
            a = json.loads(m.group(1))["props"]["pageProps"]["agent"]
        except (ValueError, KeyError, TypeError):
            return None
        if not a or a.get("isActive") is False:
            return None
        lic = [x for x in (a.get("brokerLicenses") or []) if x.get("province") == "QC"]
        if a.get("province") != "QC" and not lic:
            return None
        text = clean(BeautifulSoup(html, "lxml").get_text(" "))
        spec = re.search(r"Specialties\s*:\s*(.*?)\s*(?:About Me|Visit my website|Meet the Team|Apply Now|$)", text)
        lang = re.search(r"Languages\s*:\s*(.*?)\s*(?:Specialties|About Me|Regions served|$)", text)
        first, last = split_name(a.get("name"))
        regions = ", ".join(x.get("regionName", "") for l in lic for x in (l.get("regions") or []))
        return record(first_name=first, last_name=last, title=a.get("regulatoryTitle"),
                      network="Multi-Prets", company=a.get("franchiseName") or "Multi-Prets Hypotheques",
                      email=a.get("email"), email_basis="Shown on the broker's public profile page",
                      phone=phone(a.get("phone")), mobile=phone(a.get("phoneSecondary")),
                      city=a.get("city"), postal_code=a.get("postalCode"), address=a.get("address"),
                      regions_served=regions, languages=lang.group(1)[:120] if lang else "",
                      specialties=spec.group(1)[:200] if spec else "", bio=a.get("aboutMe"),
                      website=a.get("externalURL"), linkedin=linkedin(a.get("linkedIn")), source_url=url)

    with ThreadPoolExecutor(4) as ex:
        return [r for r in ex.map(one, urls) if r]


def src_planipret(cities):
    url = "https://www.planipret.com/fr/trouver-un-courtier"
    html = fetch(url)
    i = html.find("allBrokers:") if html else -1
    if i < 0:
        return []
    arr, _ = json.JSONDecoder().raw_decode(html[html.index("[", i):])
    out = []
    for a in arr:
        if not a.get("active") or fold(a.get("region")) not in ("qc", ""):
            continue
        if "test" in fold(a.get("company")).split():
            continue
        tels = dict(reversed(t.split("::")) for t in (a.get("tel_numbers") or "").split(",") if "::" in t)
        slug = a.get("slug")
        out.append(record(
            first_name=a.get("first_name"), last_name=a.get("last_name"),
            title=re.sub(r"<br>.*", "", a.get("title") or ""), network="Planipret",
            company="Planipret", email=a.get("email"),
            email_basis="Shown in Planipret's public find-a-broker directory",
            phone=phone(tels.get("work")), mobile=phone(tels.get("mobile")), city=a.get("city"),
            postal_code=a.get("zip"), address=" ".join(filter(None, [a.get("unit"), a.get("street")])),
            languages=a.get("languages"), website=a.get("website"), linkedin=linkedin(a.get("linkedin")),
            source_url=f"https://www.planipret.com/fr/courtier/{slug}" if slug else url))
    print(f"  Planipret: {len(out)} brokers in the directory")
    return out


def src_mortgage_architects(cities):
    base, out, page = "https://www.mortgagearchitects.ca", [], 0
    while page < 60:
        txt = fetch(base + "/MTGARC/Ajax_SearchBroker", data={
            "SearchTypeDD": 1, "SearchTXT": -1, "Language": -1, "PageIndex": page, "ItemPerPage": 50,
            "ShowFranchise": "true", "ShowNonFranchise": "true", "SelectedProvince": 39,
            "WebSiteLanguage": "en"})
        try:
            res = json.loads(txt).get("Res") or []
        except (TypeError, ValueError):
            break
        for a in res:
            first, last = split_name(a.get("FullName"))
            raw = a.get("BusAddress") or a.get("CorAddress") or ""
            addr = clean(raw)
            city = re.search(r"(?:^|[,\n])\s*([A-Za-zÀ-ÿ.'\- ]+?),?\s+Q[Cc]\b", raw)
            out.append(record(
                first_name=first, last_name=last, title=a.get("Title"), network="Mortgage Architects",
                company="Mortgage Architects", email=a.get("EmailAddress"),
                email_basis="In the directory's data; the page itself shows a contact form",
                phone=phone(a.get("Phone")), mobile=phone(a.get("Mobile")),
                city=city.group(1).split(",")[-1] if city else "",
                postal_code=postal(addr) or a.get("PostalCode"), address=addr,
                regions_served=a.get("ServiceAreasStr"), languages=a.get("LanguageSpoken"),
                bio=a.get("BIO"), website=a.get("HomePage"),
                source_url=f"{base}/{a.get('SiteID')}" if a.get("SiteID") else base + "/findmortgagebroker"))
        if len(res) < 50:
            break
        page += 1
    print(f"  Mortgage Architects: {len(out)} brokers in Quebec")
    return out


DLC_SEEDS = ["Montreal", "Laval", "Longueuil", "Brossard", "Terrebonne", "Repentigny", "Blainville",
             "Saint-Laurent", "Pointe-Claire", "Dollard-des-Ormeaux", "Boucherville", "Chateauguay",
             "Vaudreuil-Dorion", "Saint-Eustache", "Mascouche", "Quebec"]


def src_dominion(cities):
    url, out = "https://dominionlending.ca/mortgage-brokers", []
    first = fetch(url, key_extra=TODAY)
    csrf = first and re.search(r'name="csrf" value="([^"]+)"', first)
    if not csrf:
        return []
    for kw in sorted(set(DLC_SEEDS) | cities):
        seed, page = "", 1
        while page and page < 40:
            data = {"csrf": csrf.group(1), "keyword": kw, "agent_search": ""}
            if page > 1:
                data.update(page_num=page, rand_seed=seed)
            html = fetch(url, data=data)
            if not html:
                break
            s = BeautifulSoup(html, "lxml")
            for c in s.select(".agent-listing"):
                first_n, last_n = split_name(c.get("data-name"))
                office = c.select_one(".agents-office")
                tels = {clean(a.get_text()).split(":")[0]: a.get("name") for a in c.select("a.contact-box")}
                prof = c.select_one("a.agents-offices-url")
                site = [a["href"] for a in c.select(".agents-offices-buttons a") if clean(a.get_text()) == "Website"]
                tel = tels.get("Tel") or tels.get("Mob") or ""
                if not re.match(r"\(?(514|438|450|579|263|418|581|367|819|873|354|468)", phone(tel)):
                    continue              # keep Quebec phone numbers only
                pos = c.select_one(".agent-position")
                out.append(record(
                    first_name=first_n, last_name=last_n, title=pos.get_text() if pos else "",
                    network="Dominion Lending Centres", company=office.get_text() if office else "",
                    email="", email_basis="Not published (contact form only)",
                    phone=phone(tels.get("Tel")), mobile=phone(tels.get("Mob")), city="",
                    regions_served=kw, website=site[0] if site else "",
                    source_url=prof["href"] if prof else url))
            nxt, rs = s.select_one('input[name="page_num_next"]'), s.select_one('input[name="rand_seed"]')
            seed = rs["value"] if rs else seed
            page = int(nxt["value"]) if nxt and s.select_one("a.next-page") and int(nxt["value"]) > page else 0
    print(f"  Dominion Lending Centres: {len(out)} listings with Quebec phone numbers")
    return out


def src_centum(cities):
    base, out = "https://www.centum.ca", []
    hdr = {"X-Requested-With": "XMLHttpRequest"}
    form = {"first_name": "", "last_name": "", "province": "QC", "city": "", "language": ""}
    txt = fetch(base + "/includes/agent_search.php", data={"page": "1", "type": "primary", **form}, headers=hdr)
    try:
        d = json.loads(txt)
    except (TypeError, ValueError):
        return []
    agents, ids = list(d.get("agents") or []), ",".join(str(i) for i in d.get("ids") or [])
    for p in range(2, -(-int(d.get("count") or 0) // int(d.get("limit") or 20)) + 1):
        t = fetch(base + "/includes/agent_search.php", headers=hdr,
                  data={"page": str(p), "type": "page", "ids": ids, **form})
        try:
            agents += json.loads(t).get("agents") or []
        except (TypeError, ValueError):
            break
    for a in agents:
        url = f"{base}/agent/{a.get('url_name')}"
        html = fetch(url) or ""
        text = clean(BeautifulSoup(html, "lxml").get_text(" "))
        first, last = split_name(a.get("name"))
        firm = re.search(r" with (.+?) in (.+?)(?: and surrounding area)? - CENTUM", text)
        direct = re.search(r"Direct\s+(\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4})", text)
        mob = re.search(r"Mobile\s+(\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4})", text)
        addr = re.search(r"Address\s+(.{5,90}?[A-Z]\d[A-Z] ?\d[A-Z]\d)", text)
        out.append(record(
            first_name=first, last_name=last, title=a.get("title"), network="Centum",
            company=firm.group(1) if firm else "Centum", email="",
            email_basis="Not published (contact form only)",
            phone=phone(direct.group(1)) if direct else "", mobile=phone(mob.group(1)) if mob else "",
            city=firm.group(2) if firm else "", address=addr.group(1) if addr else "", source_url=url))
    print(f"  Centum: {len(out)} brokers in Quebec")
    return out


# ------------------------------------------------- AMF firm list (optional)
# If the AMF register extract (PDF) is saved next to this script as
# amf_firms.pdf, its firms are added to the workbook on their own sheet.

AMF_PDF = HERE / "amf_firms.pdf"
AMF_COLS = [("name", 85, 195), ("address", 230, 392), ("city", 392, 437), ("postal", 455, 490),
            ("phone", 490, 535), ("email", 570, 652), ("region", 652, 735)]
GM_REGIONS = {"montreal", "laval", "monteregie", "laurentides", "lanaudiere"}
FREE_MAIL = {"gmail.com", "hotmail.com", "hotmail.ca", "hotmail.fr", "videotron.ca", "outlook.com",
             "yahoo.ca", "yahoo.com", "icloud.com", "live.ca", "live.com", "sympatico.ca", "me.com",
             "bell.net", "msn.com"}


def load_amf_firms():
    if not AMF_PDF.exists():
        return []
    try:
        import pdfplumber
    except ImportError:
        print("  amf_firms.pdf found, but pdfplumber is not installed (pip install pdfplumber)")
        return []
    firms = []
    with pdfplumber.open(AMF_PDF) as pdf:
        for page in pdf.pages:
            words = page.extract_words(y_tolerance=1, x_tolerance=1.5)
            tops = sorted(w["top"] for w in words if w["text"] == "Firm" and w["x0"] < 60)
            for i, top in enumerate(tops):
                lo = (tops[i - 1] + top) / 2 if i else top - 7
                hi = (top + tops[i + 1]) / 2 if i + 1 < len(tops) else top + 7
                band = [w for w in words if lo <= w["top"] < hi]
                f = {}
                for col, x0, x1 in AMF_COLS:
                    ws = [w for w in band if x0 <= (w["x0"] + w["x1"]) / 2 < x1]
                    ws.sort(key=lambda w: (round(w["top"]), w["x0"]))
                    f[col] = clean(" ".join(w["text"] for w in ws))
                f["name"] = clean(re.sub(r"\b\d{10}\b", "", f["name"]))
                f["email"] = f["email"].replace(" ", "").lower()
                f["region"] = f["region"].replace("- ", "-")
                f["postal"] = postal(f["postal"])
                f["phone"] = phone(f["phone"])
                if f["name"]:
                    firms.append(f)
    print(f"  AMF firm list: {len(firms)} firms read from amf_firms.pdf")
    return firms


GENERIC_BOX = re.compile(r"^(info|admin|bureau|contact|service|office|compliance|conformite|law|legal|"
                         r"hello|bonjour|reception|courtage|hypotheque|support|comptabilite|direction|accueil)")
FIRM_WORDS = (r"\b(inc|ltee|ltd|lp|hypothecaires?|courtiere?|courtage|hypotheques?|gestion|services?|"
              r"financiers?|financiere|finance|financial|groupe|group|mortgages?|consultants?|conseils?|"
              r"les|the|agence|immobili\w+|prets?|capital|placements?|assurances?|et|de|du|des|la|le|"
              r"solutions?|equipe|planification|cabinet|corporation|canada|quebec|brokerage|brokers?|"
              r"advisors?|management|investment|national|first|produits|plus|vision|incorporee|associes|"
              r"real|estate|omnium)\b\.?")


def find_owner(f):
    """Guess the owner of a firm from its registered name and its email.
    Returns (first name, last name, how sure, type of email)."""
    email = f["email"]
    local = fold(email.split("@")[0]) if email else ""
    kind = "None" if not email else ("Company mailbox" if GENERIC_BOX.match(local) else "Personal")
    name = fold(f["name"].split("/")[0])
    first = last = ""
    if not re.search(r"\d{4}-\d{4}|\d{6,}", name):
        w = clean(re.sub(FIRM_WORDS, " ", name)).strip(" .,-").split()
        if 2 <= len(w) <= 3 and all(re.match(r"^[a-z][a-z'\-.]+$", x) for x in w):
            first, last = w[0].title(), " ".join(w[1:]).title()
    if first:
        sure = "High - firm is named after the owner and the email matches" \
            if kind == "Personal" and fold(last).split()[-1].replace("-", "") in local.replace("-", "").replace(".", "") \
            else "Medium - firm is named after a person"
        return first, last, sure, kind
    parts = [x for x in re.split(r"[._\-]", re.sub(r"\d+", "", local)) if x]
    if kind == "Personal" and len(parts) == 2 and all(x.isalpha() and len(x) > 2 for x in parts):
        return parts[0].title(), parts[1].title(), "Medium - name read from the email address, check it", kind
    return "", "", "Unknown - look the firm up in the Registraire des entreprises", kind


def match_firms(firms, rows):
    """Say, for each firm, whether the broker list already has its people."""
    by_email = {r["email"]: r for r in rows if r["email"]}
    by_name = {fold(r["first_name"] + " " + r["last_name"]): r for r in rows}
    by_dom = {}
    for r in rows:
        if r["email"]:
            by_dom.setdefault(r["email"].split("@")[1], []).append(r)
    for f in firms:
        dom = f["email"].split("@")[1] if "@" in f["email"] else ""
        person = fold(re.sub(r"\b(inc|ltee|ltd|hypothecaires?|courtier|hypotheques?|gestion|"
                             r"services? financiers?|finance)\b\.?", "", fold(f["name"])))
        f["owner_first"], f["owner_last"], f["owner_sure"], f["email_type"] = find_owner(f)
        f["zone"] = zone_of(f["postal"], f["city"])
        gm = fold(f["region"]) in GM_REGIONS or f["zone"] not in ("Outside Greater Montreal", "Unknown")
        f["greater_montreal"] = "Yes" if gm else "No"
        if f["email"] in by_email:
            r = by_email[f["email"]]
            f["in_list"] = f"Yes - same email as {r['first_name']} {r['last_name']}"
        elif person in by_name:
            f["in_list"] = "Yes - the owner is in the broker list"
        elif dom and dom not in FREE_MAIL and dom in by_dom:
            f["in_list"] = f"Partly - {len(by_dom[dom])} brokers with the same email domain"
        else:
            f["in_list"] = "No"
    return firms


# ------------------------------------------------ firm websites (optional)
# For firms with their own domain, read the home page and a few about / team
# / services pages to see whether they offer private or alternative lending,
# and to find the owner's full name when the AMF list does not give it.

SKIP_DOMAINS = FREE_MAIL | {
    "multi-prets.ca", "multiprets.ca", "multi-pret.ca", "planipret.com", "hypotheca.ca",
    "dominionlending.ca", "dlc.ca", "archyp.ca", "centum.ca", "mcap.com", "firstnational.ca",
    "rbccm.com", "hec.ca", "look.ca", "bellnet.ca", "qc.aira.com", "iainvestia.ca", "bnc.ca",
    "cbre.com", "deloitte.ca", "century21.ca", "kingsettcapital.com", "quadreal.com", "nesto.ca",
    "ratehub.ca", "live.fr", "gmail.ca", "agc.ia.ca", "remax-quebec.com", "cmls.ca", "m3-grp.com",
    "edisonfinancial.ca", "peakhillcapital.com", "acma.ca", "canwise.com"}
SITE_TERMS = re.compile(
    r"prets? prives?|preteurs? prives?|hypotheques? privees?|financement prive|private lend\w*|"
    r"private mortgages?|private loans?|private financing|preteurs? alternatifs?|financement alternatif|"
    r"alternative lend\w*|alternative mortgages?|b[- ]lenders?|preteurs? b\b|"
    r"deuxieme hypotheque|2e hypotheque|second mortgages?|prets? relais|bridge (?:loans?|financing)|"
    r"mauvais credit|bad credit|refus(?:e|es)? par (?:la|les|votre) banques?")
SITE_LINKS = re.compile(r"propos|about|equipe|team|contact|service|produit|product|prive|private|"
                        r"alternati|solution|financement|qui-sommes|notre|our-")


def scan_site(f):
    dom = f["email"].split("@")[1] if "@" in f["email"] else ""
    f["website"] = f["signal"] = f["signal_page"] = f["linkedin"] = ""
    if not dom or dom in SKIP_DOMAINS:
        return f
    home = None
    for base in (f"https://{dom}/", f"https://www.{dom}/"):
        home = fetch(base)
        if home:
            break
    if not home:
        f["website"] = "(site did not answer)"
        return f
    f["website"] = base
    pages, seen = [(base, home)], {base.rstrip("/")}
    soup = BeautifulSoup(home, "lxml")
    for a in soup.find_all("a", href=True):
        url = requests.compat.urljoin(base, a["href"]).split("#")[0]
        if urlparse(url).netloc.replace("www.", "") != dom or url.rstrip("/") in seen:
            continue
        if SITE_LINKS.search(fold(url + " " + a.get_text())) and len(pages) < 7:
            seen.add(url.rstrip("/"))
            html = fetch(url)
            if html:
                pages.append((url, html))
    terms, text_all = [], ""
    for url, html in pages:
        s = BeautifulSoup(html, "lxml")
        for a in s.find_all("a", href=True):
            if "linkedin.com/in/" in a["href"] and not f["linkedin"]:
                f["linkedin"] = a["href"].split("?")[0]
        for tag in s(["script", "style", "noscript"]):
            tag.decompose()
        text = clean(s.get_text(" "))
        text_all += " " + text
        found = sorted(set(SITE_TERMS.findall(fold(text))))
        if found:
            terms += [t for t in found if t not in terms]
            f["signal_page"] = f["signal_page"] or url
    f["signal"] = ", ".join(terms[:6])
    local = fold(f["email"].split("@")[0])
    if not f["owner_first"] and not GENERIC_BOX.match(local):
        # emails like lx.savard@ or jlbinette@ hold an initial and the surname:
        # look for "Firstname Surname" on the site, with a matching initial
        parts = [x for x in re.split(r"[._\-]", re.sub(r"\d+", "", local)) if x]
        tries = []
        if len(parts) == 2 and len(parts[0]) <= 2 and len(parts[1]) >= 4:
            tries.append((parts[0][0], parts[1]))
        elif len(parts) == 1 and len(local) >= 6:
            tries += [(local[0], local[1:]), (local[0], local[2:])]
        plain = "".join(c for c in unicodedata.normalize("NFKD", text_all) if not unicodedata.combining(c))
        for initial, sur in tries:
            m = re.search(r"\b(" + initial.upper() + r"[a-z]+(?:-[A-Z][a-z]+)?)\s+(" + re.escape(sur) + r")\b",
                          plain, re.I)
            if m and m.group(1)[0].isupper() and m.group(2)[0].isupper():
                f["owner_first"], f["owner_last"] = m.group(1).title(), m.group(2).title()
                f["owner_sure"] = "Medium - name found on the firm's website, matching the email"
                break
    return f


def scan_firm_sites(firms):
    todo = [f for f in firms if f["greater_montreal"] == "Yes"]
    for f in firms:
        f.setdefault("website", ""), f.setdefault("signal", "")
        f.setdefault("signal_page", ""), f.setdefault("linkedin", "")
    with ThreadPoolExecutor(8) as ex:
        list(ex.map(scan_site, todo))
    hit = sum(1 for f in todo if f["signal"])
    print(f"  Firm websites: {sum(1 for f in todo if f['website'].startswith('http'))} read, "
          f"{hit} mention private or alternative lending")


FIRM_COLUMNS = [("Owner first name", "owner_first", 16), ("Owner last name", "owner_last", 20),
                ("How sure is the owner", "owner_sure", 44),
                ("Firm (as registered with the AMF)", "name", 46), ("Email", "email", 36),
                ("Email type", "email_type", 16),
                ("Phone", "phone", 16), ("City", "city", 22), ("Postal code", "postal", 12),
                ("AMF region", "region", 16), ("Zone", "zone", 26),
                ("Greater Montreal", "greater_montreal", 16),
                ("Private / alternative lending terms on the website", "signal", 44),
                ("Website", "website", 34), ("LinkedIn", "linkedin", 40),
                ("Already in the broker list?", "in_list", 46), ("Address", "address", 44),
                ("Page where the terms were found", "signal_page", 50)]


SOURCES = [src_multiprets, src_planipret, src_mortgage_architects, src_dominion, src_centum]

# ------------------------------------------------------------------- output

COLUMNS = [
    ("First name", "first_name", 16), ("Last name", "last_name", 20), ("Title", "title", 26),
    ("Network", "network", 22), ("Company / office", "company", 30), ("Email", "email", 34),
    ("Phone", "phone", 16), ("Mobile", "mobile", 16), ("City", "city", 20),
    ("Postal code", "postal_code", 12), ("Zone", "zone", 26), ("Greater Montreal", "greater_montreal", 16),
    ("Private / alternative lending signal", "alt_lending", 18), ("Specialties", "specialties", 44),
    ("Regions served", "regions_served", 34), ("Languages", "languages", 24),
    ("Website", "website", 32), ("LinkedIn", "linkedin", 40), ("Address", "address", 44),
    ("Where the email comes from", "email_basis", 44), ("Source page", "source_url", 56),
    ("Date collected", "collected", 14),
]


def key_of(r):
    return r["email"] or fold(r["first_name"] + r["last_name"]) + re.sub(r"\D", "", r["phone"] or r["mobile"])


def merge(db, rec):
    """Add a record; if the person is already known, fill in the blanks."""
    k = key_of(rec)
    if not k:
        return False
    if k not in db:
        db[k] = rec
        return True
    old = db[k]
    for f, v in rec.items():
        if v and not old.get(f):
            old[f] = v
    return False


def sheet(wb, title, rows, columns=None):
    columns = columns or COLUMNS
    ws = wb.create_sheet(title)
    ws.append([c[0] for c in columns])
    for r in rows:
        ws.append([r.get(c[1], "") for c in columns])
    for i, c in enumerate(columns, 1):
        ws.column_dimensions[get_column_letter(i)].width = c[2]
        cell = ws.cell(row=1, column=i)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1F3A5F")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 32
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = ws.dimensions
    return ws


def write_excel(db, log):
    rows = sorted(db.values(), key=lambda r: (r["zone"], fold(r["last_name"]), fold(r["first_name"])))
    gm = [r for r in rows if r["greater_montreal"] == "Yes"]
    serves = [r for r in rows if r["greater_montreal"] == "Serves it"]
    core = [r for r in gm + serves if r["alt_lending"] == "Yes"]
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    stats = [
        ("Broker list built from public broker-network directories", ""), ("Date collected", TODAY), ("", ""),
        ("Brokers found in Quebec (all sheets)", len(rows)),
        ("Located in Greater Montreal", len(gm)),
        ("Located elsewhere but list Montreal-area regions served", len(serves)),
        ("Core prospects: Montreal area + private/alternative lending signal", len(core)),
        ("Greater Montreal with an email", sum(1 for r in gm if r["email"])),
        ("Greater Montreal with a phone number", sum(1 for r in gm if r["phone"] or r["mobile"])),
        ("Greater Montreal with a LinkedIn profile", sum(1 for r in gm if r["linkedin"])),
        ("", ""), ("By network (all Quebec)", ""),
    ]
    for n in sorted({r["network"] for r in rows}):
        stats.append(("   " + n, sum(1 for r in rows if r["network"] == n)))
    stats += [("", ""), ("By zone", "")]
    for z in sorted({r["zone"] for r in rows}):
        stats.append(("   " + z, sum(1 for r in rows if r["zone"] == z)))
    stats += [("", ""), ("Search passes", "")] + [("   " + a, b) for a, b in log]
    stats += [
        ("", ""), ("Notes", ""),
        ("   The private/alternative lending signal comes from the specialties a broker lists publicly. "
         "Only Multi-Prets publishes specialties, so a blank means unknown, not no.", ""),
        ("   Not covered: Hypotheca (its robots.txt forbids bots), the AMF site (blocks automated access), "
         "independent brokerages with their own websites, and LinkedIn.", ""),
        ("   Dominion Lending Centres and Centum do not publish emails; those rows have phone and website only.", ""),
        ("   Mortgage Architects emails come from the directory's data, while its pages show a contact form. "
         "Treat those as weaker consent than emails printed on a profile page.", ""),
        ("   The list has not been run through an email verification tool yet.", ""),
    ]
    for a, b in stats:
        ws.append([a, b])
    ws["A1"].font = Font(bold=True, size=14)
    for row in ws.iter_rows(min_row=2):
        if row[0].value and not str(row[0].value).startswith("   ") and row[1].value == "":
            row[0].font = Font(bold=True)
    ws.column_dimensions["A"].width = 70
    ws.column_dimensions["B"].width = 18
    sheet(wb, "Core prospects", core)
    sheet(wb, "Greater Montreal", gm)
    sheet(wb, "Serves Montreal", serves)
    sheet(wb, "All Quebec", rows)
    firms = match_firms(load_amf_firms(), rows)
    if firms:
        firms.sort(key=lambda f: (f["greater_montreal"] != "Yes", f["in_list"] != "No", fold(f["name"])))
        fgm = [f for f in firms if f["greater_montreal"] == "Yes"]
        scan_firm_sites(firms)
        owners = [f for f in fgm if f["owner_first"] and f["email_type"] == "Personal"]
        sheet(wb, "Core firms", [f for f in fgm if f["signal"]], FIRM_COLUMNS)
        sheet(wb, "Firm owners", owners, FIRM_COLUMNS)
        sheet(wb, "AMF firms", firms, FIRM_COLUMNS)
        for a_, b_ in [("", ""), ("AMF registered firms (from amf_firms.pdf)", ""),
                       ("   Firms in the AMF list", len(firms)),
                       ("   In Greater Montreal", len(fgm)),
                       ("   In Greater Montreal and not yet in the broker list",
                        sum(1 for f in fgm if f["in_list"] == "No")),
                       ("   In Greater Montreal with an email", sum(1 for f in fgm if f["email"])),
                       ("   Owner identified with a personal email (sheet Firm owners)", len(owners)),
                       ("   Firm websites read", sum(1 for f in fgm if f["website"].startswith("http"))),
                       ("   Websites that mention private or alternative lending (sheet Core firms)",
                        sum(1 for f in fgm if f["signal"])),
                       ("   Owner not identified (numbered or brand-named company)",
                        sum(1 for f in fgm if not f["owner_first"])),
                       ("   Owner names are worked out from the firm's registered name or the email "
                        "address. Check the Medium ones before using them.", ""),
                       ("   The AMF list covers firms, not individual brokers. Its emails are firm-level "
                        "addresses released by the regulator, which is a weaker basis for consent than "
                        "an email the firm publishes on its own website.", "")]:
            wb["Summary"].append([a_, b_])
    wb.save(OUT)
    return len(rows), len(gm), len(core)


def main():
    global REFRESH
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--refresh", action="store_true", help="ignore the cache and download everything again")
    REFRESH = ap.parse_args().refresh
    db, cities, log = {}, set(), []
    for n in range(1, MAX_PASSES + 1):
        print(f"Pass {n}")
        new = 0
        for src in SOURCES:
            try:
                new += sum(merge(db, r) for r in src(set(cities)))
            except Exception as e:                    # one broken site must not stop the rest
                print(f"  {src.__name__} failed: {e}")
        # Cities of Greater Montreal brokers found so far become new search
        # terms for the directories that are searched by place name.
        found = {r["city"].title() for r in db.values() if r["greater_montreal"] == "Yes" and r["city"]}
        more = found - cities
        cities |= found
        log.append((f"Pass {n}", f"{new} new, {len(db)} total"))
        print(f"  -> {new} new brokers, {len(db)} in total, {len(more)} new place names, {len(failed)} failed pages")
        REFRESH = False                               # later passes reuse what this run downloaded
        if new == 0 and not more and not failed:
            break
    total, gm, core = write_excel(db, log)
    print(f"\nDone. {total} Quebec brokers, {gm} in Greater Montreal, {core} core prospects.")
    print(f"Saved to {OUT}")
    if failed:
        print(f"{len(failed)} pages could not be read; run again to retry them.")


if __name__ == "__main__":
    sys.exit(main())
