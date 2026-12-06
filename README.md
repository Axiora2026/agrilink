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

The access code gates the invited pilot. Each participant then registers their own account. Marketplace listings and shared pickup loads are visible to pilot members. Order messages are limited to the buyer and listing owner. Transporters can see the delivery details they need without seeing order messages. Public registration moderation and email verification are future work. EcoCash, CAIMEX, live GPS, Agri Feed and Reels are future features.

## Accounts and shared pickups

The Node server requires an individual farmer, buyer or transporter account before accessing marketplace records. It stores salted password hashes and uses expiring session cookies. Farmers can edit their own listings, buyers can open enquiries, and assigned transporters can update delivery status. Data created before accounts existed has no automatic owner assignment.

Farmers can publish a shared pickup with a common collection point, destination and date. Other farmers add their loads before a transporter quotes and accepts the full trip. The trip closes to additional loads once accepted. AgriLink divides the quoted fare by weight and allocates leftover cents so the shares sum to the total. This is a fare estimate, with payment arranged separately.

GitHub Pages uses browser-local demo profiles without passwords. Sign out and switch between multiple farmer profiles and a transporter profile to try the full workflow on one device. Real accounts and shared records require running the Node server described above.
