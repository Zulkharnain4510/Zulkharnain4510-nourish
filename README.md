# Nourish

**Live app:** https://zulkharnain4510.github.io/Zulkharnain4510-nourish/  
**All pages at a glance:** https://zulkharnain4510.github.io/Zulkharnain4510-nourish/pages.html

Meal-photo nutrition tracker and guided training app, built as an installable web app (PWA).

- **Onboarding:** name, goal (lose weight / build muscle / recomposition), body stats, and sliders for pace, protein, meals and strictness
- **Program:** science-based calories and macros (Mifflin-St Jeor / Katch-McArdle, ISSN protein), a strict gram-level meal plan, weekly check-in and adaptive calorie burn
- **Snap:** meal photo (up to 3 angles) → Claude vision finds every dish → portions in rotis, katoris and pieces → calories, macros, fiber, sugar, sodium. Indian food table of about 130 dishes (IFCT 2017-based, home-style), oil level per dish (light / home / restaurant), and it learns your usual portions from your corrections
- **Training:** 87 exercises with animated form guides, a program generator, body-map coverage, live set logging, rest timer and personal records
- **Health:** weight trend, BMI, body fat estimate, progress photos, full profile

All data stays on the device (localStorage). Works offline after the first visit.

## Install on your phone
1. Open the published link in **Safari** (iPhone) or **Chrome** (Android).
2. iPhone: Share → **Add to Home Screen**. Android: menu → **Install app**.

## Food scanner AI
Photo scanning uses Claude (`claude-opus-5-5`) through the **Nourish scan server** in `proxy/`, a small
Cloudflare Worker that keeps the Claude API key as a Cloudflare secret, never in this app.
Setup steps: [proxy/README.md](proxy/README.md). Until the worker's address is set in `SCAN_API`
in `index.html`, a person can still paste their own key under Health → Food scanner AI
(kept only on that phone), or pick dishes by hand. Inside the Claude artifact version, scanning uses the viewer's Claude account.

Photo estimates are never exact (hidden oil, depth of a bowl, mixed dishes), so every scan is a
suggestion: portions in rotis and katoris can be fixed with − +, dishes changed or added, and
"Analyse again" takes a note. Nourish learns each person's usual portions from their fixes.

## Files
| File | Purpose |
|---|---|
| `index.html` | the whole app |
| `manifest.webmanifest` | app name, icons, full-screen mode |
| `sw.js` | offline support |
| `icons/` | home-screen icons |
| `pages.html` | every screen side by side as live phones |
| `proxy/` | the scan server (Cloudflare Worker) that holds the Claude API key |
| `vendor/anthropic-sdk-1.13.0.mjs` | Anthropic TypeScript SDK 1.13.0 (MIT), bundled for the browser; loaded only when a photo is scanned |

Not medical advice. Check targets with a doctor or dietitian, especially with medical conditions.
