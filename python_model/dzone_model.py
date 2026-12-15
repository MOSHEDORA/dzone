#!/usr/bin/env python3
"""
D-Zone Internal Python ML & Continuous Auto-Training Engine (v2).

Pure Python 3 standard-library ML engine providing:
1. Full-App Feature Intelligence trained across every D-Zone feature:
   - 12-Department Storefront & Smart Variant Matrix (Free Size / Standard / Multi-Variant)
   - 8-Category Home Services Marketplace & Provider Hub
   - Conversational Listing Agent & SSRF-Safe Public URL Extractor (Instagram & E-Commerce)
   - Seller Partner Hub (Catalog, Orders, Commissions, Payouts)
   - Assisted Medicines & Kirana Attachment Ordering Desk
   - Customer Support Ticketing & SLA Violation Tracking
   - Employee Portal & Delivery Boy Dispatch (Picked -> Taken -> Delivered)
   - Customer Reviews & Automated Seller Score (0-100)
   - Refund & Replacement Orders with Rider Pickup & Replacement Dispatch
   - Mandatory Cancellation Reasons & Automatic Review Comment Auto-Reply
   - Admin Command Center, Finance Ledger & Staff RBAC
2. Automatic Future Feature Discovery & Self-Training:
   - Fingerprint-based scanner inspects src/components/*.tsx, server.ts /api/* routes,
     and data/*.json operational stores (strictly confined inside BASE_DIR, read-only, PII-free).
   - Whenever a new component, API route, data store, or runtime feature event appears in the future,
     the engine automatically registers the new feature and retrains its Naive Bayes + TF-IDF weights.
3. Continuous online auto-training from searches, suggestions, feedback, activities,
   operational mutations, and admin rules.
"""

import base64
import hashlib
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
from collections import Counter
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Tuple

BASE_DIR = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
BUNDLED_DATA_DIR = os.path.join(BASE_DIR, "data")
DATA_DIR = os.path.join("/tmp", "dzone_data") if IS_VERCEL else BUNDLED_DATA_DIR
STATE_PATH = os.path.join(DATA_DIR, "pymodel_state.json")
COMPONENTS_DIR = os.path.join(BASE_DIR, "src", "components")
SERVER_FILE_PATH = os.path.join(BASE_DIR, "server.ts")

if IS_VERCEL:
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        _src_state = os.path.join(BUNDLED_DATA_DIR, "pymodel_state.json")
        if os.path.exists(_src_state) and not os.path.exists(STATE_PATH):
            with open(_src_state, "rb") as _rf, open(STATE_PATH, "wb") as _wf:
                _wf.write(_rf.read())
    except Exception:
        pass

MAX_FETCH_BYTES = 1_500_000
MAX_IMAGE_BYTES = 1_200_000
FETCH_TIMEOUT_SECS = 8
MAX_REDIRECTS = 5
MAX_SCAN_FILE_BYTES = 2_000_000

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
    "Mobile & Phone Technician",
    "Laptop & Computer Technician",
    "Delivery Boy & Local Courier",
    "Kooli, Coolie & Daily Helper",
    "Bike & Two-Wheeler Mechanic",
    "Car Mechanic & Breakdown Help",
    "Driver on Demand & Auto/Cab",
    "Packers, Movers & Tempo Shifting",
    "Home Maid, Cook & Babysitter",
    "Laundry, Ironing & Dry Cleaning",
    "Tailor & Alteration Specialist",
    "Inverter, UPS & Solar Technician",
    "Welder, Mason & Civil Works",
    "Gardener, Catering & Event Helper",
]

# Complete baseline corpus covering every built-in D-Zone app feature.
# Future features added to src/components, server.ts (/api/*), or data/*.json are
# discovered and added to feature_registry automatically without editing this file.
CORE_APP_FEATURES: List[Dict[str, Any]] = [
    {
        "featureId": "storefront_catalog",
        "name": "12-Department Storefront & Catalog",
        "domain": "Commerce",
        "components": ["BuyerStorefront.tsx", "ProductDetailModal.tsx", "CartDrawer.tsx", "WishlistDrawer.tsx"],
        "endpoints": ["/api/sellers/scores", "/api/reviews"],
        "dataStores": [],
        "capabilities": [
            "12 flagship product departments",
            "Live search, department filtering & sorting",
            "Wishlist, cart drawer & multi-payment checkout (UPI/Card/COD)",
            "Smart Single-Variant (Free Size for Sarees/Accessories, Standard for Laptops/Appliances) vs Multi-Size stock",
        ],
        "trainingCorpus": (
            "storefront catalog shopping cart wishlist checkout 12 departments product search "
            "groceries mobiles fashion apparel electronics appliances home kitchen beauty furniture sports toys health books "
            "free size saree dupatta standard laptop single variant multi size stock inventory"
        ),
    },
    {
        "featureId": "home_services",
        "name": "Home Services Marketplace & Provider Hub",
        "domain": "Services",
        "components": ["ServiceBuyerView.tsx", "ServiceSupplierDashboard.tsx"],
        "endpoints": ["/api/agent/intake"],
        "dataStores": [],
        "capabilities": [
            "22 verified local & home service categories (Mobile/Laptop Tech, Delivery Boys, Kooli/Coolie, Bike/Car Mechanics, Drivers, Movers, Maids, Tailors, Salon, AC, Electrician & more)",
            "Python Quick-Apply Agent for instant partner onboarding & starter package drafting",
            "Live Rapido-style surrounding map, slot booking, service warranty & provider scheduling",
            "Service supplier dashboard, KYC verification & booking fulfillment",
        ],
        "trainingCorpus": (
            "home services local services mobile technician phone repair laptop computer technician delivery boy rider courier "
            "kooli cooli coolie daily helper labor loading unloading bike mechanic two wheeler puncture car mechanic breakdown "
            "driver auto cab packers movers tempo shifting maid cook babysitter laundry ironing dry cleaning tailor stitching "
            "inverter ups solar welder mason civil works gardener catering event helper salon spa grooming ac appliance repair "
            "cleaning pest control electrician plumber carpenter painting waterproofing ro water purifier smart locks cctv "
            "python apply agent quick onboarding service provider booking warranty slots"
        ),
    },
    {
        "featureId": "conversational_agent",
        "name": "Add with Agent & Public URL Extractor",
        "domain": "Automation",
        "components": ["AddWithAgentModal.tsx"],
        "endpoints": ["/api/agent/intake", "/api/pymodel/extract-url"],
        "dataStores": [],
        "capabilities": [
            "Chat-guided listing creation for Products, Services, Employees & Finance",
            "Automatic Instagram & e-commerce public URL metadata + image extraction",
            "Automatic smart category and Free Size / Standard variant inference",
        ],
        "trainingCorpus": (
            "add with agent chat assistant intake product listing service listing employee onboarding finance entry "
            "instagram url link extract fetch photo image upload auto categorize fill fields"
        ),
    },
    {
        "featureId": "seller_hub",
        "name": "Seller Partner Hub & Payout Settlements",
        "domain": "Seller Operations",
        "components": ["SellerDashboard.tsx", "SellerReturnsTab.tsx", "SellerReviewsScoreTab.tsx"],
        "endpoints": ["/api/delivery/dispatch", "/api/returns", "/api/reviews", "/api/orders/cancellations"],
        "dataStores": [],
        "capabilities": [
            "Seller onboarding, catalog & per-variant stock management",
            "Order confirmation, packing & auto-handoff to Delivery Boy",
            "8% commission ledger, CSV export & UPI/Bank T+2 payout withdrawals",
        ],
        "trainingCorpus": (
            "seller hub dashboard store profile catalog stock restock sku order confirm pack dispatch "
            "gross sales net earnings commission payout settlement bank upi gst csv analytics"
        ),
    },
    {
        "featureId": "assisted_medicines_kirana",
        "name": "Assisted Medicines & Kirana Attachment Orders",
        "domain": "Assisted Commerce",
        "components": ["OrderByAttachmentModal.tsx", "SupportAttachmentViewer.tsx"],
        "endpoints": ["/api/assisted-orders", "/api/assisted-orders/:orderId"],
        "dataStores": ["assisted_orders.json"],
        "capabilities": [
            "Customer uploads medicine prescription or handwritten/PDF kirana item list",
            "Auto-routes to Pharmacy or Kirana support specialist desk",
            "Support agent calls customer to confirm items & pricing, then places order & packs for Delivery Boy",
        ],
        "trainingCorpus": (
            "medicine prescription pharmacy tablet syrup kirana grocery list attachment upload photo pdf "
            "assisted order support call confirm place order specialist desk pack delivery"
        ),
    },
    {
        "featureId": "customer_support_sla",
        "name": "Customer Support Desk & SLA Violation Engine",
        "domain": "Support",
        "components": ["CustomerSupportView.tsx", "EmployeeSupportDesk.tsx"],
        "endpoints": ["/api/support/tickets", "/api/support/tickets/:ticketId"],
        "dataStores": ["support_tickets.json"],
        "capabilities": [
            "Customer ticket raising with category, priority & file attachments",
            "Automated SLA response/resolution deadlines & live SLA breach detection",
            "Employee assignment, escalation, conversation replies & resolution workflow",
        ],
        "trainingCorpus": (
            "customer support ticket helpdesk issue complaint escalation sla violation breach overdue "
            "response time resolution priority urgent high medium low open in progress resolved closed"
        ),
    },
    {
        "featureId": "delivery_boy_dispatch",
        "name": "Employee Delivery Boy Dispatch Pipeline",
        "domain": "Logistics",
        "components": ["EmployeeDeliveryDesk.tsx", "EmployeePortal.tsx"],
        "endpoints": ["/api/delivery/dispatch", "/api/delivery/dispatches", "/api/delivery/dispatches/:dispatchId"],
        "dataStores": ["delivery_dispatches.json"],
        "capabilities": [
            "Automatic routing of every packed Marketplace, Assisted, Return Pickup & Replacement parcel",
            "3-step rider workflow: 1. Picked -> 2. Taken (Out for Delivery) -> 3. Delivered",
            "Automatic live status sync to both Seller and Buyer dashboards + COD alert",
        ],
        "trainingCorpus": (
            "delivery boy rider dispatch parcel packed ready for pickup picked taken out for delivery delivered "
            "tracking awb cod cash on delivery handover note logistics shipment return pickup replacement delivery"
        ),
    },
    {
        "featureId": "reviews_seller_score",
        "name": "Customer Reviews & Automated Seller Score",
        "domain": "Trust & Reputation",
        "components": ["WriteReviewModal.tsx", "SellerReviewsScoreTab.tsx", "ProductDetailModal.tsx"],
        "endpoints": ["/api/reviews", "/api/reviews/:reviewId/reply", "/api/sellers/scores"],
        "dataStores": ["customer_reviews.json"],
        "capabilities": [
            "Verified 1-5 star ratings and comments on delivered or cancelled orders",
            "Automated 0-100 Seller Score, tiering (Top Rated / Trusted / Growing / Needs Improvement), 5-1 star breakdown",
            "Public seller responses & cancellation reason auto-reply integration",
        ],
        "trainingCorpus": (
            "customer review rating stars 5 star feedback seller score reputation leaderboard tier "
            "top rated trusted verified buyer comment seller reply sentiment positive negative"
        ),
    },
    {
        "featureId": "refunds_replacements",
        "name": "Refund & Replacement Order Management",
        "domain": "Post-Order",
        "components": ["ReturnReplaceModal.tsx", "SellerReturnsTab.tsx", "BuyerAccountView.tsx"],
        "endpoints": ["/api/returns", "/api/returns/:requestId"],
        "dataStores": ["return_requests.json"],
        "capabilities": [
            "Buyer Refund (REF-...) and Replacement (RPL-...) requests on delivered orders",
            "Seller approval triggers Delivery Boy return pickup automatically",
            "Packed replacements route to Delivery Boy and auto-complete on delivery",
        ],
        "trainingCorpus": (
            "refund replacement return order exchange defective damaged wrong size wrong item "
            "pickup scheduled picked up replacement packed refund completed upi original payment"
        ),
    },
    {
        "featureId": "cancellations_auto_reply",
        "name": "Mandatory Cancellation Reasons & Review Auto-Reply",
        "domain": "Accountability",
        "components": ["CancelOrderModal.tsx", "BuyerAccountView.tsx", "SellerDashboard.tsx"],
        "endpoints": ["/api/orders/cancellations"],
        "dataStores": ["order_cancellations.json"],
        "capabilities": [
            "Mandatory reason category + detailed explanation whenever Buyer or Seller cancels an order",
            "Displayed transparently on cancelled orders for both parties",
            "Automatically attached as an official Auto-Reply comment when a customer reviews that cancelled order",
        ],
        "trainingCorpus": (
            "cancel order cancellation reason buyer cancelled seller cancelled out of stock quality check "
            "changed mind auto reply review comment official explanation accountability"
        ),
    },
    {
        "featureId": "admin_employee_rbac",
        "name": "Admin Command Center, Finance & Staff RBAC",
        "domain": "Governance",
        "components": ["AdminDashboard.tsx", "EmployeePortal.tsx", "RoleSelectorScreen.tsx"],
        "endpoints": ["/api/access/me", "/api/access/admins", "/api/access/sync-employees"],
        "dataStores": ["access_registry.json"],
        "capabilities": [
            "Strict role-based access gating Admin & Employee portals from normal buyers/sellers",
            "Multi-admin email grants, employee directory sync & payroll/finance ledger",
            "Platform-wide revenue, orders, sellers & operational oversight",
        ],
        "trainingCorpus": (
            "admin command center employee portal rbac access control grant admin email staff directory "
            "finance ledger revenue expense payroll operations governance oversight"
        ),
    },
    {
        "featureId": "internal_python_ml",
        "name": "Internal Python ML & Auto-Training Hub",
        "domain": "Intelligence",
        "components": ["InternalPythonModelPanel.tsx"],
        "endpoints": [
            "/api/pymodel/status",
            "/api/pymodel/ask",
            "/api/pymodel/teach",
            "/api/pymodel/signal",
            "/api/pymodel/extract-url",
            "/api/pymodel/sync-features",
        ],
        "dataStores": ["pymodel_state.json"],
        "capabilities": [
            "Online Multinomial Naive Bayes + TF-IDF category & feature intelligence",
            "Automatic future feature discovery across components, API routes & data stores",
            "Real-time auto-training from searches, suggestions, feedback & operational events",
        ],
        "trainingCorpus": (
            "python ml model auto train machine learning epochs vocabulary naive bayes tf-idf "
            "feature discovery auto sync rules analytics search trends feedback sentiment"
        ),
    },
]

