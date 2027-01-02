import { refreshSession, serverAnswers } from '../lib/api';

const SHOW_WAITING_AFTER = 4 * 1000; // before that, the page only shows its usual grey blocks
const ASK_AGAIN_AFTER = 4 * 1000;
const ONE_QUESTION = 15 * 1000; // how long one question may take
const GIVE_UP_AFTER = 90 * 1000;

// Finds out who is signed in when the site opens, also when the server is still asleep.
//   onWaiting()    the server has not answered yet
//   onGiveUp()     it did not answer for 90 seconds
//   onDone(user)   the answer: the user, or null for somebody who is not signed in
// Returns a function that stops everything.
//
// Each refresh replaces the sign-in token. If one is sent and its answer gets lost, the next one uses an old token,
// and the backend then ends every session because the token may be stolen. So a refresh is never stopped halfway or
// sent to a server that is asleep: a harmless question goes first.
export function startSession({ onWaiting, onGiveUp, onDone }) {
  let stopped = false; // nobody listens any more
  const asking = new AbortController();
  const waiting = setTimeout(onWaiting, SHOW_WAITING_AFTER);
  const limit = setTimeout(() => {
    asking.abort();
    onGiveUp();
  }, GIVE_UP_AFTER);

  const clear = () => {
    clearTimeout(waiting);
    clearTimeout(limit);
  };
  const finish = (user) => {
    if (stopped) return;
    clear();
    onDone(user);
  };

  async function ask() {
    const question = new AbortController();
    const stop = () => question.abort();
    const timer = setTimeout(stop, ONE_QUESTION);
    asking.signal.addEventListener('abort', stop);
    try {
      return await serverAnswers(question.signal);
    } finally {
      clearTimeout(timer);
      asking.signal.removeEventListener('abort', stop);
    }
  }

  async function run() {
    while (!asking.signal.aborted) {
      if ((await ask()) && !asking.signal.aborted) {
        try {
          const { user } = await refreshSession();
          return finish(user);
        } catch (err) {
          // Only 401 means "not signed in". Anything else says nothing about the person.
          if (err.status === 401) return finish(null);
        }
      }
      if (!asking.signal.aborted) await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_AFTER));
    }
  }
  run();

  return () => {
    stopped = true;
    asking.abort();
    clear();
  };
}
