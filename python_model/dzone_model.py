#!/usr/bin/env python3
"""
D-Zone Internal Python Intelligence & Auto-Training Engine.

Pure Python 3 standard-library implementation providing:
1. Safe public URL fetcher & structured product/service detail extractor (with SSRF protections).
2. Online self-training Multinomial Naive Bayes + TF-IDF knowledge/retrieval model.
3. Continuous auto-training from real user searches, suggestions, feedback, activities, and admin rules.
4. Natural-language task execution (URL extraction, categorization, trend/feedback analysis,
   catalog/stock audit, copy drafting, and direct rule teaching).
"""

import base64
import html
import ipaddress
import json
import math
import os
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Tuple

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
STATE_PATH = os.path.join(DATA_DIR, "pymodel_state.json")

MAX_FETCH_BYTES = 1_500_000
MAX_IMAGE_BYTES = 1_200_000
FETCH_TIMEOUT_SECS = 8
MAX_REDIRECTS = 5

PRODUCT_CATEGORIES = [
    "Groceries & Essentials",
    "Mobiles & Tablets",
    "Apparel & Fashion",
    "Electronics & Audio",
    "TVs & Appliances",
    "Home & Kitchen",
    "Beauty & Personal Care",
    "Furniture & Decor",
    "Sports & Mobility",
    "Toys & Baby Care",
    "Health & Wellness",
    "Books, Stationery & Auto",
]

SERVICE_CATEGORIES = [
    "Women's Salon & Spa",
    "Men's Salon & Grooming",
    "AC & Appliance Repair",
    "Cleaning & Pest Control",
    "Electrician, Plumber & Carpenter",
    "Home Painting & Waterproofing",
    "RO & Water Purifier Care",
    "Smart Locks & CCTV Install",
]

# Bootstrap domain priors so the Naive Bayes classifier works immediately on turn 1
# and improves continuously as real user searches, feedback, suggestions, and imports arrive.
SEED_CATEGORY_DOCS: Dict[str, List[str]] = {
    "Groceries & Essentials": [
        "organic basmati rice atta flour dal oil spice tea coffee sugar salt biscuits snacks grocery pack kg gram ml litre",
    ],
    "Mobiles & Tablets": [
        "smartphone 5g mobile phone iphone galaxy pixel tablet ipad android ram storage 128gb 256gb 512gb dual sim charger",
    ],
    "Apparel & Fashion": [
        "kurta saree shirt tshirt jeans dress jacket blazer trouser denim cotton silk linen wear clothing fashion men women ethnic",
    ],
    "Electronics & Audio": [
        "earbuds headphones speaker bluetooth laptop smartwatch powerbank keyboard mouse camera wireless anc audio electronics usb",
    ],
    "TVs & Appliances": [
        "smart tv led oled washing machine refrigerator fridge microwave air conditioner ac inverter cooler geyser mixer grinder",
    ],
    "Home & Kitchen": [
        "cookware pan pressure cooker bedsheet curtain towel flask bottle storage container kitchen dining home organizer lamp",
    ],
    "Beauty & Personal Care": [
        "serum moisturizer sunscreen face wash shampoo conditioner lipstick perfume skincare haircare grooming lotion cream soap",
    ],
    "Furniture & Decor": [
        "sofa chair table desk bed wardrobe bookshelf cabinet rug mirror wall art decor cushion wooden furniture",
    ],
    "Sports & Mobility": [
        "yoga mat dumbbell treadmill cycle bicycle cricket bat football badminton racket running shoes helmet fitness gym",
    ],
    "Toys & Baby Care": [
        "diaper stroller baby wipes toy lego puzzle plush doll board game kids infant bottle cradle",
    ],
    "Health & Wellness": [
        "protein whey vitamin supplement thermometer oximeter blood pressure monitor ayurvedic immunity toothbrush wellness health",
    ],
    "Books, Stationery & Auto": [
        "book novel notebook pen diary marker car accessory helmet cover tire inflator dashcam stationery paperback",
    ],
    "Women's Salon & Spa": [
        "waxing facial manicure pedicure bridal makeup threading hair spa keratin blowout salon women",
    ],
    "Men's Salon & Grooming": [
        "haircut beard trim shave head massage detan men grooming salon",
    ],
    "AC & Appliance Repair": [
        "ac service foam jet gas refill split window refrigerator washing machine microwave chimney appliance repair",
    ],
    "Cleaning & Pest Control": [
        "deep cleaning bathroom kitchen sofa carpet cockroach termite pest control sanitization house clean",
    ],
    "Electrician, Plumber & Carpenter": [
        "electrician fan switchboard wiring mcb plumber tap leak pipe sink carpenter door lock furniture repair",
    ],
    "Home Painting & Waterproofing": [
        "wall painting texture waterproofing putty primer exterior interior home paint",
    ],
    "RO & Water Purifier Care": [
        "ro service filter change membrane tds check water purifier repair install",
    ],
    "Smart Locks & CCTV Install": [
        "cctv camera smart door lock fingerprint wifi security video doorbell install",
    ],
}

POSITIVE_WORDS = {
    "great", "good", "love", "fast", "awesome", "excellent", "helpful", "clean", "best",
    "smooth", "easy", "nice", "perfect", "reliable", "quick", "happy", "amazing", "like",
}
NEGATIVE_WORDS = {
    "bad", "slow", "broken", "bug", "error", "issue", "problem", "late", "missing", "hard",
    "confusing", "expensive", "damaged", "delay", "worst", "hate", "fail", "crash", "poor",
}

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "your", "have", "are", "was", "were",
    "will", "can", "all", "not", "but", "you", "our", "out", "into", "about", "what", "when",
    "where", "how", "why", "who", "please", "want", "need", "make", "give", "show", "get",
}


def tokenize(text: str) -> List[str]:
    cleaned = re.sub(r"[^a-z0-9]+", " ", (text or "").lower())
    return [tok for tok in cleaned.split() if len(tok) >= 2 and tok not in STOPWORDS]


