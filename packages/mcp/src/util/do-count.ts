/**
 * Counting the calls an entrypoint makes into Durable Objects, for the
 * tests and the read path's measurements alone (VIZMODE_COUNT_DO): the
 * environment is wrapped so each call on a stub of any namespace counts
 * once, by the namespace's binding name. Off unless asked for, and then
 * only where VIZMODE_NO_NETWORK says it is a test or a local stack.
 */

const counts = new Map<string, number>();

/**
 * Whether a binding is a Durable Object namespace: by the name every
 * one of this Worker's has (cloudflare.ts), since a service binding's
 * stub answers any property, as an RPC method.
 */
function isNamespace(
  name: string | symbol,
  value: unknown,
): value is DurableObjectNamespace {
  return (
    typeof name === "string" &&
    name.endsWith("Domain") &&
    typeof value === "object" &&
    value !== null
  );
}

function countedStub<T extends object>(name: string, stub: T): T {
  return new Proxy(stub, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value !== "function" || prop === "then") {
        return value;
      }
      return (...args: unknown[]) => {
        counts.set(name, (counts.get(name) ?? 0) + 1);
        return Reflect.apply(
          value as (...a: unknown[]) => unknown,
          target,
          args,
        );
      };
    },
  });
}

function countedNamespace<T extends DurableObjectNamespace>(
  name: string,
  ns: T,
): T {
  return new Proxy(ns, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (prop === "get" || prop === "getByName") {
        return (...args: unknown[]) =>
          countedStub(
            name,
            Reflect.apply(value as (...a: unknown[]) => object, target, args),
          );
      }
      return typeof value === "function"
        ? (...args: unknown[]) =>
            Reflect.apply(value as (...a: unknown[]) => unknown, target, args)
        : value;
    },
  });
}

/** The environment, with every Durable Object call counted. */
export function countedEnv<E extends object>(env: E): E {
  return new Proxy(env, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      return isNamespace(prop, value)
        ? countedNamespace(String(prop), value)
        : value;
    },
  });
}

/** The calls counted since the last reset, by binding; then resets, if asked. */
export function doCalls(reset: boolean): Record<string, number> {
  const out = Object.fromEntries(counts);
  if (reset) {
    counts.clear();
  }
  return out;
}

/** Whether calls are counted: asked for, in a test or local stack only. */
export function counting(env: {
  readonly VIZMODE_COUNT_DO?: string;
  readonly VIZMODE_NO_NETWORK?: string;
}): boolean {
  return env.VIZMODE_COUNT_DO === "1" && env.VIZMODE_NO_NETWORK !== undefined;
}
