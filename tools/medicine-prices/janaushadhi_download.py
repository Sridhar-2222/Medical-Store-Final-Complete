#!/usr/bin/env python3
"""Download the full Jan Aushadhi (PMBJP) product list with MRPs.

Uses the same public API the janaushadhi.gov.in "Product Portfolio / MRP list"
page uses:
  1. GET  https://janaushadhi.gov.in:8443/auth/generateGuestToken   -> guest JWT
  2. POST https://janaushadhi.gov.in:8443/api/v1/website/getAllProductForWeb
     body {"pageIndex":0,"pageSize":1000000,"searchText":"",
           "columnName":"drug_code","orderBy":"asc"}
     -> responseBody.newProductResponsesList[] with
        drugCode, genericName, unitSize, mrp, groupName, status

NOTE: the API is on port 8443. Claude's cloud sandbox cannot reach non-443
ports, so run this on a normal computer (Windows/Mac/Linux with Python 3):
    pip install requests openpyxl
    python janaushadhi_download.py
Output: janaushadhi_products.csv and janaushadhi_products.xlsx (same folder).
"""
import csv
import datetime as dt
import os
import sys

import requests

BASE = "https://janaushadhi.gov.in:8443/"
HEADERS = {"Content-Type": "application/json", "Origin": "https://janaushadhi.gov.in",
           "Referer": "https://janaushadhi.gov.in/"}


def main(out_dir="."):
    tok = requests.get(BASE + "auth/generateGuestToken", headers=HEADERS, timeout=60).json()["responseBody"]
    body = {"pageIndex": 0, "pageSize": 1000000, "searchText": "",
            "columnName": "drug_code", "orderBy": "asc"}
    r = requests.post(BASE + "api/v1/website/getAllProductForWeb", json=body,
                      headers={**HEADERS, "Authorization": "Bearer " + tok}, timeout=120)
    r.raise_for_status()
    items = r.json()["responseBody"]["newProductResponsesList"]
    items = [i for i in items if i.get("status", 1) == 1]
    today = dt.date.today().isoformat()
    cols = ["drug_code", "generic_name", "unit_size", "mrp", "group_name", "date_checked"]
    rows = [[i.get("drugCode"), i.get("genericName"), i.get("unitSize"), i.get("mrp"),
             i.get("groupName"), today] for i in items]
    csv_path = os.path.join(out_dir, "janaushadhi_products.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols)
        w.writerows(rows)
    try:
        from openpyxl import Workbook
        wb = Workbook()
        ws = wb.active
        ws.title = "Jan Aushadhi"
        ws.append(cols)
        for row in rows:
            ws.append(row)
        ws.freeze_panes = "A2"
        wb.save(os.path.join(out_dir, "janaushadhi_products.xlsx"))
    except ImportError:
        pass
    print(f"Saved {len(rows)} products to {csv_path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
