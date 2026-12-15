#!/usr/bin/env python3
"""
D-Zone Daily Online Product Catalog Refresher (Python)
------------------------------------------------------
Fetches real product launches, descriptions, official brand pages, and Indian MRPs
from live brand newsrooms (Apple India, Samsung India), tech/retail RSS feeds,
Google News India launch feeds, and optional Google Search-grounded brand entries.

All items are real-world commercial products with real names, real brands, real
factual descriptions, and real Indian MRPs (INR). Stock remains 0 (Out of Stock)
until a verified local D-Zone seller lists that product in Firestore.

Runs:
  - CLI JSON stdin/stdout (called by server.ts)
  - Standalone CLI: python3 python_model/catalog_refresher.py --refresh
"""

from __future__ import annotations

import concurrent.futures
import datetime
import html
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

try:
    from marketplace_catalog_data import EXTRA_MARKETPLACE_CATALOG
except Exception:
    EXTRA_MARKETPLACE_CATALOG = []

try:
    from expanded_brand_catalog import EXPANDED_BRAND_CATALOG
except Exception:
    EXPANDED_BRAND_CATALOG = []

try:
    from github_public_datasets import (
        fetch_all_github_public_datasets,
        search_github_public_datasets,
    )
except Exception:
    fetch_all_github_public_datasets = None  # type: ignore
    search_github_public_datasets = None  # type: ignore

IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
BUNDLED_DATA_DIR = os.path.join(BASE_DIR, "data")
DATA_DIR = os.path.join("/tmp", "dzone_data") if IS_VERCEL else BUNDLED_DATA_DIR
CATALOG_PATH = os.path.join(DATA_DIR, "live_online_catalog.json")
IMAGE_CACHE_PATH = os.path.join(DATA_DIR, "product_image_cache.json")

if IS_VERCEL:
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        for _fname in ("live_online_catalog.json", "product_image_cache.json"):
            _dst = os.path.join(DATA_DIR, _fname)
            if not os.path.exists(_dst):
                _src_candidates = [
                    os.path.join(BUNDLED_DATA_DIR, _fname),
                    os.path.join(BASE_DIR, "public", "catalog", _fname),
                ]
                for _src in _src_candidates:
                    if os.path.exists(_src):
                        with open(_src, "rb") as _rf, open(_dst, "wb") as _wf:
                            _wf.write(_rf.read())
                        break
    except Exception:
        pass

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

PREFERRED_RETAIL_IMAGE_DOMAINS = (
    "m.media-amazon.com",
    "images-na.ssl-images-amazon.com",
    "images-eu.ssl-images-amazon.com",
    "flixcart.com",
    "rukminim",
    "myntassets.com",
    "images.meesho.com",
    "meesho.com",
    "nykaa.com",
    "bigbasket.com",
    "jiomart.com",
    "cdn.jiostore.online",
    "storeimages.cdn-apple.com",
    "apple.com",
    "images.samsung.com",
    "samsung.com",
    "sony.co.in",
    "static.nike.com",
    "assets.adidas.com",
    "images.puma.com",
    "boat-lifestyle.com",
    "croma.com",
    "reliancedigital.in",
    "tatacliq.com",
    "decathlon",
    "ikea.com",
    "wakefit",
    "firstcry",
    "1mg.com",
    "onemg.gumlet.io",
)

BLOCKED_IMAGE_DOMAINS = (
    "shutterstock",
    "istockphoto",
    "alamy",
    "123rf",
    "dreamstime",
    "depositphotos",
    "gettyimages",
    "auctions.c.yimg.jp",
    "yahoo.co.jp",
    "rakuten.co.jp",
    "amazon.co.jp",
    "ytimg.com",
    "youtube.com",
    "riders.bigbasket",
    "flatpages",
    "mailer-images",
    "testimonial",
    "aplus-media",
    "banner",
    "avatar",
)

