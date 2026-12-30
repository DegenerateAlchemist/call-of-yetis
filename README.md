# Call of Yetis

![Call of Yetis](screenshot.png)

A browser-based ski resort arena FPS starring Lofi the Yeti, built with Babylon.js, React, Express/WebSocket and Sui for CLAY Hackathon III.

Open the link, pick a yeti and drop straight into a 3-minute match. No install needed.

## Gameplay

Eight yetis, one closing-time ski resort and two modes:

- **Free for all**: 3 points per knockout plus 1 point every 2 seconds while holding Lofi's boombox ring alone in the center of the map.
- **Frontline 4v4**: Two teams start from opposite bases. Round one ends at 20 knockouts, teams swap sides and the first to 40 wins. Teammate shots pass through cleanly.
- **The Last Tape**: An 80-second in-engine intro film acted out live by the game's yetis. Skip anytime or tick "Don't show again" (append `?film` to replay).
- **Drop-in multiplayer + bots**: Seven server-driven bots keep every match active; other players joining the server drop into the same room.

Controls: `WASD` or arrows to move, mouse to look, left click to fire, right click or `Q` to aim, `Shift` to sprint, `Space` to jump/climb, `C` to crouch/slide, `R` to reload, `1`/`2` to switch weapon, `Tab` for scoreboard. Landscape touch controls appear automatically on phones.

## Sui & Walrus integration

- **Lift Pass Wallet (`src/pass/`, `src/ui/PassOffice.tsx`)**: WebAuthn passkey wallet (plus optional Google zkLogin via Enoki) on Sui testnet. Passkeys bind to the deployed hostname.
- **Evolving LiftPassNFT (`move/sources/arena.move`)**: Mint your pass on-chain and record match stats (`kills`, `wins`, `boombox_secs`). Your rank progresses from `Rookie` -> `Powder` -> `Alpine` -> `Apex`, unlocking the crystalline **Glacier** first-person weapon skin (`wins >= 1` or `kills >= 5`, or via a read-only Sui mainnet `$LOFI` holder check).
- **Match Stakes Escrow (`move/sources/arena.move`)**: Lock testnet SUI into a shared `MatchStake` pool settled by the match server referee (`create_stake`, `join_stake`, `settle_stake`, `cancel_stake`).
- **Zero-SUI Resort Gas Booth (`server/gasBooth.ts`, `src/pass/booth.ts`)**: Co-signs `mint_pass`, `record_match` and `cancel_stake` transactions using Sui address-balance gas (`payment: []`) when `BOOTH_SIGNER_KEY` is configured on the server.
- **Walrus Match Receipts (`server/walrus.ts`)**: Uploads post-match JSON scoreboards to Walrus testnet (with multi-publisher fallback) and shows a clickable **Walrus Match Receipt** on the results screen.
- **Sponsor Clean Water**: Direct SUI transfer from your Lift Pass to the Lofi Foundation clean-water fund (`donate.lofifoundation.com`), unlocking the blue Supporter Stripe on your pass.

## Running locally

```bash
npm install
npm run dev      # client on http://localhost:5173, match server on :8080
npm test         # map, nav, arena, pass and simulated match tests
npm run build && npm start
```

For split hosting (Railway backend + Vercel frontend), set `VITE_API_URL=https://<your-railway-domain>` on Vercel and `CORS_ORIGIN=https://<your-vercel-domain>` on Railway (see `.env.example`).

## Layout

```text
move/           Sui Move package (arena.move: LiftPassNFT + MatchStake) and bytecode
server/         Authoritative WebSocket match server, bots, GasBooth and Walrus archive
src/game/       Babylon.js world builder, first-person viewmodel, actors, FX and intro film
src/pass/       Passkey/zkLogin Lift Pass wallet, arena PTB builders and GasBooth client
src/shared/     Shared map geometry, collision, bot nav, weapons and protocol types
src/ui/         Lobby, HUD, Pass Office, results overlay and mobile touch controls
tests/          Automated map, room, pass and arena tests
tools/yeti/     Procedural 3D yeti rig and arena weapon baker
```

## Credits

- Character rigs & weapons: procedural 3D yetis, alpine outfits and custom arena arsenal (`tools/yeti/`)
- Animations: Mixamo retargeted clips
- Fonts: Bowlby One and Overpass (SIL Open Font License)
- Engine: Babylon.js

Independent community hackathon entry for CLAY Hackathon III. Not affiliated with or endorsed by Lofi the Yeti.
