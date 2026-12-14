// After "cap sync android": give each app in apps.json its own Capacitor config
// (name, id, web address) as a flavor asset. Shared code stays in src/main.
const fs = require('fs'); const path = require('path');
const root = __dirname;
const apps = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const base = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
for (const a of apps) {
  if (!/^[a-z][a-z0-9]*$/.test(a.flavor)) throw new Error('bad flavor ' + a.flavor);
  if (!/^https:\/\/[^/]+\/.*\/$/.test(a.url)) throw new Error('url must be https and end with / : ' + a.url);
  const cfg = { ...base, appId: a.id, appName: a.name, server: { ...base.server, url: a.url } };
  const dir = path.join(root, 'android/app/src', a.flavor, 'assets');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'capacitor.config.json'), JSON.stringify(cfg, null, 2) + '\n');
  const res = path.join(root, 'android/app/src', a.flavor, 'res');
  if (!fs.existsSync(path.join(res, 'mipmap-xxxhdpi/ic_launcher.png'))) throw new Error(`icons missing for ${a.flavor}: run tools/make-icons.py`);
  console.log('prepared', a.flavor, a.id);
}
