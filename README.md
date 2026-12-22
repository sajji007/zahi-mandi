# Zahi Mandi (زاہی منڈی)

Zarai mandi ki app: maal bechna aur khareedna, khareedar ki demand, offer, mandi ke rates, gaariyan aur admin panel. Zahi Tech ki product.

## Kya kahan hai

| Folder | Kaam |
| --- | --- |
| `src/` | Server (API). `api.js` mein sare raaste aur ijazatein |
| `public/` | App aur admin panel ki screens, Urdu aur English |
| `migrations/` | Database ki tables aur shuru ki fehristein (shehar, ajnas) |
| `preview/` | Test version: wohi app, database browser ke andar |
| `android/`, `desktop/` | Play Store app aur Windows admin app (dono GitHub par banti hain) |
| `android-apk/` | Seedha install hone wali APK: `build.sh`. Site ka address dein to live app, warna test version andar |
| `test/` | Tests: `npm test` (server), `python3 test/ui.py` (screens) |
| `docs/` | Halat, Play Store ka tareeqa, architecture, security |

## Online karna (muft plan)

1. GitHub par repo `zahi-mandi` mein ye code dalein.
2. Settings > Secrets and variables > Actions mein do secrets: `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers", sath D1 Edit) aur `ADMIN_SETUP_KEY` (apna banaya hua 16+ harf ka lamba lafz).
3. Actions > Deploy > Run workflow.
4. Jo link mile us ke aakhir mein `#setup` laga kar kholein, `ADMIN_SETUP_KEY` likhein aur pehla Super Admin banayein. Ye safha sirf ek bar chalta hai.
5. Phone par link khol kar Chrome ke menu se "Add to Home screen" karein: app ka icon ban jayega.

Naya update: naya code dalein aur Deploy dobara chalayein. Purana data waisa hi rehta hai.

Asal site par koi namoona data ya rate nahi hota. Rates admin panel se, zariya aur tareekh ke sath likhe jate hain.

## Baad mein

- **SMS code:** SMS company se address aur chabi le kar secrets `SMS_URL` aur `SMS_KEY` dalein (misal `src/lib/sms.js` mein), Deploy chalayein, phir Settings mein SMS chalu karein.
- **Package ki payment:** Settings mein JazzCash/Easypaisa number aur "package dikhayein"; qeemat Fehristein > Package mein.
- **Windows admin app:** Actions > Windows admin app. Rozana backup Documents > Zahi Mandi Backup mein.
- **Play Store:** `docs/PLAY-STORE.md`.
