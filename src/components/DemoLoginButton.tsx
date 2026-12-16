"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";
import { useOS } from "@/context/OSContext";

interface DemoLoginButtonProps {
  label?: string;
  variant?: "ink" | "glass";
  className?: string;
  showSparkle?: boolean;
}

export function DemoLoginButton({
  label = "Testar conta demo",
  variant = "ink",
  className = "",
  showSparkle = false,
}: DemoLoginButtonProps) {
  const router = useRouter();
  const { refreshSession } = useOS();
  const [loading, setLoading] = useState(false);

  async function handleDemoLogin() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      if (res.ok) {
        await refreshSession();
        router.push("/app");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDemoLogin}
      disabled={loading}
      className={`${
        variant === "ink" ? "btn-ink" : "btn-glass"
      } inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:opacity-60 ${className}`}
    >
      {showSparkle && <Sparkles className="h-3.5 w-3.5" />}
      <span>{loading ? "Abrindo demo..." : label}</span>
      {!showSparkle && <ArrowRight className="h-4 w-4" />}
    </button>
  );
}
