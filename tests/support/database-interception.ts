import type { InStatement } from "@libsql/client";
import { vi } from "vitest";
import { getDb } from "@/lib/db";

/**
 * Antes de repassar ao banco um comando que casa com `pattern`, roda `before` (a outra gravação,
 * ou uma falha). O que `before` mandar ao banco passa direto.
 */
export function interceptStatements(pattern: RegExp, before: () => Promise<unknown>, times = 1) {
  const db = getDb()!;
  const execute = db.execute.bind(db) as (statement: InStatement) => ReturnType<typeof db.execute>;
  const batch = db.batch.bind(db);
  const interception = { hits: 0 };
  let running = false;

  async function runBefore(statements: unknown[]): Promise<void> {
    const matched = statements.some((each) =>
      pattern.test(typeof each === "string" ? each : String((each as { sql: string }).sql)),
    );
    if (!matched || running || interception.hits >= times) return;
    interception.hits += 1;
    running = true;
    try {
      await before();
    } finally {
      running = false;
    }
  }

  vi.spyOn(db, "execute").mockImplementation(async (statement: InStatement) => {
    await runBefore([statement]);
    return execute(statement);
  });
  vi.spyOn(db, "batch").mockImplementation(async (statements, mode) => {
    await runBefore(statements);
    return batch(statements, mode);
  });
  return interception;
}
