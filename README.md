# MSAMO ATTORNEYS — SaaS Upgrade v4
## Powered by SakhySisa IT Solutions

---

## FILES TO REPLACE ON YOUR SERVER (cPanel)

Replace these files with the new ones:

| New File      | Replaces / Action              |
|---------------|-------------------------------|
| login.html    | Replace existing login.html   |
| dashboard.html| Replace existing dashboard.html|
| styles.css    | Replace existing styles.css   |
| app.js        | Replace existing app.js       |
| authGuard.js  | Replace existing authGuard.js |

> ⚠️ DO NOT replace: `firebase-config.js` — keep your existing one as-is.
> ⚠️ DO NOT replace: your `images/` folder — keep logo_msamo.png as-is.

---

## WHAT'S UPGRADED

### Login Page
- Split-panel design: brand panel (left) + clean login form (right)
- Animated "live" badge with glowing status indicator
- Feature pills (Case Management, Appointments, RAF Alerts, etc.)
- Spinner loading state on submit
- Styled error box (no console-only errors)
- Mobile responsive (single column on small screens)

### Dashboard
- Sticky sidebar with user avatar + role badge
- Mobile hamburger + overlay drawer
- Dashboard hero with gradient and search integrated
- Quick action pills (New Matter, Note, Schedule, WhatsApp)
- KPI cards with color-coded left borders and hover lift
- Panel cards with count chips
- Dash items: cleaner layout with status badges
- Filter tabs (All / Open / Pending / Closed) — pill style
- Matter cards: hover quick-action buttons (Edit, WhatsApp, View)
- Branch strip and full Branches analytics view
- Toast system with success/error/info states
- Case Details: section-labeled report grid, redesigned timeline

### App Logic (app.js)
- Full ES module-style strict mode
- Cleaner state management
- Deduplication preserved
- Undo/Redo preserved (Ctrl+Z / Ctrl+Shift+Z)
- Auto-save draft preserved
- WhatsApp integration preserved
- Firebase Auth + Firestore preserved
- Passwords: UNCHANGED (your Firebase Auth passwords are untouched)

---

## DEPLOYMENT STEPS

1. Upload all 5 files above to the same folder where your current app lives on cPanel.
2. Open your site and test login — your existing Firebase credentials work as-is.
3. Check that dashboard loads with existing data.
4. Done. 🎉

---

Built with ❤️ by SakhySisa IT Solutions
