import { vi } from "vitest";

type Command = (string | number)[];
export type RedisFailure = "rejected" | "http-500";

/** Dublê do `fetch` global: chame depois de limpar as variáveis dos serviços reais. */
export function installFakeRedis() {
  const store = new Map<string, string>();
  const commands: Command[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  const failures = new Map<string, RedisFailure>();
  const counters = new Map<string, number>();

  process.env.UPSTASH_REDIS_REST_URL = "https://redis.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN = "token-falso";

  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "https://redis.invalid") throw new Error(`fetch inesperado: ${url}`);
    const command = JSON.parse(String(init.body)) as Command;
    const [name, key] = command.map(String);
    commands.push(command);
    signals.push(init.signal);
    if (init.signal?.aborted) throw init.signal.reason;
    const failure = failures.get(name);
    if (failure === "rejected") throw new TypeError("fetch failed");
    if (failure === "http-500") return new Response("", { status: 500 });

    let result: unknown = "OK";
    if (name === "EVAL") {
      const counterKey = String(command[3]);
      result = (counters.get(counterKey) ?? 0) + 1;
      counters.set(counterKey, result as number);
    }
    if (name === "GET") result = store.get(key) ?? null;
    if (name === "SET") store.set(key, String(command[2]));
    if (name === "DEL") {
      command.slice(1).forEach((each) => {
        store.delete(String(each));
        counters.delete(String(each));
      });
    }
    return Response.json({ result });
  });

  function failCommands(failure: RedisFailure, ...names: string[]): void {
    names.forEach((name) => failures.set(name, failure));
  }

  function reset(): void {
    store.clear();
    counters.clear();
    failures.clear();
    commands.length = 0;
    signals.length = 0;
  }

  return { store, commands, signals, failCommands, reset };
}
