# AgriLink

AgriLink is a browser-based Expo prototype for Zimbabwe's produce market.

## Run locally

Run `python3 -m http.server 8000` in this directory and open http://localhost:8000.

## Demo workflow

1. Select **List produce** and try `80 kg hanyanisi ku Chiredzi for $0.85/kg`.
2. Fill the listing from the note, check the fields and publish.
3. Find the listing and submit a buyer enquiry.
4. Open **Activity**, request a pickup and accept it as a transporter.

The listing assistant uses local rules for a small Shona and English crop vocabulary. Listings and activity are stored in one browser. The demo has no shared backend, authentication, CAIMEX integration, live tracking or payments.

## GitHub Pages

Publish the repository's main branch from the root directory in Settings → Pages. The prototype has no build step or dependencies.
