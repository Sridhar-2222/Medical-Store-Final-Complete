#!/usr/bin/env python3
"""Build the "cheapest brand by MRP" Excel sheet from collected price rows.

Rows are collected by hand / web search (no bulk scraping of pharmacy sites).
Rule: only the same molecule + strength + dosage form + combination is compared.
Ranking is by price per tablet using MRP. Rows with no MRP are kept as "leads".
Web prices are often discounted or old, so every row says CHECK ON STRIP.

Usage: python build_price_sheet.py demo_prices.csv out.xlsx
"""
import csv
import sys
from collections import OrderedDict

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

COLS = ["medicine", "rank", "brand", "company", "strength", "pack size", "MRP (Rs)",
        "price per tablet (Rs)", "source link", "date checked", "note"]
JA_FILL = PatternFill("solid", fgColor="E2F0D9")
TOP_FILL = PatternFill("solid", fgColor="FFF2CC")
HEAD_FILL = PatternFill("solid", fgColor="1F4E78")


def per_unit(r):
    try:
        return round(float(r["mrp"]) / float(r["pack"]), 2)
    except (ValueError, ZeroDivisionError):
        return None


def main(src, out):
    groups = OrderedDict()
    with open(src, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            r["ppu"] = per_unit(r)
            groups.setdefault(r["medicine"], []).append(r)

    wb = Workbook()
    ws = wb.active
    ws.title = "Cheapest brands"
    ws.append(COLS)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = HEAD_FILL
        c.alignment = Alignment(wrap_text=True, vertical="center")

    summary = []
    for med, rows in groups.items():
        ja = [r for r in rows if r["type"] == "janaushadhi"]
        brands = [r for r in rows if r["type"] == "brand"]
        priced = sorted([r for r in brands if r["ppu"] is not None], key=lambda r: r["ppu"])
        leads = [r for r in brands if r["ppu"] is None]
        top = priced[:3]
        for i, r in enumerate(top, 1):
            add(ws, med, f"Cheapest #{i}", r, TOP_FILL if i == 1 else None)
        for r in ja:
            add(ws, med, "Jan Aushadhi", r, JA_FILL)
        for r in leads:
            add(ws, med, "Lead (MRP not seen)", r, None)
        ws.append([])
        summary.append((med, top[0] if top else None, ja[0] if ja else None))

    widths = [30, 16, 22, 22, 18, 10, 10, 12, 50, 12, 60]
    for i, w in enumerate(widths):
        ws.column_dimensions[chr(65 + i)].width = w
    ws.freeze_panes = "A2"

    s = wb.create_sheet("Summary", 0)
    s.append(["medicine", "cheapest brand (by MRP)", "MRP per tablet (Rs)",
              "Jan Aushadhi per tablet (Rs)", "remark"])
    for c in s[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = HEAD_FILL
    for med, b, j in summary:
        s.append([med,
                  f"{b['brand']} ({b['company']})" if b else "not found yet",
                  b["ppu"] if b else None,
                  j["ppu"] if j and j["ppu"] is not None else "not found",
                  ("Salt not confirmed - CHECK ON STRIP" if b and "NOT CONFIRMED" in b["note"]
                   else "Web prices: CHECK ON STRIP before use")])
    for col, w in zip("ABCDE", [32, 34, 18, 22, 38]):
        s.column_dimensions[col].width = w

    n = wb.create_sheet("Read me")
    for line in [
        "How to read this sheet",
        "1. Only the same medicine, same strength, same form (tablet) and same combination is compared.",
        "2. 'Cheapest #1' = lowest MRP per tablet found. Yellow row.",
        "3. Green row = Jan Aushadhi generic price (where found).",
        "4. 'Lead' rows = brand seen online but MRP not shown. Check MRP on the strip.",
        "5. ALL web prices: CHECK ON STRIP. Websites often show discount price or old MRP.",
        "6. Jan Aushadhi prices here are from old price lists found on the web. "
        "The full, current Jan Aushadhi list can be downloaded with janaushadhi_download.py "
        "(needs a normal computer; cloud cannot reach that government server port).",
    ]:
        n.append([line])
    n.column_dimensions["A"].width = 120
    wb.save(out)
    print("saved", out)


def add(ws, med, rank, r, fill):
    ws.append([med, rank, r["brand"], r["company"], r["strength"], r["pack"],
               float(r["mrp"]) if r["mrp"] else None, r["ppu"], r["link"], r["date"],
               ("CHECK ON STRIP. " + r["note"]).strip()])
    if fill:
        for c in ws[ws.max_row]:
            c.fill = fill


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
