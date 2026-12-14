"""QR codes for the CHEMIST / STOCK / BILLING entry points.

Two kinds per keyword:
  whatsapp-<name>.png  opens a chat with the Meta bot, the keyword already typed
  direct-<name>.png    opens the Bharose Pharma app (or the web app) at that screen
plus qr-sheet.png with all six for printing.

Run: python3 tools/make-qr.py   (needs: pip install "qrcode[pil]")
"""
from pathlib import Path
from urllib.parse import quote

import qrcode
from PIL import Image, ImageDraw, ImageFont

BOT_NUMBER = '917842449808'  # live Meta WhatsApp bot (Rx Fingertip)
APP_URL = 'https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/'
ENTRIES = [
    ('chemist', 'CHEMIST', 'కెమిస్ట్', ''),
    ('stock', 'STOCK', 'స్టాక్', '?open=stock'),
    ('billing', 'BILLING', 'బిల్లింగ్', '?open=billing'),
]
OUT = Path(__file__).resolve().parent.parent / 'docs' / 'qr'
FONT_B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FONT_R = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FONT_TE = '/usr/share/fonts/truetype/noto/NotoSansTelugu-Regular.ttf'


def card(data, title, telugu, kind):
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=12, border=3)
    qr.add_data(data)
    qr.make(fit=True)
    code = qr.make_image(fill_color='black', back_color='white').convert('RGB')
    w = max(code.width, 560)
    img = Image.new('RGB', (w, code.height + 190), 'white')
    img.paste(code, ((w - code.width) // 2, 110))
    d = ImageDraw.Draw(img)
    colour = '#128C7E' if kind == 'whatsapp' else '#1f4e79'
    d.rectangle([0, 0, w, 96], fill=colour)
    d.text((w / 2, 34), title, font=ImageFont.truetype(FONT_B, 40), fill='white', anchor='mm')
    d.text((w / 2, 76), telugu, font=ImageFont.truetype(FONT_TE, 26), fill='white', anchor='mm')
    sub = 'WhatsApp · Bharose' if kind == 'whatsapp' else 'Bharose Pharma app'
    d.text((w / 2, img.height - 50), sub, font=ImageFont.truetype(FONT_R, 26), fill=colour, anchor='mm')
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cards = []
    for name, title, telugu, query in ENTRIES:
        wa = card(f'https://wa.me/{BOT_NUMBER}?text={quote(title)}', title, telugu, 'whatsapp')
        direct = card(APP_URL + query, title, telugu, 'direct')
        wa.save(OUT / f'whatsapp-{name}.png')
        direct.save(OUT / f'direct-{name}.png')
        cards.append((wa, direct))
    cw = max(c.width for pair in cards for c in pair)
    ch = max(c.height for pair in cards for c in pair)
    pad = 30
    sheet = Image.new('RGB', (3 * cw + 4 * pad, 2 * ch + 3 * pad), 'white')
    for col, (wa, direct) in enumerate(cards):
        sheet.paste(wa, (pad + col * (cw + pad), pad))
        sheet.paste(direct, (pad + col * (cw + pad), 2 * pad + ch))
    sheet.save(OUT / 'qr-sheet.png')
    print('wrote', ', '.join(sorted(p.name for p in OUT.glob('*.png'))))


if __name__ == '__main__':
    main()
