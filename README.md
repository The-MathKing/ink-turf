# INK TURF — 3D Turf War Shooter (Online Multiplayer)

Browser-based third-person 3D ink-turf shooter inspired by Splatoon, built with **Three.js**, **HTML5 Canvas**, **Web Audio API**, and **PeerJS (WebRTC P2P multiplayer)**. Zero backend server required — hosts directly on **GitHub Pages**!

## Features
- **Real-time paintable 3D arenas**: Scorch Skatepark, Underpass Lanes, Inkwell Towers with ramps, climbable vertical walls, and metal grates.
- **6 weapon kits across 5 classes**: Splattershot, Splat Roller, Splat Charger, Splat Dualies, Slosher, and Aerospray MG.
- **4 Sub weapons**: Splat Bomb, Suction Bomb, Burst Bomb, Curling Bomb.
- **4 Specials**: Trizooka, Ink Storm, Booyah Bomb, Reefslider.
- **Authentic movement**: Humanoid vs Squid swim, wall climbing, Squid Roll, Squid Surge, Spawn Armor, Super Jump (`M`/`Tab` Turf Map + `0/1/2/3`).
- **4v4 Solo vs Bots OR Online P2P Multiplayer** using 4-character Room Codes and shareable `?room=XXXX` invite links.

## Local Development
```bash
npm install
npm run dev
```

## Hosting on GitHub Pages
1. Push this repo to GitHub (default branch `main`).
2. Go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` builds and publishes `./dist` automatically on every push to `main`.

## Playing Online with Friends
1. Open the hosted GitHub Pages URL (or `http://localhost:5173`).
2. Enter your nickname and click **HOST ONLINE**.
3. Share the **4-character Room Code** or click **COPY INVITE LINK** (`?room=XXXX`).
4. Friends open the link (or click **JOIN ROOM** and enter the code), pick their weapon/team/gear, and the host clicks **BATTLE START!**.
5. Optional: toggle **Fill Empty Slots with Bots** for full 4v4 battles even with 2–3 friends!

> **Note:** Uses WebRTC peer-to-peer data channels with public PeerJS signaling and STUN servers (no dedicated server costs). If a player is behind a strict corporate/school symmetric NAT, switching networks or a hotspot usually resolves it.
