#!/usr/bin/env python3
"""
Deduplicates assets and imports all Stitch Export app V5 screens into src/.
Shrinks the raw 133 MB export down to a compact, clean, cross-platform source tree.
"""
import base64
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path
from PIL import Image

REPO = Path(__file__).resolve().parent.parent
DEFAULT_SRC = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "824e0558-faea-41b4-8e47-c96283f1a65f/scratch/extracted/stitch_rankup_app_v4"
)
SRC_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC

DOCS_DIR = REPO / "docs"
ASSETS_DIR = REPO / "src" / "assets"
SCREENS_DIR = REPO / "src" / "screens"

for d in (DOCS_DIR, ASSETS_DIR, SCREENS_DIR):
    d.mkdir(parents=True, exist_ok=True)

# 1. Copy design docs
for doc_name in ("product_intelligence.md", "rankup_design_system.md"):
    doc_path = SRC_DIR / doc_name
    if doc_path.exists():
        shutil.copy2(doc_path, DOCS_DIR / doc_name)

# 2. Optimize shared avatar image (image_1.png -> 256x256 JPEG)
avatar_src = SRC_DIR / "home_web_dark" / "images" / "image_1.png"
if avatar_src.exists():
    img = Image.open(avatar_src).convert("RGB")
    img.thumbnail((256, 256), Image.Resampling.LANCZOS)
    img.save(ASSETS_DIR / "user-avatar.jpg", "JPEG", quality=85, optimize=True)
    print(f"Saved user-avatar.jpg ({(ASSETS_DIR / 'user-avatar.jpg').stat().st_size} bytes)")

# 3. Map known base64 logo hashes -> deduplicated asset filenames
LOGO_MAP = {
    "9d6b3986": "rankup-logo-dark.png",
    "3d07b2dc": "rankup-logo-light.png",
}
saved_logos = set()

# Category classification for clean navigation hub
def classify(slug: str) -> str:
    if slug.startswith(("login", "create_account", "forgot_password")):
        return "Auth"
    if slug.startswith(("admin_", "audit_logs", "bulk_upload", "import_staging",
                        "payment_qr_proofs", "reported_mcqs", "study_rooms_badges",
                        "syllabus_blueprints", "users_subscriptions", "writers_packs")):
        return "Admin"
    if slug.startswith("mock_hub"):
        return "Mock Hubs"
    if slug in ("home", "practice", "exam_runner", "exam_runner_flag_question",
                "review", "result_report_flag_question", "wrong_question_bank",
                "upload_questions", "past_papers", "syllabus", "syllabus_nec_passed"):
        return "Core Study"
    if slug in ("my_hub", "my_profile", "account_preferences", "notifications",
                "study_timeline", "exam_readiness_analytics_hub", "bookmarks_notes",
                "badges_achievements", "study_groups_friend_challenges"):
        return "Progress & Profile"
    return "Billing & Legal"