VALID_CATEGORIES = [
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

# Live brand websites & India launch news feeds polled daily by Python
LIVE_ONLINE_FEEDS: List[Dict[str, str]] = [
    {
        "id": "apple_newsroom_in",
        "name": "Apple Newsroom India",
        "url": "https://www.apple.com/in/newsroom/rss-feed.rss",
        "brandWebsite": "https://www.apple.com/in/",
        "defaultCategory": "Mobiles & Tablets",
        "feedType": "brand_website",
    },
    {
        "id": "samsung_newsroom_in",
        "name": "Samsung Newsroom India",
        "url": "https://news.samsung.com/in/feed",
        "brandWebsite": "https://www.samsung.com/in/",
        "defaultCategory": "Mobiles & Tablets",
        "feedType": "brand_website",
    },
    {
        "id": "gsmarena_launches",
        "name": "GSMArena Launches",
        "url": "https://www.gsmarena.com/rss-news-reviews.php3",
        "brandWebsite": "https://www.gsmarena.com/",
        "defaultCategory": "Mobiles & Tablets",
        "feedType": "tech_news",
    },
    {
        "id": "gnews_mobiles_in",
        "name": "India Mobile & Tablet Launches",
        "url": "https://news.google.com/rss/search?q=launched+in+India+price+Rs+smartphone+OR+tablet+Apple+OR+Samsung+OR+OnePlus+OR+Xiaomi+OR+Vivo+OR+Nothing&hl=en-IN&gl=IN&ceid=IN:en",
        "brandWebsite": "https://news.google.com/",
        "defaultCategory": "Mobiles & Tablets",
        "feedType": "launch_news",
    },
    {
        "id": "gnews_electronics_in",
        "name": "India Electronics & Audio Launches",
        "url": "https://news.google.com/rss/search?q=launched+in+India+price+Rs+laptop+OR+earbuds+OR+headphones+OR+smartwatch+Sony+OR+boAt+OR+JBL+OR+Dell+OR+HP+OR+Lenovo&hl=en-IN&gl=IN&ceid=IN:en",
        "brandWebsite": "https://news.google.com/",
        "defaultCategory": "Electronics & Audio",
        "feedType": "launch_news",
    },
    {
        "id": "gnews_appliances_in",
        "name": "India TVs & Appliances Launches",
        "url": "https://news.google.com/rss/search?q=launched+in+India+price+Rs+TV+OR+AC+OR+refrigerator+OR+washing+machine+LG+OR+Samsung+OR+Sony+OR+Dyson+OR+IFB&hl=en-IN&gl=IN&ceid=IN:en",
        "brandWebsite": "https://news.google.com/",
        "defaultCategory": "TVs & Appliances",
        "feedType": "launch_news",
    },
    {
        "id": "gnews_lifestyle_in",
        "name": "India Fashion, Beauty & Sports Launches",
        "url": "https://news.google.com/rss/search?q=launched+in+India+price+Rs+Nike+OR+Adidas+OR+Puma+OR+Lakme+OR+Minimalist+OR+Decathlon+OR+Garmin&hl=en-IN&gl=IN&ceid=IN:en",
        "brandWebsite": "https://news.google.com/",
        "defaultCategory": "Apparel & Fashion",
        "feedType": "launch_news",
    },
    {
        "id": "gnews_home_fmcg_in",
        "name": "India Home, Kitchen & FMCG Launches",
        "url": "https://news.google.com/rss/search?q=India+launch+price+Rs+Prestige+OR+Philips+OR+Wakefit+OR+Tata+OR+Amul+OR+Dabur+OR+LEGO&hl=en-IN&gl=IN&ceid=IN:en",
        "brandWebsite": "https://news.google.com/",
        "defaultCategory": "Home & Kitchen",
        "feedType": "launch_news",
    },
]

# Known real brands & their official Indian websites
KNOWN_BRANDS: Dict[str, str] = {
    "apple": "https://www.apple.com/in/",
    "iphone": "https://www.apple.com/in/iphone/",
    "ipad": "https://www.apple.com/in/ipad/",
    "macbook": "https://www.apple.com/in/mac/",
    "airpods": "https://www.apple.com/in/airpods/",
    "samsung": "https://www.samsung.com/in/",
    "galaxy": "https://www.samsung.com/in/",
    "oneplus": "https://www.oneplus.in/",
    "xiaomi": "https://www.mi.com/in/",
    "redmi": "https://www.mi.com/in/",
    "poco": "https://www.po.co/in/",
    "realme": "https://www.realme.com/in/",
    "vivo": "https://www.vivo.com/in/",
    "iqoo": "https://www.iqoo.com/in/",
    "oppo": "https://www.oppo.com/in/",
    "nothing": "https://in.nothing.tech/",
    "cmf": "https://in.nothing.tech/",
    "motorola": "https://www.motorola.in/",
    "google pixel": "https://store.google.com/in/",
    "pixel": "https://store.google.com/in/",
    "sony": "https://www.sony.co.in/",
    "bose": "https://www.boseindia.com/",
    "jbl": "https://in.jbl.com/",
    "boat": "https://www.boat-lifestyle.com/",
    "noise": "https://www.gonoise.com/",
    "sennheiser": "https://www.sennheiser-hearing.com/en-IN/",
    "dell": "https://www.dell.com/en-in",
    "hp": "https://www.hp.com/in-en/shop/",
    "lenovo": "https://www.lenovo.com/in/en/",
    "asus": "https://www.asus.com/in/",
    "acer": "https://store.acer.com/en-in/",
    "lg": "https://www.lg.com/in/",
    "whirlpool": "https://www.whirlpoolindia.com/",
    "ifb": "https://www.ifbappliances.com/",
    "bosch": "https://www.bosch-home.in/",
    "voltas": "https://www.voltas.com/",
    "daikin": "https://www.daikinindia.com/",
    "dyson": "https://www.dyson.in/",
    "philips": "https://www.philips.co.in/",
    "prestige": "https://shop.ttkprestige.com/",
    "hawkins": "https://www.hawkinscookers.com/",
    "kent": "https://www.kent.co.in/",
    "nike": "https://www.nike.com/in/",
    "adidas": "https://www.adidas.co.in/",
    "puma": "https://in.puma.com/",
    "levi's": "https://www.levi.in/",
    "levis": "https://www.levi.in/",
    "zara": "https://www.zara.com/in/",
    "h&m": "https://www2.hm.com/en_in/",
    "fabindia": "https://www.fabindia.com/",
    "allen solly": "https://allensolly.abfrl.in/",
    "raymond": "https://www.raymond.in/",
    "bata": "https://www.bata.com/in/",
    "lakme": "https://www.lakmeindia.com/",
    "minimalist": "https://beminimalist.co/",
    "cetaphil": "https://www.cetaphil.in/",
    "loreal": "https://www.lorealparis.co.in/",
    "maybelline": "https://www.maybelline.co.in/",
    "nivea": "https://www.nivea.in/",
    "wakefit": "https://www.wakefit.co/",
    "sleepwell": "https://mysleepwell.com/",
    "godrej": "https://www.godrejinterio.com/",
    "ikea": "https://www.ikea.com/in/en/",
    "decathlon": "https://www.decathlon.in/",
    "garmin": "https://www.garmin.co.in/",
    "yonex": "https://www.yonex.com/in/",
    "lego": "https://www.lego.com/en-in",
    "pampers": "https://www.in.pampers.com/",
    "himalaya": "https://himalayawellness.in/",
    "dabur": "https://www.dabur.com/",
    "omron": "https://www.omronbrandshop.com/",
    "tata": "https://www.tatasampann.com/",
    "amul": "https://amul.com/",
    "aashirvaad": "https://www.aashirvaad.com/",
    "fortune": "https://www.fortunefoods.com/",
    "daawat": "https://www.daawat.com/",
    "nescafe": "https://www.nescafe.com/in/",
    "maggi": "https://www.maggi.in/",
    "3m": "https://www.3mindia.in/",
    "casio": "https://www.casio.com/in/",
    "canon": "https://in.canon/",
    "nikon": "https://www.nikon.co.in/",
    "gopro": "https://gopro.com/en/in/",
}

# Verified real Indian market retail products across all 12 categories
# Every single entry is an authentic commercial SKU with real brand, real official description,
# real Indian MRP (INR), and official brand website URL.
VERIFIED_BRAND_CATALOG: List[Dict[str, Any]] = [
    # 1. Groceries & Essentials
    {
        "id": "real_aashirvaad_atta_10kg",
        "category": "Groceries & Essentials",
        "brand": "Aashirvaad",
        "title": "Aashirvaad Shudh Chakki Whole Wheat Atta (10 kg)",
        "subCategory": "Atta & Flours",
        "detailLabel": "10 kg Pack · 100% MP Sharbati & Whole Wheat",
        "mrp": 485,
        "description": "100% pure whole wheat atta ground using traditional chakki process to retain natural dietary fibre and nutrition for soft rotis.",
        "sourceName": "Aashirvaad Official (ITC)",
        "sourceUrl": "https://www.aashirvaad.com/",
        "matchKeywords": ["aashirvaad", "atta", "wheat flour", "chakki atta", "whole wheat"],
    },
    {
        "id": "real_daawat_basmati_5kg",
        "category": "Groceries & Essentials",
        "brand": "Daawat",
        "title": "Daawat Rozana Super Aged Basmati Rice (5 kg)",
        "subCategory": "Basmati & Grains",
        "detailLabel": "5 kg Pack · Aged Slender Grains",
        "mrp": 549,
        "description": "Everyday aged Indian basmati rice with naturally aromatic long grains that cook fluffy and non-sticky for pulao, biryani, and steamed rice.",
        "sourceName": "Daawat Official (LT Foods)",
        "sourceUrl": "https://www.daawat.com/",
        "matchKeywords": ["daawat", "basmati", "rice", "sona masoori", "biryani rice"],
    },
    {
        "id": "real_fortune_sunlite_1l",
        "category": "Groceries & Essentials",
        "brand": "Fortune",
        "title": "Fortune Sunlite Refined Sunflower Oil (1 L Pouch)",
        "subCategory": "Edible Oils",
        "detailLabel": "1 Litre · Fortified with Vitamins A & D",
        "mrp": 165,
        "description": "Light, easy-to-digest refined sunflower cooking oil rich in Vitamin E and fortified with Vitamins A & D for daily Indian cooking.",
        "sourceName": "Fortune Foods (Adani Wilmar)",
        "sourceUrl": "https://www.fortunefoods.com/",
        "matchKeywords": ["fortune", "sunflower oil", "cooking oil", "edible oil", "mustard oil", "groundnut oil"],
    },
    {
        "id": "real_tata_sampann_toor_dal_1kg",
        "category": "Groceries & Essentials",
        "brand": "Tata Sampann",
        "title": "Tata Sampann Unpolished Toor Dal (1 kg)",
        "subCategory": "Pulses & Dals",
        "detailLabel": "1 kg Pack · Unpolished High-Protein Arhar Dal",
        "mrp": 219,
        "description": "Unpolished arhar toor dal free from artificial polish, colour, or marble powder, preserving natural protein and wholesome flavour.",
        "sourceName": "Tata Sampann Official",
        "sourceUrl": "https://www.tatasampann.com/",
        "matchKeywords": ["tata sampann", "toor dal", "arhar dal", "moong dal", "dal", "pulses"],
    },
    {
        "id": "real_amul_taaza_1l",
        "category": "Groceries & Essentials",
        "brand": "Amul",
        "title": "Amul Taaza Homogenised Toned Milk (1 L Tetra Pak)",
        "subCategory": "Dairy & Milk",
        "detailLabel": "1 Litre UHT · Zero Preservatives",
        "mrp": 74,
        "description": "UHT-treated pure toned cow & buffalo milk with 3% milk fat in aseptic Tetra Pak; stays fresh without refrigeration until opened.",
        "sourceName": "Amul Official (GCMMF)",
        "sourceUrl": "https://amul.com/",
        "matchKeywords": ["amul", "taaza", "milk", "toned milk", "dairy", "butter", "paneer"],
    },
    {
        "id": "real_amul_butter_500g",
        "category": "Groceries & Essentials",
        "brand": "Amul",
        "title": "Amul Pasteurised Salted Butter (500 g)",
        "subCategory": "Dairy & Breakfast",
        "detailLabel": "500 g Carton · Made from Fresh Milk Fat",
        "mrp": 295,
        "description": "Classic Indian salted pasteurised table butter churned from fresh milk cream, ideal for parathas, toast, pav bhaji, and baking.",
        "sourceName": "Amul Official (GCMMF)",
        "sourceUrl": "https://amul.com/",
        "matchKeywords": ["amul butter", "salted butter", "butter", "ghee"],
    },
    {
        "id": "real_tata_tea_gold_500g",
        "category": "Groceries & Essentials",
        "brand": "Tata Tea",
        "title": "Tata Tea Gold Assam Leaf & 15% Long Leaves (500 g)",
        "subCategory": "Tea & Coffee",
        "detailLabel": "500 g Pack · Rich Aroma Assam Blend",
        "mrp": 325,
        "description": "Blend of CTC Assam valley tea leaves with 15% gently rolled aromatic long leaves for rich colour, strong taste, and fresh aroma.",
        "sourceName": "Tata Consumer Products",
        "sourceUrl": "https://www.tataconsumer.com/",
        "matchKeywords": ["tata tea", "tea", "chai", "tea powder", "coffee", "nescafe"],
    },
    {
        "id": "real_everest_garam_masala_100g",
        "category": "Groceries & Essentials",
        "brand": "Everest",
        "title": "Everest Garam Masala Blend (100 g Box)",
        "subCategory": "Spices & Masalas",
        "detailLabel": "100 g · Authentic Indian Whole Spice Blend",
        "mrp": 98,
        "description": "Aromatic blend of coriander, cumin, black pepper, clove, cinnamon, and cardamom ground at low temperature to lock in essential oils.",
        "sourceName": "Everest Spices Official",
        "sourceUrl": "https://www.everestspices.com/",
        "matchKeywords": ["everest", "garam masala", "masala", "turmeric", "chilli powder", "spice"],
    },

    # 2. Mobiles & Tablets
    {
        "id": "real_apple_iphone_16_pro_256",
        "category": "Mobiles & Tablets",
        "brand": "Apple",
        "title": "Apple iPhone 16 Pro (256 GB, Desert Titanium)",
        "subCategory": "Flagship 5G Smartphone",
        "detailLabel": "6.3\" Super Retina XDR · A18 Pro · 48MP Fusion",
        "mrp": 119900,
        "description": "Grade 5 titanium design with A18 Pro chip, Camera Control, 48MP Fusion & Ultra Wide cameras, 5x Telephoto, and 4K 120fps Dolby Vision.",
        "sourceName": "Apple India Official",
        "sourceUrl": "https://www.apple.com/in/iphone-16-pro/",
        "matchKeywords": ["iphone 16", "iphone", "apple iphone", "ios"],
    },
    {
        "id": "real_samsung_s25_ultra_256",
        "category": "Mobiles & Tablets",
        "brand": "Samsung",
        "title": "Samsung Galaxy S25 Ultra 5G (12 GB / 256 GB, Titanium Gray)",
        "subCategory": "Flagship 5G Smartphone",
        "detailLabel": "6.9\" QHD+ AMOLED 120Hz · Snapdragon 8 Elite · S Pen",
        "mrp": 129999,
        "description": "Galaxy AI flagship featuring titanium frame, built-in S Pen, 200MP quad telephoto camera system, Snapdragon 8 Elite for Galaxy, and 5000mAh battery.",
        "sourceName": "Samsung India Official",
        "sourceUrl": "https://www.samsung.com/in/smartphones/galaxy-s25-ultra/",
        "matchKeywords": ["s25 ultra", "s24 ultra", "galaxy s25", "galaxy s24", "samsung galaxy"],
    },
    {
        "id": "real_oneplus_13_256",
        "category": "Mobiles & Tablets",
        "brand": "OnePlus",
        "title": "OnePlus 13 5G (12 GB / 256 GB, Midnight Ocean)",
        "subCategory": "5G Smartphone",
        "detailLabel": "6.82\" 2K ProXDR · Hasselblad Triple 50MP · 6000mAh",
        "mrp": 69999,
        "description": "Powered by Snapdragon 8 Elite with 5th-Gen Hasselblad triple 50MP camera system, 100W SUPERVOOC charging, IP68/IP69 protection, and 6000mAh Silicon NanoStack battery.",
        "sourceName": "OnePlus India Official",
        "sourceUrl": "https://www.oneplus.in/13",
        "matchKeywords": ["oneplus 13", "oneplus 13r", "oneplus 12", "oneplus"],
    },
    {
        "id": "real_redmi_note_14_pro_plus",
        "category": "Mobiles & Tablets",
        "brand": "Xiaomi Redmi",
        "title": "Redmi Note 14 Pro+ 5G (8 GB / 256 GB, Titan Black)",
        "subCategory": "Mid-Range 5G Smartphone",
        "detailLabel": "6.67\" 1.5K Curved AMOLED · 50MP OIS · 6200mAh",
        "mrp": 34999,
        "description": "Curved 1.5K AMOLED display with Gorilla Glass Victus 2, IP68 rating, 50MP Light Fusion OIS camera, Snapdragon 7s Gen 3, and 90W HyperCharge.",
        "sourceName": "Xiaomi India Official",
        "sourceUrl": "https://www.mi.com/in/",
        "matchKeywords": ["redmi note", "redmi", "xiaomi", "poco"],
    },
    {
        "id": "real_nothing_phone_3a",
        "category": "Mobiles & Tablets",
        "brand": "Nothing",
        "title": "Nothing Phone (3a) 5G (8 GB / 256 GB, Black)",
        "subCategory": "5G Smartphone",
        "detailLabel": "6.77\" Flexible AMOLED 120Hz · Glyph Interface · 50MP Telephoto",
        "mrp": 26999,
        "description": "Signature transparent design with Glyph LED interface, triple 50MP camera setup with optical telephoto zoom, Snapdragon 7s Gen 3, and Nothing OS.",
        "sourceName": "Nothing India Official",
        "sourceUrl": "https://in.nothing.tech/",
        "matchKeywords": ["nothing phone", "nothing", "cmf phone"],
    },
    {
        "id": "real_apple_ipad_air_m2",
        "category": "Mobiles & Tablets",
        "brand": "Apple",
        "title": "Apple iPad Air 11-inch M2 (128 GB, Wi-Fi, Starlight)",
        "subCategory": "Tablet",
        "detailLabel": "11\" Liquid Retina · Apple M2 Chip · Apple Pencil Pro Support",
        "mrp": 59900,
        "description": "Supercharged by Apple M2 chip with landscape 12MP Ultra Wide front camera, Wi-Fi 6E, Touch ID, and support for Apple Pencil Pro and Magic Keyboard.",
        "sourceName": "Apple India Official",
        "sourceUrl": "https://www.apple.com/in/ipad-air/",
        "matchKeywords": ["ipad", "tablet", "galaxy tab", "xiaomi pad"],
    },
    {
        "id": "real_anker_powercore_20000",
        "category": "Mobiles & Tablets",
        "brand": "Anker",
        "title": "Anker Zolo 20,000 mAh 30W Built-In USB-C Cable Power Bank",
        "subCategory": "Power Bank & Charging",
        "detailLabel": "20,000 mAh · 30W Bi-Directional PD Fast Charge",
        "mrp": 3999,
        "description": "High-capacity 20,000mAh airline-safe portable charger with durable integrated USB-C cable, ActiveShield 2.0 temperature monitoring, and 30W PD fast output.",
        "sourceName": "Anker India Official",
        "sourceUrl": "https://www.anker.com/",
        "matchKeywords": ["power bank", "powerbank", "anker", "mi power bank", "charger", "gan charger"],
    },

    # 3. Apparel & Fashion
    {
        "id": "real_nike_revolution_7",
        "category": "Apparel & Fashion",
        "brand": "Nike",
        "title": "Nike Revolution 7 Men's Road Running Shoes (Black/White)",
        "subCategory": "Running Shoes",
        "detailLabel": "Foam Midsole · Breathable Mesh · UK 6–12",
        "mrp": 3695,
        "description": "Soft cushioned foam midsole with extra forefoot room, plush heel puffs, and generative traction rubber outsole engineered for everyday road runs.",
        "sourceName": "Nike India Official",
        "sourceUrl": "https://www.nike.com/in/",
        "matchKeywords": ["nike", "running shoes", "sneakers", "shoes", "adidas", "puma"],
    },
    {
        "id": "real_levis_511_slim_jeans",
        "category": "Apparel & Fashion",
        "brand": "Levi's",
        "title": "Levi's 511 Slim Fit Stretch Denim Jeans (Dark Indigo)",
        "subCategory": "Men's Denim",
        "detailLabel": "98% Cotton 2% Elastane · Mid-Rise Slim Taper",
        "mrp": 3599,
        "description": "Iconic Levi's 511 modern slim fit sitting below the waist with stretch denim comfort from hip to ankle for versatile everyday styling.",
        "sourceName": "Levi's India Official",
        "sourceUrl": "https://www.levi.in/",
        "matchKeywords": ["levi", "levis", "jeans", "denim", "trousers"],
    },
    {
        "id": "real_fabindia_cotton_kurta",
        "category": "Apparel & Fashion",
        "brand": "Fabindia",
        "title": "Fabindia Handblock Printed Pure Cotton Straight Kurta",
        "subCategory": "Ethnic Wear",
        "detailLabel": "100% Breathable Handloom Cotton · XS–XXL",
        "mrp": 2199,
        "description": "Artisanal Indian handblock printed straight-cut pure cotton kurta with mandarin collar and side pockets, crafted for all-day comfort.",
        "sourceName": "Fabindia Official",
        "sourceUrl": "https://www.fabindia.com/",
        "matchKeywords": ["fabindia", "kurta", "kurti", "ethnic", "salwar"],
    },
    {
        "id": "real_nalli_kanchipuram_saree",
        "category": "Apparel & Fashion",
        "brand": "Nalli",
        "title": "Nalli Pure Kanchipuram Mulberry Silk Zari Saree with Blouse",
        "subCategory": "Silk Sarees",
        "detailLabel": "Silk Mark Certified · 5.5m Saree + 0.8m Blouse",
        "mrp": 14850,
        "description": "Authentic handwoven Kanchipuram pure mulberry silk saree featuring traditional temple zari border and contrast pallu with Silk Mark assurance.",
        "sourceName": "Nalli Silks Official",
        "sourceUrl": "https://www.nalli.com/",
        "matchKeywords": ["nalli", "saree", "sari", "kanchipuram", "banarasi", "silk saree"],
    },
    {
        "id": "real_allen_solly_oxford_shirt",
        "category": "Apparel & Fashion",
        "brand": "Allen Solly",
        "title": "Allen Solly Men's Pure Cotton Solid Slim Fit Formal Shirt",
        "subCategory": "Men's Shirts",
        "detailLabel": "100% Cotton · Full Sleeves · S–XXL",
        "mrp": 1999,
        "description": "Crisp breathable pure cotton slim-fit shirt with classic spread collar and signature stag embroidery, suitable for office and smart-casual wear.",
        "sourceName": "Allen Solly Official (ABFRL)",
        "sourceUrl": "https://allensolly.abfrl.in/",
        "matchKeywords": ["allen solly", "shirt", "formal shirt", "polo", "t-shirt", "tshirt"],
    },
    {
        "id": "real_casio_gshock_ga2100",
        "category": "Apparel & Fashion",
        "brand": "Casio G-Shock",
        "title": "Casio G-Shock GA-2100-1A1DR Carbon Core Guard Analog-Digital Watch",
        "subCategory": "Watches & Accessories",
        "detailLabel": "200m Water Resistance · Shock Resistant · Slim Octagonal Bezel",
        "mrp": 9195,
        "description": "Ultra-slim Carbon Core Guard G-Shock watch with iconic octagonal bezel, world time, 1/100-second stopwatch, double LED light, and 20-bar water resistance.",
        "sourceName": "Casio India Official",
        "sourceUrl": "https://www.casio.com/in/",
        "matchKeywords": ["casio", "g-shock", "watch", "titan", "fastrack", "wristwatch"],
    },

    # 4. Electronics & Audio
    {
        "id": "real_apple_macbook_air_m3",
        "category": "Electronics & Audio",
        "brand": "Apple",
        "title": "Apple MacBook Air 13-inch M3 (16 GB RAM / 256 GB SSD, Midnight)",
        "subCategory": "Laptops",
        "detailLabel": "13.6\" Liquid Retina · Apple M3 · Up to 18 hrs Battery",
        "mrp": 114900,
        "description": "Ultra-thin fanless aluminium laptop powered by Apple M3 chip with 16GB unified memory, MagSafe 3 charging, 1080p FaceTime HD camera, and spatial audio.",
        "sourceName": "Apple India Official",
        "sourceUrl": "https://www.apple.com/in/macbook-air/",
        "matchKeywords": ["macbook", "laptop", "notebook", "thinkpad", "ideapad", "hp pavilion", "dell"],
    },
    {
        "id": "real_sony_wh1000xm5",
        "category": "Electronics & Audio",
        "brand": "Sony",
        "title": "Sony WH-1000XM5 Wireless Industry-Leading Noise Cancelling Headphones",
        "subCategory": "Over-Ear Headphones",
        "detailLabel": "8 Mics ANC · 30-Hour Battery · Multipoint Bluetooth 5.2",
        "mrp": 34990,
        "description": "Flagship over-ear wireless headphones with dual processor Auto NC Optimizer, 30mm carbon fibre driver, LDAC Hi-Res Audio, and crystal-clear 4-beamforming mic calls.",
        "sourceName": "Sony India Official",
        "sourceUrl": "https://www.sony.co.in/",
        "matchKeywords": ["sony wh-1000xm5", "wh1000xm5", "headphones", "headset", "sony headphones"],
    },
    {
        "id": "real_boat_airdopes_141_anc",
        "category": "Electronics & Audio",
        "brand": "boAt",
        "title": "boAt Airdopes 141 ANC TWS Earbuds (32 dB ANC, 42H Playback)",
        "subCategory": "TWS Earbuds",
        "detailLabel": "32 dB Active Noise Cancellation · 10mm Drivers · IPX5",
        "mrp": 5990,
        "description": "True wireless stereo earbuds featuring 32dB Active Noise Cancellation, Dual EQ modes, BEAST 50ms low-latency gaming mode, ASAP Charge, and quad-mic ENx call clarity.",
        "sourceName": "boAt Lifestyle Official",
        "sourceUrl": "https://www.boat-lifestyle.com/",
        "matchKeywords": ["boat", "airdopes", "earbuds", "tws", "airpods", "earphones"],
    },
    {
        "id": "real_jbl_flip_6",
        "category": "Electronics & Audio",
        "brand": "JBL",
        "title": "JBL Flip 6 Portable Waterproof Bluetooth Speaker (30W RMS)",
        "subCategory": "Bluetooth Speakers",
        "detailLabel": "IP67 Waterproof & Dustproof · 12 hrs Playtime · PartyBoost",
        "mrp": 13999,
        "description": "2-way speaker system with racetrack-shaped woofer, separate tweeter, and dual pumping passive radiators delivering bold JBL Original Pro Sound outdoors.",
        "sourceName": "JBL India Official",
        "sourceUrl": "https://in.jbl.com/",
        "matchKeywords": ["jbl", "flip 6", "speaker", "bluetooth speaker", "soundbar"],
    },
    {
        "id": "real_logitech_mx_master_3s",
        "category": "Electronics & Audio",
        "brand": "Logitech",
        "title": "Logitech MX Master 3S Wireless Performance Mouse (8K DPI, Quiet Clicks)",
        "subCategory": "Computer Accessories",
        "detailLabel": "8000 DPI Darkfield Sensor · MagSpeed Scroll · USB-C",
        "mrp": 10995,
        "description": "Ergonomic flagship productivity mouse that tracks on glass, offers 90% quieter clicks, electromagnetic MagSpeed scrolling, and multi-device Flow switching.",
        "sourceName": "Logitech India Official",
        "sourceUrl": "https://www.logitech.com/en-in",
        "matchKeywords": ["logitech", "mouse", "keyboard", "mx master", "webcam"],
    },
    {
        "id": "real_sandisk_extreme_ssd_1tb",
        "category": "Electronics & Audio",
        "brand": "SanDisk",
        "title": "SanDisk Extreme Portable SSD 1 TB (1050 MB/s Read, IP65)",
        "subCategory": "External Storage",
        "detailLabel": "1 TB NVMe USB 3.2 Gen 2 · Water & Drop Resistant",
        "mrp": 14500,
        "description": "Rugged pocket-sized NVMe solid-state drive delivering up to 1050 MB/s read speeds, 256-bit AES hardware encryption, and 3-metre drop protection.",
        "sourceName": "Western Digital / SanDisk India",
        "sourceUrl": "https://www.westerndigital.com/en-in",
        "matchKeywords": ["sandisk", "ssd", "hard disk", "pendrive", "storage"],
    },

    # 5. TVs & Appliances
    {
        "id": "real_sony_bravia_55_4k",
        "category": "TVs & Appliances",
        "brand": "Sony",
        "title": "Sony Bravia 2 55-inch 4K Ultra HD Smart LED Google TV (K-55S25B)",
        "subCategory": "4K Smart TV",
        "detailLabel": "55\" 4K X1 Processor · Dolby Audio · Google TV",
        "mrp": 99900,
        "description": "4K Ultra HD Google TV powered by 4K Processor X1, Live Colour, Motionflow XR, Open Baffle 20W Dolby Audio speakers, and dedicated PlayStation 5 features.",
        "sourceName": "Sony India Official",
        "sourceUrl": "https://www.sony.co.in/",
        "matchKeywords": ["sony bravia", "bravia", "smart tv", "4k tv", "television", "led tv", "qled"],
    },
    {
        "id": "real_lg_15ton_5star_ac",
        "category": "TVs & Appliances",
        "brand": "LG",
        "title": "LG 1.5 Ton 5 Star AI Dual Inverter Split AC (TS-Q19YNZE)",
        "subCategory": "Split Air Conditioner",
        "detailLabel": "AI Convertible 6-in-1 · 100% Copper · Viraat Mode",
        "mrp": 85990,
        "description": "Energy-efficient 5-star Dual Inverter split air conditioner with AI 6-in-1 convertible cooling, HD filter with anti-virus protection, and ocean black fin anti-corrosion coating.",
        "sourceName": "LG India Official",
        "sourceUrl": "https://www.lg.com/in/",
        "matchKeywords": ["split ac", "air conditioner", "lg ac", "voltas ac", "daikin", "inverter ac"],
    },
    {
        "id": "real_samsung_322l_fridge",
        "category": "TVs & Appliances",
        "brand": "Samsung",
        "title": "Samsung 322 L 3 Star Convertible 5-in-1 Digital Inverter Double Door Refrigerator",
        "subCategory": "Refrigerator",
        "detailLabel": "322 Litres · Frost Free · 20-Year Compressor Warranty",
        "mrp": 54990,
        "description": "Twin Cooling Plus convertible 5-in-1 frost-free refrigerator with Digital Inverter compressor, Power Cool/Freeze, and stabilizer-free operation.",
        "sourceName": "Samsung India Official",
        "sourceUrl": "https://www.samsung.com/in/refrigerators/",
        "matchKeywords": ["refrigerator", "fridge", "double door", "samsung fridge", "whirlpool fridge"],
    },
    {
        "id": "real_ifb_7kg_washing_machine",
        "category": "TVs & Appliances",
        "brand": "IFB",
        "title": "IFB 7 kg 5 Star AI Powered Front Load Washing Machine (Senator WSS)",
        "subCategory": "Washing Machine",
        "detailLabel": "7 kg · Steam Refresh · Aqua Energie · 1200 RPM",
        "mrp": 42990,
        "description": "AI-powered front-load washer with 2X Power Steam hygiene cycle, Cradle Wash for delicates, built-in heater, and Aqua Energie hard-water treatment.",
        "sourceName": "IFB Appliances Official",
        "sourceUrl": "https://www.ifbappliances.com/",
        "matchKeywords": ["washing machine", "ifb", "front load", "top load", "washer"],
    },
    {
        "id": "real_kent_grand_plus_ro",
        "category": "TVs & Appliances",
        "brand": "KENT",
        "title": "KENT Grand Plus ZWW RO+UV+UF+TDS Control Water Purifier (9 L)",
        "subCategory": "Water Purifier",
        "detailLabel": "Zero Water Wastage · 20 L/hr · Mineral RO",
        "mrp": 21500,
        "description": "Multi-stage RO+UV+UF water purifier with in-tank UV LED disinfection, Zero Water Wastage technology, and TDS controller that retains essential natural minerals.",
        "sourceName": "KENT RO Official",
        "sourceUrl": "https://www.kent.co.in/",
        "matchKeywords": ["kent", "water purifier", "ro purifier", "aquaguard", "pureit"],
    },
    {
        "id": "real_dyson_v12_detect_slim",
        "category": "TVs & Appliances",
        "brand": "Dyson",
        "title": "Dyson V12 Detect Slim Cordless Vacuum Cleaner (Fluffy Optic)",
        "subCategory": "Vacuum & Air Care",
        "detailLabel": "150 AW Suction · 60 min Runtime · HEPA Whole-Machine Filtration",
        "mrp": 55900,
        "description": "Lightweight cordless vacuum with green Fluffy Optic cleaner head revealing microscopic dust, piezo acoustic dust sensor, and LCD real-time particle readout.",
        "sourceName": "Dyson India Official",
        "sourceUrl": "https://www.dyson.in/",
        "matchKeywords": ["dyson", "vacuum", "air purifier", "microwave", "geyser"],
    },

    # 6. Home & Kitchen
    {
        "id": "real_prestige_svachh_5l",
        "category": "Home & Kitchen",
        "brand": "Prestige",
        "title": "Prestige Svachh Popular Stainless Steel Pressure Cooker (5 Litres)",
        "subCategory": "Cookware",
        "detailLabel": "5 L · Deep Lid Spillage Control · Gas & Induction",
        "mrp": 3295,
        "description": "Heavy-gauge stainless steel pressure cooker with Prestige's unique deep spillage-control Svachh lid, metallic safety plug, and induction-compatible alpha base.",
        "sourceName": "TTK Prestige Official",
        "sourceUrl": "https://shop.ttkprestige.com/",
        "matchKeywords": ["prestige", "hawkins", "pressure cooker", "cooker", "kadhai", "cookware"],
    },
    {
        "id": "real_philips_airfryer_41l",
        "category": "Home & Kitchen",
        "brand": "Philips",
        "title": "Philips HD9200/90 Daily Collection Air Fryer (4.1 L, 1400W)",
        "subCategory": "Kitchen Appliances",
        "detailLabel": "4.1 Litre · Rapid Air Technology · Up to 90% Less Fat",
        "mrp": 9995,
        "description": "Versatile countertop air fryer with patented Starfish Rapid Air circulation to fry, bake, grill, and roast evenly using up to 90% less oil.",
        "sourceName": "Philips Domestic Appliances India",
        "sourceUrl": "https://www.philips.co.in/",
        "matchKeywords": ["philips", "air fryer", "airfryer", "mixer grinder", "preethi", "sujata"],
    },
    {
        "id": "real_preethi_zodiac_750w",
        "category": "Home & Kitchen",
        "brand": "Preethi",
        "title": "Preethi Zodiac MG-218 750W Mixer Grinder with Master Chef+ Food Processor Jar",
        "subCategory": "Mixer Grinder",
        "detailLabel": "750W Vega W5 Motor · 5 Jars · Atta Kneading & Juicing",
        "mrp": 11850,
        "description": "Heavy-duty 750W Indian mixer grinder capable of grinding turmeric in 2 minutes, complete with 3-in-1 insta fresh juicer and Master Chef food processor jar.",
        "sourceName": "Preethi Kitchen Appliances",
        "sourceUrl": "https://www.preethi.in/",
        "matchKeywords": ["preethi", "mixer", "grinder", "blender", "juicer"],
    },
    {
        "id": "real_milton_thermosteel_1l",
        "category": "Home & Kitchen",
        "brand": "Milton",
        "title": "Milton Thermosteel Flip Lid Vacuum Insulated Flask (1000 ml)",
        "subCategory": "Bottles & Storage",
        "detailLabel": "1 Litre · 304 Stainless Steel · 24 Hrs Hot & Cold",
        "mrp": 1245,
        "description": "Copper-coated double-wall vacuum insulated stainless steel flask keeping beverages piping hot or chilled for up to 24 hours with leak-proof lid.",
        "sourceName": "Milton India Official",
        "sourceUrl": "https://www.milton.in/",
        "matchKeywords": ["milton", "flask", "thermosteel", "bottle", "tiffin", "lunch box", "borosil"],
    },
    {
        "id": "real_spaces_cotton_bedsheet",
        "category": "Home & Kitchen",
        "brand": "Spaces (Welspun)",
        "title": "Spaces Atrium 300 TC 100% Pure Cotton King Bedsheet with 2 Pillow Covers",
        "subCategory": "Bedding & Linens",
        "detailLabel": "King Size (274 x 274 cm) · 300 Thread Count Sateen",
        "mrp": 3299,
        "description": "Ultra-soft 300 thread-count breathable 100% pure cotton king-size double bedsheet crafted by Welspun with colourfast floral weave and matching pillow covers.",
        "sourceName": "Spaces Official (Welspun)",
        "sourceUrl": "https://www.spaces.in/",
        "matchKeywords": ["bedsheet", "bedshet", "pillow", "comforter", "curtain", "spaces", "bombay dyeing"],
    },
    {
        "id": "real_philips_smart_led_bulb",
        "category": "Home & Kitchen",
        "brand": "Philips",
        "title": "Philips WiZ 9W B22 Smart Wi-Fi LED Bulb (16 Million Colours, Tunable White)",
        "subCategory": "Home Lighting",
        "detailLabel": "9W B22 Base · Alexa & Google Home Compatible",
        "mrp": 1299,
        "description": "App- and voice-controlled Wi-Fi smart LED bulb with tunable warm-to-cool whites, 16 million RGB scenes, schedules, and circadian rhythm lighting.",
        "sourceName": "Philips Lighting India",
        "sourceUrl": "https://www.lighting.philips.co.in/",
        "matchKeywords": ["led bulb", "smart bulb", "lamp", "lighting", "philips wiz"],
    },

    # 7. Beauty & Personal Care
    {
        "id": "real_cetaphil_cleanser_250ml",
        "category": "Beauty & Personal Care",
        "brand": "Cetaphil",
        "title": "Cetaphil Gentle Skin Cleanser for Dry to Normal Sensitive Skin (250 ml)",
        "subCategory": "Skincare Cleanser",
        "detailLabel": "250 ml · Niacinamide & Vitamin B5 · Soap & Fragrance Free",
        "mrp": 699,
        "description": "Dermatologist-recommended soap-free hydrating face and body cleanser backed by Niacinamide (B3), Panthenol (B5), and Glycerin to protect the skin barrier.",
        "sourceName": "Cetaphil India Official",
        "sourceUrl": "https://www.cetaphil.in/",
        "matchKeywords": ["cetaphil", "cleanser", "face wash", "facewash", "moisturizer"],
    },
    {
        "id": "real_minimalist_spf50",
        "category": "Beauty & Personal Care",
        "brand": "Minimalist",
        "title": "Minimalist Multi-Vitamin SPF 50 PA++++ Broad Spectrum Sunscreen (50 g)",
        "subCategory": "Sunscreen & Serums",
        "detailLabel": "50 g · No White Cast · Vitamins A, B3, B5, E & F",
        "mrp": 399,
        "description": "Lightweight photostable broad-spectrum SPF 50 PA++++ sunscreen formulated with four clinically proven UV filters and skin-repairing multivitamins.",
        "sourceName": "Minimalist Official",
        "sourceUrl": "https://beminimalist.co/",
        "matchKeywords": ["minimalist", "sunscreen", "spf", "serum", "niacinamide", "vitamin c"],
    },
    {
        "id": "real_lakme_9to5_primer_matte",
        "category": "Beauty & Personal Care",
        "brand": "Lakmé",
        "title": "Lakmé 9to5 Primer + Matte Lip Color (Rosy Sunday, 3.6 g)",
        "subCategory": "Makeup & Cosmetics",
        "detailLabel": "3.6 g · Built-in Primer · 14-Hour Smooth Matte",
        "mrp": 575,
        "description": "High-pigment intense matte lipstick infused with a built-in primer for smooth single-stroke glide and crease-free all-day wear.",
        "sourceName": "Lakmé India Official",
        "sourceUrl": "https://www.lakmeindia.com/",
        "matchKeywords": ["lakme", "lipstick", "kajal", "foundation", "makeup", "maybelline"],
    },
    {
        "id": "real_loreal_hyaluron_shampoo",
        "category": "Beauty & Personal Care",
        "brand": "L'Oréal Paris",
        "title": "L'Oréal Paris Hyaluron Moisture 72H Moisture Filling Shampoo (650 ml)",
        "subCategory": "Hair Care",
        "detailLabel": "650 ml Pump Bottle · Hyaluronic Acid · Paraben Free",
        "mrp": 799,
        "description": "Hydrating daily shampoo powered by Hyaluronic Acid that gently cleanses and coats dry, dehydrated hair strands for bouncy shine without weigh-down.",
        "sourceName": "L'Oréal Paris India",
        "sourceUrl": "https://www.lorealparis.co.in/",
        "matchKeywords": ["loreal", "shampoo", "conditioner", "hair oil", "hair serum"],
    },
    {
        "id": "real_philips_oneblade_qp2724",
        "category": "Beauty & Personal Care",
        "brand": "Philips",
        "title": "Philips OneBlade QP2724/10 Hybrid Beard Trimmer & Shaver",
        "subCategory": "Men's Grooming",
        "detailLabel": "360° Trim, Edge & Shave · Wet & Dry · 45 min Cordless",
        "mrp": 2199,
        "description": "Dual-protection fast-moving cutter hybrid trimmer designed to trim, edge, and shave any length of beard without irritating skin, with 3 stubble combs.",
        "sourceName": "Philips India Official",
        "sourceUrl": "https://www.philips.co.in/",
        "matchKeywords": ["trimmer", "shaver", "oneblade", "grooming", "hair dryer"],
    },
    {
        "id": "real_titan_skinn_raw_100ml",
        "category": "Beauty & Personal Care",
        "brand": "Skinn by Titan",
        "title": "Skinn by Titan Raw Eau De Parfum for Men (100 ml)",
        "subCategory": "Fragrances & Perfumes",
        "detailLabel": "100 ml EDP · Crafted in France · Bergamot & Patchouli",
        "mrp": 2795,
        "description": "Long-lasting French-crafted Eau De Parfum blending crisp bergamot, watery fruits, geranium, and Indonesian patchouli, dermatologically tested.",
        "sourceName": "Skinn by Titan Official",
        "sourceUrl": "https://www.skinn.in/",
        "matchKeywords": ["perfume", "fragrance", "skinn", "deodorant", "edp", "attar"],
    },

    # 8. Furniture & Decor
    {
        "id": "real_wakefit_ortho_mattress_queen",
        "category": "Furniture & Decor",
        "brand": "Wakefit",
        "title": "Wakefit ShapeSense Orthopedic Classic Memory Foam Mattress (Queen, 78x60x6 in)",
        "subCategory": "Mattresses",
        "detailLabel": "Queen 6-inch · Medium Firm · 10-Year Warranty",
        "mrp": 14999,
        "description": "7-pressure-zone TruDensity orthopedic memory foam mattress with breathable removable zippered cover engineered for spine alignment and back support.",
        "sourceName": "Wakefit Official",
        "sourceUrl": "https://www.wakefit.co/",
        "matchKeywords": ["wakefit", "sleepwell", "mattress", "bed", "memory foam"],
    },
    {
        "id": "real_green_soul_jupiter_chair",
        "category": "Furniture & Decor",
        "brand": "Green Soul",
        "title": "Green Soul Jupiter Superb High-Back Ergonomic Mesh Office Chair",
        "subCategory": "Office Chairs",
        "detailLabel": "Adjustable Lumbar & Headrest · BIFMA Certified · 3-Yr Warranty",
        "mrp": 15990,
        "description": "Breathable Korean mesh ergonomic workstation chair featuring multi-lock synchro tilt, 2D armrests, moulded PU foam seat, and Class 4 hydraulic gas lift.",
        "sourceName": "Green Soul Official",
        "sourceUrl": "https://www.greensoul.online/",
        "matchKeywords": ["office chair", "ergonomic chair", "green soul", "chair", "study table", "desk"],
    },
    {
        "id": "real_ikea_billy_bookcase",
        "category": "Furniture & Decor",
        "brand": "IKEA",
        "title": "IKEA BILLY Bookcase Storage Unit (White, 80 x 28 x 202 cm)",
        "subCategory": "Shelving & Storage",
        "detailLabel": "Adjustable Shelves · Engineered Wood · 202 cm Tall",
        "mrp": 7990,
        "description": "Iconic minimalist tall bookcase with adjustable shelves customizable for books, files, decor accents, and modular living room or study storage.",
        "sourceName": "IKEA India Official",
        "sourceUrl": "https://www.ikea.com/in/en/",
        "matchKeywords": ["ikea", "bookshelf", "bookcase", "rack", "cabinet", "wardrobe", "almirah"],
    },
    {
        "id": "real_godrej_interio_sofa",
        "category": "Furniture & Decor",
        "brand": "Godrej Interio",
        "title": "Godrej Interio Solace 3-Seater Fabric Sofa (Slate Grey)",
        "subCategory": "Living Room Sofas",
        "detailLabel": "3-Seater · Pinewood Frame · High-Resilience Cushioning",
        "mrp": 36990,
        "description": "Contemporary 3-seater living room sofa upholstered in easy-clean woven fabric with kiln-dried solid pinewood frame and ergonomic back cushions.",
        "sourceName": "Godrej Interio Official",
        "sourceUrl": "https://www.godrejinterio.com/",
        "matchKeywords": ["godrej", "sofa", "couch", "recliner", "coffee table", "center table"],
    },
    {
        "id": "real_nilkamal_study_table",
        "category": "Furniture & Decor",
        "brand": "Nilkamal",
        "title": "Nilkamal Freedom Engineered Wood Computer & Work-From-Home Study Table",
        "subCategory": "Desks & Tables",
        "detailLabel": "120 x 60 cm Top · Built-in Drawer & Cabinet · Walnut Finish",
        "mrp": 9900,
        "description": "Sturdy melamine-finished engineered wood WFH desk with spacious monitor surface, lockable utility drawer, and lower CPU/book cabinet.",
        "sourceName": "Nilkamal Homes Official",
        "sourceUrl": "https://www.nilkamalhomes.com/",
        "matchKeywords": ["nilkamal", "study table", "computer table", "work desk", "table"],
    },

    # 9. Sports & Mobility
    {
        "id": "real_decathlon_rockrider_st30",
        "category": "Sports & Mobility",
        "brand": "Decathlon Rockrider",
        "title": "Decathlon Btwin Rockrider ST30 26\" 7-Speed Mountain Bicycle",
        "subCategory": "Bicycles",
        "detailLabel": "7-Speed Microshift · Steel MTB Frame · Lifetime Frame Warranty",
        "mrp": 11999,
        "description": "All-terrain 7-speed mountain bike featuring easy grip-shifters, V-brakes, reinforced 26-inch MTB tyres, and upright geometry for city roads and trails.",
        "sourceName": "Decathlon India Official",
        "sourceUrl": "https://www.decathlon.in/",
        "matchKeywords": ["decathlon", "rockrider", "cycle", "bicycle", "mtb", "hero cycle"],
    },
    {
        "id": "real_yonex_astrox_lite",
        "category": "Sports & Mobility",
        "brand": "Yonex",
        "title": "Yonex Astrox Lite 27i Full Graphite Badminton Racquet (G4, 77g)",
        "subCategory": "Badminton & Racquets",
        "detailLabel": "Full HM Graphite · Up to 30 lbs Tension · Isometric Head",
        "mrp": 3690,
        "description": "Ultra-lightweight 5U head-heavy full graphite badminton racquet built with Nanomesh Neo shaft for explosive smashes and fast defensive recovery.",
        "sourceName": "Yonex India Official",
        "sourceUrl": "https://www.yonex.com/in/",
        "matchKeywords": ["yonex", "badminton", "racquet", "racket", "shuttlecock"],
    },
    {
        "id": "real_sg_kashmir_willow_bat",
        "category": "Sports & Mobility",
        "brand": "SG Cricket",
        "title": "SG Phoenix Xtreme Kashmir Willow Cricket Bat (Short Handle, Men's)",
        "subCategory": "Cricket Gear",
        "detailLabel": "Grade 1 Kashmir Willow · Thick Edges · Full-Length Cover",
        "mrp": 2699,
        "description": "Air-dried Kashmir willow cricket bat shaped with traditional SG curved blade, massive sweet spot, and Singapore cane handle for leather-ball play.",
        "sourceName": "SG Cricket Official",
        "sourceUrl": "https://shop.teamsg.in/",
        "matchKeywords": ["cricket bat", "sg cricket", "mrf bat", "cricket", "bat"],
    },
    {
        "id": "real_kobo_20kg_dumbbell_set",
        "category": "Sports & Mobility",
        "brand": "Decathlon Corength",
        "title": "Decathlon Corength 20 kg Cast Iron Adjustable Dumbbell Kit with Case",
        "subCategory": "Home Gym & Weights",
        "detailLabel": "20 kg Total · 2x Steel Bars · Cast Iron Plates & Carry Case",
        "mrp": 5499,
        "description": "Durable cast-iron home strength training kit with two threaded 2 kg dumbbell bars, star disc collars, and 16 kg of modular weight plates.",
        "sourceName": "Decathlon India Official",
        "sourceUrl": "https://www.decathlon.in/",
        "matchKeywords": ["dumbbell", "dumbbells", "weights", "home gym", "kettlebell", "barbell"],
    },
    {
        "id": "real_garmin_forerunner_165",
        "category": "Sports & Mobility",
        "brand": "Garmin",
        "title": "Garmin Forerunner 165 GPS Running Smartwatch (AMOLED, 11-Day Battery)",
        "subCategory": "Fitness Wearables",
        "detailLabel": "1.2\" AMOLED · Built-in GPS · Heart Rate & Sleep Coach",
        "mrp": 33490,
        "description": "Purpose-built GPS running smartwatch with vibrant AMOLED display, wrist-based running power, adaptive Garmin Coach training plans, and 11-day battery life.",
        "sourceName": "Garmin India Official",
        "sourceUrl": "https://www.garmin.co.in/",
        "matchKeywords": ["garmin", "smartwatch", "fitness band", "yoga mat", "running watch"],
    },

    # 10. Toys & Baby Care
    {
        "id": "real_pampers_pants_l_62",
        "category": "Toys & Baby Care",
        "brand": "Pampers",
        "title": "Pampers All Round Protection Baby Diaper Pants (Large, 9–14 kg, 62 Count)",
        "subCategory": "Baby Diapers",
        "detailLabel": "Size L · 62 Pants · Aloe Vera Lotion · Up to 12 Hr Dryness",
        "mrp": 1199,
        "description": "Soft cottony pant-style diapers with Anti-Rash Blanket infused with Aloe Vera lotion, magic gel channels for up to 12 hours of overnight absorption.",
        "sourceName": "Pampers India Official",
        "sourceUrl": "https://www.in.pampers.com/",
        "matchKeywords": ["pampers", "diaper", "diapers", "mamy poko", "huggies", "baby wipes"],
    },
    {
        "id": "real_lego_classic_10698",
        "category": "Toys & Baby Care",
        "brand": "LEGO",
        "title": "LEGO Classic Large Creative Brick Box 10698 (790 Pieces)",
        "subCategory": "STEM & Building Toys",
        "detailLabel": "790 Bricks · 33 Colours · Ages 4+ · Storage Tub Included",
        "mrp": 5499,
        "description": "Open-ended creative building set containing 790 classic LEGO bricks in 33 colours including windows, doors, wheels, and baseplates in an iconic storage box.",
        "sourceName": "LEGO India Official",
        "sourceUrl": "https://www.lego.com/en-in",
        "matchKeywords": ["lego", "building blocks", "blocks", "puzzle", "stem toy", "board game"],
    },
    {
        "id": "real_rforrabbit_stroller",
        "category": "Toys & Baby Care",
        "brand": "R for Rabbit",
        "title": "R for Rabbit Chocolate Ride Lightweight Reversible Baby Stroller & Pram",
        "subCategory": "Baby Gear & Strollers",
        "detailLabel": "0–3 Years · EN-1888 Certified · 5-Point Harness · One-Hand Fold",
        "mrp": 6490,
        "description": "European EN-1888 safety-certified baby stroller featuring reversible handlebar, 3-position recline, shock-absorbing swivel wheels, and large storage basket.",
        "sourceName": "R for Rabbit Official",
        "sourceUrl": "https://rforrabbit.com/",
        "matchKeywords": ["stroller", "pram", "baby walker", "r for rabbit", "chicco", "baby carrier"],
    },
    {
        "id": "real_himalaya_baby_lotion_400ml",
        "category": "Toys & Baby Care",
        "brand": "Himalaya BabyCare",
        "title": "Himalaya Baby Lotion with Almond Oil & Olive Oil (400 ml)",
        "subCategory": "Baby Skincare",
        "detailLabel": "400 ml · Clinically Tested · Free from Parabens & Mineral Oil",
        "mrp": 350,
        "description": "Gentle daily moisturizing baby lotion enriched with cold-pressed almond oil, olive oil, and licorice to keep delicate newborn skin soft and nourished.",
        "sourceName": "Himalaya Wellness Official",
        "sourceUrl": "https://himalayawellness.in/",
        "matchKeywords": ["himalaya baby", "baby lotion", "baby soap", "baby wash", "sebamed baby", "johnson"],
    },
    {
        "id": "real_hotwheels_5pack",
        "category": "Toys & Baby Care",
        "brand": "Hot Wheels (Mattel)",
        "title": "Hot Wheels 1:64 Scale Die-Cast Cars 5-Car Collector Gift Pack",
        "subCategory": "Action & RC Toys",
        "detailLabel": "5 Authentic Die-Cast Metal Vehicles · Ages 3+",
        "mrp": 899,
        "description": "Official Mattel 5-pack of 1:64 scale die-cast metal racing vehicles with authentic decos, compatible with all Hot Wheels orange track sets.",
        "sourceName": "Mattel Hot Wheels Official",
        "sourceUrl": "https://shop.mattel.com/",
        "matchKeywords": ["hot wheels", "rc car", "toy car", "remote control", "mattel", "barbie"],
    },

    # 11. Health & Wellness
    {
        "id": "real_omron_hem7120_bp",
        "category": "Health & Wellness",
        "brand": "Omron",
        "title": "Omron HEM-7120 Fully Automatic Digital Blood Pressure Monitor",
        "subCategory": "Medical Diagnostics",
        "detailLabel": "Intellisense Technology · Irregular Heartbeat Detection · 3-Yr Warranty",
        "mrp": 2330,
        "description": "Clinically validated upper-arm automatic blood pressure monitor featuring Omron Intellisense gentle cuff inflation, hypertension indicator, and cuff-wrapping guide.",
        "sourceName": "Omron Healthcare India",
        "sourceUrl": "https://www.omronbrandshop.com/",
        "matchKeywords": ["omron", "bp monitor", "blood pressure", "oximeter", "glucometer", "thermometer"],
    },
    {
        "id": "real_on_gold_standard_whey_2lb",
        "category": "Health & Wellness",
        "brand": "Optimum Nutrition",
        "title": "Optimum Nutrition (ON) Gold Standard 100% Whey Protein (907 g / 2 lbs, Double Rich Chocolate)",
        "subCategory": "Sports Nutrition",
        "detailLabel": "24 g Protein · 5.5 g BCAAs · 4 g Glutamine per Serving",
        "mrp": 3899,
        "description": "World's best-selling whey protein isolate primary blend delivering 24g fast-digesting protein and 5.5g naturally occurring BCAAs per scoop for lean muscle recovery.",
        "sourceName": "Optimum Nutrition India",
        "sourceUrl": "https://www.optimumnutrition.co.in/",
        "matchKeywords": ["whey protein", "optimum nutrition", "muscleblaze", "protein", "creatine"],
    },
    {
        "id": "real_dabur_chyawanprash_1kg",
        "category": "Health & Wellness",
        "brand": "Dabur",
        "title": "Dabur Chyawanprash Awaleha 3X Immunity Action (950 g Jar)",
        "subCategory": "Ayurveda & Immunity",
        "detailLabel": "950 g · 40+ Ayurvedic Herbs · Clinically Tested Immunity",
        "mrp": 415,
        "description": "Time-tested Ayurvedic formulation combining fresh Amla (rich in Vitamin C), Ashwagandha, Giloy, and 40+ potent herbs to support daily respiratory and immune health.",
        "sourceName": "Dabur India Official",
        "sourceUrl": "https://www.dabur.com/",
        "matchKeywords": ["dabur", "chyawanprash", "ashwagandha", "ayurveda", "immunity", "honey"],
    },
    {
        "id": "real_accu_chek_active_glucometer",
        "category": "Health & Wellness",
        "brand": "Accu-Chek (Roche)",
        "title": "Accu-Chek Active Blood Glucose Monitoring Kit with 10 Test Strips",
        "subCategory": "Diabetes Care",
        "detailLabel": "5-Second Result · 500-Test Memory · Painless Softclix Lancing",
        "mrp": 1149,
        "description": "ISO 15197:2013 compliant home blood sugar monitor with out-of-meter dosing, pre-/post-meal markers, and 5-second accurate readings.",
        "sourceName": "Accu-Chek India (Roche)",
        "sourceUrl": "https://www.accu-chek.in/",
        "matchKeywords": ["accu-chek", "glucometer", "sugar monitor", "glucose", "test strips"],
    },
    {
        "id": "real_hk_vitals_multivitamin",
        "category": "Health & Wellness",
        "brand": "HealthKart HK Vitals",
        "title": "HK Vitals Multivitamin with Multimineral, Taurine & Ginseng (60 Tablets)",
        "subCategory": "Vitamins & Supplements",
        "detailLabel": "60 Tablets · Vitamin D3, B12, Zinc & Ginseng Extract",
        "mrp": 699,
        "description": "Comprehensive daily micronutrient tablet formulated with 9 essential amino acids, Ginseng extract, Vitamin C, Zinc, and Vitamin D3 for energy and stamina.",
        "sourceName": "HealthKart Official",
        "sourceUrl": "https://www.healthkart.com/",
        "matchKeywords": ["multivitamin", "vitamin", "omega 3", "fish oil", "hk vitals", "supplement"],
    },

    # 12. Books, Stationery & Auto
    {
        "id": "real_book_atomic_habits",
        "category": "Books, Stationery & Auto",
        "brand": "Penguin Random House",
        "title": "Atomic Habits by James Clear (Official Paperback Edition)",
        "subCategory": "Books & Bestsellers",
        "detailLabel": "320 Pages · ISBN 9781847941831 · Self-Improvement",
        "mrp": 799,
        "description": "Internationally bestselling practical framework by James Clear demonstrating how tiny 1% daily habit improvements compound into remarkable long-term results.",
        "sourceName": "Penguin Random House India",
        "sourceUrl": "https://www.penguin.co.in/",
        "matchKeywords": ["atomic habits", "book", "novel", "paperback", "psychology of money"],
    },
    {
        "id": "real_casio_fx991cw",
        "category": "Books, Stationery & Auto",
        "brand": "Casio",
        "title": "Casio ClassWiz fx-991CW Scientific Calculator (540+ Functions)",
        "subCategory": "Office & Study Stationery",
        "detailLabel": "High-Res 4-Tone LCD · Solar + Battery · Engineering & JEE/GATE",
        "mrp": 1595,
        "description": "Non-programmable scientific calculator with natural textbook display, spreadsheet mode, matrix & vector solver, and 3-year India warranty.",
        "sourceName": "Casio India Official",
        "sourceUrl": "https://www.casio.com/in/",
        "matchKeywords": ["calculator", "casio fx", "notebook", "classmate", "stationery", "pen"],
    },
    {
        "id": "real_studds_thunder_helmet",
        "category": "Books, Stationery & Auto",
        "brand": "Studds",
        "title": "Studds Thunder D4 Matte Black ISI-Certified Full-Face Bike Helmet (L)",
        "subCategory": "Two-Wheeler Gear",
        "detailLabel": "ISI Certified · High-Impact Thermoplastic · Anti-Scratch Visor",
        "mrp": 1895,
        "description": "Aerodynamic full-face motorcycle helmet with UV-resistant paint, dynamic ventilation system, hypoallergenic washable liner, and quick-release chin strap.",
        "sourceName": "Studds Accessories Official",
        "sourceUrl": "https://www.studds.com/",
        "matchKeywords": ["helmet", "studds", "vega", "steelbird", "riding gloves", "bike accessory"],
    },
    {
        "id": "real_70mai_m300_dashcam",
        "category": "Books, Stationery & Auto",
        "brand": "70mai",
        "title": "70mai M300 Car Dash Camera (1296P QHD, 140° Wide FOV, App Wi-Fi)",
        "subCategory": "Car Electronics",
        "detailLabel": "1296P QHD · Night Vision 3D DNR · G-Sensor Loop Recording",
        "mrp": 4999,
        "description": "Compact 1296P QHD automotive dash camera with 140-degree wide lens covering three lanes, WDR night vision, emergency collision lock, and smartphone Wi-Fi download.",
        "sourceName": "70mai India Official",
        "sourceUrl": "https://www.70mai.com/",
        "matchKeywords": ["dashcam", "dash cam", "70mai", "qubo", "car charger", "tyre inflator"],
    },
    {
        "id": "real_3m_car_care_kit",
        "category": "Books, Stationery & Auto",
        "brand": "3M Car Care",
        "title": "3M Car Care Complete Exterior & Interior Detailing Kit (Shampoo, Wax, Tyre & Dashboard Dresser)",
        "subCategory": "Car & Bike Care",
        "detailLabel": "4x 250 ml + Microfibre Cloth · pH Neutral Formula",
        "mrp": 1499,
        "description": "Genuine 3M automotive care kit containing pH-neutral car wash shampoo, liquid wax polish, UV dashboard dresser, tyre dresser, and lint-free microfibre cloth.",
        "sourceName": "3M India Official",
        "sourceUrl": "https://www.3mindia.in/",
        "matchKeywords": ["3m", "car care", "car wash", "wax", "polish", "engine oil", "castrol"],
    },
]

# Non-product news headlines to skip when parsing live news feeds
SKIP_NEWS_PATTERNS = re.compile(
    r"\b(stock|share price|shares|quarter|q[1-4]|earnings|revenue|profit|lawsuit|antitrust|"
    r"layoff|ceo|resign|acquisition|merger|ipo|market cap|tax|tariff|ban|fine|court|sec |"
    r"rumour|rumor|leak|leaked|tipped|tipster|allegedly|reportedly|might|could launch|expected to|"
    r"concept|patent|how to|best\s+[a-z0-9\s-]{0,30}\b(under|in india|to buy|deals)|top\s+\d+|"
    r"comparison|vs\.|versus|deal|deals|discount|sale|amazon sale|flipkart sale|bank offer|"
    r"price\s+(hike|hiked|drop|drops|cut|cuts|increase|increased|slash|slashed)|"
    r"prices\s+(hike|hiked|increase|increased|drop|dropped|to increase)|"
    r"lakh|crore|ex-showroom|suv|sedan|hatchback|car launch|ev car|motorcycle|scooter)\b",
    re.IGNORECASE,
)

# Launch / official product indicators
PRODUCT_LAUNCH_SIGNALS = re.compile(
    r"\b(launches?|launched|introduces?|introduced|unveils?|unveiled|announces?|announced|"
    r"debuts?|debuted|arrives?\s+in\s+india|goes\s+on\s+sale|now\s+available|india\s+price|"
    r"priced\s+at|starting\s+at|starts\s+at|mrp)\b",
    re.IGNORECASE,
)


def strip_html(raw: str) -> str:
    if not raw:
        return ""
    cleaned = re.sub(r"<[^>]+>", " ", raw)
    cleaned = html.unescape(cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def extract_inr_price(text: str) -> Optional[int]:
    """Extract a realistic Indian Rupee launch price / MRP (ignoring discounts, hikes, and publisher names)."""
    if not text:
        return None
    # Remove phrases like "Rs 2,000 off", "by Rs 3,000", "up to Rs 5,000", "under Rs 25,000"
    sanitized = re.sub(
        r"\b(?:by|up\s+to|flat|save|off\s+of|under|below)\s+(?:₹|Rs\.?|INR)\s*[\d,]+",
        " ",
        text,
        flags=re.IGNORECASE,
    )
    sanitized = re.sub(
        r"(?:₹|Rs\.?|INR)\s*[\d,]+\s*(?:off|discount|cashback|hike|less)\b",
        " ",
        sanitized,
        flags=re.IGNORECASE,
    )
    patterns = [
        r"(?:priced\s+at|starts?\s+(?:at|from)|starting\s+(?:at|from)|mrp(?:\s+of)?|at)\s+(?:₹|Rs\.?|INR)\s*([\d,]{3,9})(?:\.\d{1,2})?\b",
        r"(?:₹|Rs\.?|INR)\s*([\d,]{3,9})(?:\.\d{1,2})?\b",
    ]
    for pat in patterns:
        m = re.search(pat, sanitized, re.IGNORECASE)
        if m:
            raw_num = m.group(1).replace(",", "")
            try:
                val = int(raw_num)
                if 199 <= val <= 1500000:
                    return val
            except ValueError:
                continue
    return None


def detect_brand(text: str) -> Tuple[str, str]:
    lower = text.lower()
    for key in sorted(KNOWN_BRANDS.keys(), key=len, reverse=True):
        if re.search(rf"\b{re.escape(key)}\b", lower):
            pretty_map = {
                "apple": "Apple",
                "iphone": "Apple",
                "ipad": "Apple",
                "macbook": "Apple",
                "airpods": "Apple",
                "samsung": "Samsung",
                "galaxy": "Samsung",
                "oneplus": "OnePlus",
                "xiaomi": "Xiaomi",
                "redmi": "Xiaomi Redmi",
                "poco": "POCO",
                "realme": "realme",
                "vivo": "vivo",
                "iqoo": "iQOO",
                "oppo": "OPPO",
                "nothing": "Nothing",
                "cmf": "CMF by Nothing",
                "motorola": "Motorola",
                "google pixel": "Google",
                "pixel": "Google",
                "sony": "Sony",
                "bose": "Bose",
                "jbl": "JBL",
                "boat": "boAt",
                "noise": "Noise",
                "sennheiser": "Sennheiser",
                "dell": "Dell",
                "hp": "HP",
                "lenovo": "Lenovo",
                "asus": "ASUS",
                "acer": "Acer",
                "lg": "LG",
                "whirlpool": "Whirlpool",
                "ifb": "IFB",
                "bosch": "Bosch",
                "voltas": "Voltas",
                "daikin": "Daikin",
                "dyson": "Dyson",
                "philips": "Philips",
                "prestige": "Prestige",
                "hawkins": "Hawkins",
                "kent": "KENT",
                "nike": "Nike",
                "adidas": "Adidas",
                "puma": "Puma",
                "levi's": "Levi's",
                "levis": "Levi's",
                "zara": "Zara",
                "h&m": "H&M",
                "fabindia": "Fabindia",
                "allen solly": "Allen Solly",
                "raymond": "Raymond",
                "bata": "Bata",
                "lakme": "Lakmé",
                "minimalist": "Minimalist",
                "cetaphil": "Cetaphil",
                "loreal": "L'Oréal Paris",
                "maybelline": "Maybelline",
                "nivea": "Nivea",
                "wakefit": "Wakefit",
                "sleepwell": "Sleepwell",
                "godrej": "Godrej Interio",
                "ikea": "IKEA",
                "decathlon": "Decathlon",
                "garmin": "Garmin",
                "yonex": "Yonex",
                "lego": "LEGO",
                "pampers": "Pampers",
                "himalaya": "Himalaya",
                "dabur": "Dabur",
                "omron": "Omron",
                "tata": "Tata",
                "amul": "Amul",
                "aashirvaad": "Aashirvaad",
                "fortune": "Fortune",
                "daawat": "Daawat",
                "nescafe": "Nescafé",
                "maggi": "Maggi",
                "3m": "3M",
                "casio": "Casio",
                "canon": "Canon",
                "nikon": "Nikon",
                "gopro": "GoPro",
            }
            return pretty_map.get(key, key.title()), KNOWN_BRANDS[key]
    return "", ""


def classify_category(text: str, default_category: str) -> Tuple[str, str]:
    lower = text.lower()
    rules: List[Tuple[str, str, List[str]]] = [
        (
            "Mobiles & Tablets",
            "5G Smartphone & Tablet",
            ["iphone", "smartphone", "5g phone", "galaxy s", "galaxy z", "galaxy a", "galaxy m", "galaxy tab", "oneplus", "redmi", "poco", "realme", "vivo", "iqoo", "oppo", "ipad", "tablet", "pixel", "motorola", "nothing phone"],
        ),
        (
            "TVs & Appliances",
            "Smart TV & Home Appliance",
            ["smart tv", "qled", "oled tv", "bravia", "4k tv", "air conditioner", "split ac", "refrigerator", "fridge", "washing machine", "dishwasher", "microwave", "water purifier", "vacuum cleaner", "air purifier", "chimney"],
        ),
        (
            "Electronics & Audio",
            "Laptop, Audio & Tech",
            ["macbook", "laptop", "notebook", "omnibook", "xps", "thinkpad", "earbuds", "airdopes", "tws", "airpods", "headphone", "headphones", "speaker", "soundbar", "monitor", "printer", "camera", "ssd", "keyboard", "mouse", "router", "projector", "boat"],
        ),
        (
            "Apparel & Fashion",
            "Apparel & Footwear",
            ["sneaker", "sneakers", "running shoe", "running shoes", "footwear", "jacket", "denim", "jeans", "kurta", "saree", "apparel", "handbag", "sunglasses", "t-shirt", "jersey"],
        ),
        (
            "Beauty & Personal Care",
            "Skincare & Grooming",
            ["sunscreen", "serum", "cleanser", "moisturizer", "lipstick", "makeup", "skincare", "shampoo", "perfume", "fragrance", "trimmer", "hair dryer", "styler"],
        ),
        (
            "Home & Kitchen",
            "Kitchen & Homeware",
            ["air fryer", "pressure cooker", "mixer grinder", "cookware", "coffee maker", "kettle", "induction", "bedsheet", "flask", "smart bulb"],
        ),
        (
            "Furniture & Decor",
            "Furniture & Bedding",
            ["mattress", "sofa", "recliner", "office chair", "ergonomic chair", "study table", "bookshelf", "wardrobe", "bed frame", "dining table"],
        ),
        (
            "Sports & Mobility",
            "Sports & Fitness",
            ["smartwatch", "fitness tracker", "garmin", "bicycle", "e-bike", "treadmill", "badminton", "cricket bat", "dumbbell", "yoga mat", "running watch"],
        ),
        (
            "Toys & Baby Care",
            "Toys & Baby Essentials",
            ["lego", "diaper", "diapers", "stroller", "pram", "baby lotion", "hot wheels", "toy", "toys", "puzzle", "baby monitor"],
        ),
        (
            "Health & Wellness",
            "Health & Nutrition",
            ["whey protein", "protein", "multivitamin", "blood pressure", "glucometer", "chyawanprash", "ayurvedic", "oximeter", "supplement", "ashwagandha"],
        ),
        (
            "Groceries & Essentials",
            "Groceries & FMCG",
            ["atta", "basmati", "rice", "milk", "butter", "ghee", "cooking oil", "toor dal", "moong dal", "pulses", "masala", "spices", "tea", "coffee", "biscuit", "chocolate", "noodles"],
        ),
        (
            "Books, Stationery & Auto",
            "Books, Stationery & Auto",
            ["dashcam", "dash cam", "helmet", "tyre inflator", "car charger", "calculator", "novel", "paperback", "hardcover", "book launch", "stationery"],
        ),
    ]
    for cat, sub, keywords in rules:
        for k in keywords:
            if re.search(rf"\b{re.escape(k)}\b", lower):
                return cat, sub
    return default_category, "New Brand Launch"


def clean_launch_title(raw_title: str, brand: str) -> str:
    # Remove trailing publisher tags like " - Gadgets 360" or " | Mint"
    t = re.sub(r"\s*[-|–—]\s*[A-Za-z0-9 .&']{2,44}$", "", raw_title).strip()
    # Convert "<Brand> launches <Product> in India..." -> "<Brand> <Product>"
    m_verb = re.match(
        r"^([A-Za-z0-9'& .-]{2,26})\s+(?:launches|launched|unveils|unveiled|introduces|introduced|announces|announced|brings|debuts)\s+(.+)$",
        t,
        flags=re.IGNORECASE,
    )
    if m_verb:
        subj = m_verb.group(1).strip()
        rest = m_verb.group(2).strip()
        t = rest if subj.lower() in rest.lower() else f"{subj} {rest}"

    # Remove trailing "in India..." / "price starts at..." / "at Rs..." / ": Specs..."
    t = re.sub(
        r"\s*(?:,?\s*(?:in\s+India|India\s*:|with\s+price|price\s+starts|priced\s+at|starting\s+at|at\s+(?:₹|Rs\.?|INR)|launched\s+in\s+India|goes\s+on\s+sale|its\s+first).*)$",
        "",
        t,
        flags=re.IGNORECASE,
    ).strip()
    t = re.sub(r"\s*:\s*(?:Price|Specs|Specifications|Features|Availability|India).*$", "", t, flags=re.IGNORECASE).strip()
    t = t.strip(" :-–—|,.")
    if brand and brand.lower() not in t.lower():
        t = f"{brand} {t}"
    return t[:105]


def make_slug_id(brand: str, title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "_", f"{brand}_{title}".lower()).strip("_")
    return f"live_{base[:48]}"


def build_keywords(brand: str, title: str, sub_category: str) -> List[str]:
    stop = {
        "the", "and", "for", "with", "from", "new", "india", "indian", "edition", "series",
        "pack", "official", "pure", "pro", "plus", "max", "ultra", "lite", "mini", "gen",
    }
    raw_tokens = re.findall(r"[a-z0-9]{3,}", f"{brand} {title} {sub_category}".lower())
    out: List[str] = []
    if brand:
        out.append(brand.lower())
    short_title = " ".join(title.lower().split()[:3]).strip()
    if len(short_title) >= 4 and short_title not in out:
        out.append(short_title)
    for tok in raw_tokens:
        if tok not in stop and tok not in out and not tok.isdigit():
            out.append(tok)
        if len(out) >= 7:
            break
    return out


def fetch_single_feed(feed: Dict[str, str]) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    url = feed["url"]
    status_info: Dict[str, Any] = {
        "id": feed["id"],
        "name": feed["name"],
        "url": feed["brandWebsite"],
        "feedType": feed["feedType"],
        "ok": False,
        "discovered": 0,
    }
    discovered: List[Dict[str, Any]] = []
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/rss+xml, application/xml, text/xml, */*",
            },
        )
        with urllib.request.urlopen(req, timeout=7) as resp:
            xml_bytes = resp.read()
        root = ET.fromstring(xml_bytes)

        items = root.findall(".//item")
        is_atom = False
        if not items:
            items = root.findall(".//{http://www.w3.org/2005/Atom}entry")
            is_atom = True

        status_info["ok"] = True
        for node in items[:25]:
            if is_atom:
                title_el = node.find("{http://www.w3.org/2005/Atom}title")
                desc_el = node.find("{http://www.w3.org/2005/Atom}summary")
                if desc_el is None:
                    desc_el = node.find("{http://www.w3.org/2005/Atom}content")
                link_el = node.find("{http://www.w3.org/2005/Atom}link")
                pub_el = node.find("{http://www.w3.org/2005/Atom}updated")
                raw_title = strip_html(title_el.text if title_el is not None and title_el.text else "")
                raw_desc = strip_html(desc_el.text if desc_el is not None and desc_el.text else "")
                link = (link_el.attrib.get("href", "") if link_el is not None else "") or feed["brandWebsite"]
                pub_date = (pub_el.text or "").strip() if pub_el is not None else ""
                source_name = feed["name"]
            else:
                raw_title = strip_html(node.findtext("title") or "")
                raw_desc = strip_html(node.findtext("description") or "")
                link = (node.findtext("link") or "").strip() or feed["brandWebsite"]
                pub_date = (node.findtext("pubDate") or "").strip()
                src_el = node.find("source")
                source_name = (
                    (src_el.text or "").strip()
                    if src_el is not None and src_el.text
                    else feed["name"]
                )

            combined = f"{raw_title} {raw_desc}"
            if not raw_title or SKIP_NEWS_PATTERNS.search(raw_title):
                continue

            brand, brand_url = detect_brand(raw_title)
            if not brand:
                brand, brand_url = detect_brand(combined)
            extracted_mrp = extract_inr_price(raw_title) or extract_inr_price(raw_desc)

            if feed["feedType"] == "brand_website":
                if not brand:
                    brand = "Apple" if "apple" in feed["id"] else "Samsung"
                    brand_url = feed["brandWebsite"]
                if not re.search(
                    r"\b(iphone|ipad|macbook|mac |airpods|watch|galaxy|bespoke|qled|oled|tv|ac|fridge|buds|tab|ring|book)\b",
                    raw_title,
                    re.IGNORECASE,
                ):
                    continue
                if not extracted_mrp:
                    continue
            else:
                if not brand or not extracted_mrp:
                    continue
                if not PRODUCT_LAUNCH_SIGNALS.search(combined):
                    continue

            clean_title = clean_launch_title(raw_title, brand)
            if len(clean_title) < 6 or len(clean_title.split()) < 2:
                continue

            cat, sub_cat = classify_category(f"{clean_title} {raw_title}", feed["defaultCategory"])
            headline_clean = re.sub(r"\s*[-|–—]\s*[A-Za-z0-9 .&']{2,44}$", "", raw_title).strip()
            description = (
                f"{headline_clean}. Tracked automatically from {source_name} with official reported India launch price ₹{extracted_mrp:,}."
            )
            if len(description) > 260:
                description = description[:257].rsplit(" ", 1)[0] + "..."

            discovered.append(
                {
                    "id": make_slug_id(brand, clean_title),
                    "category": cat,
                    "brand": brand,
                    "title": clean_title,
                    "subCategory": sub_cat,
                    "detailLabel": f"New Launch · {source_name}",
                    "mrp": extracted_mrp,
                    "description": description,
                    "sourceName": source_name,
                    "sourceUrl": link if link.startswith("http") else (brand_url or feed["brandWebsite"]),
                    "brandWebsite": brand_url or feed["brandWebsite"],
                    "publishedAt": pub_date or datetime.datetime.now(datetime.timezone.utc).isoformat(),
                    "isNewLaunch": True,
                    "matchKeywords": build_keywords(brand, clean_title, sub_cat),
                }
            )
            if len(discovered) >= 6:
                break

        status_info["discovered"] = len(discovered)
    except Exception as exc:
        status_info["error"] = str(exc)[:140]

    return status_info, discovered


def normalize_external_item(item: Dict[str, Any], now_iso: str) -> Optional[Dict[str, Any]]:
    """Validate & normalize a real product discovered via server Google Search grounding."""
    title = str(item.get("title") or "").strip()[:120]
    brand = str(item.get("brand") or "").strip()[:60]
    category = str(item.get("category") or "").strip()
    description = str(item.get("description") or "").strip()[:320]
    sub_category = str(item.get("subCategory") or "New Brand Launch").strip()[:60]
    source_name = str(item.get("sourceName") or f"{brand} Official").strip()[:80]
    source_url = str(item.get("sourceUrl") or "").strip()
    try:
        mrp = int(round(float(item.get("mrp") or 0)))
    except (TypeError, ValueError):
        mrp = 0

    if not title or len(title) < 4 or not brand or mrp < 20 or mrp > 2500000:
        return None
    if category not in VALID_CATEGORIES:
        category, _ = classify_category(f"{brand} {title} {description}", "Electronics & Audio")
    if not description or len(description) < 15:
        description = f"{brand} {title} — genuine official Indian market release (MRP ₹{mrp:,})."
    _, known_url = detect_brand(f"{brand} {title}")
    if not source_url.startswith("http"):
        source_url = known_url or "https://www.google.com/search?q=" + urllib.parse.quote(f"{brand} {title} India MRP")

    return {
        "id": make_slug_id(brand, title),
        "category": category,
        "brand": brand,
        "title": title,
        "subCategory": sub_category,
        "detailLabel": str(item.get("detailLabel") or f"Verified Online · {brand}").strip()[:70],
        "mrp": mrp,
        "description": description,
        "sourceName": source_name,
        "sourceUrl": source_url,
        "brandWebsite": known_url or source_url,
        "publishedAt": str(item.get("publishedAt") or now_iso),
        "isNewLaunch": bool(item.get("isNewLaunch", True)),
        "matchKeywords": build_keywords(brand, title, sub_category),
    }


def load_image_cache() -> Dict[str, Dict[str, str]]:
    if not os.path.exists(IMAGE_CACHE_PATH):
        return {}
    try:
        with open(IMAGE_CACHE_PATH, "r", encoding="utf-8") as f:
            parsed = json.load(f)
            return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def save_image_cache(cache: Dict[str, Dict[str, str]]) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp_path = f"{IMAGE_CACHE_PATH}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, IMAGE_CACHE_PATH)


def is_usable_image_url(url: str) -> bool:
    if not url or not url.startswith("http"):
        return False
    low = url.lower()
    if any(bad in low for bad in BLOCKED_IMAGE_DOMAINS):
        return False
    if low.endswith(".svg") or low.endswith(".gif") or "logo" in low.split("/")[-1]:
        return False
    return True


def fetch_real_product_image(item: Dict[str, Any]) -> Tuple[str, str, str]:
    """Fetch an exact real retail product photo + Bing fallback thumbnail from top 6 exact-match results."""
    prod_id = str(item.get("id") or "")
    brand = str(item.get("brand") or "").strip()
    title = str(item.get("title") or "").strip()
    # Keep concise, exact commercial product name (no noisy OR operators)
    short_title = re.sub(r"\([^)]*\)", "", title).strip()
    short_title = " ".join(short_title.split()[:7])

    query = short_title
    if brand and brand.lower() not in short_title.lower():
        query = f"{brand} {query}"
    query = f"{query} India"

    try:
        url = (
            "https://www.bing.com/images/search?q="
            + urllib.parse.quote(query)
            + "&cc=IN&mkt=en-IN&setlang=en-IN&form=HDRSC3&first=1"
        )
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept-Language": "en-IN,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            body = resp.read().decode("utf-8", "ignore")

        murls = [
            html.unescape(u)
            for u in re.findall(r"murl&quot;:&quot;(https?://[^&]+?)&quot;", body)
            if is_usable_image_url(html.unescape(u))
        ]
        # Reliable Bing-hosted product thumbnail fallback
        tse_urls = [
            html.unescape(u)
            for u in re.findall(r"https://tse\d\.mm\.bing\.net/th/id/OIP\.[^\"&\\\s<>]+", body)
        ]

        # Restrict preference check strictly to the top 6 most relevant product hits
        top_hits = murls[:6]
        preferred = [
            u for u in top_hits if any(dom in u.lower() for dom in PREFERRED_RETAIL_IMAGE_DOMAINS)
        ]

        primary = preferred[0] if preferred else (top_hits[0] if top_hits else (tse_urls[0] if tse_urls else ""))
        fallback = ""
        if tse_urls:
            fallback = tse_urls[0]
        elif len(top_hits) > 1:
            fallback = top_hits[1]

        return prod_id, primary, fallback
    except Exception:
        return prod_id, "", ""


def enrich_products_with_real_images(products: List[Dict[str, Any]], max_fetch: int = 160) -> None:
    cache = load_image_cache()
    missing: List[Dict[str, Any]] = []

    for p in products:
        pid = str(p.get("id") or "")
        cached_entry = cache.get(pid)
        if cached_entry and cached_entry.get("imageUrl"):
            p["imageUrl"] = cached_entry["imageUrl"]
            if cached_entry.get("fallbackImageUrl"):
                p["fallbackImageUrl"] = cached_entry["fallbackImageUrl"]
        elif p.get("imageUrl"):
            cache[pid] = {
                "imageUrl": str(p["imageUrl"]),
                "fallbackImageUrl": str(p.get("fallbackImageUrl") or ""),
            }
        else:
            missing.append(p)

    if not missing:
        return

    to_fetch = missing[:max_fetch]
    by_id = {str(p.get("id") or ""): p for p in to_fetch}
    updated_cache = False

    with concurrent.futures.ThreadPoolExecutor(max_workers=14) as pool:
        futures = [pool.submit(fetch_real_product_image, item) for item in to_fetch]
        for fut in concurrent.futures.as_completed(futures):
            try:
                pid, primary, fallback = fut.result()
                if pid and primary and pid in by_id:
                    by_id[pid]["imageUrl"] = primary
                    if fallback:
                        by_id[pid]["fallbackImageUrl"] = fallback
                    cache[pid] = {"imageUrl": primary, "fallbackImageUrl": fallback}
                    updated_cache = True
            except Exception:
                continue

    if updated_cache:
        save_image_cache(cache)


def default_marketplaces_for_category(category: str) -> List[str]:
    if category == "Apparel & Fashion":
        return ["Myntra", "Meesho", "Flipkart", "Amazon"]
    if category == "Beauty & Personal Care":
        return ["Nykaa", "Myntra", "Amazon", "Flipkart"]
    if category == "Groceries & Essentials":
        return ["Amazon", "Flipkart", "BigBasket", "JioMart"]
    if category == "Toys & Baby Care":
        return ["Amazon", "Flipkart", "FirstCry", "Meesho"]
    if category == "Health & Wellness":
        return ["Amazon", "Flipkart", "1mg"]
    if category == "Home & Kitchen" or category == "Furniture & Decor":
        return ["Amazon", "Flipkart", "Meesho"]
    return ["Amazon", "Flipkart"]


def load_cached_catalog() -> Optional[Dict[str, Any]]:
    if not os.path.exists(CATALOG_PATH):
        return None
    try:
        with open(CATALOG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def save_catalog_atomic(data: Dict[str, Any]) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp_path = f"{CATALOG_PATH}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, CATALOG_PATH)

    # Also mirror a compact copy into public/catalog/ so static hosts (e.g. Vercel)
    # serve the full live catalog directly from CDN even when server.ts is not running.
    if not IS_VERCEL:
        try:
            public_catalog_dir = os.path.join(os.path.dirname(DATA_DIR), "public", "catalog")
            os.makedirs(public_catalog_dir, exist_ok=True)
            public_catalog_path = os.path.join(public_catalog_dir, "live_online_catalog.json")
            public_tmp = f"{public_catalog_path}.tmp"
            with open(public_tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
            os.replace(public_tmp, public_catalog_path)
        except Exception:
            pass


def refresh_online_catalog(
    extra_grounded_products: Optional[List[Dict[str, Any]]] = None,
    force: bool = True,
) -> Dict[str, Any]:
    now = datetime.datetime.now(datetime.timezone.utc)
    now_iso = now.isoformat()
    today_str = now.strftime("%Y-%m-%d")

    all_verified_base = (
        list(VERIFIED_BRAND_CATALOG)
        + list(EXTRA_MARKETPLACE_CATALOG)
        + list(EXPANDED_BRAND_CATALOG)
    )
    cached = load_cached_catalog()
    if (
        not force
        and not extra_grounded_products
        and cached
        and cached.get("lastRefreshDate") == today_str
        and isinstance(cached.get("products"), list)
        and len(cached["products"]) >= len(all_verified_base)
        and any(bool(p.get("imageUrl")) for p in cached["products"][:10])
    ):
        return cached

    sources_checked: List[Dict[str, Any]] = []
    live_discovered: List[Dict[str, Any]] = []

    # Fetch all brand websites & live India launch news feeds in parallel
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(fetch_single_feed, feed) for feed in LIVE_ONLINE_FEEDS]
        for fut in concurrent.futures.as_completed(futures):
            try:
                status_info, items = fut.result()
                sources_checked.append(status_info)
                live_discovered.extend(items)
            except Exception:
                continue

    # Fetch real Indian medicines & multi-category retail datasets from public GitHub repositories
    github_items: List[Dict[str, Any]] = []
    if fetch_all_github_public_datasets is not None:
        try:
            gh_sources, gh_products = fetch_all_github_public_datasets(
                now_iso=now_iso,
                today_str=today_str,
                force_download=False,
            )
            sources_checked.extend(gh_sources)
            github_items.extend(gh_products)
        except Exception:
            pass

    # Merge grounded items from server web search if supplied
    grounded_valid: List[Dict[str, Any]] = []
    if extra_grounded_products:
        for raw in extra_grounded_products:
            if isinstance(raw, dict):
                norm = normalize_external_item(raw, now_iso)
                if norm:
                    norm["autoDiscovered"] = True
                    grounded_valid.append(norm)
        if grounded_valid:
            sources_checked.append(
                {
                    "id": "google_search_brand_discovery",
                    "name": "Live Brand Websites & Web Search",
                    "url": "https://www.google.com/",
                    "feedType": "web_grounding",
                    "ok": True,
                    "discovered": len(grounded_valid),
                }
            )

    # Preserve previously discovered live launches & auto-added models so catalog grows permanently
    prior_live: List[Dict[str, Any]] = []
    if cached and isinstance(cached.get("products"), list):
        for p in cached["products"]:
            if (
                isinstance(p, dict)
                and (p.get("isNewLaunch") or p.get("autoDiscovered"))
                and int(p.get("mrp") or 0) > 0
            ):
                prior_live.append(p)

    # Deduplicate by normalized (brand + first 7 words of title) so variants like 128GB vs 256GB stay distinct
    seen_keys: set[str] = set()
    final_products: List[Dict[str, Any]] = []

    def make_dedup_key(item: Dict[str, Any]) -> str:
        title_key = re.sub(r"[^a-z0-9]+", "", " ".join(str(item.get("title", "")).lower().split()[:8]))
        brand_key = re.sub(r"[^a-z0-9]+", "", str(item.get("brand", "")).lower())
        return f"{brand_key}:{title_key[:44]}"

    def add_unique(item: Dict[str, Any]) -> bool:
        dedup = make_dedup_key(item)
        if dedup.endswith(":") or dedup in seen_keys:
            return False
        seen_keys.add(dedup)
        item.setdefault("lastRefreshedAt", now_iso)
        item.setdefault("isNewLaunch", False)
        if not item.get("marketplaces"):
            item["marketplaces"] = default_marketplaces_for_category(str(item.get("category") or ""))
        final_products.append(item)
        return True

    # 1. Newly grounded live launches & live RSS brand launches first
    for item in grounded_valid:
        add_unique(item)
    for item in live_discovered:
        add_unique(item)
    for item in prior_live[:500]:
        add_unique(item)

    # 2. Full verified real multi-brand Indian product catalog
    for base in all_verified_base:
        copy_item = dict(base)
        copy_item["brandWebsite"] = base.get("sourceUrl", "")
        copy_item["publishedAt"] = today_str
        copy_item["isNewLaunch"] = False
        copy_item["lastRefreshedAt"] = now_iso
        add_unique(copy_item)

    # 3. Public GitHub open-source datasets (Indian medicines, groceries, mobiles & multi-category retail)
    for gh_item in github_items:
        add_unique(gh_item)

    # 4. Apply cached real product images + fetch missing batch in parallel
    enrich_products_with_real_images(final_products, max_fetch=120)

    return _build_and_save_payload(final_products, sources_checked, now_iso, today_str)


def _build_and_save_payload(
    final_products: List[Dict[str, Any]],
    sources_checked: List[Dict[str, Any]],
    now_iso: str,
    today_str: str,
) -> Dict[str, Any]:
    new_launches_count = sum(1 for p in final_products if p.get("isNewLaunch"))
    images_resolved_count = sum(1 for p in final_products if bool(p.get("imageUrl")))
    category_counts: Dict[str, int] = {cat: 0 for cat in VALID_CATEGORIES}
    for p in final_products:
        c = p.get("category")
        if c in category_counts:
            category_counts[c] += 1

    payload: Dict[str, Any] = {
        "lastRefreshedAt": now_iso,
        "lastRefreshDate": today_str,
        "refreshSchedule": "Daily (Automatic every 24 hours + On-Demand Auto-Add)",
        "engine": "Python Online Brand Catalog Engine",
        "sourcesChecked": sources_checked,
        "totalProducts": len(final_products),
        "newLaunchesCount": new_launches_count,
        "imagesResolvedCount": images_resolved_count,
        "categoryCounts": category_counts,
        "products": final_products,
    }
    save_catalog_atomic(payload)
    return payload


def upsert_products_to_catalog(new_raw_products: List[Dict[str, Any]]) -> Dict[str, Any]:
    now = datetime.datetime.now(datetime.timezone.utc)
    now_iso = now.isoformat()
    today_str = now.strftime("%Y-%m-%d")

    cached = load_cached_catalog()
    if not cached or not isinstance(cached.get("products"), list):
        cached = refresh_online_catalog(force=False)

    existing_products: List[Dict[str, Any]] = list(cached.get("products") or [])
    sources_checked: List[Dict[str, Any]] = list(cached.get("sourcesChecked") or [])

    seen_keys: set[str] = set()
    for p in existing_products:
        title_key = re.sub(r"[^a-z0-9]+", "", " ".join(str(p.get("title", "")).lower().split()[:8]))
        brand_key = re.sub(r"[^a-z0-9]+", "", str(p.get("brand", "")).lower())
        seen_keys.add(f"{brand_key}:{title_key[:44]}")

    added_items: List[Dict[str, Any]] = []
    for raw in new_raw_products:
        if not isinstance(raw, dict):
            continue
        norm = normalize_external_item(raw, now_iso)
        if not norm:
            continue
        title_key = re.sub(r"[^a-z0-9]+", "", " ".join(str(norm.get("title", "")).lower().split()[:8]))
        brand_key = re.sub(r"[^a-z0-9]+", "", str(norm.get("brand", "")).lower())
        dedup = f"{brand_key}:{title_key[:44]}"
        if dedup.endswith(":") or dedup in seen_keys:
            continue
        seen_keys.add(dedup)
        norm["autoDiscovered"] = True
        norm["isNewLaunch"] = False
        added_items.append(norm)

    if added_items:
        enrich_products_with_real_images(added_items, max_fetch=len(added_items))
        merged = added_items + existing_products
        payload = _build_and_save_payload(merged, sources_checked, now_iso, today_str)
    else:
        payload = cached

    return {
        "ok": True,
        "addedCount": len(added_items),
        "addedProducts": added_items,
        "totalProducts": payload.get("totalProducts", len(payload.get("products") or [])),
        "catalog": payload,
    }


def resolve_images_for_ids(product_ids: Optional[List[str]] = None, batch_limit: int = 32) -> Dict[str, Any]:
    now = datetime.datetime.now(datetime.timezone.utc)
    now_iso = now.isoformat()
    today_str = now.strftime("%Y-%m-%d")

    cached = load_cached_catalog()
    if not cached or not isinstance(cached.get("products"), list):
        return {"ok": True, "updatedCount": 0, "remainingWithoutImages": 0, "images": {}}

    products: List[Dict[str, Any]] = list(cached.get("products") or [])
    id_set = set(str(x) for x in (product_ids or []) if x)

    targets: List[Dict[str, Any]] = []
    if id_set:
        for p in products:
            if str(p.get("id") or "") in id_set and not p.get("imageUrl"):
                targets.append(p)
    else:
        for p in products:
            if not p.get("imageUrl"):
                targets.append(p)
            if len(targets) >= batch_limit:
                break

    targets = targets[:batch_limit]
    resolved_map: Dict[str, Dict[str, str]] = {}

    if targets:
        enrich_products_with_real_images(targets, max_fetch=len(targets))
        for p in targets:
            pid = str(p.get("id") or "")
            if pid and p.get("imageUrl"):
                resolved_map[pid] = {
                    "imageUrl": str(p.get("imageUrl") or ""),
                    "fallbackImageUrl": str(p.get("fallbackImageUrl") or ""),
                }

    if resolved_map:
        _build_and_save_payload(
            products,
            list(cached.get("sourcesChecked") or []),
            cached.get("lastRefreshedAt") or now_iso,
            cached.get("lastRefreshDate") or today_str,
        )

    remaining = sum(1 for p in products if not p.get("imageUrl"))
    return {
        "ok": True,
        "updatedCount": len(resolved_map),
        "remainingWithoutImages": remaining,
        "images": resolved_map,
    }


def handle_payload(req: Dict[str, Any]) -> Dict[str, Any]:
    action = str((req or {}).get("action") or "get").lower()

    if action == "refresh":
        extra = req.get("extraProducts") if isinstance(req.get("extraProducts"), list) else None
        force = bool(req.get("force", True))
        return refresh_online_catalog(extra_grounded_products=extra, force=force)

    if action == "upsert_products":
        items = req.get("products") if isinstance(req.get("products"), list) else []
        return upsert_products_to_catalog(items)

    if action == "search_github":
        q = str(req.get("query") or "").strip()
        cat = str(req.get("category") or "").strip()
        limit = max(1, min(40, int(req.get("limit") or 20)))
        found = (
            search_github_public_datasets(query=q, category=cat, max_items=limit)
            if search_github_public_datasets is not None
            else []
        )
        return (
            upsert_products_to_catalog(found)
            if found
            else {
                "ok": True,
                "addedCount": 0,
                "addedProducts": [],
                "totalProducts": 0,
            }
        )

    if action == "resolve_images":
        ids = req.get("productIds") if isinstance(req.get("productIds"), list) else None
        limit = int(req.get("batchLimit") or 32)
        return resolve_images_for_ids(product_ids=ids, batch_limit=max(1, min(60, limit)))

    # Default: return cached catalog if refreshed today, otherwise auto-refresh live!
    cached = load_cached_catalog()
    today_str = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
    if cached and cached.get("lastRefreshDate") == today_str and cached.get("products"):
        return cached
    return refresh_online_catalog(force=False)


def main() -> None:
    # Standalone CLI mode: python3 python_model/catalog_refresher.py --refresh
    if len(sys.argv) > 1 and sys.argv[1] in ("--refresh", "--get"):
        force = sys.argv[1] == "--refresh"
        result = refresh_online_catalog(force=force)
        print(
            json.dumps(
                {
                    "ok": True,
                    "lastRefreshedAt": result["lastRefreshedAt"],
                    "totalProducts": result["totalProducts"],
                    "imagesResolvedCount": result.get("imagesResolvedCount", 0),
                    "newLaunchesCount": result["newLaunchesCount"],
                    "sourcesChecked": result["sourcesChecked"],
                },
                ensure_ascii=False,
            )
        )
        return

    raw_in = sys.stdin.read().strip()
    req = json.loads(raw_in) if raw_in else {"action": "get"}
    result = handle_payload(req if isinstance(req, dict) else {"action": "get"})
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)
