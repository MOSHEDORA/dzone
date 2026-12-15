#!/usr/bin/env python3
"""
Public GitHub Open-Source Datasets Loader for D-Zone Catalog (Python)
---------------------------------------------------------------------
Fetches real commercial product & Indian medicine data directly from verified
public GitHub open-source datasets (raw.githubusercontent.com):

1. Indian Medicine Dataset (junioralive/Indian-Medicine-Dataset):
   - Real Indian medicines, active salt compositions, manufacturers, pack sizes,
     dosage types, and real Indian MRPs (INR).
2. Indian Groceries, Beauty & Household Dataset (fuadhuseynov1/EDA-Exploratory-Data-Analysis):
   - Real Indian grocery, personal care, kitchen, baby care, and wellness items.
3. Indian Smartphones & Mobiles Dataset (kiranimmadi2/Mobile_Sales_Analysis):
   - Real Indian mobile phone brands, models, RAM/storage variants, colors, and INR prices.
4. Multi-Category Indian Retail Dataset (jashmehta3300/Flipkart-Products):
   - Real Indian retail products across fashion, electronics, furniture, home, sports,
     toys, books & automotive.

Uses bounded streaming downloads + disk caching under data/github_datasets_cache/
so daily catalog refreshes and live on-demand medicine/product lookups stay fast.
"""

from __future__ import annotations

import concurrent.futures
import csv
import io
import json
import os
import re
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
CACHE_DIR = (
    os.path.join("/tmp", "dzone_data", "github_datasets_cache")
    if IS_VERCEL
    else os.path.join(BASE_DIR, "data", "github_datasets_cache")
)
USER_AGENT = "DZone-Catalog-Sync/1.0 (Python urllib; public-github-datasets)"

GITHUB_PUBLIC_DATASETS: List[Dict[str, Any]] = [
    {
        "id": "github_indian_medicines",
        "name": "Indian Medicine Dataset (GitHub Open Source)",
        "repo": "junioralive/Indian-Medicine-Dataset",
        "url": "https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/DATA/indian_medicine_data.csv",
        "cacheFile": "indian_medicine_sample.csv",
        "maxBytes": 2_400_000,
        "kind": "medicines",
    },
    {
        "id": "github_indian_groceries_beauty",
        "name": "Indian Groceries & Essentials Dataset (GitHub Open Source)",
        "repo": "fuadhuseynov1/EDA-Exploratory-Data-Analysis",
        "url": "https://raw.githubusercontent.com/fuadhuseynov1/EDA-Exploratory-Data-Analysis/main/BigBasket%20Products.csv",
        "cacheFile": "indian_groceries_sample.csv",
        "maxBytes": 1_800_000,
        "kind": "groceries_beauty",
    },
    {
        "id": "github_indian_mobiles",
        "name": "Indian Smartphones Dataset (GitHub Open Source)",
        "repo": "kiranimmadi2/Mobile_Sales_Analysis",
        "url": "https://raw.githubusercontent.com/kiranimmadi2/Mobile_Sales_Analysis/main/Flipkart_mobile_brands_data.csv",
        "cacheFile": "indian_mobiles.csv",
        "maxBytes": 600_000,
        "kind": "mobiles",
    },
    {
        "id": "github_indian_retail",
        "name": "Multi-Category Indian Retail Dataset (GitHub Open Source)",
        "repo": "jashmehta3300/Flipkart-Products",
        "url": "https://raw.githubusercontent.com/jashmehta3300/Flipkart-Products/main/flipkart_com-ecommerce_sample.csv",
        "cacheFile": "indian_retail_sample.csv",
        "maxBytes": 1_800_000,
        "kind": "retail",
    },
]


def _slug(text: str, max_len: int = 44) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", str(text or "").lower()).strip("_")
    return s[:max_len] or "item"


def _clean_text(val: Any, max_len: int = 360) -> str:
    txt = re.sub(r"\s+", " ", str(val or "")).strip()
    return txt[:max_len]


def _parse_price(raw: Any) -> int:
    s = re.sub(r"[^0-9.]", "", str(raw or ""))
    if not s:
        return 0
    try:
        val = float(s)
        if val <= 0 or val > 500000:
            return 0
        return max(1, int(round(val)))
    except Exception:
        return 0