def default_state() -> Dict[str, Any]:
    word_counts: Dict[str, Dict[str, int]] = {}
    doc_counts: Dict[str, int] = {}
    vocab: Dict[str, int] = {}

    for cat, docs in SEED_CATEGORY_DOCS.items():
        wc: Dict[str, int] = {}
        doc_counts[cat] = len(docs)
        for doc in docs:
            for tok in tokenize(doc):
                wc[tok] = wc.get(tok, 0) + 1
                vocab[tok] = vocab.get(tok, 0) + 1
        word_counts[cat] = wc

    return {
        "version": 1,
        "trained_epochs": 1,
        "total_events": 0,
        "last_trained_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "doc_counts": doc_counts,
        "word_counts": word_counts,
        "vocab": vocab,
        "search_counts": {},
        "activity_counts": {},
        "category_interest": {},
        "suggestions": [],
        "feedback": [],
        "learned_rules": [],
        "url_history": [],
        "sentiment_totals": {"positive": 0, "neutral": 0, "negative": 0},
    }


def load_state() -> Dict[str, Any]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(STATE_PATH):
        st = default_state()
        save_state(st)
        return st
    try:
        with open(STATE_PATH, "r", encoding="utf-8") as f:
            st = json.load(f)
        if not isinstance(st, dict) or "word_counts" not in st:
            st = default_state()
        return st
    except Exception:
        st = default_state()
        save_state(st)
        return st


def save_state(state: Dict[str, Any]) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp_path = STATE_PATH + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, STATE_PATH)


def score_sentiment(text: str, rating: Optional[int] = None) -> str:
    if isinstance(rating, (int, float)):
        if rating >= 4:
            return "positive"
        if rating <= 2:
            return "negative"
    toks = set(tokenize(text))
    pos = len(toks & POSITIVE_WORDS)
    neg = len(toks & NEGATIVE_WORDS)
    if pos > neg:
        return "positive"
    if neg > pos:
        return "negative"
    return "neutral"


def train_nb_document(state: Dict[str, Any], category: str, text: str, weight: int = 1) -> None:
    if not category or not text:
        return
    toks = tokenize(text)
    if not toks:
        return
    doc_counts = state.setdefault("doc_counts", {})
    word_counts = state.setdefault("word_counts", {})
    vocab = state.setdefault("vocab", {})

    doc_counts[category] = int(doc_counts.get(category, 0)) + max(1, weight)
    cat_wc = word_counts.setdefault(category, {})
    for tok in toks:
        cat_wc[tok] = int(cat_wc.get(tok, 0)) + max(1, weight)
        vocab[tok] = int(vocab.get(tok, 0)) + max(1, weight)


def classify_text(
    state: Dict[str, Any],
    text: str,
    allowed_categories: Optional[List[str]] = None,
) -> Tuple[str, float, List[Tuple[str, float]]]:
    toks = tokenize(text)
    doc_counts: Dict[str, int] = state.get("doc_counts", {})
    word_counts: Dict[str, Dict[str, int]] = state.get("word_counts", {})
    vocab_size = max(1, len(state.get("vocab", {})))

    candidates = allowed_categories or list(doc_counts.keys()) or list(PRODUCT_CATEGORIES)
    candidates = [c for c in candidates if c in doc_counts or c in PRODUCT_CATEGORIES or c in SERVICE_CATEGORIES]
    if not candidates:
        candidates = list(PRODUCT_CATEGORIES)

    # Check direct learned keyword overrides first
    lower_text = (text or "").lower()
    for rule in reversed(state.get("learned_rules", [])):
        if rule.get("kind") == "category_mapping":
            kw = str(rule.get("keyword", "")).lower().strip()
            target_cat = str(rule.get("category", "")).strip()
            if kw and kw in lower_text and target_cat in candidates:
                return target_cat, 0.96, [(target_cat, 0.96)]

    total_docs = sum(max(1, int(doc_counts.get(c, 1))) for c in candidates)
    log_scores: Dict[str, float] = {}

    for cat in candidates:
        prior = math.log(max(1, int(doc_counts.get(cat, 1))) / total_docs)
        cat_wc = word_counts.get(cat, {})
        total_words_in_cat = sum(cat_wc.values())
        denom = total_words_in_cat + vocab_size
        score = prior
        for tok in toks:
            count = int(cat_wc.get(tok, 0))
            score += math.log((count + 1.0) / denom)
        log_scores[cat] = score

    # Softmax normalization for calibrated probabilities
    max_log = max(log_scores.values())
    exps = {c: math.exp(s - max_log) for c, s in log_scores.items()}
    exp_sum = sum(exps.values()) or 1.0
    probs = sorted(((c, round(v / exp_sum, 4)) for c, v in exps.items()), key=lambda x: x[1], reverse=True)
    best_cat, best_prob = probs[0]
    return best_cat, best_prob, probs[:3]


# ==================== SSRF-SAFE URL FETCHER & PARSER ====================

def is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_public_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only public http:// and https:// URLs are allowed.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("URL must contain a valid hostname.")
    if (
        host in ("localhost", "localhost.localdomain", "metadata.google.internal", "169.254.169.254")
        or host.endswith(".local")
        or host.endswith(".internal")
        or host.endswith(".localhost")
    ):
        raise ValueError("Local or internal network addresses are blocked for security.")

    try:
        addr_info = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve host '{host}': {exc}") from exc

    if not addr_info:
        raise ValueError(f"No IP address resolved for host '{host}'.")

    for entry in addr_info:
        ip_str = entry[4][0]
        if is_forbidden_ip(ip_str):
            raise ValueError("Target URL resolves to a restricted private or loopback IP address.")

    return url


class NoAutoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


SOCIAL_OG_DOMAINS = (
    "instagram.com",
    "instagr.am",
    "facebook.com",
    "fb.com",
    "fb.watch",
    "threads.net",
    "pinterest.com",
    "pin.it",
)

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)
SOCIAL_OG_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"
WHATSAPP_UA = "WhatsApp/2.23.20.0"