# Bootstrap domain priors for product & service classification
SEED_CATEGORY_DOCS: Dict[str, List[str]] = {
    "Groceries & Essentials": [
        "organic basmati rice atta flour dal oil spice tea coffee sugar salt biscuits snacks grocery kirana pack kg gram ml litre",
    ],
    "Mobiles & Tablets": [
        "smartphone 5g mobile phone iphone galaxy pixel tablet ipad android ram storage 128gb 256gb 512gb dual sim charger",
    ],
    "Apparel & Fashion": [
        "kurta saree dupatta lehenga shirt tshirt jeans dress jacket blazer trouser denim cotton silk linen wear clothing fashion men women ethnic",
    ],
    "Electronics & Audio": [
        "earbuds headphones speaker bluetooth laptop macbook smartwatch powerbank keyboard mouse camera wireless anc audio electronics usb",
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
        "medicine prescription pharmacy tablet capsule syrup protein whey vitamin supplement thermometer oximeter blood pressure monitor ayurvedic immunity toothbrush wellness health",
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
    "Mobile & Phone Technician": [
        "mobile technician phone repair screen glass display crack battery replacement charging port mic speaker motherboard software unlock iphone android samsung vivo oppo redmi oneplus smartphone repair",
    ],
    "Laptop & Computer Technician": [
        "laptop technician computer pc desktop repair macbook windows os format install ssd ram upgrade keyboard hinge screen wifi router printer networking it support hardware software",
    ],
    "Delivery Boy & Local Courier": [
        "delivery boy delivery partner rider local courier parcel pickup drop kirana grocery food medicine express biker dispatch runner hyperlocal delivery",
    ],
    "Kooli, Coolie & Daily Helper": [
        "kooli cooli coolie hamali daily helper daily wage labour labor mazdoor loading unloading luggage shifting heavy lifting warehouse helper construction helper porter",
    ],
    "Bike & Two-Wheeler Mechanic": [
        "bike mechanic two wheeler scooty scooter activa motorcycle pulsar bullet puncture tyre tube battery jumpstart oil change brake clutch chain engine roadside breakdown servicing",
    ],
    "Car Mechanic & Breakdown Help": [
        "car mechanic four wheeler auto breakdown jumpstart car battery puncture towing car ac servicing oil change denting painting car wash detailing",
    ],
    "Driver on Demand & Auto/Cab": [
        "driver on demand acting driver personal car driver hourly outstation airport drop auto rickshaw cab taxi chauffeur local trip",
    ],
    "Packers, Movers & Tempo Shifting": [
        "packers movers tempo mini truck tata ace house shifting home relocation office move furniture transport luggage shifting",
    ],
    "Home Maid, Cook & Babysitter": [
        "home maid housemaid bai sweeping mopping utensils cook home chef tiffin babysitter nanny elder care patient caretaker domestic help",
    ],
    "Laundry, Ironing & Dry Cleaning": [
        "laundry dhobi ironing steam press dry cleaning wash fold saree roll press curtain carpet stain removal clothes press",
    ],
    "Tailor & Alteration Specialist": [
        "tailor stitching blouse cutting fall pico suit salwar pant alteration zip change boutique dress fitting home measurement",
    ],
    "Inverter, UPS & Solar Technician": [
        "inverter ups battery wiring power backup solar panel installation servicing stabilizer generator voltage repair",
    ],
    "Welder, Mason & Civil Works": [
        "welder grill gate fabrication iron welding mason mistri brick plaster tile fixing flooring waterproofing civil repair construction",
    ],
    "Gardener, Catering & Event Helper": [
        "gardener mali lawn grass cutting plant trimming terrace garden catering cook server event helper tent decoration pandit puja",
    ],
}

POSITIVE_WORDS = {
    "great", "good", "love", "fast", "awesome", "excellent", "helpful", "clean", "best",
    "smooth", "easy", "nice", "perfect", "reliable", "quick", "happy", "amazing", "like",
    "resolved", "delivered", "fresh", "authentic", "quality", "satisfied",
}
NEGATIVE_WORDS = {
    "bad", "slow", "broken", "bug", "error", "issue", "problem", "late", "missing", "hard",
    "confusing", "expensive", "damaged", "delay", "worst", "hate", "fail", "crash", "poor",
    "defective", "breached", "violation", "cancelled", "wrong", "refund", "stuck", "expired",
}

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "your", "have", "are", "was", "were",
    "will", "can", "all", "not", "but", "you", "our", "out", "into", "about", "what", "when",
    "where", "how", "why", "who", "please", "want", "need", "make", "give", "show", "get",
}

PII_FIELD_SUBSTRINGS = (
    "email", "phone", "address", "postal", "pincode", "password", "secret", "token",
    "upi", "ifsc", "account", "gst", "card", "cvv", "base64", "dataurl", "attachment",
)


def now_utc_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def tokenize(text: str) -> List[str]:
    cleaned = re.sub(r"[^a-z0-9]+", " ", (text or "").lower())
    return [tok for tok in cleaned.split() if len(tok) >= 2 and tok not in STOPWORDS]


def slugify_feature_id(raw: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", (raw or "").lower()).strip("_")
    return slug[:48] or "general_feature"


def humanize_identifier(raw: str) -> str:
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", raw or "")
    spaced = re.sub(r"[_\-/\.]+", " ", spaced)
    words = [w for w in spaced.split() if w.lower() not in ("tsx", "ts", "json", "api")]
    return " ".join(w.capitalize() for w in words).strip() or "Custom Feature"


def is_safe_confined_path(target_path: str, allowed_root: str) -> bool:
    real_root = os.path.realpath(allowed_root)
    real_target = os.path.realpath(target_path)
    return real_target == real_root or real_target.startswith(real_root + os.sep)


def safe_read_json_list_or_dict(file_path: str) -> Any:
    if not is_safe_confined_path(file_path, DATA_DIR):
        return None
    if not os.path.isfile(file_path):
        return None
    try:
        if os.path.getsize(file_path) > MAX_SCAN_FILE_BYTES:
            return None
        with open(file_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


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
        "version": 2,
        "trained_epochs": 1,
        "total_events": 0,
        "last_trained_at": now_utc_iso(),
        "doc_counts": doc_counts,
        "word_counts": word_counts,
        "vocab": vocab,
        "feature_doc_counts": {},
        "feature_word_counts": {},
        "feature_vocab": {},
        "feature_registry": {},
        "feature_fingerprint": "",
        "last_feature_sync_at": "",
        "auto_discovered_count": 0,
        "ops_snapshot_metrics": {},
        "search_counts": {},
        "activity_counts": {},
        "category_interest": {},
        "suggestions": [],
        "feedback": [],
        "learned_rules": [],
        "url_history": [],
        "recent_feature_events": [],
        "sentiment_totals": {"positive": 0, "neutral": 0, "negative": 0},
    }


def ensure_state_schema(st: Dict[str, Any]) -> Dict[str, Any]:
    base = default_state()
    for k, v in base.items():
        if k not in st:
            st[k] = v
    st["version"] = 2
    return st


def load_state() -> Dict[str, Any]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(STATE_PATH):
        st = default_state()
        sync_all_app_features(st, force=True)
        save_state(st)
        return st
    try:
        with open(STATE_PATH, "r", encoding="utf-8") as f:
            st = json.load(f)
        if not isinstance(st, dict) or "word_counts" not in st:
            st = default_state()
        st = ensure_state_schema(st)
        # Auto-detect any newly added components, API routes, or operational data updates!
        if sync_all_app_features(st, force=False):
            save_state(st)
        return st
    except Exception:
        st = default_state()
        sync_all_app_features(st, force=True)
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

    w = max(1, int(weight))
    doc_counts[category] = int(doc_counts.get(category, 0)) + w
    cat_wc = word_counts.setdefault(category, {})
    for tok in toks:
        cat_wc[tok] = int(cat_wc.get(tok, 0)) + w
        vocab[tok] = int(vocab.get(tok, 0)) + w


def train_feature_document(
    state: Dict[str, Any],
    feature_id: str,
    text: str,
    weight: int = 1,
) -> None:
    fid = slugify_feature_id(feature_id)
    toks = tokenize(text)
    if not toks:
        return
    f_docs = state.setdefault("feature_doc_counts", {})
    f_words = state.setdefault("feature_word_counts", {})
    f_vocab = state.setdefault("feature_vocab", {})

    w = max(1, int(weight))
    f_docs[fid] = int(f_docs.get(fid, 0)) + w
    fw = f_words.setdefault(fid, {})
    for tok in toks:
        fw[tok] = int(fw.get(tok, 0)) + w
        f_vocab[tok] = int(f_vocab.get(tok, 0)) + w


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

    max_log = max(log_scores.values())
    exps = {c: math.exp(s - max_log) for c, s in log_scores.items()}
    exp_sum = sum(exps.values()) or 1.0
    probs = sorted(((c, round(v / exp_sum, 4)) for c, v in exps.items()), key=lambda x: x[1], reverse=True)
    best_cat, best_prob = probs[0]
    return best_cat, best_prob, probs[:3]


def classify_feature(state: Dict[str, Any], text: str) -> Tuple[str, float, List[Tuple[str, float]]]:
    toks = tokenize(text)
    f_docs: Dict[str, int] = state.get("feature_doc_counts", {})
    f_words: Dict[str, Dict[str, int]] = state.get("feature_word_counts", {})
    candidates = list(f_docs.keys())
    if not candidates:
        return "storefront_catalog", 0.5, [("storefront_catalog", 0.5)]

    vocab_size = max(1, len(state.get("feature_vocab", {})))
    total_docs = sum(max(1, int(f_docs.get(c, 1))) for c in candidates)
    log_scores: Dict[str, float] = {}

    for fid in candidates:
        prior = math.log(max(1, int(f_docs.get(fid, 1))) / total_docs)
        fw = f_words.get(fid, {})
        total_w = sum(fw.values())
        denom = total_w + vocab_size
        score = prior
        for tok in toks:
            score += math.log((int(fw.get(tok, 0)) + 1.0) / denom)
        log_scores[fid] = score

    max_log = max(log_scores.values())
    exps = {c: math.exp(s - max_log) for c, s in log_scores.items()}
    exp_sum = sum(exps.values()) or 1.0
    probs = sorted(((c, round(v / exp_sum, 4)) for c, v in exps.items()), key=lambda x: x[1], reverse=True)
    return probs[0][0], probs[0][1], probs[:3]


# ==================== AUTOMATIC FULL-APP & FUTURE FEATURE DISCOVERY ====================

def compute_app_fingerprint() -> str:
    """Fast deterministic fingerprint of all UI components, API routes, and operational JSON stores."""
    parts: List[str] = ["v2"]

    if os.path.isdir(COMPONENTS_DIR) and is_safe_confined_path(COMPONENTS_DIR, BASE_DIR):
        for fname in sorted(os.listdir(COMPONENTS_DIR)):
            if fname.endswith(".tsx"):
                fpath = os.path.join(COMPONENTS_DIR, fname)
                try:
                    st = os.stat(fpath)
                    parts.append(f"c:{fname}:{int(st.st_mtime)}:{st.st_size}")
                except OSError:
                    continue

    if os.path.isfile(SERVER_FILE_PATH) and is_safe_confined_path(SERVER_FILE_PATH, BASE_DIR):
        try:
            st = os.stat(SERVER_FILE_PATH)
            parts.append(f"s:server.ts:{int(st.st_mtime)}:{st.st_size}")
        except OSError:
            pass

    if os.path.isdir(DATA_DIR) and is_safe_confined_path(DATA_DIR, BASE_DIR):
        for fname in sorted(os.listdir(DATA_DIR)):
            if not fname.endswith(".json") or fname == "pymodel_state.json":
                continue
            fpath = os.path.join(DATA_DIR, fname)
            try:
                st = os.stat(fpath)
                parts.append(f"d:{fname}:{int(st.st_mtime)}:{st.st_size}")
            except OSError:
                continue

    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:24]


