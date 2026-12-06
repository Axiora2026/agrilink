# AgriLink

AgriLink connects farmers, buyers and transporters through a produce marketplace and pickup workflow.

## Open the GitHub Pages preview

https://axiora2026.github.io/agrilink/

The Pages version stores changes on the current device. It supports listing drafts from a small English and Shona crop vocabulary, listing photos and details, search and location filters, saved produce, a seller hub for stock and price updates, buyer enquiries with estimated subtotals, replies, pickup acceptance, collection and delivery. Saved listings and the seller hub’s listing shortcuts are device preferences. It runs without dependencies.

## Run a shared pilot

Use Node.js 24 or later. From the repository root, run `node server.mjs` and open http://localhost:8000. The server stores records in SQLite and syncs changes to open browsers. The default host is loopback.

For an invited group, run the server behind an HTTPS reverse proxy with these environment settings:

- `AGRILINK_HOST=0.0.0.0` if required by your hosting environment.
- `PORT` as assigned by the host.
- `AGRILINK_DB` pointing to a persistent volume.
- `AGRILINK_ACCESS_CODE` set through the hosting service's environment settings to a secret of at least 16 characters. Participants sign in with username `agrilink` and the shared access code.

The shared pilot uses one access group. All pilot members can view listings, enquiries, replies and delivery status. Use sample information until separate accounts, order-level permissions, and moderation are available. EcoCash, CAIMEX, live GPS, Agri Feed and Reels are future features.
