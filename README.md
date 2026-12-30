# MobileController · Player page

The page a phone opens when it scans the QR code of a game made with MobileController. It is one
static file, `index.html`, with everything inside: a single request.

The QR code opens this page with the data of the game after the `#`: its address on the local
network and, if the game asks for it, its join token. What follows the `#` stays on the phone:
browsers never send it to the web server. With it the page connects straight to the game over
WebRTC, and the game sends the controls.

A game sends its players here with this page's address in `base_url`: the game then takes connections from
it, and from no other web page. That needs an SDK later than 0.6.0-rc.1.

The browser has to allow a page from the internet to reach the game on the local network. Chrome does
since version 142, once the player accepts its prompt; older ones, Firefox and Safari do not. When the page cannot
connect, it takes the player to the page that the game itself serves, `http://<game>/?from=web`, which
works in all of them, without the motion sensors, since browsers give those over `https` only. It goes to
the public address when the QR code has one, so it also works from outside the local network, and when the
game is of another SDK version than this page. `door.js` has the rules.

A game that offers this page to who came to its own can tell by `from=web` that the player was here already
(not with a game that serves its page over TLS: its redirect to `https` drops it).

`next/index.html` is the same page for the SDK that comes next, so that a game can try it before it takes the place
of this one: its address in `base_url` ends in `/next/`.

## Build

`index.html` is generated from the page the SDK embeds in the game, and a game only takes the page
of its own SDK version. With Node 20 or later:

```sh
npm ci
npm run build -- http://127.0.0.1:4060            # from a running game
npm run build -- path/to/index.html path/to/boot.js   # logo.svg next to index.html
npm test
```