def scan_server_api_routes() -> Dict[str, List[str]]:
    """Read-only regex scan of server.ts to discover all /api/* routes grouped by feature prefix."""
    grouped: Dict[str, List[str]] = {}
    if not os.path.isfile(SERVER_FILE_PATH) or not is_safe_confined_path(SERVER_FILE_PATH, BASE_DIR):
        return grouped
    try:
        with open(SERVER_FILE_PATH, "r", encoding="utf-8", errors="ignore") as f:
            src = f.read(MAX_SCAN_FILE_BYTES)
    except Exception:
        return grouped

    pattern = re.compile(r"""app\.(get|post|put|patch|delete)\(\s*['"](/api/[^'"]+)['"]""", re.IGNORECASE)
    for method, route in pattern.findall(src):
        segs = [s for s in route.split("/") if s]
        if len(segs) < 2:
            continue
        group_key = slugify_feature_id(segs[1])
        label = f"{method.upper()} {route}"
        arr = grouped.setdefault(group_key, [])
        if label not in arr:
            arr.append(label)
    return grouped


def extract_non_pii_text_from_record(rec: Any) -> str:
    """Safely extracts non-PII domain words from arbitrary future JSON store records."""
    if not isinstance(rec, dict):
        return ""
    tokens_out: List[str] = []
    for k, v in rec.items():
        kl = str(k).lower()
        if any(pii in kl for pii in PII_FIELD_SUBSTRINGS):
            continue
        if isinstance(v, str):
            val = v.strip()
            if val and not val.startswith("data:") and len(val) <= 220 and "@" not in val:
                tokens_out.append(val)
        elif isinstance(v, (int, float)) and kl in ("rating", "quantity", "priority"):
            tokens_out.append(f"{kl} {v}")
    return " ".join(tokens_out)[:450]


def scan_component_keywords(component_filename: str) -> Tuple[str, List[str]]:
    """Extracts safe UI headings/labels from a React component to train on newly added UI features."""
    fpath = os.path.join(COMPONENTS_DIR, component_filename)
    if not is_safe_confined_path(fpath, COMPONENTS_DIR) or not os.path.isfile(fpath):
        return humanize_identifier(component_filename), []
    try:
        with open(fpath, "r", encoding="utf-8", errors="ignore") as f:
            src = f.read(180_000)
    except Exception:
        return humanize_identifier(component_filename), []

    headings = re.findall(r"<h[1-3][^>]*>\s*([^<{]{3,80})\s*</h[1-3]>", src)
    clean_headings = []
    for h in headings:
        h_clean = " ".join(html.unescape(h).split()).strip()
        if len(h_clean) >= 3 and h_clean not in clean_headings:
            clean_headings.append(h_clean)
        if len(clean_headings) >= 5:
            break

    title = clean_headings[0] if clean_headings else humanize_identifier(component_filename)
    return title, clean_headings


def collect_live_operational_metrics() -> Dict[str, Any]:
    """Reads all operational data/*.json stores safely (PII-free) for training & live ML reports."""
    metrics: Dict[str, Any] = {
        "support": {"total": 0, "open": 0, "resolved": 0, "slaBreached": 0, "byCategory": {}, "texts": []},
        "assisted": {"total": 0, "medicines": 0, "kirana": 0, "awaitingCall": 0, "packed": 0, "delivered": 0, "texts": []},
        "delivery": {"total": 0, "readyForPickup": 0, "picked": 0, "taken": 0, "delivered": 0, "returnPickups": 0, "replacements": 0, "texts": []},
        "reviews": {"total": 0, "avgRating": 0.0, "autoReplied": 0, "sellerCount": 0, "topSellers": [], "texts": []},
        "returns": {"total": 0, "refunds": 0, "replacements": 0, "open": 0, "completed": 0, "topReasons": {}, "texts": []},
        "cancellations": {"total": 0, "byBuyer": 0, "bySeller": 0, "topReasons": {}, "texts": []},
        "access": {"adminsCount": 0, "employeesCount": 0},
        "customStores": {},
    }

    # 1. Support Tickets & SLA Violations
    tickets = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "support_tickets.json"))
    if isinstance(tickets, list):
        now_ms = int(time.time() * 1000)
        by_cat: Counter = Counter()
        for t in tickets:
            if not isinstance(t, dict):
                continue
            metrics["support"]["total"] += 1
            st = str(t.get("status") or "open").lower()
            if st in ("resolved", "closed"):
                metrics["support"]["resolved"] += 1
            else:
                metrics["support"]["open"] += 1
            breached = bool(t.get("slaBreached"))
            due_str = str(t.get("slaDueAt") or "")
            if not breached and st not in ("resolved", "closed") and due_str:
                try:
                    # ISO check
                    t_due = time.mktime(time.strptime(due_str[:19], "%Y-%m-%dT%H:%M:%S")) * 1000
                    if now_ms > t_due:
                        breached = True
                except Exception:
                    pass
            if breached:
                metrics["support"]["slaBreached"] += 1
            cat = str(t.get("category") or "General").strip()
            by_cat[cat] += 1
            subj = str(t.get("subject") or "").strip()[:140]
            if subj:
                metrics["support"]["texts"].append(f"{cat} {st} {subj}")
        metrics["support"]["byCategory"] = dict(by_cat.most_common(6))

    # 2. Assisted Medicines & Kirana Orders
    assisted = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "assisted_orders.json"))
    if isinstance(assisted, list):
        for ao in assisted:
            if not isinstance(ao, dict):
                continue
            metrics["assisted"]["total"] += 1
            desk = str(ao.get("desk") or "kirana").lower()
            if desk == "medicines":
                metrics["assisted"]["medicines"] += 1
            else:
                metrics["assisted"]["kirana"] += 1
            st = str(ao.get("status") or "").lower()
            if st in ("submitted", "awaiting_call", "called_pending_confirmation"):
                metrics["assisted"]["awaitingCall"] += 1
            elif st == "packed":
                metrics["assisted"]["packed"] += 1
            elif st == "delivered":
                metrics["assisted"]["delivered"] += 1
            items = ao.get("items") if isinstance(ao.get("items"), list) else []
            item_names = " ".join(str(i.get("name") or "") for i in items[:8] if isinstance(i, dict))
            metrics["assisted"]["texts"].append(f"{desk} {st} {item_names}".strip())

    # 3. Delivery Boy Dispatches
    dispatches = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "delivery_dispatches.json"))
    if isinstance(dispatches, list):
        for d in dispatches:
            if not isinstance(d, dict):
                continue
            metrics["delivery"]["total"] += 1
            stage = str(d.get("stage") or "ready_for_pickup").lower()
            if stage == "ready_for_pickup":
                metrics["delivery"]["readyForPickup"] += 1
            elif stage == "picked":
                metrics["delivery"]["picked"] += 1
            elif stage == "taken":
                metrics["delivery"]["taken"] += 1
            elif stage == "delivered":
                metrics["delivery"]["delivered"] += 1
            src = str(d.get("sourceType") or "marketplace").lower()
            if src == "return_pickup":
                metrics["delivery"]["returnPickups"] += 1
            elif src == "replacement":
                metrics["delivery"]["replacements"] += 1
            title = str(d.get("productTitle") or "").strip()[:120]
            metrics["delivery"]["texts"].append(f"{src} {stage} {title}".strip())

    # 4. Customer Reviews & Seller Score Summary
    reviews = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "customer_reviews.json"))
    if isinstance(reviews, list):
        rating_sum = 0
        seller_ratings: Dict[str, List[int]] = {}
        seller_names: Dict[str, str] = {}
        for r in reviews:
            if not isinstance(r, dict):
                continue
            metrics["reviews"]["total"] += 1
            rt = int(r.get("rating") or 5)
            rating_sum += rt
            sid = str(r.get("sellerId") or "")
            sname = str(r.get("storeName") or "Seller")
            if sid:
                seller_ratings.setdefault(sid, []).append(rt)
                seller_names[sid] = sname
            cmts = r.get("comments") if isinstance(r.get("comments"), list) else []
            if any(isinstance(c, dict) and c.get("isAutoReply") for c in cmts):
                metrics["reviews"]["autoReplied"] += 1
            txt = f"{r.get('productTitle', '')} {r.get('title', '')} {r.get('comment', '')}".strip()[:220]
            if txt:
                metrics["reviews"]["texts"].append(txt)
        if metrics["reviews"]["total"] > 0:
            metrics["reviews"]["avgRating"] = round(rating_sum / metrics["reviews"]["total"], 2)
        metrics["reviews"]["sellerCount"] = len(seller_ratings)
        ranked = []
        for sid, rlist in seller_ratings.items():
            avg = sum(rlist) / len(rlist)
            pos = sum(1 for x in rlist if x >= 4) / len(rlist)
            score = max(0, min(100, round((avg / 5.0) * 75 + pos * 25)))
            ranked.append({"storeName": seller_names.get(sid, sid), "score": score, "avgRating": round(avg, 2), "reviews": len(rlist)})
        ranked.sort(key=lambda x: (x["score"], x["reviews"]), reverse=True)
        metrics["reviews"]["topSellers"] = ranked[:5]

    # 5. Refunds & Replacements
    returns = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "return_requests.json"))
    if isinstance(returns, list):
        reason_c: Counter = Counter()
        for rr in returns:
            if not isinstance(rr, dict):
                continue
            metrics["returns"]["total"] += 1
            rtype = str(rr.get("type") or "refund").lower()
            if rtype == "replacement":
                metrics["returns"]["replacements"] += 1
            else:
                metrics["returns"]["refunds"] += 1
            st = str(rr.get("status") or "requested").lower()
            if st == "completed":
                metrics["returns"]["completed"] += 1
            elif st != "rejected":
                metrics["returns"]["open"] += 1
            rc = str(rr.get("reasonCategory") or "Other").strip()
            reason_c[rc] += 1
            metrics["returns"]["texts"].append(f"{rtype} {st} {rc} {rr.get('productTitle', '')}".strip()[:200])
        metrics["returns"]["topReasons"] = dict(reason_c.most_common(5))

    # 6. Order Cancellations
    cancels = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "order_cancellations.json"))
    if isinstance(cancels, list):
        reason_c2: Counter = Counter()
        for c in cancels:
            if not isinstance(c, dict):
                continue
            metrics["cancellations"]["total"] += 1
            actor = str(c.get("cancelledBy") or "buyer").lower()
            if actor == "seller":
                metrics["cancellations"]["bySeller"] += 1
            else:
                metrics["cancellations"]["byBuyer"] += 1
            rc = str(c.get("reasonCategory") or "Other").strip()
            reason_c2[rc] += 1
            metrics["cancellations"]["texts"].append(f"cancelled by {actor} {rc} {c.get('reasonDetail', '')}".strip()[:200])
        metrics["cancellations"]["topReasons"] = dict(reason_c2.most_common(5))

    # 7. Access Registry (counts ONLY — never exposes emails/PII)
    reg = safe_read_json_list_or_dict(os.path.join(DATA_DIR, "access_registry.json"))
    if isinstance(reg, dict):
        metrics["access"]["adminsCount"] = len(reg.get("adminEmails") or [])
        metrics["access"]["employeesCount"] = len(reg.get("employees") or [])

    # 8. Future Auto-Discovered Data Stores inside data/*.json!
    known_stores = {
        "pymodel_state.json",
        "support_tickets.json",
        "assisted_orders.json",
        "delivery_dispatches.json",
        "customer_reviews.json",
        "return_requests.json",
        "order_cancellations.json",
        "access_registry.json",
    }
    if os.path.isdir(DATA_DIR) and is_safe_confined_path(DATA_DIR, BASE_DIR):
        for fname in sorted(os.listdir(DATA_DIR)):
            if not fname.endswith(".json") or fname in known_stores:
                continue
            raw = safe_read_json_list_or_dict(os.path.join(DATA_DIR, fname))
            records = raw if isinstance(raw, list) else ([raw] if isinstance(raw, dict) else [])
            sample_texts = [extract_non_pii_text_from_record(rec) for rec in records[:40]]
            sample_texts = [s for s in sample_texts if s]
            metrics["customStores"][fname] = {
                "recordCount": len(records),
                "sampleTexts": sample_texts[:25],
            }

    return metrics