def _stream_download_github_csv(
    url: str,
    cache_path: str,
    max_bytes: int,
    force_download: bool = False,
) -> Optional[str]:
    os.makedirs(CACHE_DIR, exist_ok=True)
    if not force_download and os.path.exists(cache_path) and os.path.getsize(cache_path) > 256:
        try:
            with open(cache_path, "r", encoding="utf-8", errors="ignore") as f:
                return f.read()
        except Exception:
            pass

    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        chunks: List[bytes] = []
        total = 0
        with urllib.request.urlopen(req, timeout=14) as resp:
            while total < max_bytes:
                buf = resp.read(min(65536, max_bytes - total))
                if not buf:
                    break
                chunks.append(buf)
                total += len(buf)
        raw_text = b"".join(chunks).decode("utf-8", errors="ignore")
        # Trim trailing partial CSV line if truncated mid-row
        last_nl = raw_text.rfind("\n")
        if last_nl > 200 and total >= max_bytes:
            raw_text = raw_text[:last_nl]
        if len(raw_text) > 256:
            tmp_path = f"{cache_path}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                f.write(raw_text)
            os.replace(tmp_path, cache_path)
            return raw_text
    except Exception:
        if os.path.exists(cache_path) and os.path.getsize(cache_path) > 256:
            try:
                with open(cache_path, "r", encoding="utf-8", errors="ignore") as f:
                    return f.read()
            except Exception:
                return None
    return None


def _clean_pharma_brand(manufacturer: str) -> str:
    m = _clean_text(manufacturer, 80)
    if not m:
        return "Indian Pharma"
    # Trim verbose legal suffixes for clean display
    m = re.sub(
        r"\b(Pharmaceuticals?|Pharma|Healthcare|Laboratories|Labs?|Industries|Remedies|Formulations|Lifesciences|Life Sciences|Mediscience|Private|Pvt\.?|Limited|Ltd\.?|India|Inc\.?)\b\.?",
        "",
        m,
        flags=re.I,
    )
    m = re.sub(r"\s+", " ", m).strip(" ,.-")
    return (m[:40] if len(m) >= 2 else _clean_text(manufacturer, 40))


def _medicine_subcategory(name: str, pack_label: str, med_type: str) -> str:
    blob = f"{name} {pack_label} {med_type}".lower()
    if "ayurved" in blob or "homeopath" in blob or "herbal" in blob:
        return "Ayurvedic & Herbal Medicines"
    if any(k in blob for k in ("syrup", "suspension", "elixir", "liquid", "oral solution")):
        return "Syrups & Suspensions"
    if any(k in blob for k in ("drop", "spray", "nasal", "eye ", "ear ")):
        return "Drops & Sprays"
    if any(k in blob for k in ("cream", "ointment", "gel", "lotion", "balm", "powder")):
        return "Creams, Gels & Ointments"
    if any(k in blob for k in ("inhaler", "rotacap", "respule", "nebul")):
        return "Inhalers & Respiratory Care"
    if any(k in blob for k in ("injection", "vial", "ampoule", "infusion", "vaccine")):
        return "Injections & Clinical Care"
    if any(k in blob for k in ("vitamin", "calcium", "iron", "zinc", "omega", "folic", "protein", "supplement")):
        return "Vitamins & Supplements"
    if any(k in blob for k in ("tablet", "capsule", "cap ", "tab ", "softgel", "lozenge")):
        return "Tablets & Capsules"
    return "Medicines & Healthcare"


