"use client";

import { Loader2 } from "lucide-react";

interface ActionFeedbackOverlayProps {
  visible: boolean;
  title: string;
  subtitle?: string;
}

export function ActionFeedbackOverlay({
  visible,
  title,
  subtitle,
}: ActionFeedbackOverlayProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#eef2f7]/60 p-4 backdrop-blur-md"
    >
      <div className="animate-assistant-enter glass-card flex max-w-xs flex-col items-center rounded-xl px-7 py-6 text-center shadow-xl">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#201d1e] text-[#f4f7fc]">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
        <p className="mt-4 text-sm font-semibold tracking-tight text-[#1b191a]">
          {title}
        </p>
        {subtitle && (
          <p className="mt-1 text-xs leading-relaxed text-[#5c5758]">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
