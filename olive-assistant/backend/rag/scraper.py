"""
Corpus scraper — EPPO HTML datasheets + FAO PDFs
Run: python -m backend.rag.scraper
Saves JSON files to data/raw/
"""

import os, json, time, requests, pdfplumber
from datetime import datetime
from io import BytesIO
from bs4 import BeautifulSoup

RAW_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data", "raw")
os.makedirs(RAW_DIR, exist_ok=True)

HEADERS = {"User-Agent": "Mozilla/5.0 (AgriScan research bot; olive disease corpus)"}

EPPO_SOURCES = [
    {"key": "oeil_de_paon",      "url": "https://gd.eppo.int/taxon/CYCLOL/datasheet"},
    {"key": "anthracnose",       "url": "https://gd.eppo.int/taxon/COLLAC/datasheet"},
    {"key": "verticilliose",     "url": "https://gd.eppo.int/taxon/VERTDA/datasheet"},
    {"key": "mouche_olive",      "url": "https://gd.eppo.int/taxon/DACUOL/datasheet"},
    {"key": "colletotrichum_gl", "url": "https://gd.eppo.int/taxon/GLOME7/datasheet"},
    {"key": "pseudomonas_sav",   "url": "https://gd.eppo.int/taxon/PSDMSA/datasheet"},
    {"key": "phytophthora_ol",   "url": "https://gd.eppo.int/taxon/PHYTOL/datasheet"},
    # Additional pests & diseases
    {"key": "prays_oleae",       "url": "https://gd.eppo.int/taxon/PRAYOL/datasheet"},   # teigne de l'olivier
    {"key": "saissetia_oleae",   "url": "https://gd.eppo.int/taxon/SAISOL/datasheet"},   # cochenille
    {"key": "aculus_olearius",   "url": "https://gd.eppo.int/taxon/ACALOL/datasheet"},   # acarien du bourgeon
]

FAO_PDFS = [
    {"key": "fao_chap5", "url": "https://www.fao.org/4/a0007e/a0007e05.pdf"},
    {"key": "fao_chap4", "url": "https://www.fao.org/4/a0007e/a0007e04.pdf"},
    {"key": "fao_chap6", "url": "https://www.fao.org/4/a0007e/a0007e06.pdf"},
    {"key": "fao_chap3", "url": "https://www.fao.org/4/a0007e/a0007e03.pdf"},
    {"key": "fao_chap7", "url": "https://www.fao.org/4/a0007e/a0007e07.pdf"},
]

FAO_HTML = [
    {
        "key": "fao_ecocrop_olive",
        "url": "https://www.fao.org/land-water/databases-and-software/crop-information/olive/en/",
    },
]

WIKI_SOURCES = [
    {"key": "wiki_fumagine",          "url": "https://en.wikipedia.org/wiki/Sooty_mold",               "source": "Wikipedia"},
    {"key": "wiki_olive_diseases",    "url": "https://en.wikipedia.org/wiki/Olive_fruit_fly",           "source": "Wikipedia"},
    {"key": "wiki_olive_anthracnose", "url": "https://en.wikipedia.org/wiki/Colletotrichum_acutatum",   "source": "Wikipedia"},
    {"key": "wiki_tuberculose",       "url": "https://en.wikipedia.org/wiki/Olive_knot",                "source": "Wikipedia"},
    {"key": "wiki_olive_mite",        "url": "https://en.wikipedia.org/wiki/Eriophyidae",               "source": "Wikipedia"},
    {"key": "wiki_verticillium",      "url": "https://en.wikipedia.org/wiki/Verticillium_wilt",         "source": "Wikipedia"},
    {"key": "wiki_olive_production",  "url": "https://en.wikipedia.org/wiki/Olive_oil",                 "source": "Wikipedia"},
    {"key": "wiki_olive_tree",        "url": "https://en.wikipedia.org/wiki/Olive",                     "source": "Wikipedia"},
    {"key": "wiki_bactrocera",        "url": "https://en.wikipedia.org/wiki/Bactrocera_oleae",          "source": "Wikipedia"},
    {"key": "wiki_phytophthora",      "url": "https://en.wikipedia.org/wiki/Phytophthora",              "source": "Wikipedia"},
    # New — more disease/pest depth
    {"key": "wiki_spilocaea",         "url": "https://en.wikipedia.org/wiki/Spilocaea_oleagina",        "source": "Wikipedia"},
    {"key": "wiki_prays_oleae",       "url": "https://en.wikipedia.org/wiki/Prays_oleae",               "source": "Wikipedia"},
    {"key": "wiki_saissetia",         "url": "https://en.wikipedia.org/wiki/Saissetia_oleae",           "source": "Wikipedia"},
    {"key": "wiki_colletotrichum",    "url": "https://en.wikipedia.org/wiki/Colletotrichum",             "source": "Wikipedia"},
    {"key": "wiki_olive_cultivation", "url": "https://en.wikipedia.org/wiki/Olive_cultivation",         "source": "Wikipedia"},
    {"key": "wiki_aculus_olearius",   "url": "https://en.wikipedia.org/wiki/Aculus_olearius",           "source": "Wikipedia"},
]


