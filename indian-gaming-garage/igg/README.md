# Indian Gaming Garage (version 0.1)

Needs Node 20+ and PostgreSQL.

    createdb garage
    npm install
    DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/garage npm start

(Windows PowerShell: `$env:DATABASE_URL="..."; npm start`.) Open http://localhost:3000 in two different browsers, create two accounts, and join with the room code. With the server running, `npm test` checks the multiplayer flow.

## Hosting
Use a host with a persistent Node process, WebSockets and PostgreSQL (for example Render or Railway). Set `DATABASE_URL`, start with `npm start`, health check `/health`, keep HTTPS on, and enable database backups.

## Working
Accounts, hashed passwords, saved money and mission progress, private rooms (8), movement sync with server checks, reconnect, room chat with rate limit, DF Player Mini mission.

## Not built yet
Public room browser, friends, private messages, block/report, password recovery, Sikar streets and NPC traffic, map, other missions and mini-games, upgrades, inventory, player-owned garages, cafés, competitions, customisation, achievements, character animation.

## Limits
Not load-tested. Login rate limit is per connection IP, so set up proxy IP handling before public launch. Old sessions and accounts have no cleanup.

## Troubleshooting
`ECONNREFUSED ... 5432`: PostgreSQL is not running. Blank 3D view: the browser needs internet access to load Three.js, and WebGL enabled.
