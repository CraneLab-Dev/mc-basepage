// The way from this page to the game. A page from the internet may call a game on the local network
// only in some browsers, and never at a public address: Chrome asks the player since version 142; older
// ones, Firefox and Safari refuse. Every browser, though, lets the page take the player to the page that
// the game itself serves, over plain http and so without the sensors.
//
// openDoor(env) asks the game once and then calls one of the two: env.start(), this page connects, or
// env.go(url), to the page of the game. It leaves
//   - when the browser refuses the call, or the game refuses this page (an SDK that takes none);
//   - when the game has a public address and does not answer at the local one: the player is outside.
//     The public address is in the QR code only when it leads back to the game, so it works at home too.
// It starts when the game answered, and also when it is not there at all: this page says so better
// than the browser's error. While the player may have the browser's question open it waits.
//
// env: fragment ({public, local}: {address, port} or null, one of them at least), hash (the text of the
// fragment, with the join token), ask() (a promise: the game answered this page), alive() (a promise of
// true if something answers there, whether or not this page may read it), permission() (a promise of
// 'granted', 'prompt', 'denied', or null when the browser never asks and refuses), say(what)
// ('permission' or 'leaving'), start(), go(url), sleep(ms) (a promise).

export const STEP_MS = 1000;
// The game answers in milliseconds on a local network.
export const ANSWER_STEPS = 5;
// The question of the browser, maybe open: past this it counts as no answer. It cannot be told from a
// game that is silent, since the browser asks only once the game is reached.
export const QUESTION_STEPS = 20;

// The page that the game serves. "from=web" tells a profile not to send the player back here.
export function gamePage({ fragment, hash }) {
  const { address, port } = fragment.public || fragment.local;
  return 'http://' + address + ':' + port + '/?from=web#' + hash;
}

export async function openDoor(env) {
  const { local, public: outside } = env.fragment;
  const leave = () => {
    env.say('leaving');
    env.go(gamePage(env));
  };
  if (!local) return leave();
  const answer = env.ask().then(() => 'yes', () => 'no');
  for (let silent = 0, asking = 0; silent < ANSWER_STEPS && asking < QUESTION_STEPS;) {
    const got = await Promise.race([answer, env.sleep(STEP_MS)]);
    if (got === 'yes') return env.start();
    const permission = await env.permission();
    if (got === 'no') {
      if (outside) return leave();
      // Allowed by the browser: either nobody is there, or the game does not take this page. With the
      // question still to come, a refusal at once is no answer of the player's: nobody is there.
      const nobody = permission === 'granted' ? !(await env.alive()) : permission === 'prompt' && !asking;
      return nobody ? env.start() : leave();
    }
    if (permission === 'prompt') {
      if (!asking++) env.say('permission');
    } else {
      silent++;
    }
  }
  return outside ? leave() : env.start();
}