def sync_all_app_features(state: Dict[str, Any], force: bool = False) -> bool:
    """
    Trains the Python ML model across ALL current app features AND automatically
    discovers & trains on any newly added React components, /api/* routes, or data/*.json stores.
    Returns True if retraining ran (state changed), False if already up to date.
    """
    current_fp = compute_app_fingerprint()
    if not force and state.get("feature_fingerprint") == current_fp and state.get("feature_registry"):
        return False

    now_iso = now_utc_iso()
    registry: Dict[str, Dict[str, Any]] = state.setdefault("feature_registry", {})
    # Rebuild feature classifier cleanly on full sync so weights stay balanced and drift-free
    state["feature_doc_counts"] = {}
    state["feature_word_counts"] = {}
    state["feature_vocab"] = {}

    known_components = set()
    known_api_groups = {
        "pymodel", "access", "agent", "support", "assisted_orders",
        "delivery", "reviews", "sellers", "returns", "orders",
    }

    # 1. Register & train every built-in D-Zone app feature
    for spec in CORE_APP_FEATURES:
        fid = spec["featureId"]
        for c in spec.get("components", []):
            known_components.add(c)
        prev = registry.get(fid, {})
        samples = max(int(prev.get("runtimeEvents", 0)), 0)
        entry = {
            "featureId": fid,
            "name": spec["name"],
            "domain": spec["domain"],
            "source": "core_app_feature",
            "components": list(spec.get("components", [])),
            "endpoints": list(spec.get("endpoints", [])),
            "dataStores": list(spec.get("dataStores", [])),
            "capabilities": list(spec.get("capabilities", [])),
            "runtimeEvents": samples,
            "trainedSamples": 1 + samples,
            "lastTrainedAt": now_iso,
            "autoDiscovered": False,
        }
        registry[fid] = entry
        corpus = " ".join([
            spec["name"],
            spec["domain"],
            " ".join(spec.get("capabilities", [])),
            spec.get("trainingCorpus", ""),
        ])
        train_feature_document(state, fid, corpus, weight=3)

    # 2. Auto-discover ANY newly added React feature components in src/components/*.tsx
    infra_components = {
        "AuthModal.tsx", "ErrorBoundary.tsx", "GlossySurface.tsx",
        "MobileBottomNav.tsx", "Navbar.tsx", "SmartImage.tsx",
    }
    auto_discovered_total = 0

    if os.path.isdir(COMPONENTS_DIR) and is_safe_confined_path(COMPONENTS_DIR, BASE_DIR):
        for fname in sorted(os.listdir(COMPONENTS_DIR)):
            if not fname.endswith(".tsx") or fname in known_components or fname in infra_components:
                continue
            fid = "ui_" + slugify_feature_id(fname[:-4])
            title, headings = scan_component_keywords(fname)
            prev = registry.get(fid, {})
            runtime_ev = int(prev.get("runtimeEvents", 0))
            registry[fid] = {
                "featureId": fid,
                "name": title,
                "domain": "Auto-Discovered UI Feature",
                "source": "auto_discovered_component",
                "components": [fname],
                "endpoints": prev.get("endpoints", []),
                "dataStores": prev.get("dataStores", []),
                "capabilities": headings or [f"Auto-discovered module from {fname}"],
                "runtimeEvents": runtime_ev,
                "trainedSamples": 1 + runtime_ev,
                "lastTrainedAt": now_iso,
                "autoDiscovered": True,
            }
            train_feature_document(state, fid, f"{title} {fname} {' '.join(headings)}", weight=2)
            auto_discovered_total += 1

    # 3. Auto-discover ANY newly added Express /api/* route groups in server.ts
    api_groups = scan_server_api_routes()
    for group_key, routes in api_groups.items():
        if group_key in known_api_groups:
            continue
        fid = "api_" + slugify_feature_id(group_key)
        nice_name = f"{humanize_identifier(group_key)} Service API"
        prev = registry.get(fid, {})
        runtime_ev = int(prev.get("runtimeEvents", 0))
        registry[fid] = {
            "featureId": fid,
            "name": nice_name,
            "domain": "Auto-Discovered API Feature",
            "source": "auto_discovered_api",
            "components": prev.get("components", []),
            "endpoints": routes[:12],
            "dataStores": prev.get("dataStores", []),
            "capabilities": [f"Auto-discovered endpoint: {r}" for r in routes[:4]],
            "runtimeEvents": runtime_ev,
            "trainedSamples": len(routes) + runtime_ev,
            "lastTrainedAt": now_iso,
            "autoDiscovered": True,
        }
        train_feature_document(state, fid, f"{nice_name} {' '.join(routes)}", weight=2)
        auto_discovered_total += 1

    # 4. Ingest live non-PII operational telemetry from ALL data/*.json stores
    ops = collect_live_operational_metrics()
    state["ops_snapshot_metrics"] = {
        "support": {k: v for k, v in ops["support"].items() if k != "texts"},
        "assisted": {k: v for k, v in ops["assisted"].items() if k != "texts"},
        "delivery": {k: v for k, v in ops["delivery"].items() if k != "texts"},
        "reviews": {k: v for k, v in ops["reviews"].items() if k != "texts"},
        "returns": {k: v for k, v in ops["returns"].items() if k != "texts"},
        "cancellations": {k: v for k, v in ops["cancellations"].items() if k != "texts"},
        "access": ops["access"],
        "customStoresCount": len(ops["customStores"]),
    }

    # Train feature weights on live operational samples
    ops_feature_map = [
        ("customer_support_sla", ops["support"]["texts"], ops["support"]["total"]),
        ("assisted_medicines_kirana", ops["assisted"]["texts"], ops["assisted"]["total"]),
        ("delivery_boy_dispatch", ops["delivery"]["texts"], ops["delivery"]["total"]),
        ("reviews_seller_score", ops["reviews"]["texts"], ops["reviews"]["total"]),
        ("refunds_replacements", ops["returns"]["texts"], ops["returns"]["total"]),
        ("cancellations_auto_reply", ops["cancellations"]["texts"], ops["cancellations"]["total"]),
    ]
    for fid, sample_texts, rec_count in ops_feature_map:
        if fid in registry:
            registry[fid]["trainedSamples"] = max(1, registry[fid].get("runtimeEvents", 0) + 1 + rec_count)
        for txt in sample_texts[:40]:
            train_feature_document(state, fid, txt, weight=1)

    # Auto-discover & train on ANY future custom data/*.json stores!
    for fname, store_info in ops["customStores"].items():
        fid = "data_" + slugify_feature_id(fname[:-5])
        nice_name = f"{humanize_identifier(fname[:-5])} Data Feature"
        prev = registry.get(fid, {})
        runtime_ev = int(prev.get("runtimeEvents", 0))
        rec_count = int(store_info.get("recordCount", 0))
        registry[fid] = {
            "featureId": fid,
            "name": nice_name,
            "domain": "Auto-Discovered Data Feature",
            "source": "auto_discovered_datastore",
            "components": prev.get("components", []),
            "endpoints": prev.get("endpoints", []),
            "dataStores": [fname],
            "capabilities": [f"Auto-trained from {rec_count} live records in {fname}"],
            "runtimeEvents": runtime_ev,
            "trainedSamples": 1 + rec_count + runtime_ev,
            "lastTrainedAt": now_iso,
            "autoDiscovered": True,
        }
        train_feature_document(state, fid, f"{nice_name} {fname}", weight=2)
        for txt in store_info.get("sampleTexts", []):
            train_feature_document(state, fid, txt, weight=1)
        auto_discovered_total += 1

    # Re-apply any runtime-discovered features from recent_feature_events
    for ev in state.get("recent_feature_events", [])[-60:]:
        fid = slugify_feature_id(str(ev.get("featureId") or ""))
        if fid and fid in registry:
            train_feature_document(state, fid, str(ev.get("summary") or ""), weight=1)

    state["feature_fingerprint"] = current_fp
    state["last_feature_sync_at"] = now_iso
    state["auto_discovered_count"] = auto_discovered_total
    state["trained_epochs"] = int(state.get("trained_epochs", 1)) + 1
    state["last_trained_at"] = now_iso
    return True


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


def parse_instagram_metadata(meta: Dict[str, str], final_url: str) -> Dict[str, Any]:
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

    m_title = re.match(r'^(.+?)\s+on\s+Instagram:\s*["“](.+?)["”]?\s*$', og_title, re.DOTALL)
    if m_title:
        brand = m_title.group(1).strip()
        caption = m_title.group(2).strip()
    else:
        m_prof = re.match(r"^(.+?)\s*\(@([a-zA-Z0-9._]+)\)\s*[•\-|]\s*Instagram", og_title)
        if m_prof:
            brand = m_prof.group(1).strip() or m_prof.group(2).strip()
        elif " on instagram" in lower_title:
            brand = re.split(r"\s+on\s+instagram", og_title, flags=re.IGNORECASE)[0].strip()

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

    if not brand:
        m_handle = re.search(r"instagram\.com/([a-zA-Z0-9._]+)/(?:p|reel|reels|tv)/", og_url)
        if m_handle and m_handle.group(1).lower() not in ("p", "reel", "reels", "tv", "share"):
            brand = m_handle.group(1)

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

    if not login_wall and extracted.get("title"):
        train_nb_document(
            state,
            predicted_category,
            f"{extracted['title']} {extracted['description']}",
            weight=1,
        )
        train_feature_document(
            state,
            "conversational_agent",
            f"url import {host} {extracted['title']} {predicted_category}",
            weight=1,
        )
        state["total_events"] = int(state.get("total_events", 0)) + 1
        state["trained_epochs"] = int(state.get("trained_epochs", 1)) + 1
        state["last_trained_at"] = now_utc_iso()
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


# ==================== ONLINE AUTO-TRAINING FROM ALL APP FEATURES ====================

def ingest_training_event(state: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    event_type = str(payload.get("eventType") or "activity").strip().lower()
    text = str(payload.get("text") or "").strip()[:500]
    category = str(payload.get("category") or "").strip()[:80]
    rating = payload.get("rating")
    user_label = str(payload.get("userLabel") or "anonymous").strip()[:80]
    feature_key = str(payload.get("featureKey") or "").strip()[:48]
    endpoint_hint = str(payload.get("endpoint") or "").strip()[:120]
    now_iso = now_utc_iso()

    if not text and not category and not feature_key:
        return {"ok": True, "skipped": True}

    predicted_cat = category
    if not predicted_cat and text:
        predicted_cat, _, _ = classify_text(state, text, PRODUCT_CATEGORIES + SERVICE_CATEGORIES)

    if event_type == "feature_event":
        fid = slugify_feature_id(feature_key or "runtime_feature")
        registry = state.setdefault("feature_registry", {})
        if fid not in registry:
            # Automatically register ANY brand-new future feature the very first time it is used!
            registry[fid] = {
                "featureId": fid,
                "name": humanize_identifier(fid),
                "domain": "Auto-Discovered Runtime Feature",
                "source": "runtime_feature_event",
                "components": [],
                "endpoints": [endpoint_hint] if endpoint_hint else [],
                "dataStores": [],
                "capabilities": [f"Auto-learned from live usage on {endpoint_hint or fid}"],
                "runtimeEvents": 0,
                "trainedSamples": 0,
                "lastTrainedAt": now_iso,
                "autoDiscovered": True,
            }
            state["auto_discovered_count"] = int(state.get("auto_discovered_count", 0)) + 1

        reg_entry = registry[fid]
        if endpoint_hint and endpoint_hint not in reg_entry.get("endpoints", []):
            reg_entry.setdefault("endpoints", []).append(endpoint_hint)
            reg_entry["endpoints"] = reg_entry["endpoints"][:12]
        reg_entry["runtimeEvents"] = int(reg_entry.get("runtimeEvents", 0)) + 1
        reg_entry["trainedSamples"] = int(reg_entry.get("trainedSamples", 0)) + 1
        reg_entry["lastTrainedAt"] = now_iso

        summary_text = text or f"{fid} {payload.get('actionName') or 'event'}"
        train_feature_document(state, fid, summary_text, weight=2)
        if predicted_cat and text:
            train_nb_document(state, predicted_cat, text, weight=1)

        sent = score_sentiment(summary_text, rating if isinstance(rating, (int, float)) else None)
        if isinstance(rating, (int, float)) or event_type == "feature_event":
            if sent != "neutral":
                st_sent = state.setdefault("sentiment_totals", {"positive": 0, "neutral": 0, "negative": 0})
                st_sent[sent] = int(st_sent.get(sent, 0)) + 1

        ac = state.setdefault("activity_counts", {})
        act_key = str(payload.get("actionName") or fid).strip()[:60]
        ac[act_key] = int(ac.get(act_key, 0)) + 1

        recent_fe = state.setdefault("recent_feature_events", [])
        recent_fe.append({
            "featureId": fid,
            "featureName": reg_entry.get("name", fid),
            "action": act_key,
            "summary": summary_text[:180],
            "at": now_iso,
        })
        state["recent_feature_events"] = recent_fe[-40:]

    elif event_type == "search":
        q_norm = " ".join(text.lower().split())[:100]
        if len(q_norm) >= 2:
            sc = state.setdefault("search_counts", {})
            sc[q_norm] = int(sc.get(q_norm, 0)) + 1
            if predicted_cat:
                train_nb_document(state, predicted_cat, q_norm, weight=1)
                ci = state.setdefault("category_interest", {})
                ci[predicted_cat] = int(ci.get(predicted_cat, 0)) + 1
            train_feature_document(state, "storefront_catalog", f"search {q_norm}", weight=1)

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
        pred_feat, _, _ = classify_feature(state, text)
        train_feature_document(state, pred_feat, text, weight=1)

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
        pred_feat, _, _ = classify_feature(state, text)
        train_feature_document(state, pred_feat, text, weight=1)

    elif event_type == "activity":
        act_key = str(payload.get("actionName") or "interaction").strip()[:60]
        ac = state.setdefault("activity_counts", {})
        ac[act_key] = int(ac.get(act_key, 0)) + 1
        if predicted_cat:
            ci = state.setdefault("category_interest", {})
            ci[predicted_cat] = int(ci.get(predicted_cat, 0)) + 1
            if text:
                train_nb_document(state, predicted_cat, text, weight=1)
        if feature_key:
            train_feature_document(state, feature_key, text or act_key, weight=1)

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
        if text:
            pred_feat, _, _ = classify_feature(state, f"{keyword} {text}")
            train_feature_document(state, pred_feat, f"{keyword} {text}", weight=2)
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
        "vocabSize": len(state.get("vocab", {})) + len(state.get("feature_vocab", {})),
        "trainedFeaturesCount": len(state.get("feature_registry", {})),
    }


