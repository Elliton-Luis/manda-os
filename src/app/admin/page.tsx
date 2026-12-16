import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  getValidAdminPendingSubject,
  isAdminAuthenticated,
  isAdminEntryGateConfigured,
  isGoogleAdminConfigured,
  isSecretFallbackAllowed,
  verifyAdminEntryAccess,
} from "@/lib/admin-auth";
import { isTotpConfigured } from "@/lib/totp";
import { AdminClient } from "@/components/AdminClient";

async function AdminGate({
  searchParams,
}: {
  searchParams: Promise<{ k?: string; stage?: string }>;
}) {
  await connection();

  const params = await searchParams;
  const authed = await isAdminAuthenticated();
  const pendingSubject = authed ? null : await getValidAdminPendingSubject();
  const entryKey = typeof params.k === "string" ? params.k : "";

  // Camada stealth: se ADMIN_ENTRY_TOKEN estiver configurado, visitantes sem sessão/etapa 2FA e sem token/gate veem 404 real
  if (
    !authed &&
    !pendingSubject &&
    isAdminEntryGateConfigured() &&
    !(await verifyAdminEntryAccess(entryKey))
  ) {
    notFound();
  }

  return (
    <AdminClient
      initialAuthed={authed}
      initialPendingTotp={Boolean(pendingSubject)}
      googleEnabled={isGoogleAdminConfigured()}
      totpEnabled={isTotpConfigured()}
      secretFallbackEnabled={isSecretFallbackAllowed()}
      entryKey={entryKey}
    />
  );
}

export default function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ k?: string; stage?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
          Carregando...
        </div>
      }
    >
      <AdminGate searchParams={searchParams} />
    </Suspense>
  );
}