def _save(key: str, source: str, url: str, text: str):
    doc = {"source": source, "url": url, "text": text, "scraped_at": datetime.utcnow().isoformat()}
    path = os.path.join(RAW_DIR, f"{key}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
    print(f"  saved {key} ({len(text):,} chars)")


def scrape_eppo(entry: dict):
    try:
        r = requests.get(entry["url"], headers=HEADERS, timeout=20)
        r.raise_for_status()
        soup = BeautifulSoup(r.text, "html.parser")

        # Remove nav / footer / scripts
        for tag in soup(["script", "style", "nav", "footer", "header"]):
            tag.decompose()

        text = soup.get_text(separator="\n", strip=True)
        # Keep only meaningful lines
        lines = [l.strip() for l in text.splitlines() if len(l.strip()) > 30]
        _save(f"eppo_{entry['key']}", "EPPO", entry["url"], "\n".join(lines))
    except Exception as e:
        print(f"  EPPO {entry['key']} error: {e}")


def scrape_fao_pdf(entry: dict):
    try:
        r = requests.get(entry["url"], headers=HEADERS, timeout=60)
        r.raise_for_status()
        pages = []
        with pdfplumber.open(BytesIO(r.content)) as pdf:
            for page in pdf.pages:
                t = page.extract_text()
                if t and len(t.strip()) > 50:
                    pages.append(t.strip())
        _save(f"fao_{entry['key']}", "FAO", entry["url"], "\n\n".join(pages))
    except Exception as e:
        print(f"  FAO PDF {entry['key']} error: {e}")


def scrape_fao_html(entry: dict):
    try:
        r = requests.get(entry["url"], headers=HEADERS, timeout=20)
        r.raise_for_status()
        soup = BeautifulSoup(r.text, "html.parser")
        for tag in soup(["script", "style", "nav", "footer"]):
            tag.decompose()
        lines = [l.strip() for l in soup.get_text(separator="\n").splitlines() if len(l.strip()) > 30]
        _save(f"fao_{entry['key']}", "FAO", entry["url"], "\n".join(lines))
    except Exception as e:
        print(f"  FAO HTML {entry['key']} error: {e}")


def run():
    print("=== Scraping EPPO datasheets ===")
    for entry in EPPO_SOURCES:
        # Skip if already scraped
        if os.path.exists(os.path.join(RAW_DIR, f"eppo_{entry['key']}.json")):
            print(f"  {entry['key']} already exists, skipping")
            continue
        print(f"  {entry['key']}…")
        scrape_eppo(entry)
        time.sleep(1)

    print("\n=== Downloading FAO PDFs ===")
    for entry in FAO_PDFS:
        if os.path.exists(os.path.join(RAW_DIR, f"fao_{entry['key']}.json")):
            print(f"  {entry['key']} already exists, skipping")
            continue
        print(f"  {entry['key']}…")
        scrape_fao_pdf(entry)
        time.sleep(1)

    print("\n=== Scraping FAO HTML ===")
    for entry in FAO_HTML:
        if os.path.exists(os.path.join(RAW_DIR, f"fao_{entry['key']}.json")):
            print(f"  {entry['key']} already exists, skipping")
            continue
        print(f"  {entry['key']}…")
        scrape_fao_html(entry)
        time.sleep(1)

    print("\n=== Scraping Wikipedia fallback sources ===")
    for entry in WIKI_SOURCES:
        if os.path.exists(os.path.join(RAW_DIR, f"{entry['key']}.json")):
            print(f"  {entry['key']} already exists, skipping")
            continue
        print(f"  {entry['key']}…")
        try:
            r = requests.get(entry["url"], headers=HEADERS, timeout=20)
            r.raise_for_status()
            soup = BeautifulSoup(r.text, "html.parser")
            # Wikipedia: grab only article body
            content = soup.find("div", {"id": "mw-content-text"})
            if content:
                for tag in content(["script", "style", "table", "sup"]):
                    tag.decompose()
                lines = [l.strip() for l in content.get_text(separator="\n").splitlines() if len(l.strip()) > 40]
                _save(entry["key"], entry["source"], entry["url"], "\n".join(lines))
            else:
                print(f"  {entry['key']}: no content found")
        except Exception as e:
            print(f"  {entry['key']} error: {e}")
        time.sleep(1)

    # Print corpus summary
    files = [f for f in os.listdir(RAW_DIR) if f.endswith(".json")]
    total_chars = 0
    for f in files:
        with open(os.path.join(RAW_DIR, f), encoding="utf-8") as fh:
            total_chars += len(json.load(fh).get("text", ""))
    print(f"\nCorpus: {len(files)} files — {total_chars:,} total chars")
    print(f"Files in {RAW_DIR}")


if __name__ == "__main__":
    run()