def build_status_summary(state: Dict[str, Any]) -> Dict[str, Any]:
    search_counts = state.get("search_counts", {})
    top_searches = sorted(search_counts.items(), key=lambda x: x[1], reverse=True)[:10]
    cat_interest = state.get("category_interest", {})
    top_categories = sorted(cat_interest.items(), key=lambda x: x[1], reverse=True)[:8]
    activities = state.get("activity_counts", {})

    registry = state.get("feature_registry", {})
    features_list = sorted(
        registry.values(),
        key=lambda f: (0 if not f.get("autoDiscovered") else 1, -int(f.get("trainedSamples", 0)), str(f.get("name", ""))),
    )
    combined_vocab = len(set(state.get("vocab", {}).keys()) | set(state.get("feature_vocab", {}).keys()))

    return {
        "engine": "D-Zone Full-App Python ML Engine v2 (Python " + sys.version.split()[0] + ")",
        "trainedEpochs": int(state.get("trained_epochs", 1)),
        "totalEvents": int(state.get("total_events", 0)),
        "vocabSize": combined_vocab,
        "categoriesCount": len(state.get("doc_counts", {})),
        "trainedFeaturesCount": len(features_list),
        "autoDiscoveredFeaturesCount": sum(1 for f in features_list if f.get("autoDiscovered")),
        "autoDiscoveryActive": True,
        "lastFeatureSyncAt": state.get("last_feature_sync_at", ""),
        "learnedRulesCount": len(state.get("learned_rules", [])),
        "urlsImportedCount": len(state.get("url_history", [])),
        "lastTrainedAt": state.get("last_trained_at", ""),
        "sentimentTotals": state.get("sentiment_totals", {"positive": 0, "neutral": 0, "negative": 0}),
        "topSearches": [{"query": q, "count": c} for q, c in top_searches],
        "topCategories": [{"category": cat, "score": sc} for cat, sc in top_categories],
        "activityBreakdown": activities,
        "trainedFeatures": features_list[:40],
        "opsMetrics": state.get("ops_snapshot_metrics", {}),
        "recentFeatureEvents": list(reversed(state.get("recent_feature_events", [])[-12:])),
        "recentSuggestions": list(reversed(state.get("suggestions", [])[-10:])),
        "recentFeedback": list(reversed(state.get("feedback", [])[-10:])),
        "recentRules": list(reversed(state.get("learned_rules", [])[-10:])),
        "recentUrls": list(reversed(state.get("url_history", [])[-8:])),
    }


