# kageken-signal

Cloudflare Worker that introduces browsers to each other for online play (#17). The game itself runs peer to peer; only WebRTC offers, answers and network candidates pass through here.

## Deploy (once, in the browser)

1. Cloudflare dashboard > **Workers & Pages** > **Create application** > connect GitHub > pick `kageken.io`.
2. **Project name** `kageken-signal` (must match `wrangler.jsonc`), **production branch** `main`, **path** (root directory) `worker`, **build command** empty, **deploy command** `npx wrangler deploy`.
3. Save and deploy. Open the `https://kageken-signal.<your-subdomain>.workers.dev` address: it says *Kageken signalling is up.*
4. Put that address, with `wss://` instead of `https://`, in `signal_url` in `data/tunables.json`. The **Play online** button appears once it is set.

After that every push to `main` that touches `worker/` redeploys it (set *Build watch paths* to `worker/*`).

## Local

```bash
npx wrangler dev --port 8787
```

Then open the game from `localhost` with `?signal=ws://localhost:8787`. The override works on localhost only.

## Optional: TURN relay

Some phone and office networks block direct connections. To relay for them, make a TURN key (dashboard > Realtime > TURN) and add its two values as the Worker **secrets** `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`. Without them only STUN is used.
