# MobileController · Player page

The page a phone opens when it scans the QR code of a game made with MobileController. It is one
static file, `index.html`, with everything inside: a single request.

The QR code opens this page with the data of the game after the `#`: its address on the local
network and, if the game asks for it, its join token. What follows the `#` stays on the phone:
browsers never send it to the web server. With it the page connects straight to the game over
WebRTC, and the game sends the controls.

**Work in progress.** The SDK does not accept a page served from elsewhere yet: a game refuses this one.

## Build

`index.html` is generated from the page the SDK embeds in the game, and a game only takes the page
of its own SDK version. With Node 20 or later:

```sh
npm ci
npm run build -- http://127.0.0.1:4060            # from a running game
npm run build -- path/to/index.html path/to/boot.js   # logo.svg next to index.html
npm test
```