# ==================== GENERAL FULL-APP NATURAL-LANGUAGE TASK RUNNER ====================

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

    # 2. Force Re-scan & Retrain ALL App Features
    if any(k in lower for k in ("retrain all", "sync features", "scan features", "train all features", "discover features")):
        sync_all_app_features(state, force=True)
        save_state(state)
        summary = build_status_summary(state)
        lines = [
            f"Completed full-app ML scan & retrain (Epoch #{summary['trainedEpochs']}):",
            f"• Trained App Features: {summary['trainedFeaturesCount']} ({summary['autoDiscoveredFeaturesCount']} auto-discovered)",
            f"• Total Vocabulary: {summary['vocabSize']} terms across {summary['categoriesCount']} commerce/service categories + all operational modules.",
            "• Future Auto-Training: Active — any newly added component, /api/* route, or data/*.json store will be discovered and trained automatically.",
        ]
        return {
            "reply": "\n".join(lines),
            "intent": "feature_sync",
            "metrics": summary,
        }

    # 3. Direct Teaching / Rule Creation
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

    # Refresh live operational metrics from data/*.json for accurate answers
    ops = collect_live_operational_metrics()
    summary = build_status_summary(state)

    # 4. Full App Executive Report / Feature Coverage
    if any(k in lower for k in ("full app", "all features", "what features", "health report", "executive", "overview of app")):
        lines = [
            f"D-Zone Full-App Python ML Report ({summary['trainedFeaturesCount']} trained features · Epoch #{summary['trainedEpochs']}):",
            f"• Delivery Boy Pipeline: {ops['delivery']['total']} dispatches ({ops['delivery']['readyForPickup']} queued, {ops['delivery']['picked']} picked, {ops['delivery']['taken']} out for delivery, {ops['delivery']['delivered']} delivered)",
            f"• Support & SLA Desk: {ops['support']['total']} tickets ({ops['support']['open']} open, {ops['support']['slaBreached']} SLA breached, {ops['support']['resolved']} resolved)",
            f"• Assisted Medicines & Kirana: {ops['assisted']['total']} orders ({ops['assisted']['medicines']} pharmacy, {ops['assisted']['kirana']} kirana, {ops['assisted']['awaitingCall']} awaiting confirmation call)",
            f"• Reviews & Seller Score: {ops['reviews']['total']} reviews (avg {ops['reviews']['avgRating']}★, {ops['reviews']['autoReplied']} cancellation auto-replies)",
            f"• Refunds & Replacements: {ops['returns']['total']} requests ({ops['returns']['refunds']} refunds, {ops['returns']['replacements']} replacements, {ops['returns']['open']} open)",
            f"• Cancellations: {ops['cancellations']['total']} recorded ({ops['cancellations']['byBuyer']} buyer, {ops['cancellations']['bySeller']} seller)",
            f"• Auto-Discovery: Watching components, /api/* routes & data/*.json for any future features automatically.",
        ]
        return {"reply": "\n".join(lines), "intent": "full_app_report", "metrics": summary}

    # 5. Delivery Boy Intelligence
    if any(k in lower for k in ("delivery", "rider", "picked", "taken", "dispatch", "parcel")):
        d = ops["delivery"]
        lines = [
            f"Delivery Boy Pipeline Intelligence ({d['total']} total dispatches):",
            f"• Ready for Pickup (Packed): {d['readyForPickup']}",
            f"• Picked from Seller/Desk: {d['picked']}",
            f"• Taken (Out for Delivery): {d['taken']}",
            f"• Delivered (Auto-Synced to Seller & Buyer): {d['delivered']}",
            f"• Special Flows: {d['returnPickups']} return pickups · {d['replacements']} replacement deliveries",
        ]
        return {"reply": "\n".join(lines), "intent": "delivery_intel", "metrics": summary}

    # 6. Support & SLA Violation Intelligence
    if any(k in lower for k in ("support", "ticket", "sla", "breach", "violation", "escalation")):
        s = ops["support"]
        lines = [
            f"Customer Support & SLA Intelligence ({s['total']} total tickets):",
            f"• Open / Active: {s['open']} · Resolved / Closed: {s['resolved']}",
            f"• SLA Violations / Breached: {s['slaBreached']}",
        ]
        if s["byCategory"]:
            cats = ", ".join(f"{k} ({v})" for k, v in s["byCategory"].items())
            lines.append(f"• Top Ticket Categories: {cats}")
        return {"reply": "\n".join(lines), "intent": "support_sla_intel", "metrics": summary}

    # 7. Assisted Medicines & Kirana Intelligence
    if any(k in lower for k in ("medicine", "kirana", "prescription", "assisted", "attachment")):
        a = ops["assisted"]
        lines = [
            f"Assisted Medicines & Kirana Desk Intelligence ({a['total']} total orders):",
            f"• Pharmacy / Medicines Desk: {a['medicines']} · Kirana Desk: {a['kirana']}",
            f"• Awaiting Support Confirmation Call: {a['awaitingCall']}",
            f"• Packed (In Delivery Boy Queue): {a['packed']} · Delivered: {a['delivered']}",
        ]
        return {"reply": "\n".join(lines), "intent": "assisted_desk_intel", "metrics": summary}

    # 8. Reviews & Seller Score Intelligence
    if any(k in lower for k in ("review", "seller score", "rating", "reputation", "leaderboard")):
        rv = ops["reviews"]
        lines = [
            f"Customer Reviews & Seller Score Intelligence ({rv['total']} verified reviews):",
            f"• Marketplace Average Rating: {rv['avgRating']}★ across {rv['sellerCount']} rated sellers",
            f"• Reviews with Cancellation Auto-Reply: {rv['autoReplied']}",
        ]
        if rv["topSellers"]:
            lines.append("• Top Scored Sellers:")
            for s in rv["topSellers"][:4]:
                lines.append(f"  - {s['storeName']}: Score {s['score']}/100 ({s['avgRating']}★ · {s['reviews']} reviews)")
        return {"reply": "\n".join(lines), "intent": "reviews_score_intel", "metrics": summary}

    # 9. Refunds, Replacements & Cancellations Intelligence
    if any(k in lower for k in ("refund", "replacement", "return", "cancel")):
        rt = ops["returns"]
        cn = ops["cancellations"]
        lines = [
            f"Post-Order Refunds, Replacements & Cancellations Report:",
            f"• Refund & Replacement Requests: {rt['total']} total ({rt['refunds']} refunds, {rt['replacements']} replacements, {rt['open']} open, {rt['completed']} completed)",
            f"• Recorded Order Cancellations: {cn['total']} ({cn['byBuyer']} by buyer, {cn['bySeller']} by seller)",
        ]
        if rt["topReasons"]:
            rr = ", ".join(f"{k} ({v})" for k, v in rt["topReasons"].items())
            lines.append(f"• Top Refund/Replacement Reasons: {rr}")
        if cn["topReasons"]:
            cr = ", ".join(f"{k} ({v})" for k, v in cn["topReasons"].items())
            lines.append(f"• Top Cancellation Reasons (used for Review Auto-Replies): {cr}")
        return {"reply": "\n".join(lines), "intent": "returns_cancel_intel", "metrics": summary}

    # 10. User Searches, Suggestions, Feedback & Sentiment
    if any(k in lower for k in ("search", "trend", "feedback", "suggestion", "activity", "sentiment", "user signal", "what are users")):
        lines = [
            f"User Signals & Sentiment Report ({summary['totalEvents']} learned events, {summary['trainedEpochs']} epochs):"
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
            f"• Sentiment Balance: {sent.get('positive', 0)} positive · "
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
        return {"reply": "\n".join(lines), "intent": "analytics", "metrics": summary}

    # 11. Live Catalog / Stock / Orders Inspection using passed snapshot
    products = snapshot.get("products") if isinstance(snapshot.get("products"), list) else []
    orders = snapshot.get("orders") if isinstance(snapshot.get("orders"), list) else []
    if any(k in lower for k in ("out of stock", "low stock", "inventory", "catalog", "products", "orders", "pending")):
        out_of_stock = [p for p in products if int(p.get("stock", 0) or 0) <= 0]
        low_stock = [p for p in products if 0 < int(p.get("stock", 0) or 0) <= 3]
        pending_orders = [o for o in orders if o.get("status") in ("placed", "confirmed", "packed")]
        lines = [f"Live Operations Scan ({len(products)} products · {len(orders)} orders):"]
        if out_of_stock:
            names = ", ".join(str(p.get("title", "Untitled")) for p in out_of_stock[:6])
            lines.append(f"• Out of Stock ({len(out_of_stock)}): {names}")
        else:
            lines.append("• Out of Stock: 0 items — all listed products have stock.")
        if low_stock:
            names = ", ".join(f"{p.get('title')} ({p.get('stock')} left)" for p in low_stock[:5])
            lines.append(f"• Low Stock Alert ({len(low_stock)}): {names}")
        lines.append(f"• Active Orders Needing Fulfillment: {len(pending_orders)}")
        return {"reply": "\n".join(lines), "intent": "ops_audit", "metrics": summary}

    # 12. General Classification (Product/Service Category + App Feature Routing + Memory Retrieval)
    target_cats = SERVICE_CATEGORIES if "service" in lower else PRODUCT_CATEGORIES
    best_cat, conf, top3 = classify_text(state, clean_prompt, target_cats)
    best_feat_id, feat_conf, _ = classify_feature(state, clean_prompt)
    feat_name = state.get("feature_registry", {}).get(best_feat_id, {}).get("name", best_feat_id)
    price = parse_price_number(clean_prompt)

    prompt_toks = set(tokenize(clean_prompt))
    matched_notes: List[Tuple[int, str]] = []
    for item in state.get("learned_rules", []) + state.get("suggestions", []) + state.get("feedback", []):
        item_text = str(item.get("text", ""))
        overlap = len(prompt_toks & set(tokenize(item_text)))
        if overlap >= 1:
            matched_notes.append((overlap, item_text))
    matched_notes.sort(key=lambda x: x[0], reverse=True)

    alt_str = ", ".join(f"{c} ({int(p * 100)}%)" for c, p in top3)
    lines = [
        f"Python Model Prediction: {best_cat} ({int(conf * 100)}% confidence)",
        f"• Matched App Feature: {feat_name} ({int(feat_conf * 100)}% feature match)",
        f"• Top Category Candidates: {alt_str}",
    ]
    if price:
        lines.append(f"• Detected Price: ₹{price:,} (Suggested MRP: ₹{int(round(price * 1.15)):,})")
    if matched_notes:
        lines.append("• Relevant Learned Memory:")
        for _, txt in matched_notes[:3]:
            lines.append(f"  - {txt}")
    lines.append(
        "Tip: Ask for 'full app health report', 'delivery boy status', 'support SLA violations', "
        "'seller score leaderboard', 'refunds & cancellations', or 'retrain all features'."
    )

    return {
        "reply": "\n".join(lines),
        "intent": "classify_and_retrieve",
        "classification": {
            "category": best_cat,
            "confidence": conf,
            "matchedFeature": feat_name,
            "detectedPrice": price,
        },
        "metrics": summary,
    }


SERVICE_APPLY_KEYWORDS: Dict[str, List[str]] = {
    "Mobile & Phone Technician": [
        "mobile", "phone", "smartphone", "iphone", "android", "display", "screen", "charging", "touch", "cellphone",
    ],
    "Laptop & Computer Technician": [
        "laptop", "computer", "desktop", "pc", "macbook", "windows", "ssd", "ram", "printer", "wifi", "networking",
    ],
    "Delivery Boy & Local Courier": [
        "delivery", "delivery boy", "rider", "courier", "parcel", "dispatch", "pickup", "drop", "kirana delivery", "runner",
    ],
    "Kooli, Coolie & Daily Helper": [
        "kooli", "cooli", "coolie", "hamali", "helper", "labour", "labor", "mazdoor", "loading", "unloading", "daily wage", "porter",
    ],
    "Bike & Two-Wheeler Mechanic": [
        "bike", "two wheeler", "2 wheeler", "scooty", "scooter", "activa", "motorcycle", "puncture", "bullet", "bike mechanic",
    ],
    "Car Mechanic & Breakdown Help": [
        "car mechanic", "car repair", "four wheeler", "4 wheeler", "towing", "jumpstart", "car wash", "car ac", "car breakdown",
    ],
    "Driver on Demand & Auto/Cab": [
        "driver", "acting driver", "chauffeur", "cab", "taxi", "auto", "outstation", "airport drop",
    ],
    "Packers, Movers & Tempo Shifting": [
        "packers", "movers", "tempo", "shifting", "relocation", "mini truck", "tata ace", "luggage",
    ],
    "Home Maid, Cook & Babysitter": [
        "maid", "housemaid", "cook", "chef", "babysitter", "nanny", "caretaker", "elder care", "housekeeping",
    ],
    "Laundry, Ironing & Dry Cleaning": [
        "laundry", "ironing", "dhobi", "dry clean", "steam press", "wash and fold", "saree press",
    ],
    "Tailor & Alteration Specialist": [
        "tailor", "stitching", "blouse", "alteration", "boutique", "salwar", "fitting",
    ],
    "Inverter, UPS & Solar Technician": [
        "inverter", "ups", "solar", "backup battery", "stabilizer", "generator",
    ],
    "Welder, Mason & Civil Works": [
        "welder", "welding", "mason", "mistri", "tile", "tiles", "civil", "fabrication", "grill", "gate",
    ],
    "Gardener, Catering & Event Helper": [
        "gardener", "mali", "lawn", "garden", "catering", "event", "tent", "decoration", "pandit",
    ],
    "Electrician, Plumber & Carpenter": [
        "electrician", "plumber", "carpenter", "wiring", "switchboard", "pipe", "tap", "leak", "furniture",
    ],
    "AC & Appliance Repair": [
        "ac ", "air conditioner", "fridge", "refrigerator", "washing machine", "microwave", "appliance", "geyser", "tv repair",
    ],
    "Cleaning & Pest Control": [
        "cleaning", "deep clean", "pest", "cockroach", "termite", "sofa clean", "bathroom clean", "sanitization",
    ],
    "Home Painting & Waterproofing": [
        "painter", "painting", "whitewash", "putty", "waterproofing", "wall paint",
    ],
    "RO & Water Purifier Care": [
        "ro ", "water purifier", "aquaguard", "kent", "tds", "filter change",
    ],
    "Smart Locks & CCTV Install": [
        "cctv", "camera", "smart lock", "biometric", "doorbell", "security system",
    ],
    "Women's Salon & Spa": [
        "beautician", "women salon", "bridal", "makeup", "waxing", "facial", "manicure", "pedicure", "mehndi",
    ],
    "Men's Salon & Grooming": [
        "barber", "haircut", "beard", "men salon", "grooming", "shave", "head massage",
    ],
}

SERVICE_STARTER_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "Mobile & Phone Technician": {
        "title": "Doorstep Smartphone Inspection, Screen & Battery Repair",
        "description": "Quick mobile diagnostics, broken display/glass replacement, charging port fix, battery swap, and software troubleshooting at your doorstep.",
        "price": 299, "mrp": 449, "durationMins": 45, "warrantyDays": 30, "stock": 10, "radiusKm": 15,
        "suffix": "Mobile Care & Tech", "kycHint": "Aadhaar or PAN recommended for verified technician badge.",
    },
    "Laptop & Computer Technician": {
        "title": "Laptop & Desktop Repair, OS Setup & Speed Upgrade",
        "description": "Complete laptop/PC troubleshooting, Windows/OS setup, SSD & RAM upgrade, overheating cleanup, and home Wi-Fi or printer configuration.",
        "price": 399, "mrp": 599, "durationMins": 60, "warrantyDays": 30, "stock": 10, "radiusKm": 15,
        "suffix": "Laptop & IT Solutions", "kycHint": "Aadhaar or PAN recommended for verified IT technician badge.",
    },
    "Delivery Boy & Local Courier": {
        "title": "Express Local Parcel, Kirana & Medicine Pickup/Drop",
        "description": "Fast doorstep pickup and delivery for local parcels, groceries, food, documents, and urgent medicines across your city.",
        "price": 99, "mrp": 149, "durationMins": 45, "warrantyDays": 0, "stock": 25, "radiusKm": 15,
        "suffix": "Express Delivery Partner", "kycHint": "Upload Aadhaar/PAN plus Driving Licence (Secondary ID) to unlock the Delivery Boy Desk immediately.",
    },
    "Kooli, Coolie & Daily Helper": {
        "title": "Kooli / Coolie Helper for Loading, Unloading & Shifting",
        "description": "Reliable local helper for heavy lifting, furniture/luggage loading-unloading, shop shifting, warehouse support, and daily manual assistance.",
        "price": 499, "mrp": 650, "durationMins": 180, "warrantyDays": 0, "stock": 15, "radiusKm": 10,
        "suffix": "Kooli & Helper Services", "kycHint": "Aadhaar or Voter ID is sufficient to start receiving nearby Kooli / Helper alerts.",
    },
    "Bike & Two-Wheeler Mechanic": {
        "title": "Roadside Bike Breakdown, Puncture & Doorstep Servicing",
        "description": "Instant two-wheeler breakdown rescue, tyre puncture repair, battery jumpstart, engine oil change, brake/clutch tuning, and full bike service.",
        "price": 249, "mrp": 399, "durationMins": 45, "warrantyDays": 15, "stock": 15, "radiusKm": 15,
        "suffix": "Bike Mechanic & Rescue", "kycHint": "Aadhaar + Driving Licence recommended for rapid roadside dispatch.",
    },
    "Car Mechanic & Breakdown Help": {
        "title": "Doorstep Car Breakdown Rescue, Jumpstart & Diagnostics",
        "description": "On-spot car battery jumpstart, puncture fix, AC & engine inspection, minor repairs, and towing coordination anywhere nearby.",
        "price": 499, "mrp": 749, "durationMins": 60, "warrantyDays": 15, "stock": 10, "radiusKm": 25,
        "suffix": "Auto Care & Mechanic", "kycHint": "Aadhaar + Driving Licence recommended for roadside auto assistance.",
    },
    "Driver on Demand & Auto/Cab": {
        "title": "Verified Hourly Car Driver / Local City Drop",
        "description": "Experienced, licensed driver on demand for local city errands, office commute, airport pickup/drop, or outstation family trips.",
        "price": 399, "mrp": 549, "durationMins": 120, "warrantyDays": 0, "stock": 12, "radiusKm": 25,
        "suffix": "Verified Driver Services", "kycHint": "Driving Licence is strongly recommended as Primary or Secondary Government Proof.",
    },
    "Packers, Movers & Tempo Shifting": {
        "title": "Local Home / Office Shifting with Mini-Tempo & Crew",
        "description": "Safe packing, loading, mini-truck transport, and unloading for 1BHK/2BHK shifting, appliances, and commercial goods.",
        "price": 1499, "mrp": 1999, "durationMins": 180, "warrantyDays": 7, "stock": 8, "radiusKm": 25,
        "suffix": "Packers & Tempo Movers", "kycHint": "Aadhaar + Driving Licence recommended for shifting & tempo crews.",
    },
    "Home Maid, Cook & Babysitter": {
        "title": "Trusted Home Maid / Daily Cooking Visit",
        "description": "Hygienic daily housekeeping, floor sweeping & mopping, kitchen cleanup, or fresh home-style cooking visit by verified local staff.",
        "price": 349, "mrp": 499, "durationMins": 120, "warrantyDays": 0, "stock": 12, "radiusKm": 10,
        "suffix": "Home Care & Domestic Help", "kycHint": "Aadhaar or Voter ID required for trusted home-entry verification.",
    },
    "Laundry, Ironing & Dry Cleaning": {
        "title": "Doorstep Wash, Fold & Steam Ironing Pickup",
        "description": "Convenient doorstep garment pickup, fabric-safe washing, crisp steam ironing, and neat return delivery.",
        "price": 199, "mrp": 299, "durationMins": 60, "warrantyDays": 0, "stock": 20, "radiusKm": 10,
        "suffix": "Express Laundry & Press", "kycHint": "Aadhaar or PAN required for doorstep pickup partner activation.",
    },
    "Tailor & Alteration Specialist": {
        "title": "Doorstep Measurement, Blouse Stitching & Alterations",
        "description": "Precision fitting, blouse/suit stitching, pant hemming, zip replacement, and urgent doorstep garment alterations.",
        "price": 299, "mrp": 449, "durationMins": 60, "warrantyDays": 7, "stock": 12, "radiusKm": 10,
        "suffix": "Tailor & Boutique Studio", "kycHint": "Aadhaar or PAN required to activate partner bookings.",
    },
    "Inverter, UPS & Solar Technician": {
        "title": "Inverter, UPS Battery Check & Solar Maintenance",
        "description": "Home inverter installation, battery distilled water & load testing, UPS backup wiring, and solar panel cleaning/servicing.",
        "price": 349, "mrp": 499, "durationMins": 60, "warrantyDays": 30, "stock": 10, "radiusKm": 15,
        "suffix": "Power & Solar Tech", "kycHint": "Aadhaar or PAN required for verified technician listing.",
    },
    "Welder, Mason & Civil Works": {
        "title": "Gate Welding, Tile Fixing & Minor Civil Repair Visit",
        "description": "Skilled iron gate/grill welding, cracked tile replacement, wall plaster patching, and small home masonry work.",
        "price": 599, "mrp": 799, "durationMins": 120, "warrantyDays": 15, "stock": 10, "radiusKm": 15,
        "suffix": "Welding & Civil Works", "kycHint": "Aadhaar or Voter ID required for skilled trade onboarding.",
    },
    "Gardener, Catering & Event Helper": {
        "title": "Home Garden Care / Event Setup & Helper Team",
        "description": "Lawn trimming, terrace plant maintenance, or trained event helpers for home functions, catering setup, and cleanup.",
        "price": 499, "mrp": 699, "durationMins": 120, "warrantyDays": 0, "stock": 12, "radiusKm": 15,
        "suffix": "Garden & Event Services", "kycHint": "Aadhaar or PAN required for partner activation.",
    },
    "Electrician, Plumber & Carpenter": {
        "title": "Quick Electrician, Plumber & Carpenter Inspection Visit",
        "description": "Fast home repair for switches, fans, MCB trips, leaking taps, blocked sinks, door hinges, and furniture fittings.",
        "price": 249, "mrp": 399, "durationMins": 45, "warrantyDays": 30, "stock": 15, "radiusKm": 15,
        "suffix": "Home Repair Specialists", "kycHint": "Aadhaar or PAN required for rapid home dispatch.",
    },
    "AC & Appliance Repair": {
        "title": "Split/Window AC Foam-Jet Service & Appliance Check",
        "description": "Deep AC jet-pump cleaning, cooling gas check, or washing machine, fridge, and microwave repair by trained technicians.",
        "price": 499, "mrp": 749, "durationMins": 60, "warrantyDays": 30, "stock": 12, "radiusKm": 15,
        "suffix": "Cooling & Appliance Care", "kycHint": "Aadhaar or PAN required for verified technician onboarding.",
    },
    "Cleaning & Pest Control": {
        "title": "Deep Bathroom, Kitchen & Eco-Safe Pest Control",
        "description": "Intensive stain removal, degreasing, sanitization, and odorless cockroach/pest treatment for sparkling homes.",
        "price": 599, "mrp": 899, "durationMins": 90, "warrantyDays": 30, "stock": 10, "radiusKm": 15,
        "suffix": "Clean & Pest Care", "kycHint": "Aadhaar or PAN required for verified cleaning crew.",
    },
    "Home Painting & Waterproofing": {
        "title": "Wall Painting, Putty Touch-Up & Dampness Inspection",
        "description": "Clean interior/exterior painting, wall texture, putty finish, and terrace/bathroom seepage waterproofing solutions.",
        "price": 799, "mrp": 1099, "durationMins": 120, "warrantyDays": 90, "stock": 8, "radiusKm": 25,
        "suffix": "Painting & Waterproofing", "kycHint": "Aadhaar or PAN required for certified painter listing.",
    },
    "RO & Water Purifier Care": {
        "title": "RO Service, TDS Check & Filter Replacement Visit",
        "description": "Complete water purifier servicing, TDS calibration, membrane check, and genuine sediment/carbon filter replacement.",
        "price": 349, "mrp": 499, "durationMins": 45, "warrantyDays": 30, "stock": 12, "radiusKm": 15,
        "suffix": "RO & Water Care", "kycHint": "Aadhaar or PAN required for verified RO technician.",
    },
    "Smart Locks & CCTV Install": {
        "title": "CCTV Camera & Smart Digital Door Lock Installation",
        "description": "Professional Wi-Fi CCTV camera mounting, mobile app setup, and biometric smart door lock installation with demo.",
        "price": 699, "mrp": 999, "durationMins": 90, "warrantyDays": 60, "stock": 10, "radiusKm": 25,
        "suffix": "Smart Security Tech", "kycHint": "Aadhaar + PAN recommended for security installation partners.",
    },
    "Women's Salon & Spa": {
        "title": "At-Home Facial, Waxing & Grooming Package",
        "description": "Hygienic at-home salon session using branded single-use kits, sanitized tools, and relaxing spa care.",
        "price": 599, "mrp": 899, "durationMins": 75, "warrantyDays": 0, "stock": 10, "radiusKm": 10,
        "suffix": "Beauty & Salon at Home", "kycHint": "Aadhaar or PAN required for verified salon specialist.",
    },
    "Men's Salon & Grooming": {
        "title": "At-Home Haircut, Beard Styling & Head Massage",
        "description": "Precision haircut, beard trim, and relaxing head massage at home with sanitized pro grooming tools.",
        "price": 299, "mrp": 449, "durationMins": 45, "warrantyDays": 0, "stock": 12, "radiusKm": 10,
        "suffix": "Men's Grooming Studio", "kycHint": "Aadhaar or PAN required for verified grooming specialist.",
    },
}

