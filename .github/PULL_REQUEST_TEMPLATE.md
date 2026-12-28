## Summary

<!-- Brief description of the change and why it is needed. -->

## Verification Checklist

- [ ] `npm run build` succeeds (Web + Admin PWA in `dist/`)
- [ ] `npm run sync:android` succeeds (sanitized Android bundle)
- [ ] `npm run verify` passes (ES5 / Android 6.0–16, zero admin/payment leaks, no bare `<img src>`)
- [ ] Checked affected pages at `1440px` (desktop) and `390px` (mobile)
- [ ] No secrets, `.env` values, `service_role` keys, or keystores committed
- [ ] Android APK remains Play Store–safe (no admin routes, no external eSewa/Khalti/Fonepay QR checkout, no external upgrade steering)