def clean_title(raw: str) -> str:
    t = re.sub(r"&amp;", "&", raw)
    t = re.sub(r"&#39;", "'", t)
    t = re.sub(r"\s*\((?:Web|Mobile)(?:\s*·\s*Dark)?\)\s*", " ", t)
    t = re.sub(r"\s*—\s*RankUp(?:\s*Admin)?\s*", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t

def canonical_slug(dir_name: str) -> tuple[str, str]:
    if dir_name.endswith("_mobile_dark"):
        variant = "mobile"
        stem = dir_name[:-len("_mobile_dark")]
    elif dir_name.endswith("_web_dark"):
        variant = "web"
        stem = dir_name[:-len("_web_dark")]
    else:
        return dir_name, "web"

    # Pair modal/sheet variants under one canonical route
    if stem in ("exam_runner_flag_question_sheet", "exam_runner_flag_question_modal"):
        stem = "exam_runner_flag_question"
    elif stem in ("result_report_flag_question_sheet", "result_report_flag_question_modal"):
        stem = "result_report_flag_question"
    return stem, variant

b64_re = re.compile(r"data:image/png;base64,([A-Za-z0-9+/=]+)")
title_re = re.compile(r"<title>(.*?)</title>", re.S)

routes = {}
count = 0

for entry in sorted(SRC_DIR.iterdir()):
    code_path = entry / "code.html"
    if not entry.is_dir() or not code_path.is_file():
        continue

    html = code_path.read_text(encoding="utf-8")

    # Replace inline base64 PNGs with shared asset files
    def replace_b64(match):
        data = match.group(1)
        h = hashlib.md5(data.encode()).hexdigest()[:8]
        fname = LOGO_MAP.get(h, f"embedded-{h}.png")
        if h not in saved_logos:
            saved_logos.add(h)
            raw_bytes = base64.b64decode(data)
            out_path = ASSETS_DIR / fname
            out_path.write_bytes(raw_bytes)
            # Resize large logos to 256x256 while preserving alpha
            try:
                im = Image.open(out_path)
                im.thumbnail((256, 256), Image.Resampling.LANCZOS)
                im.save(out_path, "PNG", optimize=True)
            except Exception:
                pass
            print(f"Saved {fname} ({out_path.stat().st_size} bytes)")
        return f"../assets/{fname}"

    html = b64_re.sub(replace_b64, html)
    # Replace duplicated images/image_1.png
    html = html.replace("images/image_1.png", "../assets/user-avatar.jpg")

    # Extract title
    m_title = title_re.search(html)
    raw_title = m_title.group(1).strip() if m_title else entry.name

    # Save cleaned HTML
    out_file = SCREENS_DIR / f"{entry.name}.html"
    out_file.write_text(html, encoding="utf-8")
    count += 1

    slug, variant = canonical_slug(entry.name)
    if slug not in routes:
        routes[slug] = {
            "id": slug.replace("_", "-"),
            "slug": slug,
            "title": clean_title(raw_title),
            "category": classify(slug),
            "mobile": None,
            "web": None,
        }
    routes[slug][variant] = f"screens/{entry.name}.html"

# Manual aliases for every Stitch relative link found in the export
ALIASES = {
    "account-preferences": "account-preferences",
    "admin-overview": "admin-overview",
    "admin-panel": "admin-panel",
    "admin-payment-qr": "payment-qr-proofs",
    "audit-logs": "audit-logs",
    "badges": "badges-achievements",
    "bookmarks-notes": "bookmarks-notes",
    "bulk-upload-import": "bulk-upload-import",
    "custom-test-builder": "practice",
    "daily-challenge": "home",
    "earn-free-premium": "earn-free-premium",
    "exam-readiness": "exam-readiness-analytics-hub",
    "exam-runner-flag": "exam-runner-flag-question",
    "exam-runner": "exam-runner",
    "help-legal": "help-disclaimer-legal",
    "import-staging-queue": "import-staging-queue",
    "leaderboard": "study-groups-friend-challenges",
    "login-sign-in": "login-sign-in",
    "mock-hub-nec-only": "mock-hub-nec-license-only",
    "mock-test": "mock-hub-civil-engg-50",
    "navigation-shell": "my-hub",
    "notifications": "notifications",
    "past-papers": "past-papers",
    "practice-hub": "practice",
    "profile": "my-profile",
    "reported-mcqs-users": "reported-mcqs-errata",
    "result-report-flag": "result-report-flag-question",
    "review": "review",
    "study-groups": "study-groups-friend-challenges",
    "study-timeline": "study-timeline",
    "subscription": "subscription",
    "syllabus-blueprints": "syllabus-blueprints",
    "syllabus": "syllabus",
    "upload-questions": "upload-questions",
    "users-subscriptions": "users-subscriptions",
    "writers-packs": "writers-packs",
    "wrong-question-bank": "wrong-question-bank",
}

manifest = {
    "appName": "RankUp",
    "version": "5.0.0",
    "defaultRoute": "home",
    "routes": sorted(routes.values(), key=lambda r: (r["category"], r["title"])),
    "aliases": ALIASES,
}

routes_file = REPO / "src" / "routes.json"
routes_file.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

print(f"Imported {count} screens across {len(routes)} canonical routes -> {routes_file}")
