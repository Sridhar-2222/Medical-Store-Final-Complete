# Medicine price sources (cheapest brand by MRP)

Free tools to find the lowest-MRP brand for a medicine (same molecule, strength,
form and combination), plus the Jan Aushadhi generic price.

| File | What it does |
|---|---|
| `janaushadhi_download.py` | Downloads the full official Jan Aushadhi product list (drug code, name, pack, MRP) to CSV + Excel. Run on a normal computer: the API is on port 8443, which the cloud sandbox cannot reach. |
| `demo_prices.csv` | Hand-collected prices (web search snippets, no bulk scraping) for 5 demo medicines. |
| `build_price_sheet.py` | Turns a prices CSV into the Excel sheet: top 3 by MRP per tablet + Jan Aushadhi row. |
| `Medicine_Cheapest_Brands_Demo.xlsx` | Output for the demo. |

All web prices are labelled **CHECK ON STRIP**: sites often show discounted or old MRPs.

## Sources checked (2026-12-15)
- janaushadhi.gov.in: public API `POST :8443/api/v1/website/getAllProductForWeb` with a guest token from `GET :8443/auth/generateGuestToken`; body `{"pageIndex":0,"pageSize":1000000,"searchText":"","columnName":"drug_code","orderBy":"asc"}`.
- NPPA (nppaindia.nic.in): unreachable (502 from proxy) on this date.
- nppaipdms.gov.in: login required.
- drugtodayonline.com: redirects to a host not on the allow-list.
- medindia.net: blocks scripts (not bypassed).
