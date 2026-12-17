import { registerHooks, stripTypeScriptTypes } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") {
      return { shortCircuit: true, url: "virtual:next-server" };
    }

    if (specifier.startsWith("@/")) {
      const rel = specifier.slice(2);
      const candidates = [
        path.join(rootDir, "src", rel + ".ts"),
        path.join(rootDir, "src", rel + ".tsx"),
        path.join(rootDir, "src", rel, "index.ts"),
        path.join(rootDir, "src", rel),
      ];
      for (const candidate of candidates) {
        if (existsSync(candidate)) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL &&
      context.parentURL.startsWith("file:")
    ) {
      const parentDir = path.dirname(new URL(context.parentURL).pathname);
      const resolved = path.resolve(parentDir, specifier);
      if (!existsSync(resolved) && existsSync(resolved + ".ts")) {
        return { shortCircuit: true, url: pathToFileURL(resolved + ".ts").href };
      }
    }

    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (url === "virtual:next-server") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          export class NextResponse extends Response {
            static json(data, init = {}) {
              const headers = new Headers(init.headers);
              if (!headers.has("content-type")) {
                headers.set("content-type", "application/json");
              }
              return new NextResponse(JSON.stringify(data), { ...init, headers });
            }
          }
        `,
      };
    }

    if (url.endsWith("/src/types/os.ts")) {
      const raw = readFileSync(new URL(url), "utf8");
      const stripped = stripTypeScriptTypes(raw, { mode: "strip" });
      return {
        shortCircuit: true,
        format: "module",
        source: `${stripped}\nexport const OrderStatus = undefined, OrderItem = undefined, WarrantySeal = undefined, ServiceOrder = undefined, AccentColorKey = undefined, ShopProfile = undefined;\n`,
      };
    }

    return nextLoad(url, context);
  },
});
