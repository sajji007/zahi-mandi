# Kaam ki halat (22 December 2026)

| Phase | Halat | Baqi |
| --- | --- | --- |
| 1 Account aur users | Bana, test pass: SMS code, WhatsApp code, password reset, account khatam karna | SMS company ki chabi (kharcha) |
| 2 Listing aur categories | Bana, test pass | - |
| 3 Demand, offer, paigham | Bana, test pass, block aur shikayat ke sath | - |
| 4 Mandi rates | Bana, test pass: admin likhe, ya tasdeeq shuda arhti bheje aur admin manzoor kare | Asal arhti jo rozana rate de |
| 5 Location | Bana, test pass: qareeb ka shehar pehle, "Meri location" | - |
| 6 Transport | Bana, test pass | - |
| 7 Admin panel | Bana, test pass. Windows app ka code tayyar | Asli Windows par test |
| 8 Notifications, kamai | Bana, test pass: phone par notification, package ki payment (TID, admin ki jaanch), commission (band) | Khud-kaar JazzCash/Easypaisa ke liye merchant account |
| 9 Security aur testing | 36 tests, phone-size browser, Cloudflare ke engine par bhi chala | Asli phones, asli notification, bahar ki security jaanch |
| Izafi | Star rating, bechne wale ka safha, mehfooz maal, WhatsApp par rates aur maal share, ghalat hijje par mashwara, kamzor internet par pichli maloomat, APK mein band app par bhi ittila (taqreeban har 15 minute) | - |
| Android APK | Bani aur sign hui (v1.0.1, test version, baghair internet). Isi key se live APK us ke upar install hogi | Asli phone par test |
| 10 Launch | Deploy, Android aur Windows ke workflows likhe hain | Android aur Windows ki files GitHub par ban chuki hain. Cloudflare khud `main` se deploy karta hai |

## Faisle

- Cloudflare D1: website, server aur database ek jagah, free Supabase ki had se bahar. 500 MB tak muft.
- "40 KG" aur "Maund" ek hi unit. Beej, khaad, dawai ki listing sirf jaanche hue licence par.
- App maal ka paisa nahi leti. Sirf package ki payment, wo bhi admin ki jaanch ke baad.
- Play Store wali app mein package nahi bikte: Google digital cheezon par apni billing maangta hai. Browser mein bikte hain.
- Notifications Firebase ke baghair, seedha browser ki service se: muft.

## Hadein

- Taqreeban 2,000 se 3,000 tasveeron ke baad R2 lagayein (`wrangler.toml` mein teen lines khol dein). Purani tasveerein chalti rahengi.
- Backup file mein tasveerein nahi hotin.
- Search Urdu, English aur Roman naam samajhti hai; ghalat hijje par milta julta naam batati hai.
- Privacy policy aur shartein draft hain; bare launch se pehle wakeel ko dikhayein.
- Free plan par password hash 10,000 rounds; paid par `PASSWORD_ITERATIONS` 100000 karein.
