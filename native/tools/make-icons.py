"""Make launcher icons and splash for every app in native/apps.json.
Run from the native folder:  python3 tools/make-icons.py   (needs Pillow)."""
import json, os
from PIL import Image
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
apps = json.load(open(os.path.join(root, 'apps.json')))
sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for a in apps:
    src = Image.open(os.path.join(root, a['icon'])).convert('RGBA')
    res = os.path.join(root, 'android/app/src', a['flavor'], 'res')
    for d, s in sizes.items():
        out = os.path.join(res, 'mipmap-' + d); os.makedirs(out, exist_ok=True)
        icon = src.resize((s, s), Image.LANCZOS)
        icon.save(os.path.join(out, 'ic_launcher.png')); icon.save(os.path.join(out, 'ic_launcher_round.png'))
        fg_size = int(s * 108 / 48); inner = int(fg_size * 66 / 108)
        fg = Image.new('RGBA', (fg_size, fg_size), (0, 0, 0, 0))
        fg.paste(src.resize((inner, inner), Image.LANCZOS), ((fg_size - inner) // 2,) * 2)
        fg.save(os.path.join(out, 'ic_launcher_foreground.png'))
    os.makedirs(os.path.join(res, 'drawable'), exist_ok=True)
    bg = tuple(int(a['background'][i:i + 2], 16) for i in (1, 3, 5)) + (255,)
    splash = Image.new('RGBA', (1080, 1920), bg); logo = src.resize((288, 288), Image.LANCZOS)
    splash.paste(logo, ((1080 - 288) // 2, (1920 - 288) // 2), logo)
    splash.convert('RGB').save(os.path.join(res, 'drawable', 'splash.png'))
    os.makedirs(os.path.join(res, 'values'), exist_ok=True)
    open(os.path.join(res, 'values', 'ic_launcher_background.xml'), 'w').write(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">%s</color>\n</resources>\n' % a['background'])
    print('icons for', a['flavor'])