def is_social_og_host(host: str) -> bool:
    h = (host or "").lower().strip(".")
    return any(h == d or h.endswith("." + d) for d in SOCIAL_OG_DOMAINS)


def normalize_input_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if url and not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", url):
        if re.match(r"^(?:www\.)?[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:/|$)", url):
            url = "https://" + url
    return url


def _fetch_bytes_with_ssrf_guard(
    raw_url: str,
    user_agent: str,
    accept: str,
    max_bytes: int,
) -> Tuple[str, str, bytes]:
    current_url = validate_public_url(normalize_input_url(raw_url))
    opener = urllib.request.build_opener(NoAutoRedirectHandler())

    for _ in range(MAX_REDIRECTS + 1):
        req = urllib.request.Request(
            current_url,
            headers={
                "User-Agent": user_agent,
                "Accept": accept,
                "Accept-Language": "en-IN,en-US;q=0.9,en;q=0.8",
            },
        )
        try:
            with opener.open(req, timeout=FETCH_TIMEOUT_SECS) as resp:
                content_type = resp.headers.get("Content-Type", "")
                raw_bytes = resp.read(max_bytes)
                return current_url, content_type, raw_bytes
        except urllib.error.HTTPError as err:
            if err.code in (301, 302, 303, 307, 308):
                loc = err.headers.get("Location")
                if not loc:
                    raise ValueError(f"Redirect response ({err.code}) missing Location header.")
                next_url = urllib.parse.urljoin(current_url, loc)
                current_url = validate_public_url(next_url)
                continue
            raise ValueError(f"Remote page returned HTTP {err.code}.") from err
        except urllib.error.URLError as err:
            raise ValueError(f"Unable to reach URL: {err.reason}") from err

    raise ValueError("Too many redirects while fetching URL.")


def safe_fetch_html(raw_url: str) -> Tuple[str, str, str]:
    normalized = normalize_input_url(raw_url)
    host = (urllib.parse.urlparse(normalized).hostname or "").lower()
    ua_candidates = (
        [SOCIAL_OG_UA, WHATSAPP_UA, BROWSER_UA]
        if is_social_og_host(host)
        else [BROWSER_UA, SOCIAL_OG_UA]
    )

    last_err: Optional[Exception] = None
    best_result: Optional[Tuple[str, str, str]] = None

    for idx, ua in enumerate(ua_candidates):
        try:
            final_url, content_type, raw_bytes = _fetch_bytes_with_ssrf_guard(
                normalized,
                user_agent=ua,
                accept="text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
                max_bytes=MAX_FETCH_BYTES,
            )
            charset_match = re.search(r"charset=([a-zA-Z0-9_-]+)", content_type, re.IGNORECASE)
            charset = charset_match.group(1) if charset_match else "utf-8"
            body = raw_bytes.decode(charset, errors="replace")
            best_result = (final_url, content_type, body)

            # Check if we already received meaningful OpenGraph / product metadata
            lower_body = body.lower()
            has_og = 'property="og:title"' in lower_body or "property='og:title'" in lower_body
            is_login_wall = (
                "login &#x2022; instagram" in lower_body
                or "login • instagram" in lower_body
                or "/accounts/login" in final_url.lower()
            )
            if has_og and not is_login_wall:
                return best_result
            if idx == 0 and not is_social_og_host(host) and not is_login_wall and len(body) > 500:
                return best_result
        except Exception as exc:
            last_err = exc
            continue

    if best_result is not None:
        return best_result
    if last_err is not None:
        raise last_err
    raise ValueError("Unable to fetch URL.")


def safe_fetch_image_base64(image_url: str) -> Optional[Dict[str, str]]:
    if not image_url or not image_url.startswith(("http://", "https://")):
        return None
    try:
        _, content_type, raw_bytes = _fetch_bytes_with_ssrf_guard(
            image_url,
            user_agent=BROWSER_UA,
            accept="image/jpeg,image/png,image/webp,image/*;q=0.8",
            max_bytes=MAX_IMAGE_BYTES + 1,
        )
        if not raw_bytes or len(raw_bytes) > MAX_IMAGE_BYTES:
            return None
        mime = content_type.split(";")[0].strip().lower()
        if mime == "image/jpg":
            mime = "image/jpeg"
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            # Inspect magic bytes in case CDN omitted exact image subtype
            if raw_bytes.startswith(b"\xff\xd8\xff"):
                mime = "image/jpeg"
            elif raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
                mime = "image/png"
            elif raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
                mime = "image/webp"
            else:
                return None
        return {
            "mimeType": mime,
            "base64": base64.b64encode(raw_bytes).decode("ascii"),
        }
    except Exception:
        return None


class MetadataHTMLParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.title_parts: List[str] = []
        self.in_title = False
        self.in_jsonld = False
        self.in_h1 = False
        self.in_skip = False
        self.h1_parts: List[str] = []
        self.jsonld_blocks: List[str] = []
        self._current_jsonld: List[str] = []
        self.meta: Dict[str, str] = {}
        self.text_snippets: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "title":
            self.in_title = True
        elif t == "h1":
            self.in_h1 = True
        elif t == "script":
            stype = attr_map.get("type", "").lower()
            if "ld+json" in stype:
                self.in_jsonld = True
                self._current_jsonld = []
            else:
                self.in_skip = True
        elif t in ("style", "noscript", "svg"):
            self.in_skip = True
        elif t == "meta":
            key = (attr_map.get("property") or attr_map.get("name") or "").strip().lower()
            content = attr_map.get("content", "").strip()
            if key and content and key not in self.meta:
                self.meta[key] = content

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t == "h1":
            self.in_h1 = False
        elif t == "script":
            if self.in_jsonld:
                self.jsonld_blocks.append("".join(self._current_jsonld))
                self.in_jsonld = False
                self._current_jsonld = []
            self.in_skip = False
        elif t in ("style", "noscript", "svg"):
            self.in_skip = False

    def handle_data(self, data: str) -> None:
        if self.in_jsonld:
            self._current_jsonld.append(data)
            return
        if self.in_skip:
            return
        stripped = " ".join(data.split())
        if not stripped:
            return
        if self.in_title:
            self.title_parts.append(stripped)
        elif self.in_h1 and len(self.h1_parts) < 3:
            self.h1_parts.append(stripped)
        elif len(self.text_snippets) < 80:
            self.text_snippets.append(stripped)


