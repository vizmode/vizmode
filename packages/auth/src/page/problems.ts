/**
 * Every way sign-in and consent can stop, in the words a person reads:
 * what happened, and what to do, in the brand's voice (brand/README.md).
 * Each names the thing, says what to do, never apologizes, and never
 * says "something went wrong". The routes throw them as HttpErrors;
 * problem-page.ts draws them.
 *
 * `provider` is a provider's label, as its button names it: "Google",
 * "GitHub", or "the stand-in".
 */

import type { Problem } from "../util/http.ts";

/** "the stand-in" at the start of a sentence. */
function cap(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const BACK_TO_START =
  "Go back to the app or page that sent you here, and start again from there.";

/** The sealed state did not open: cut short, changed, or not ours. */
export function stateUnreadable(): Problem {
  return {
    icon: "stop",
    title: "This sign-in link does not work",
    what: "VizMode could not read the sign-in this link carries. It may have been cut short or changed.",
    next: BACK_TO_START,
  };
}

/** The callback came to a browser without the flow's binding cookie. */
export function otherBrowser(): Problem {
  return {
    icon: "browser",
    title: "Finish signing in where you started",
    what: "This sign-in was started in another browser, or this browser lost the cookie that ties the sign-in to it. VizMode finishes a sign-in only in the browser that began it, so no one else can finish yours.",
    next: "Go back to the browser you started in, and sign in there again.",
  };
}

export function expired(): Problem {
  return {
    icon: "clock",
    title: "This sign-in expired",
    what: "A sign-in has 10 minutes to finish, and this one took longer.",
    next: "Start again, and finish within 10 minutes.",
  };
}

/** The person said no at the provider. */
export function canceled(provider: string): Problem {
  return {
    icon: "back",
    title: "Sign-in canceled",
    what: `You stopped at ${provider}, so you are not signed in, and nothing was shared.`,
    next: "To connect, start again.",
  };
}

/** The provider came back with an error other than the person's no. */
export function providerRefused(provider: string): Problem {
  return {
    icon: "unplugged",
    title: `${cap(provider)} did not sign you in`,
    what: `${cap(provider)} sent you back without confirming who you are.`,
    next: "Try again. If it keeps happening, sign in another way.",
  };
}

/** The provider failed to answer, or answered with nothing usable. */
export function providerDown(provider: string): Problem {
  return {
    icon: "unplugged",
    title: `${cap(provider)} did not answer`,
    what: `VizMode asked ${provider} who you are, and it did not answer.`,
    next: "Try again in a minute, or sign in another way.",
  };
}

/** The provider refused the code it had just sent. */
export function codeRefused(provider: string): Problem {
  return {
    icon: "unplugged",
    title: `${cap(provider)} did not confirm this sign-in`,
    what: `${cap(provider)} refused the code it had just sent. That happens when a sign-in is opened twice, for instance again from the browser’s history.`,
    next: "Start again.",
  };
}

export function unverified(provider: string): Problem {
  return {
    icon: "mail",
    title: "Your email address is not verified",
    what: `Your ${provider} account has no verified email address, and VizMode needs one to sign you in.`,
    next: `Verify your email address with ${provider}, then sign in again, or sign in another way.`,
  };
}

/** `return_to` names a place sign-in may not go. */
export function badReturn(): Problem {
  return {
    icon: "stop",
    title: "This link leads outside VizMode",
    what: "Sign-in returns only to VizMode and the apps you connect to it, and this link asked to go somewhere else.",
    next: BACK_TO_START,
  };
}

/** `return_to` is missing or not a URL. */
export function noReturn(): Problem {
  return {
    icon: "stop",
    title: "This sign-in link is incomplete",
    what: "It does not say where to go once you are signed in.",
    next: BACK_TO_START,
  };
}

export function unknownProvider(): Problem {
  return {
    icon: "stop",
    title: "That way of signing in is not offered here",
    what: "VizMode offers sign-in with Google and GitHub.",
    next: "Go back, and choose one of them.",
  };
}

export function noProviders(): Problem {
  return {
    icon: "unplugged",
    title: "Sign-in is not set up on this server",
    what: "No way of signing in is configured here: it has no Google or GitHub client.",
    next: "If you run this server, packages/auth/README.md lists what to create.",
  };
}

/** A secret the server needs is unset. */
export function notConfigured(name: string): Problem {
  return {
    icon: "unplugged",
    title: "Sign-in is not set up on this server",
    what: `Its secret ${name} is not set.`,
    next: "If you run this server, set it as packages/auth/README.md says.",
  };
}

export function rateLimited(): Problem {
  return {
    icon: "pause",
    title: "Too many attempts",
    what: "This network asked to sign in more than 30 times in a minute, so VizMode is pausing it.",
    next: "Wait a minute, then reload this page.",
    retryAfter: 60,
  };
}

/** Approve or Deny came from a browser no longer signed in. */
export function signedOutBeforeChoosing(): Problem {
  return {
    icon: "signedOut",
    title: "You were signed out",
    what: "This browser signed out of VizMode before you chose, so nothing was shared.",
    next: "Go back to the app you were connecting, and connect again.",
  };
}

/** A viewer's hand-off found no session to hand off. */
export function signedOutBeforeReturning(): Problem {
  return {
    icon: "signedOut",
    title: "You were signed out",
    what: "This browser signed out of VizMode before sign-in could finish.",
    next: BACK_TO_START,
  };
}

/** A consent page's handle that was used, expired, or is another browser's. */
export function consentStale(): Problem {
  return {
    icon: "clock",
    title: "This approval page no longer works",
    what: "An approval page works once, for 10 minutes, in the browser that opened it. This one was used already, ran out of time, or was opened in another browser. Nothing was shared.",
    next: "Go back to the app you were connecting, and connect again.",
  };
}

/**
 * The client's authorization request is malformed in a way that cannot
 * be sent back to it. `detail` is the library's own description, for
 * the app's developer.
 */
export function badClientRequest(detail: string): Problem {
  return {
    icon: "stop",
    title: "This app’s request cannot be used",
    what: "The app that sent you here asked for access in a way VizMode does not accept, so nothing was shared.",
    next: "Go back to the app, and connect again. If this keeps happening, the app’s developer needs to fix it.",
    detail,
  };
}

/** A metadata-document client whose document did not load. */
export function clientUnverifiable(host: string | undefined): Problem {
  return {
    icon: "unplugged",
    title: "VizMode could not verify this app",
    what:
      host === undefined
        ? "Apps describe themselves in a document on their own website, and this app’s did not load, so VizMode cannot tell which app this is."
        : `Apps describe themselves in a document on their own website, and the one at ${host} did not load, so VizMode cannot tell which app this is.`,
    next: "Try again in a minute. If it keeps failing, the app’s developer needs to fix it.",
  };
}

/** An error nobody planned for: nothing of it is shown. */
export function unexpected(): Problem {
  return {
    icon: "stop",
    title: "VizMode could not finish this page",
    what: "An error on VizMode’s side stopped it.",
    next: "Try again in a minute. If it keeps failing, report it at github.com/vizmode/vizmode/issues.",
  };
}

export function notFound(): Problem {
  return {
    icon: "stop",
    title: "There is no page here",
    what: "VizMode’s sign-in has no page at this address.",
    next: "Go back to the app or page that sent you here.",
  };
}

/** The stand-in's own refusals: only ever seen in local development. */
export function standinRefused(what: string): Problem {
  return {
    icon: "stop",
    title: "The stand-in refused this request",
    what,
    next: "Start again from sign-in.",
  };
}
