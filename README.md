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

## Online kaise jata hai

Cloudflare ye repo khud dekhta hai (Workers & Pages > zahi-mandi > Settings > Build). `main` par naya code aate hi `npm test`, phir `npm run deploy` chalta hai: database ki nayi migrations, phir site. GitHub mein kisi token ki zaroorat nahi. Site: https://mandi.zahi.pk

Pakistan ke kuch networks Workers ke addresses rok dete hain. Is liye mandi.zahi.pk Pages project `zahi-mandi-front` (folder `front/`) par hai, jo har request asal Worker ko deta hai. DNS mein ye CNAME "DNS only" rehna chahiye.

Asal site par koi namoona data ya rate nahi hota. Rates admin panel se, zariya aur tareekh ke sath likhe jate hain.

## Baad mein

- **SMS code:** SMS company se address aur chabi le kar secrets `SMS_URL` aur `SMS_KEY` dalein (misal `src/lib/sms.js` mein), Deploy chalayein, phir Settings mein SMS chalu karein.
- **Package ki payment:** Settings mein JazzCash/Easypaisa number aur "package dikhayein"; qeemat Fehristein > Package mein.
- **Windows admin app:** Actions > Windows admin app. Rozana backup Documents > Zahi Mandi Backup mein.
- **Play Store:** `docs/PLAY-STORE.md`.