def parse_price_number(val: Any) -> Optional[int]:
    if isinstance(val, (int, float)) and val > 0:
        return int(round(val))
    if isinstance(val, str):
        m = re.search(r"([0-9][0-9,]*(?:\.[0-9]{1,2})?)", val)
        if m:
            try:
                num = float(m.group(1).replace(",", ""))
                if 1 <= num <= 1_000_000:
                    return int(round(num))
            except ValueError:
                return None
    return None


def extract_from_jsonld(blocks: List[str]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for raw in blocks:
        try:
            parsed = json.loads(raw.strip())
        except Exception:
            continue
        nodes: List[Dict[str, Any]] = []
        if isinstance(parsed, dict):
            if "@graph" in parsed and isinstance(parsed["@graph"], list):
                nodes.extend([n for n in parsed["@graph"] if isinstance(n, dict)])
            else:
                nodes.append(parsed)
        elif isinstance(parsed, list):
            nodes.extend([n for n in parsed if isinstance(n, dict)])

        for node in nodes:
            ntype = str(node.get("@type", "")).lower()
            if any(k in ntype for k in ("product", "service", "offer", "book", "article")):
                if not out.get("title") and isinstance(node.get("name"), str):
                    out["title"] = node["name"].strip()
                if not out.get("description") and isinstance(node.get("description"), str):
                    out["description"] = node["description"].strip()
                brand = node.get("brand")
                if not out.get("brand"):
                    if isinstance(brand, dict) and isinstance(brand.get("name"), str):
                        out["brand"] = brand["name"].strip()
                    elif isinstance(brand, str):
                        out["brand"] = brand.strip()
                if not out.get("color") and isinstance(node.get("color"), str):
                    out["color"] = node["color"].strip()
                if not out.get("fabric") and isinstance(node.get("material"), str):
                    out["fabric"] = node["material"].strip()
                img = node.get("image")
                if not out.get("imageUrl"):
                    if isinstance(img, str) and img.startswith(("http://", "https://")):
                        out["imageUrl"] = img
                    elif isinstance(img, list) and img and isinstance(img[0], str) and img[0].startswith(("http://", "https://")):
                        out["imageUrl"] = img[0]
                offers = node.get("offers")
                offer_obj = offers[0] if isinstance(offers, list) and offers else (offers if isinstance(offers, dict) else None)
                if offer_obj and not out.get("price"):
                    p = parse_price_number(offer_obj.get("price") or offer_obj.get("lowPrice"))
                    if p:
                        out["price"] = p
                    hp = parse_price_number(offer_obj.get("highPrice"))
                    if hp and hp >= (out.get("price") or 0):
                        out["mrp"] = hp
    return out


def parse_instagram_metadata(
    meta: Dict[str, str], final_url: str
) -> Dict[str, Any]:
    """Parse Instagram OpenGraph tags (og:title, description, og:url, og:image) into clean product/post fields."""
    og_title = html.unescape(meta.get("og:title") or "").strip()
    og_desc = html.unescape(meta.get("og:description") or meta.get("description") or "").strip()
    og_url = html.unescape(meta.get("og:url") or final_url).strip()

    lower_title = og_title.lower()
    if (
        not og_title
        or lower_title in ("instagram", "login • instagram", "login - instagram")
        or "/accounts/login" in og_url.lower()
    ):
        return {"loginWall": True}

    brand = ""
    caption = ""

    # Pattern 1: "Brand Name on Instagram: \"Full caption text...\""
    m_title = re.match(r'^(.+?)\s+on\s+Instagram:\s*["“](.+?)["”]?\s*$', og_title, re.DOTALL)
    if m_title:
        brand = m_title.group(1).strip()
        caption = m_title.group(2).strip()
    else:
        # Pattern 2: "Account Name (@handle) • Instagram photos and videos"
        m_prof = re.match(r"^(.+?)\s*\(@([a-zA-Z0-9._]+)\)\s*[•\-|]\s*Instagram", og_title)
        if m_prof:
            brand = m_prof.group(1).strip() or m_prof.group(2).strip()
        elif " on instagram" in lower_title:
            brand = re.split(r"\s+on\s+instagram", og_title, flags=re.IGNORECASE)[0].strip()

    # Check description for richer/longer caption & @handle:
    # e.g. '60M likes, 4M comments - brand_handle on January 4, 2026: "Full caption..."'
    m_desc = re.search(
        r"-\s*([a-zA-Z0-9._]+)\s+on\s+[A-Za-z]+\s+\d{1,2},\s+\d{4}:\s*[\"“](.+?)[\"”]?\s*$",
        og_desc,
        re.DOTALL,
    )
    if m_desc:
        handle = m_desc.group(1).strip()
        desc_caption = m_desc.group(2).strip()
        if not brand:
            brand = handle
        if len(desc_caption) > len(caption):
            caption = desc_caption
    elif not caption and og_desc and "welcome back to instagram" not in og_desc.lower():
        caption = og_desc

    # Fallback brand from canonical og:url (/username/p/SHORTCODE/)
    if not brand:
        m_handle = re.search(r"instagram\.com/([a-zA-Z0-9._]+)/(?:p|reel|reels|tv)/", og_url)
        if m_handle and m_handle.group(1).lower() not in ("p", "reel", "reels", "tv", "share"):
            brand = m_handle.group(1)

    # Derive a clean product title from the first meaningful non-hashtag line of the caption
    clean_title = ""
    if caption:
        caption_no_tags = re.sub(r"#[a-zA-Z0-9_]+", " ", caption)
        first_line = ""
        for line in re.split(r"[\n\r|•]+", caption_no_tags):
            candidate = " ".join(line.split()).strip(" .,-:;!•|")
            if len(candidate) >= 4:
                first_line = candidate
                break
        if first_line:
            # Trim overly long first sentence cleanly
            if len(first_line) > 95:
                sent = re.split(r"(?<=[.!?])\s+", first_line)[0]
                clean_title = sent[:95].strip() if len(sent) >= 8 else first_line[:95].strip()
            else:
                clean_title = first_line

    return {
        "loginWall": False,
        "brand": brand[:60],
        "title": clean_title[:120],
        "caption": caption[:1200],
        "canonicalUrl": og_url,
    }


def extract_price_from_text(text: str) -> Tuple[Optional[int], Optional[int]]:
    if not text:
        return None, None
    price: Optional[int] = None
    mrp: Optional[int] = None

    m_mrp = re.search(
        r"\bMRP\b\s*[:\-]?\s*(?:₹|Rs\.?|INR)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
        text,
        re.IGNORECASE,
    )
    if m_mrp:
        mrp = parse_price_number(m_mrp.group(1))

    m_inr = re.search(
        r"(?:₹|Rs\.?|INR|Price\s*[:\-])\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
        text,
        re.IGNORECASE,
    )
    if m_inr:
        price = parse_price_number(m_inr.group(1))
    else:
        m_usd = re.search(r"\$\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", text)
        if m_usd:
            usd = parse_price_number(m_usd.group(1))
            if usd:
                price = int(round(usd * 84))

    if price and mrp and mrp < price:
        mrp = price
    return price, mrp


def extract_url_details(
    state: Dict[str, Any],
    raw_url: str,
    target_type: str = "product",
    include_image_base64: bool = False,
) -> Dict[str, Any]:
    final_url, content_type, body = safe_fetch_html(raw_url)
    host = urllib.parse.urlparse(final_url).hostname or ""
    is_instagram = "instagram.com" in host.lower() or "instagr.am" in host.lower()

    extracted: Dict[str, Any] = {}
    plain_text = ""
    login_wall = False
    raw_caption = ""

    if "application/json" in content_type.lower():
        try:
            jdata = json.loads(body)
            if isinstance(jdata, dict):
                extracted["title"] = str(jdata.get("title") or jdata.get("name") or "")[:120]
                extracted["description"] = str(jdata.get("description") or jdata.get("summary") or "")[:900]
                extracted["brand"] = str(jdata.get("brand") or host.replace("www.", "").split(".")[0].title())[:60]
                extracted["price"] = parse_price_number(jdata.get("price"))
                extracted["mrp"] = parse_price_number(jdata.get("mrp") or jdata.get("compare_at_price"))
                img = jdata.get("image") or jdata.get("imageUrl") or jdata.get("thumbnail")
                if isinstance(img, str) and img.startswith(("http://", "https://")):
                    extracted["imageUrl"] = img
                plain_text = f"{extracted.get('title', '')} {extracted.get('description', '')}"
        except Exception:
            pass
    else:
        parser = MetadataHTMLParser()
        parser.feed(body)
        ld = extract_from_jsonld(parser.jsonld_blocks)
        meta = parser.meta

        ig_info: Dict[str, Any] = {}
        if is_instagram:
            ig_info = parse_instagram_metadata(meta, final_url)
            login_wall = bool(ig_info.get("loginWall"))
            raw_caption = str(ig_info.get("caption") or "")

        title = (
            (ig_info.get("title") if is_instagram and not login_wall else "")
            or ld.get("title")
            or meta.get("og:title")
            or meta.get("twitter:title")
            or (" ".join(parser.h1_parts).strip())
            or (" ".join(parser.title_parts).strip())
        )
        description = (
            (raw_caption if is_instagram and raw_caption else "")
            or ld.get("description")
            or meta.get("og:description")
            or meta.get("description")
            or meta.get("twitter:description")
            or (" ".join(parser.text_snippets[:12]).strip())
        )
        brand = (
            (ig_info.get("brand") if is_instagram and ig_info.get("brand") else "")
            or ld.get("brand")
            or meta.get("product:brand")
            or ("" if is_instagram else meta.get("og:site_name"))
            or host.replace("www.", "").split(".")[0].title()
        )
        image_url = html.unescape(
            ld.get("imageUrl") or meta.get("og:image") or meta.get("twitter:image") or ""
        ).strip()
        if image_url and not image_url.startswith(("http://", "https://")):
            image_url = urllib.parse.urljoin(final_url, image_url)
        if not image_url.startswith(("http://", "https://")):
            image_url = ""

        price = (
            ld.get("price")
            or parse_price_number(meta.get("product:price:amount"))
            or parse_price_number(meta.get("og:price:amount"))
        )
        mrp = ld.get("mrp")
        if not price:
            search_corpus = " ".join([
                raw_caption,
                description or "",
                title or "",
                " ".join(parser.text_snippets[:45]),
            ])
            found_price, found_mrp = extract_price_from_text(search_corpus)
            if found_price:
                price = found_price
            if found_mrp and not mrp:
                mrp = found_mrp

        if not mrp and price:
            mrp = int(round(price * 1.15))

        extracted = {
            "title": "" if login_wall else html.unescape(title or "").strip()[:120],
            "brand": "" if login_wall else html.unescape(brand or "").strip()[:60],
            "description": "" if login_wall else html.unescape(description or "").strip()[:900],
            "price": None if login_wall else price,
            "mrp": None if login_wall else (mrp if (mrp and price and mrp >= price) else price),
            "color": html.unescape(ld.get("color") or "").strip()[:40],
            "fabric": html.unescape(ld.get("fabric") or "").strip()[:60],
            "imageUrl": "" if login_wall else image_url[:800],
        }
        plain_text = " ".join([
            extracted["title"],
            extracted["brand"],
            extracted["description"],
            raw_caption,
            "" if login_wall else " ".join(parser.text_snippets[:20]),
        ])

    if not login_wall:
        if not extracted.get("title"):
            extracted["title"] = host.replace("www.", "").split(".")[0].title() + " Item"
        if not extracted.get("description") or len(extracted["description"]) < 10:
            extracted["description"] = f"Extracted details from {host}: {extracted['title']}."

    allowed = SERVICE_CATEGORIES if target_type == "service" else PRODUCT_CATEGORIES
    predicted_category, confidence, top_preds = classify_text(state, plain_text, allowed)

    toks = [t for t in tokenize(extracted.get("title") or "") if len(t) >= 3]
    sub_category = " ".join(toks[:2]).title() if toks else "General"

    extracted["category"] = predicted_category
    extracted["subCategory"] = sub_category[:60]
    extracted["confidence"] = confidence
    extracted["topPredictions"] = [{"category": c, "confidence": p} for c, p in top_preds]
    extracted["sourceUrl"] = final_url
    extracted["sourceDomain"] = host
    extracted["loginWall"] = login_wall
    if raw_caption:
        extracted["rawCaption"] = raw_caption[:1200]

    if include_image_base64 and not login_wall and extracted.get("imageUrl"):
        fetched_img = safe_fetch_image_base64(extracted["imageUrl"])
        if fetched_img:
            extracted["imageBase64"] = fetched_img["base64"]
            extracted["imageMimeType"] = fetched_img["mimeType"]

    # Auto-train on extracted content when real metadata was retrieved
    if not login_wall and extracted.get("title"):
        train_nb_document(
            state,
            predicted_category,
            f"{extracted['title']} {extracted['description']}",
            weight=1,
        )
        state["total_events"] = int(state.get("total_events", 0)) + 1
        state["trained_epochs"] = int(state.get("trained_epochs", 1)) + 1
        state["last_trained_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        hist = state.setdefault("url_history", [])
        hist.append({
            "url": final_url,
            "domain": host,
            "title": extracted["title"],
            "category": predicted_category,
            "price": extracted.get("price"),
            "at": state["last_trained_at"],
        })
        state["url_history"] = hist[-30:]
        save_state(state)

    return extracted


# ==================== ONLINE AUTO-TRAINING FROM USER SIGNALS ====================

def ingest_training_event(state: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    event_type = str(payload.get("eventType") or "activity").strip().lower()
    text = str(payload.get("text") or "").strip()[:500]
    category = str(payload.get("category") or "").strip()[:80]
    rating = payload.get("rating")
    user_label = str(payload.get("userLabel") or "anonymous").strip()[:80]
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    if not text and not category:
        return {"ok": True, "skipped": True}

    predicted_cat = category
    if not predicted_cat and text:
        predicted_cat, _, _ = classify_text(state, text, PRODUCT_CATEGORIES + SERVICE_CATEGORIES)

    if event_type == "search":
        q_norm = " ".join(text.lower().split())[:100]
        if len(q_norm) >= 2:
            sc = state.setdefault("search_counts", {})
            sc[q_norm] = int(sc.get(q_norm, 0)) + 1
            if predicted_cat:
                train_nb_document(state, predicted_cat, q_norm, weight=1)
                ci = state.setdefault("category_interest", {})
                ci[predicted_cat] = int(ci.get(predicted_cat, 0)) + 1

    elif event_type == "suggestion":
        sent = score_sentiment(text)
        sugg = state.setdefault("suggestions", [])
        sugg.append({
            "text": text,
            "category": predicted_cat,
            "sentiment": sent,
            "user": user_label,
            "at": now_iso,
        })
        state["suggestions"] = sugg[-80:]
        st_sent = state.setdefault("sentiment_totals", {"positive": 0, "neutral": 0, "negative": 0})
        st_sent[sent] = int(st_sent.get(sent, 0)) + 1
        if predicted_cat:
            train_nb_document(state, predicted_cat, text, weight=2)

    elif event_type == "feedback":
        sent = score_sentiment(text, rating if isinstance(rating, (int, float)) else None)
        fb = state.setdefault("feedback", [])
        fb.append({
            "text": text,
            "rating": int(rating) if isinstance(rating, (int, float)) else None,
            "category": predicted_cat,
            "sentiment": sent,
            "user": user_label,
            "at": now_iso,
        })
        state["feedback"] = fb[-80:]
        st_sent = state.setdefault("sentiment_totals", {"positive": 0, "neutral": 0, "negative": 0})
        st_sent[sent] = int(st_sent.get(sent, 0)) + 1
        if predicted_cat:
            train_nb_document(state, predicted_cat, text, weight=2)

    elif event_type == "activity":
        act_key = str(payload.get("actionName") or "interaction").strip()[:60]
        ac = state.setdefault("activity_counts", {})
        ac[act_key] = int(ac.get(act_key, 0)) + 1
        if predicted_cat:
            ci = state.setdefault("category_interest", {})
            ci[predicted_cat] = int(ci.get(predicted_cat, 0)) + 1
            if text:
                train_nb_document(state, predicted_cat, text, weight=1)

    elif event_type == "teach":
        keyword = str(payload.get("keyword") or "").strip()[:100]
        rules = state.setdefault("learned_rules", [])
        if keyword and category:
            rules.append({
                "kind": "category_mapping",
                "keyword": keyword.lower(),
                "category": category,
                "text": text or f"Map '{keyword}' -> {category}",
                "at": now_iso,
            })
            train_nb_document(state, category, f"{keyword} {text}", weight=5)
        else:
            rules.append({
                "kind": "note",
                "text": text,
                "category": predicted_cat,
                "at": now_iso,
            })
            if predicted_cat and text:
                train_nb_document(state, predicted_cat, text, weight=3)
        state["learned_rules"] = rules[-100:]

    state["total_events"] = int(state.get("total_events", 0)) + 1
    state["trained_epochs"] = int(state.get("trained_epochs", 1)) + 1
    state["last_trained_at"] = now_iso
    save_state(state)

    return {
        "ok": True,
        "eventType": event_type,
        "predictedCategory": predicted_cat,
        "trainedEpochs": state["trained_epochs"],
        "totalEvents": state["total_events"],
        "vocabSize": len(state.get("vocab", {})),
    }


def build_status_summary(state: Dict[str, Any]) -> Dict[str, Any]:
    search_counts = state.get("search_counts", {})
    top_searches = sorted(search_counts.items(), key=lambda x: x[1], reverse=True)[:10]
    cat_interest = state.get("category_interest", {})
    top_categories = sorted(cat_interest.items(), key=lambda x: x[1], reverse=True)[:8]
    activities = state.get("activity_counts", {})

    return {
        "engine": "D-Zone Python ML Engine (Python " + sys.version.split()[0] + ")",
        "trainedEpochs": int(state.get("trained_epochs", 1)),
        "totalEvents": int(state.get("total_events", 0)),
        "vocabSize": len(state.get("vocab", {})),
        "categoriesCount": len(state.get("doc_counts", {})),
        "learnedRulesCount": len(state.get("learned_rules", [])),
        "urlsImportedCount": len(state.get("url_history", [])),
        "lastTrainedAt": state.get("last_trained_at", ""),
        "sentimentTotals": state.get("sentiment_totals", {"positive": 0, "neutral": 0, "negative": 0}),
        "topSearches": [{"query": q, "count": c} for q, c in top_searches],
        "topCategories": [{"category": cat, "score": sc} for cat, sc in top_categories],
        "activityBreakdown": activities,
        "recentSuggestions": list(reversed(state.get("suggestions", [])[-10:])),
        "recentFeedback": list(reversed(state.get("feedback", [])[-10:])),
        "recentRules": list(reversed(state.get("learned_rules", [])[-10:])),
        "recentUrls": list(reversed(state.get("url_history", [])[-8:])),
    }


# ==================== GENERAL NATURAL-LANGUAGE TASK RUNNER ====================

def handle_ask(state: Dict[str, Any], prompt: str, snapshot: Dict[str, Any]) -> Dict[str, Any]:
    clean_prompt = (prompt or "").strip()
    lower = clean_prompt.lower()

    # 1. URL Detection -> Fetch & Extract immediately!
    url_match = re.search(
        r"(?:https?://[^\s<>\"')]+|(?:www\.)?(?:instagram\.com|instagr\.am|facebook\.com|amazon\.in|amazon\.com|flipkart\.com|myntra\.com|ajio\.com|urbancompany\.com)/[^\s<>\"')]+)",
        clean_prompt,
        re.IGNORECASE,
    )
    if url_match:
        found_url = normalize_input_url(url_match.group(0).rstrip(".,;:"))
        target_type = "service" if "service" in lower else "product"
        extracted = extract_url_details(state, found_url, target_type=target_type)
        if extracted.get("loginWall"):
            reply = (
                f"Reached {extracted['sourceDomain']}, but this link is behind a login wall or private account "
                f"(Instagram profiles and private posts require sign-in; public /p/ or /reel/ post links work directly). "
                f"Try pasting a public post/reel link or the post caption text instead."
            )
            return {
                "reply": reply,
                "intent": "url_extract_login_wall",
                "extractedData": extracted,
                "metrics": build_status_summary(state),
            }
        price_str = f"₹{extracted['price']:,}" if extracted.get("price") else "not listed on page"
        reply = (
            f"Fetched live details from {extracted['sourceDomain']}.\n"
            f"• Title: {extracted['title']}\n"
            f"• Predicted Category: {extracted['category']} ({int(extracted['confidence'] * 100)}% model confidence)\n"
            f"• Brand: {extracted['brand']} · Price: {price_str}\n"
            f"You can apply these extracted details directly to update a product listing below."
        )
        return {
            "reply": reply,
            "intent": "url_extract",
            "extractedData": extracted,
            "metrics": build_status_summary(state),
        }

    # 2. Direct Teaching / Rule Creation ("teach: X -> Y" or "remember ...")
    if lower.startswith(("teach:", "teach ", "train:", "remember:", "remember ", "map ")):
        rule_body = re.sub(r"^(teach|train|remember|map)\s*:?\s*", "", clean_prompt, flags=re.IGNORECASE).strip()
        arrow_match = re.search(r"(.+?)\s*(?:->|=>|belongs to|to category|as)\s*(.+)", rule_body, re.IGNORECASE)
        matched_cat = ""
        keyword = ""
        if arrow_match:
            keyword = arrow_match.group(1).strip()
            target_hint = arrow_match.group(2).strip().lower()
            for cat in PRODUCT_CATEGORIES + SERVICE_CATEGORIES:
                if target_hint in cat.lower() or cat.lower() in target_hint:
                    matched_cat = cat
                    break
        res = ingest_training_event(
            state,
            {
                "eventType": "teach",
                "keyword": keyword,
                "category": matched_cat,
                "text": rule_body,
            },
        )
        if keyword and matched_cat:
            reply = (
                f"Trained internal Python model! Mapped '{keyword}' → {matched_cat} "
                f"(epoch #{res['trainedEpochs']}, vocabulary {res['vocabSize']} terms). "
                f"Future URL extractions and classifications will apply this rule automatically."
            )
        else:
            reply = (
                f"Saved your instruction into the Python model memory and retrained "
                f"(epoch #{res['trainedEpochs']}, predicted domain: {res['predictedCategory']})."
            )
        return {
            "reply": reply,
            "intent": "teach",
            "metrics": build_status_summary(state),
        }

    # 3. Analyze User Searches, Suggestions, Feedback & Activities
    if any(k in lower for k in ("search", "trend", "feedback", "suggestion", "activity", "sentiment", "user signal", "what are users")):
        summary = build_status_summary(state)
        lines = [
            f"Internal Python Model Intelligence Report ({summary['totalEvents']} learned user events, {summary['trainedEpochs']} training epochs):"
        ]
        if summary["topSearches"]:
            top_s = ", ".join(f"\"{s['query']}\" ({s['count']}x)" for s in summary["topSearches"][:5])
            lines.append(f"• Top User Searches: {top_s}")
        else:
            lines.append("• Top User Searches: No user searches logged yet.")

        if summary["topCategories"]:
            top_c = ", ".join(f"{c['category']} ({c['score']})" for c in summary["topCategories"][:4])
            lines.append(f"• Highest-Interest Categories: {top_c}")

        sent = summary["sentimentTotals"]
        lines.append(
            f"• Feedback Sentiment: {sent.get('positive', 0)} positive · "
            f"{sent.get('neutral', 0)} neutral · {sent.get('negative', 0)} negative"
        )
        if summary["recentSuggestions"]:
            lines.append("• Latest User Suggestions:")
            for s in summary["recentSuggestions"][:3]:
                lines.append(f"  - \"{s['text']}\" [{s.get('category', 'General')}]")
        if summary["recentFeedback"]:
            lines.append("• Latest User Feedback:")
            for f in summary["recentFeedback"][:3]:
                r_tag = f" ({f['rating']}/5)" if f.get("rating") else ""
                lines.append(f"  - \"{f['text']}\"{r_tag} [{f.get('sentiment', 'neutral')}]")

        return {
            "reply": "\n".join(lines),
            "intent": "analytics",
            "metrics": summary,
        }

    # 4. Live Catalog / Stock / Orders Inspection using passed snapshot
    products = snapshot.get("products") if isinstance(snapshot.get("products"), list) else []
    orders = snapshot.get("orders") if isinstance(snapshot.get("orders"), list) else []
    if any(k in lower for k in ("out of stock", "low stock", "inventory", "catalog", "products", "orders", "pending")):
        out_of_stock = [p for p in products if int(p.get("stock", 0) or 0) <= 0]
        low_stock = [p for p in products if 0 < int(p.get("stock", 0) or 0) <= 3]
        pending_orders = [o for o in orders if o.get("status") in ("placed", "confirmed", "packed")]
        lines = [
            f"Live Operations Scan ({len(products)} products · {len(orders)} orders):"
        ]
        if out_of_stock:
            names = ", ".join(str(p.get("title", "Untitled")) for p in out_of_stock[:6])
            lines.append(f"• Out of Stock ({len(out_of_stock)}): {names}")
        else:
            lines.append("• Out of Stock: 0 items — all listed products have stock.")
        if low_stock:
            names = ", ".join(f"{p.get('title')} ({p.get('stock')} left)" for p in low_stock[:5])
            lines.append(f"• Low Stock Alert ({len(low_stock)}): {names}")
        lines.append(f"• Active Orders Needing Fulfillment: {len(pending_orders)}")
        return {
            "reply": "\n".join(lines),
            "intent": "ops_audit",
            "metrics": build_status_summary(state),
        }

    # 5. Classify / Categorize / Draft Copy / General Retrieval
    target_cats = SERVICE_CATEGORIES if "service" in lower else PRODUCT_CATEGORIES
    best_cat, conf, top3 = classify_text(state, clean_prompt, target_cats)
    price = parse_price_number(clean_prompt)

    # Check matching learned rules or user suggestions via token overlap (TF-IDF-lite)
    prompt_toks = set(tokenize(clean_prompt))
    matched_notes: List[str] = []
    for item in state.get("learned_rules", []) + state.get("suggestions", []) + state.get("feedback", []):
        item_text = str(item.get("text", ""))
        overlap = len(prompt_toks & set(tokenize(item_text)))
        if overlap >= 1:
            matched_notes.append((overlap, item_text))
    matched_notes.sort(key=lambda x: x[0], reverse=True)

    alt_str = ", ".join(f"{c} ({int(p * 100)}%)" for c, p in top3)
    lines = [
        f"Python Model Classification: {best_cat} ({int(conf * 100)}% confidence)",
        f"• Top Candidates: {alt_str}",
    ]
    if price:
        lines.append(f"• Detected Price: ₹{price:,} (Suggested MRP: ₹{int(round(price * 1.15)):,})")
    if matched_notes:
        lines.append("• Relevant Learned Memory:")
        for _, txt in matched_notes[:3]:
            lines.append(f"  - {txt}")
    lines.append(
        "Tip: Paste any product/service URL to fetch & update details, type 'teach: <keyword> -> <category>' to train a new rule, or ask for 'user feedback & search trends'."
    )

    return {
        "reply": "\n".join(lines),
        "intent": "classify_and_retrieve",
        "classification": {
            "category": best_cat,
            "confidence": conf,
            "detectedPrice": price,
        },
        "metrics": build_status_summary(state),
    }


def main() -> None:
    try:
        raw_input = sys.stdin.read()
        req = json.loads(raw_input) if raw_input.strip() else {}
    except Exception as exc:
        print(json.dumps({"error": f"Invalid JSON input: {exc}"}))
        sys.exit(1)

    action = str(req.get("action") or "status").strip().lower()
    state = load_state()

    try:
        if action == "status":
            result = build_status_summary(state)
        elif action == "extract_url":
            url = str(req.get("url") or "").strip()
            target_type = str(req.get("targetType") or "product").strip().lower()
            include_img = bool(req.get("includeImageBase64", False))
            result = extract_url_details(
                state,
                url,
                target_type=target_type,
                include_image_base64=include_img,
            )
        elif action == "train":
            result = ingest_training_event(state, req)
        elif action == "ask":
            prompt = str(req.get("prompt") or "").strip()
            snapshot = req.get("snapshot") if isinstance(req.get("snapshot"), dict) else {}
            result = handle_ask(state, prompt, snapshot)
        else:
            raise ValueError(f"Unsupported action: {action}")

        print(json.dumps(result, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