KNOWN_INDIAN_CITIES = [
    "Hyderabad", "Secunderabad", "Bengaluru", "Bangalore", "Mumbai", "Thane", "Navi Mumbai",
    "Pune", "Delhi", "New Delhi", "Noida", "Gurugram", "Gurgaon", "Faridabad", "Ghaziabad",
    "Chennai", "Kolkata", "Ahmedabad", "Surat", "Vadodara", "Jaipur", "Lucknow", "Kanpur",
    "Indore", "Bhopal", "Nagpur", "Visakhapatnam", "Vizag", "Vijayawada", "Guntur", "Tirupati",
    "Warangal", "Karimnagar", "Khammam", "Nizamabad", "Kochi", "Cochin", "Thiruvananthapuram",
    "Coimbatore", "Madurai", "Mysuru", "Mysore", "Mangaluru", "Chandigarh", "Ludhiana",
    "Amritsar", "Patna", "Ranchi", "Bhubaneswar", "Guwahati", "Dehradun", "Raipur", "Nashik",
    "Aurangabad", "Rajkot", "Jodhpur", "Udaipur", "Varanasi", "Agra", "Prayagraj", "Kakinada",
    "Yeleswaram", "Rajahmundry", "Rajamahendravaram", "Peddapuram", "Samalkot", "Nellore",
    "Eluru", "Kurnool", "Ongole", "Anantapur", "Kadapa", "Srikakulam", "Vizianagaram",
]


def snap_radius_km(val: int) -> int:
    allowed = [5, 10, 15, 25, 40]
    return min(allowed, key=lambda x: abs(x - val))


def assist_service_apply(state: Dict[str, Any], req: Dict[str, Any]) -> Dict[str, Any]:
    prompt = str(req.get("prompt") or "").strip()[:1000]
    if not prompt:
        raise ValueError("Describe your service, skills, city, or PIN code so the Python agent can fill your application.")

    user_name = str(req.get("userName") or "").strip()[:80]
    current_city = str(req.get("currentCity") or "").strip()[:80]
    current_area = str(req.get("currentArea") or "").strip()[:80]
    current_pin = str(req.get("currentPostalCode") or "").strip()[:16]

    lower = f" {prompt.lower()} "

    # 1. Multi-label service category detection (keyword boost + Naive Bayes ML)
    keyword_scores: Dict[str, float] = {}
    for cat, kws in SERVICE_APPLY_KEYWORDS.items():
        score = 0.0
        for kw in kws:
            if kw in lower:
                score += 2.2 if " " in kw.strip() else 1.5
        if score > 0:
            keyword_scores[cat] = score

    nb_cat, nb_conf, nb_top = classify_text(state, prompt, SERVICE_CATEGORIES)

    combined: Dict[str, float] = {}
    for cat, sc in keyword_scores.items():
        combined[cat] = sc
    for cat, prob in nb_top:
        combined[cat] = combined.get(cat, 0.0) + (prob * 1.4)

    ranked = sorted(combined.items(), key=lambda kv: kv[1], reverse=True)
    matched_categories: List[Dict[str, Any]] = []
    selected_cats: List[str] = []

    if keyword_scores:
        # Include all strongly keyword-matched categories (up to 4)
        max_sc = ranked[0][1] if ranked else 1.0
        for cat, sc in ranked:
            if cat in keyword_scores and len(selected_cats) < 4:
                selected_cats.append(cat)
                pct = min(0.99, max(0.55, sc / max(max_sc, 1.5)))
                matched_categories.append({"category": cat, "confidence": round(pct, 2)})
    if not selected_cats:
        selected_cats = [nb_cat]
        matched_categories = [{"category": nb_cat, "confidence": round(max(0.45, nb_conf), 2)}]

    primary_cat = selected_cats[0]
    template = SERVICE_STARTER_TEMPLATES.get(primary_cat, SERVICE_STARTER_TEMPLATES["Electrician, Plumber & Carpenter"])

    # 2. Extract PIN code (6 digits)
    pin_match = re.search(r"\b([1-9][0-9]{5})\b", prompt)
    postal_code = pin_match.group(1) if pin_match else current_pin

    # 3. Extract Indian city
    city = current_city
    for known_city in KNOWN_INDIAN_CITIES:
        if re.search(rf"\b{re.escape(known_city.lower())}\b", lower):
            city = known_city
            break

    # 4. Extract locality / area (e.g. "in Madhapur Hyderabad" or "at Kukatpally")
    area_name = current_area
    loc_match = re.search(
        r"\b(?:in|at|near|from|area|locality)\s+([A-Za-z][A-Za-z0-9\s\-]{1,42}?)(?=\s*(?:,|with|for|exp|year|yr|km|pin|\d{6}|₹|rs\.?|$))",
        prompt,
        re.IGNORECASE,
    )
    if loc_match:
        raw_loc = loc_match.group(1).strip(" ,.-")
        # If city appears inside raw_loc, separate area from city
        if city:
            stripped = re.sub(rf"\b{re.escape(city)}\b", "", raw_loc, flags=re.IGNORECASE).strip(" ,.-")
            if len(stripped) >= 2:
                area_name = stripped.title()[:80]
            elif not area_name:
                area_name = city
        else:
            parts = [p.strip() for p in re.split(r"[,\s]+", raw_loc) if p.strip()]
            if len(parts) >= 2:
                area_name = " ".join(parts[:-1]).title()[:80]
                city = parts[-1].title()[:80]
            elif len(parts) == 1:
                city = parts[0].title()[:80]
                area_name = city
    if not area_name and city:
        area_name = city

    # 5. Extract Owner Name
    owner_name = user_name
    name_match = re.search(
        r"(?:^|\b)(?:i\s*am|i'm|my\s+name\s+is|this\s+is|name\s*[:\-])\s+([A-Za-z][A-Za-z\s]{1,36}?)(?=\s*(?:,|from|in|at|mobile|laptop|bike|car|kooli|cooli|coolie|delivery|driver|plumber|electrician|ac|salon|maid|cook|tailor|welder|mason|gardener|helper|technician|mechanic|with|\d|$))",
        prompt,
        re.IGNORECASE,
    )
    if name_match:
        cand_name = name_match.group(1).strip(" ,.-")
        if 2 <= len(cand_name) <= 60:
            owner_name = cand_name.title()
    if not owner_name:
        owner_name = "Service Partner"

    # 6. Extract Experience Years & Alert Radius
    exp_match = re.search(r"\b(\d{1,2})\s*\+?\s*(?:years?|yrs?|yr)\b", lower)
    experience_years = min(60, max(0, int(exp_match.group(1)))) if exp_match else 2

    rad_match = re.search(r"\b(\d{1,3})\s*(?:km|kms|kilometer|kilometres?)\b", lower)
    radius_km = snap_radius_km(int(rad_match.group(1))) if rad_match else int(template["radiusKm"])

    # 7. Craft Business / Studio Name
    shop_match = re.search(
        r"(?:shop|store|studio|business|center|centre|enterprise|name)\s*(?:is|:|-)\s*([A-Za-z0-9][A-Za-z0-9\s&'\-]{2,60}?)(?=\s*(?:,|in|at|\d{6}|$))",
        prompt,
        re.IGNORECASE,
    )
    if shop_match:
        business_name = shop_match.group(1).strip(" ,.-")[:80]
    else:
        first_name = owner_name.split()[0] if owner_name and owner_name != "Service Partner" else (city or "D-Zone")
        if len(selected_cats) >= 2 and "Mobile" in selected_cats[0] and "Laptop" in selected_cats[1]:
            business_name = f"{first_name} Mobile & Laptop Tech"
        else:
            business_name = f"{first_name} {template['suffix']}"
        business_name = business_name[:80]

    # 8. Extract optional price/rate for starter package
    detected_price = None
    price_match = re.search(
        r"(?:₹|rs\.?|inr|rate|price|charge|wage|daily|fee)\s*[:\-]?\s*(\d{2,5})\b|\b(\d{2,5})\s*(?:rs|inr|rupees|per\s*day|per\s*visit)\b",
        lower,
    )
    if price_match:
        raw_p = price_match.group(1) or price_match.group(2)
        if raw_p:
            p_int = int(raw_p)
            if 49 <= p_int <= 50000:
                detected_price = p_int

    pkg_price = detected_price if detected_price is not None else int(template["price"])
    pkg_mrp = max(pkg_price, int(round(pkg_price * 1.25 / 10) * 10)) if detected_price is not None else int(template["mrp"])

    suggested_package = {
        "category": primary_cat,
        "title": template["title"],
        "description": template["description"],
        "price": pkg_price,
        "mrp": pkg_mrp,
        "durationMins": int(template["durationMins"]),
        "warrantyDays": int(template["warrantyDays"]),
        "stock": int(template["stock"]),
    }

    # 9. Auto-train Python ML state (PII-free: category + sanitized skill terms only)
    safe_tokens = [t for t in tokenize(prompt) if not t.isdigit() and len(t) >= 3][:12]
    if safe_tokens:
        train_nb_document(state, primary_cat, " ".join(safe_tokens), weight=2)
        state["total_events"] = int(state.get("total_events", 0)) + 1
        state["trained_epochs"] = int(state.get("trained_epochs", 0)) + 1
        state["last_trained_at"] = now_utc_iso()
        save_state(state)

    cats_joined = ", ".join(selected_cats)
    loc_summary = ", ".join(p for p in [area_name, city, postal_code] if p) or "Enter your City/PIN or tap Lock GPS"
    reply = (
        f"Python Agent matched {len(selected_cats)} "
        f"{'category' if len(selected_cats) == 1 else 'categories'}: {cats_joined}. "
        f"Filled profile for \"{business_name}\" ({experience_years} yr exp · {radius_km} km radar · {loc_summary}) "
        f"and drafted a starter service package at ₹{pkg_price}."
    )

    return {
        "ok": True,
        "reply": reply,
        "matchedCategories": matched_categories,
        "draft": {
            "businessName": business_name,
            "ownerName": owner_name,
            "categories": selected_cats,
            "city": city,
            "areaName": area_name,
            "postalCode": postal_code,
            "radiusKm": radius_km,
            "experienceYears": experience_years,
            "recommendDrivingLicence": primary_cat in (
                "Delivery Boy & Local Courier",
                "Driver on Demand & Auto/Cab",
                "Bike & Two-Wheeler Mechanic",
                "Car Mechanic & Breakdown Help",
                "Packers, Movers & Tempo Shifting",
            ),
            "kycHint": template["kycHint"],
            "suggestedPackage": suggested_package,
        },
    }