def _parse_medicine_row(row: Dict[str, str], now_iso: str, today_str: str) -> Optional[Dict[str, Any]]:
    name = _clean_text(row.get("name"), 110)
    if len(name) < 3:
        return None
    if str(row.get("Is_discontinued") or "").strip().upper() == "TRUE":
        return None
    mrp = _parse_price(row.get("price(₹)") or row.get("price") or row.get("Price"))
    if mrp <= 0:
        return None

    manufacturer = _clean_text(row.get("manufacturer_name"), 90) or "Licensed Pharma"
    brand = _clean_pharma_brand(manufacturer)
    pack_label = _clean_text(row.get("pack_size_label"), 60)
    med_type = _clean_text(row.get("type"), 30) or "allopathy"
    comp1 = _clean_text(row.get("short_composition1"), 90)
    comp2 = _clean_text(row.get("short_composition2"), 90)
    composition = " + ".join(c for c in (comp1, comp2) if c)

    sub_cat = _medicine_subcategory(name, pack_label, med_type)
    detail_parts = [p for p in (pack_label, composition) if p]
    detail_label = " · ".join(detail_parts)[:95] or f"{med_type.title()} Medicine"

    desc_parts = [f"{name} by {manufacturer}."]
    if composition:
        desc_parts.append(f"Active salt composition: {composition}.")
    if pack_label:
        desc_parts.append(f"Pack: {pack_label} ({med_type.title()}).")
    description = " ".join(desc_parts)[:360]

    keywords = [name.lower(), brand.lower(), manufacturer.lower(), sub_cat.lower(), "medicine", "pharmacy"]
    for c in (comp1, comp2):
        if c:
            keywords.append(c.lower())
            base_salt = re.sub(r"\([^)]*\)", "", c).strip().lower()
            if base_salt:
                keywords.append(base_salt)

    return {
        "id": f"gh_med_{_slug(name, 36)}_{_slug(brand, 14)}",
        "category": "Health & Wellness",
        "brand": brand,
        "title": name,
        "subCategory": sub_cat,
        "detailLabel": detail_label,
        "mrp": mrp,
        "description": description,
        "sourceName": "Open Pharma Catalog",
        "sourceUrl": "",
        "brandWebsite": "",
        "publishedAt": today_str,
        "lastRefreshedAt": now_iso,
        "isNewLaunch": False,
        "autoDiscovered": False,
        "matchKeywords": list(dict.fromkeys(k for k in keywords if k)),
    }


