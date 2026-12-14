MEDICAL STORE – WHATSAPP BILL BOT + PRESCRIPTION SCANNER
========================================================

WHAT YOU GET
- WhatsApp bill bot: send a bill photo -> stock goes DOWN (sale bill) or UP (purchase invoice)
- Every product is checked against your catalog (medicine_master) before stock changes
- Unclear lines are asked back on WhatsApp; staff answer with short replies
- The bot learns your staff's spellings ("Pantop D" -> Pan-D) after 2 confirmations
- Web page: stock list, low stock, top sellers, bill upload
- Prescription scanner module: see prescription-skill/README.md

ONE-TIME DATABASE SETUP (Supabase -> SQL Editor, run in this order)
1. supabase-schema.sql                         (stock table – skip if already run)
2. prescription-skill/01_supabase_schema.sql   (catalog + matching)
3. supabase-bill-bot-schema.sql                (bills, stock ledger, aliases)

DEPLOY ON RENDER
1. render.com -> New Web Service -> connect this repo
   Build: npm install      Start: node whatsapp-bot.js      Node 20+
2. Environment variables (see .env.example):
   SUPABASE_URL
   SUPABASE_SERVICE_ROLE_KEY   (Supabase -> Settings -> API -> service_role secret)
   GEMINI_API_KEY              (Google AI Studio)
   ALLOWED_NUMBERS             staff WhatsApp numbers, e.g. 919876543210,919812345678
   WEB_PIN                     PIN for the web page (recommended)
   (Old names SUPABASE_KEY / GOOGLE_API_KEY still work.)
3. Deploy -> open Logs -> scan the QR: WhatsApp -> Linked Devices -> Link a Device
   Note: on Render's free plan the login folder is wiped on every redeploy,
   so you must scan the QR again after each deploy.

USING IT ON WHATSAPP
- Staff (numbers in ALLOWED_NUMBERS) send the bill photo to the shop number.
- Owner: send it to yourself ("Message yourself" chat).
- Caption "sale" or "purchase" skips the question; otherwise the bot detects it
  or asks: reply S or P.
- Green lines update stock immediately. For lines that need help, reply:
    2A / 2B / 2C   choose an option for line 2
    2 dolo 650     search the catalog for line 2
    2Q15           set line 2 quantity to 15 tablets (or packs for syrups etc.)
    2N             add line 2 as a new product (purchase invoices only)
    2X             skip line 2
    PENDING        show what is still waiting
    UNDO           reverse your last bill (within 24 hours)
    HELP           show commands
    CHEMIST        link to the Bharose Pharma app
    STOCK          link straight to the stock screen
    BILLING        link straight to the billing screen
  (Telugu also works: కెమిస్ట్ / స్టాక్ / బిల్లింగ్. Set APP_URL to change the link base.)
- The same photo sent twice is ignored (no double stock).

STOCK RULES
- Stock is counted in tablets/capsules for Tab/Cap, in packs for everything else.
- Purchase invoice quantities are packs (strips) unless written otherwise; free
  (scheme) quantity is added.
- Sales take stock from the matching batch, otherwise the earliest-expiry batch.
  If stock was never entered, the number goes negative: enter purchase invoices
  to correct it.
- Every change is recorded in stock_movements (who, which bill line, how much).

TESTS
npm test
