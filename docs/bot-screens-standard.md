# Bharose standard: product screens in the WhatsApp bot

Status: **proposed standard**, approved in principle by the owner on 14 Dec 2026. The bot
session (`Sridhar-2222/rx-at-your-fingertips`) decides how to build it. Nothing goes live
without supervisor review.

Applies to every Bharose product that uses the one Meta bot number (+91 78424 49808):
Pharma now, Temple and Jobs when their owners are ready.

Screens drawn out: https://claude.ai/artifact/Y5d3CP4L1pAHpEzznUb1wX

## 1. The bot is a doorway

- The bot shows fixed buttons and sends people to the right page of the right app. The work
  happens in the app, after sign-in.
- **Buttons only.** No raw links or web addresses typed into the chat. Use Meta's URL button
  (interactive `cta_url`) or reply buttons. Users tested this and saw no warning.
- **No private data in WhatsApp:** no medicine, stock, bill or patient details (Pharma), and
  nothing private about donors, devotees, applicants or employers (Temple, Jobs).
- A typed word does the same as tapping its button (English and Telugu, any case).
- Telugu and English text on every screen.

## 2. A screen is data, not code

Each product keeps its screens in a list (a table or a config file, the bot session chooses).
Adding, replacing or removing a screen changes the list, not the bot program.

| Field | Meaning |
|---|---|
| `product` | `pharma`, `temple`, `jobs` |
| `screen_id` | e.g. `pharma.home`, `pharma.new` |
| `audience` | which role sees it (`chemist`, `staff`, `new`, …) |
| `words` | typed words / QR start words that open it, e.g. `CHEMIST`, `కెమిస్ట్` |
| `text_te`, `text_en` | the short message above the buttons |
| `buttons` | list: `label_te`, `label_en`, `kind` (`open` a page / `screen` another screen), `target` (page name or screen_id) |

WhatsApp limits: **3 buttons** a message; more choices → a **list menu** (up to 10 rows).
A `cta_url` message has one button.

## 3. Which screen a person sees (in this order)

1. **A start word or QR** (`CHEMIST`, `TEMPLE`, `JOBS`, …): that product's screen.
2. **Known number with one role:** that role's home screen.
3. **Known number with several roles:** a chooser first: [Pharma] [Temple] [Jobs].
4. **Unknown number:** the product's `new` screen with one **Start** button, or the chooser
   when no product word was given.
5. Words the bot does not know: the chooser, never an error.

The bot asks each product who the number is (§5). It stores no product data itself.

## 4. Opening a page: one-time sign-in

- An `open` button's address is made fresh each time by the product's server: a **one-time
  code** valid **10 minutes**, used **once**, tied to that WhatsApp number and that page.
- Tapping it opens the installed app (Android App Links) or the website, signs the person in
  and lands on the page. A forwarded or old button opens only the normal sign-in screen.
- Printed QR codes never carry a code or any login: they only open the bot with a start word.
- A new person goes to the product's sign-up page; the mobile number comes from WhatsApp.

## 5. What each product provides the bot

Each product runs its own small server functions. The bot proves itself with a key kept only
in the bot's secrets; the product stores just its SHA-256 (the DIGEST Supabase shows next to the
secret), so the key is typed in one place only and never appears in code or chat. The bot sends
the key's value, exactly as stored, in the JSON body field `key`.

| Function | Input | Returns |
|---|---|---|
| `who` | WhatsApp number | role names only, e.g. `["chemist"]`, or `[]` for unknown |
| `open-link` | number, page name | a one-time address for the button |

**Pharma status:** both are live as one function, `bot-gateway`
(`POST https://xeedfxkxecegmkxuqpti.supabase.co/functions/v1/bot-gateway`, body
`{key, action: "who" | "open-link", phone, open}`). The key is the bot project's secret
`PHARMA_BOT_GATEWAY_KEY` (set 14 Dec 2026). The bot does not use it yet.

## 6. Pharma screens

| screen_id | Who | Text | Buttons | Status |
|---|---|---|---|---|
| `pharma.home` | chemist, staff | What do you want to open? | CHEMIST → home, STOCK → stock, BILLING → new bill | Built in bot v133, waiting for review; buttons open the plain page (no one-time code yet) |
| `pharma.new` | unknown number | Welcome to Bharose Pharma. Tap Start to set up your shop. | Start → sign-up page | Planned |

Page names Pharma understands (`?open=`): `billing`, `sales`, `purchase`, `stock`,
`stockin`, `alerts`, `shortage`, `accounts`, `patients`, `photos`, `summary`, `circle`,
`orders`. Unknown names open home.

## 7. Changing a screen

1. The product owner asks for the change.
2. Edit that product's screen list only. One product's change cannot alter another's screens.
3. Test on a test number: every button, typed words in both languages, an unknown number.
4. Supervisor review, then live.
5. Print or share QR codes only after the screen is live.

Jobs and Temple flows keep working as they are until their owners choose to move them to
this standard.