def parse_indian_medicines_csv(
    csv_text: str,
    now_iso: str,
    today_str: str,
    max_items: int = 240,
    query: str = "",
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    seen_names: set[str] = set()
    brand_counts: Dict[str, int] = {}
    q_tokens = [t for t in re.split(r"[^a-z0-9]+", query.lower()) if len(t) >= 2] if query else []

    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        if len(results) >= max_items:
            break
        if q_tokens:
            hay = " ".join(
                str(row.get(k) or "")
                for k in ("name", "manufacturer_name", "short_composition1", "short_composition2", "pack_size_label")
            ).lower()
            if not all(tok in hay for tok in q_tokens):
                continue

        item = _parse_medicine_row(row, now_iso, today_str)
        if not item:
            continue
        key = re.sub(r"[^a-z0-9]+", "", item["title"].lower())[:36]
        if key in seen_names:
            continue
        # Ensure diversity across pharma manufacturers when not searching a specific query
        if not q_tokens:
            b_key = item["brand"].lower()
            if brand_counts.get(b_key, 0) >= 8:
                continue
            brand_counts[b_key] = brand_counts.get(b_key, 0) + 1

        seen_names.add(key)
        results.append(item)

    return results


def _map_grocery_category(cat: str, sub_cat: str, prod_type: str) -> str:
    blob = f"{cat} {sub_cat} {prod_type}".lower()
    if any(k in blob for k in ("baby", "diaper", "infant", "feeding")):
        return "Toys & Baby Care"
    if any(k in blob for k in ("beauty", "hygiene", "skin", "hair", "makeup", "fragrance", "bath", "oral", "soap", "shampoo", "face")):
        return "Beauty & Personal Care"
    if any(k in blob for k in ("kitchen", "cookware", "steel", "storage", "flask", "container", "cleaning", "detergent", "utensil", "garden", "pet")):
        return "Home & Kitchen"
    if any(k in blob for k in ("health", "medicine", "ayurved", "supplement", "vitamin", "chyawanprash", "herbal")):
        return "Health & Wellness"
    return "Groceries & Essentials"


def parse_indian_groceries_csv(
    csv_text: str,
    now_iso: str,
    today_str: str,
    max_items: int = 150,
    query: str = "",
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()
    brand_counts: Dict[str, int] = {}
    q_tokens = [t for t in re.split(r"[^a-z0-9]+", query.lower()) if len(t) >= 2] if query else []

    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        if len(results) >= max_items:
            break
        product = _clean_text(row.get("product"), 105)
        brand = _clean_text(row.get("brand"), 55)
        if len(product) < 3 or len(brand) < 2:
            continue
        mrp = _parse_price(row.get("market_price") or row.get("sale_price"))
        if mrp <= 0:
            continue
        raw_cat = _clean_text(row.get("category"), 60)
        raw_sub = _clean_text(row.get("sub_category"), 55)
        raw_type = _clean_text(row.get("type"), 55)
        desc = _clean_text(row.get("description"), 320)

        if q_tokens:
            hay = f"{product} {brand} {raw_cat} {raw_sub} {raw_type} {desc}".lower()
            if not all(tok in hay for tok in q_tokens):
                continue

        mapped_cat = _map_grocery_category(raw_cat, raw_sub, raw_type)
        sub_cat = raw_type or raw_sub or "Daily Essentials"
        title = product if brand.lower() in product.lower() else f"{brand} {product}"
        title = title[:115]

        key = re.sub(r"[^a-z0-9]+", "", f"{brand}:{title}".lower())[:44]
        if key in seen_keys:
            continue
        if not q_tokens:
            b_key = brand.lower()
            if brand_counts.get(b_key, 0) >= 4:
                continue
            brand_counts[b_key] = brand_counts.get(b_key, 0) + 1

        seen_keys.add(key)
        description = desc if len(desc) >= 20 else f"Authentic {brand} {product} in {sub_cat} category."
        results.append(
            {
                "id": f"gh_fmcg_{_slug(brand, 14)}_{_slug(product, 32)}",
                "category": mapped_cat,
                "brand": brand,
                "title": title,
                "subCategory": sub_cat[:55],
                "detailLabel": f"{raw_sub or sub_cat}"[:80],
                "mrp": mrp,
                "description": description,
                "sourceName": "Open Retail Catalog",
                "sourceUrl": "",
                "brandWebsite": "",
                "publishedAt": today_str,
                "lastRefreshedAt": now_iso,
                "isNewLaunch": False,
                "autoDiscovered": False,
                "matchKeywords": [brand.lower(), product.lower(), sub_cat.lower(), raw_sub.lower()],
            }
        )

    return results


def parse_indian_mobiles_csv(
    csv_text: str,
    now_iso: str,
    today_str: str,
    max_items: int = 120,
    query: str = "",
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()
    brand_counts: Dict[str, int] = {}
    q_tokens = [t for t in re.split(r"[^a-z0-9]+", query.lower()) if len(t) >= 2] if query else []

    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        if len(results) >= max_items:
            break
        brand = _clean_text(row.get("Brand"), 45)
        model = _clean_text(row.get("Model"), 70)
        color = _clean_text(row.get("Color"), 40)
        memory = _clean_text(row.get("Memory"), 20)
        storage = _clean_text(row.get("Storage"), 20)
        mrp = _parse_price(row.get("Original Price") or row.get("Selling Price"))
        if len(brand) < 2 or len(model) < 2 or mrp < 1000:
            continue

        spec_bits = [x for x in (memory, storage) if x and x.lower() != "nan"]
        spec_str = " / ".join(spec_bits)
        color_clean = color if color and color.lower() != "nan" else ""
        variant_str = ", ".join(x for x in (spec_str, color_clean) if x)
        title = f"{brand} {model}" + (f" ({variant_str})" if variant_str else "")
        title = title[:115]

        if q_tokens:
            hay = f"{brand} {model} {color_clean} {spec_str}".lower()
            if not all(tok in hay for tok in q_tokens):
                continue

        # Deduplicate by brand + model + storage so we show broad model variety instead of 10 colors of the same phone
        key = re.sub(r"[^a-z0-9]+", "", f"{brand}:{model}:{storage}".lower())[:44]
        if key in seen_keys:
            continue
        if not q_tokens:
            b_key = brand.lower()
            if brand_counts.get(b_key, 0) >= 12:
                continue
            brand_counts[b_key] = brand_counts.get(b_key, 0) + 1

        seen_keys.add(key)
        sub_cat = "5G Smartphone" if "5g" in model.lower() else "Smartphone"
        detail_label = " · ".join(x for x in (spec_str, color_clean) if x) or "Official India Model"
        description = (
            f"{brand} {model} smartphone"
            + (f" configured with {spec_str}" if spec_str else "")
            + (f" in {color_clean} finish" if color_clean else "")
            + "."
        )
        results.append(
            {
                "id": f"gh_mob_{_slug(brand, 12)}_{_slug(model, 24)}_{_slug(storage, 8)}",
                "category": "Mobiles & Tablets",
                "brand": brand,
                "title": title,
                "subCategory": sub_cat,
                "detailLabel": detail_label[:90],
                "mrp": mrp,
                "description": description[:320],
                "sourceName": "Open Mobile Catalog",
                "sourceUrl": "",
                "brandWebsite": "",
                "publishedAt": today_str,
                "lastRefreshedAt": now_iso,
                "isNewLaunch": False,
                "autoDiscovered": False,
                "matchKeywords": [brand.lower(), model.lower(), color_clean.lower(), "smartphone", "mobile"],
            }
        )

    return results


def _map_retail_category(tree: str) -> Tuple[str, str]:
    cleaned = tree.replace('["', "").replace('"]', "")
    parts = [p.strip() for p in cleaned.split(">>") if p.strip()]
    blob = cleaned.lower()
    sub = parts[-1][:55] if parts else "Retail Essential"

    if any(k in blob for k in ("clothing", "footwear", "shoes", "watches", "jewellery", "bags, wallets", "apparel", "saree", "kurta", "shirt", "jeans")):
        return "Apparel & Fashion", sub
    if any(k in blob for k in ("mobile", "tablet")):
        return "Mobiles & Tablets", sub
    if any(k in blob for k in ("computer", "laptop", "camera", "audio", "headphone", "speaker", "electronics", "gaming")):
        return "Electronics & Audio", sub
    if any(k in blob for k in ("television", "air conditioner", "refrigerator", "washing machine", "appliance")):
        return "TVs & Appliances", sub
    if any(k in blob for k in ("furniture", "home decor", "home furnishing", "curtain", "bedsheet", "cushion", "lighting")):
        return "Furniture & Decor", sub
    if any(k in blob for k in ("kitchen", "dining", "cookware", "home improvement", "tools & hardware")):
        return "Home & Kitchen", sub
    if any(k in blob for k in ("beauty", "personal care", "fragrance", "makeup", "skincare", "grooming")):
        return "Beauty & Personal Care", sub
    if any(k in blob for k in ("sports", "fitness", "cycling", "outdoor", "exercise")):
        return "Sports & Mobility", sub
    if any(k in blob for k in ("toys", "baby care", "school supplies")):
        return "Toys & Baby Care", sub
    if any(k in blob for k in ("health", "medicine", "nutrition", "medical")):
        return "Health & Wellness", sub
    if any(k in blob for k in ("automotive", "car ", "bike ", "book", "pens & stationery", "office")):
        return "Books, Stationery & Auto", sub
    return "Home & Kitchen", sub


def parse_indian_retail_csv(
    csv_text: str,
    now_iso: str,
    today_str: str,
    max_items: int = 120,
    query: str = "",
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()
    cat_counts: Dict[str, int] = {}
    q_tokens = [t for t in re.split(r"[^a-z0-9]+", query.lower()) if len(t) >= 2] if query else []

    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        if len(results) >= max_items:
            break
        title = _clean_text(row.get("product_name"), 115)
        brand = _clean_text(row.get("brand"), 55)
        if len(title) < 4 or len(brand) < 2:
            continue
        mrp = _parse_price(row.get("retail_price") or row.get("discounted_price"))
        if mrp <= 0:
            continue
        tree = _clean_text(row.get("product_category_tree"), 240)
        desc = _clean_text(row.get("description"), 300)
        # Strip promotional marketplace boilerplates from descriptions
        desc = re.sub(r"Buy\s+.*?at\s+Rs\.?\s*\d+.*?Flipkart\.com\.?", "", desc, flags=re.I).strip()
        desc = re.sub(r"Only Genuine Products\..*?Free Shipping\.?", "", desc, flags=re.I).strip()

        if q_tokens:
            hay = f"{title} {brand} {tree} {desc}".lower()
            if not all(tok in hay for tok in q_tokens):
                continue

        mapped_cat, sub_cat = _map_retail_category(tree)
        if not q_tokens and cat_counts.get(mapped_cat, 0) >= 18:
            continue

        key = re.sub(r"[^a-z0-9]+", "", f"{brand}:{title}".lower())[:44]
        if key in seen_keys:
            continue
        seen_keys.add(key)
        cat_counts[mapped_cat] = cat_counts.get(mapped_cat, 0) + 1

        # Extract first valid image URL from JSON array if present
        img_url = ""
        raw_img = str(row.get("image") or "").strip()
        if raw_img.startswith("["):
            try:
                imgs = json.loads(raw_img)
                if isinstance(imgs, list) and imgs and isinstance(imgs[0], str):
                    cand = imgs[0].replace("http://", "https://")
                    if cand.startswith("https://"):
                        img_url = cand
            except Exception:
                pass

        item: Dict[str, Any] = {
            "id": f"gh_ret_{_slug(brand, 12)}_{_slug(title, 32)}",
            "category": mapped_cat,
            "brand": brand,
            "title": title,
            "subCategory": sub_cat,
            "detailLabel": sub_cat[:80],
            "mrp": mrp,
            "description": desc if len(desc) >= 18 else f"{brand} {title} in {sub_cat}.",
            "sourceName": "Open Retail Catalog",
            "sourceUrl": "",
            "brandWebsite": "",
            "publishedAt": today_str,
            "lastRefreshedAt": now_iso,
            "isNewLaunch": False,
            "autoDiscovered": False,
            "matchKeywords": [brand.lower(), title.lower(), sub_cat.lower()],
        }
        if img_url:
            item["imageUrl"] = img_url
        results.append(item)

    return results


def _fetch_single_github_dataset(
    ds: Dict[str, Any],
    now_iso: str,
    today_str: str,
    force_download: bool = False,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    cache_path = os.path.join(CACHE_DIR, ds["cacheFile"])
    csv_text = _stream_download_github_csv(
        ds["url"],
        cache_path,
        int(ds.get("maxBytes", 1_500_000)),
        force_download=force_download,
    )
    if not csv_text:
        return (
            {
                "id": ds["id"],
                "name": ds["name"],
                "url": ds["url"],
                "feedType": "github_dataset",
                "ok": False,
                "discovered": 0,
            },
            [],
        )

    kind = ds["kind"]
    if kind == "medicines":
        items = parse_indian_medicines_csv(csv_text, now_iso, today_str, max_items=240)
    elif kind == "groceries_beauty":
        items = parse_indian_groceries_csv(csv_text, now_iso, today_str, max_items=150)
    elif kind == "mobiles":
        items = parse_indian_mobiles_csv(csv_text, now_iso, today_str, max_items=120)
    else:
        items = parse_indian_retail_csv(csv_text, now_iso, today_str, max_items=120)

    return (
        {
            "id": ds["id"],
            "name": ds["name"],
            "url": ds["url"],
            "feedType": "github_dataset",
            "ok": True,
            "discovered": len(items),
        },
        items,
    )


def fetch_all_github_public_datasets(
    now_iso: str,
    today_str: str,
    force_download: bool = False,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Fetch all configured public GitHub open-source datasets in parallel."""
    sources_status: List[Dict[str, Any]] = []
    all_items: List[Dict[str, Any]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = [
            pool.submit(_fetch_single_github_dataset, ds, now_iso, today_str, force_download)
            for ds in GITHUB_PUBLIC_DATASETS
        ]
        for fut in concurrent.futures.as_completed(futs):
            try:
                status_info, items = fut.result()
                sources_status.append(status_info)
                all_items.extend(items)
            except Exception:
                continue

    return sources_status, all_items


def search_github_public_datasets(
    query: str,
    category: str = "",
    now_iso: str = "",
    today_str: str = "",
    max_items: int = 24,
) -> List[Dict[str, Any]]:
    """
    Search cached/live public GitHub medicine & product datasets for any specific
    medicine name, active salt composition, brand, or product query.
    """
    q = (query or "").strip()
    if not q and not category:
        return []
    import datetime

    now = datetime.datetime.now(datetime.timezone.utc)
    now_iso = now_iso or now.isoformat()
    today_str = today_str or now.strftime("%Y-%m-%d")

    matches: List[Dict[str, Any]] = []
    for ds in GITHUB_PUBLIC_DATASETS:
        if len(matches) >= max_items:
            break
        # Skip unrelated datasets when a specific category is targeted
        if category == "Health & Wellness" and ds["kind"] not in ("medicines", "groceries_beauty"):
            continue
        if category == "Mobiles & Tablets" and ds["kind"] != "mobiles":
            continue

        cache_path = os.path.join(CACHE_DIR, ds["cacheFile"])
        csv_text = _stream_download_github_csv(
            ds["url"],
            cache_path,
            int(ds.get("maxBytes", 1_500_000)),
            force_download=False,
        )
        if not csv_text:
            continue

        rem = max_items - len(matches)
        if ds["kind"] == "medicines":
            found = parse_indian_medicines_csv(csv_text, now_iso, today_str, max_items=rem, query=q)
        elif ds["kind"] == "groceries_beauty":
            found = parse_indian_groceries_csv(csv_text, now_iso, today_str, max_items=rem, query=q)
        elif ds["kind"] == "mobiles":
            found = parse_indian_mobiles_csv(csv_text, now_iso, today_str, max_items=rem, query=q)
        else:
            found = parse_indian_retail_csv(csv_text, now_iso, today_str, max_items=rem, query=q)

        if category and category != "All":
            found = [it for it in found if it.get("category") == category]
        matches.extend(found)

    return matches[:max_items]