PRODUCT_SEARCH_KEYWORDS: Dict[str, List[str]] = {
    "Groceries & Essentials": [
        "grocery", "groceries", "kirana", "rice", "atta", "dal", "oil", "milk", "bread", "sugar",
        "tea", "coffee", "snacks", "vegetables", "fruits", "masala", "spices", "staples", "egg", "butter",
    ],
    "Mobiles & Tablets": [
        "mobile", "phone", "smartphone", "iphone", "samsung", "oneplus", "redmi", "realme", "vivo",
        "oppo", "tablet", "ipad", "5g", "charger", "powerbank", "mobile cover", "screen guard",
    ],
    "Apparel & Fashion": [
        "saree", "kurti", "kurta", "shirt", "tshirt", "t-shirt", "jeans", "trouser", "dress", "lehenga",
        "dupatta", "jacket", "hoodie", "shoes", "sneakers", "sandals", "ethnic", "fashion", "clothes",
        "clothing", "cotton", "silk", "menswear", "womenswear", "watch", "handbag",
    ],
    "Electronics & Audio": [
        "laptop", "computer", "headphones", "earbuds", "earphone", "airpods", "speaker", "bluetooth",
        "camera", "smartwatch", "keyboard", "mouse", "monitor", "printer", "router", "ssd", "pendrive",
    ],
    "TVs & Appliances": [
        "tv", "television", "smart tv", "fridge", "refrigerator", "washing machine", "ac", "air conditioner",
        "microwave", "geyser", "cooler", "fan", "mixer", "grinder", "iron", "vacuum", "purifier",
    ],
    "Home & Kitchen": [
        "kitchen", "cookware", "pan", "pressure cooker", "bottle", "flask", "bedsheet", "pillow",
        "curtain", "towel", "utensil", "plates", "dinner set", "storage", "container", "mop",
    ],
    "Beauty & Personal Care": [
        "beauty", "skincare", "makeup", "lipstick", "cream", "serum", "shampoo", "conditioner",
        "perfume", "deo", "facewash", "sunscreen", "trimmer", "soap", "lotion", "hair oil",
    ],
    "Furniture & Decor": [
        "furniture", "sofa", "bed", "mattress", "chair", "table", "desk", "wardrobe", "almirah",
        "lamp", "lighting", "wall art", "clock", "carpet", "rug", "decor", "shelf",
    ],
    "Sports & Mobility": [
        "sports", "cricket", "bat", "badminton", "football", "gym", "dumbbell", "yoga", "cycle",
        "bicycle", "helmet", "running", "fitness", "scooter", "treadmill",
    ],
    "Toys & Baby Care": [
        "toy", "toys", "baby", "diaper", "stroller", "cradle", "lego", "doll", "remote car",
        "puzzle", "kids", "infant", "feeding bottle", "baby wipes",
    ],
    "Health & Wellness": [
        "medicine", "medicines", "pharmacy", "tablet", "syrup", "vitamin", "protein", "whey",
        "thermometer", "oximeter", "bp monitor", "first aid", "ayurveda", "supplement", "health",
    ],
    "Books, Stationery & Auto": [
        "book", "books", "novel", "notebook", "pen", "stationery", "backpack", "car accessories",
        "bike accessories", "engine oil", "tyre", "helmet", "dashcam", "study",
    ],
}


def smart_search(state: Dict[str, Any], req: Dict[str, Any]) -> Dict[str, Any]:
    """Python-powered natural-language smart search for nearby Services or Products."""
    query = str(req.get("query") or "").strip()[:300]
    mode = str(req.get("mode") or "service").strip().lower()
    if mode not in ("service", "product"):
        mode = "service"
    explicit_category = str(req.get("category") or "").strip()[:100]

    categories_pool = SERVICE_CATEGORIES if mode == "service" else PRODUCT_CATEGORIES
    keyword_map = SERVICE_APPLY_KEYWORDS if mode == "service" else PRODUCT_SEARCH_KEYWORDS
    lower = f" {query.lower()} "

    # 1. Extract optional location hints from query (PIN code / known city)
    pin_match = re.search(r"\b([1-9][0-9]{5})\b", query)
    detected_pin = pin_match.group(1) if pin_match else ""
    detected_city = ""
    for known_city in KNOWN_INDIAN_CITIES:
        if re.search(rf"\b{re.escape(known_city.lower())}\b", lower):
            detected_city = known_city
            break

    # 2. Extract optional max budget / price (e.g. "under 500", "below ₹1000")
    detected_max_price = None
    budget_match = re.search(
        r"\b(?:under|below|within|max|upto|up\s*to|less\s*than)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})\b",
        lower,
    )
    if budget_match:
        val = int(budget_match.group(1))
        if 20 <= val <= 500000:
            detected_max_price = val

    # 3. Extract meaningful non-stopword search keywords
    stop_words = {
        "need", "want", "find", "near", "nearby", "me", "for", "my", "the", "and", "with", "in", "at",
        "to", "of", "a", "an", "is", "are", "please", "urgent", "best", "good", "local", "service",
        "services", "under", "below", "within", "price", "cheap", "today", "now", "shop", "buy",
    }
    raw_tokens = [t for t in tokenize(query) if len(t) >= 2 and t not in stop_words and not t.isdigit()]
    extracted_keywords = list(dict.fromkeys(raw_tokens))[:10]

    # 4. Score categories using exact domain keyword matching + Naive Bayes classifier
    matched_categories: List[Dict[str, Any]] = []
    if explicit_category and explicit_category in categories_pool and not query:
        matched_categories = [{"category": explicit_category, "confidence": 1.0}]
    else:
        kw_scores: Dict[str, float] = {}
        if query:
            for cat, kws in keyword_map.items():
                score = 0.0
                for kw in kws:
                    kw_l = kw.lower().strip()
                    if not kw_l:
                        continue
                    if f" {kw_l} " in lower or (len(kw_l) >= 4 and kw_l in lower):
                        score += 2.6 if " " in kw_l else 1.7
                # Direct match against category name words
                for cat_tok in tokenize(cat):
                    if len(cat_tok) >= 3 and cat_tok in raw_tokens:
                        score += 1.4
                if score > 0:
                    kw_scores[cat] = score

        nb_top: List[Tuple[str, float]] = []
        if query:
            _, _, nb_top = classify_text(state, query, categories_pool)

        combined: Dict[str, float] = {}
        if explicit_category and explicit_category in categories_pool:
            combined[explicit_category] = combined.get(explicit_category, 0.0) + 3.0
        for cat, sc in kw_scores.items():
            combined[cat] = combined.get(cat, 0.0) + sc
        for cat, prob in nb_top:
            if prob >= 0.14:
                combined[cat] = combined.get(cat, 0.0) + (prob * 1.35)

        ranked = sorted(combined.items(), key=lambda kv: kv[1], reverse=True)
        if ranked:
            top_score = max(ranked[0][1], 1.0)
            for cat, sc in ranked[:4]:
                if sc >= top_score * 0.32 or cat == explicit_category:
                    conf = round(min(0.99, max(0.38, sc / max(top_score, 1.5))), 2)
                    matched_categories.append({"category": cat, "confidence": conf})

    primary_category = matched_categories[0]["category"] if matched_categories else (explicit_category or "")

    # 5. Lightweight non-PII training of user search intent
    if query and primary_category and extracted_keywords:
        train_nb_document(state, primary_category, " ".join(extracted_keywords[:8]), weight=1)
        searches = state.setdefault("search_counts", {})
        clean_q = " ".join(extracted_keywords[:5]).strip()
        if clean_q:
            searches[clean_q] = int(searches.get(clean_q, 0)) + 1
        state["total_events"] = int(state.get("total_events", 0)) + 1
        state["last_trained_at"] = now_utc_iso()
        save_state(state)

    if primary_category:
        summary = (
            f"Python matched \"{query or primary_category}\" to {primary_category}"
            + (f" (+{len(matched_categories) - 1} related)" if len(matched_categories) > 1 else "")
            + (f" under ₹{detected_max_price}" if detected_max_price else "")
            + "."
        )
    else:
        summary = "Showing all available nearby options."

    return {
        "ok": True,
        "mode": mode,
        "query": query,
        "primaryCategory": primary_category,
        "matchedCategories": matched_categories,
        "extractedKeywords": extracted_keywords,
        "detectedMaxPrice": detected_max_price,
        "detectedCity": detected_city,
        "detectedPostalCode": detected_pin,
        "summary": summary,
    }


def handle_payload(req: Dict[str, Any]) -> Dict[str, Any]:
    action = str((req or {}).get("action") or "status").strip().lower()
    state = load_state()

    if action == "status":
        return build_status_summary(state)
    if action == "sync_features":
        force = bool(req.get("force", True))
        changed = sync_all_app_features(state, force=force)
        if changed:
            save_state(state)
        return {
            "ok": True,
            "retrained": changed,
            "status": build_status_summary(state),
        }
    if action == "extract_url":
        url = str(req.get("url") or "").strip()
        target_type = str(req.get("targetType") or "product").strip().lower()
        include_img = bool(req.get("includeImageBase64", False))
        return extract_url_details(
            state,
            url,
            target_type=target_type,
            include_image_base64=include_img,
        )
    if action == "train":
        return ingest_training_event(state, req)
    if action == "ask":
        prompt = str(req.get("prompt") or "").strip()
        snapshot = req.get("snapshot") if isinstance(req.get("snapshot"), dict) else {}
        return handle_ask(state, prompt, snapshot)
    if action == "assist_service_apply":
        return assist_service_apply(state, req)
    if action == "smart_search":
        return smart_search(state, req)
    raise ValueError(f"Unsupported action: {action}")


def main() -> None:
    try:
        raw_input = sys.stdin.read()
        req = json.loads(raw_input) if raw_input.strip() else {}
    except Exception as exc:
        print(json.dumps({"error": f"Invalid JSON input: {exc}"}))
        sys.exit(1)

    try:
        result = handle_payload(req if isinstance(req, dict) else {})
        print(json.dumps(result, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
