import React from "react";

interface BrandLogoProps {
  size?: "sm" | "md";
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = "md",
  showWordmark = true,
  className = "",
}: BrandLogoProps) {
  const iconDim = size === "sm" ? "h-7 w-7" : "h-8 w-8";
  const textSize = size === "sm" ? "text-sm" : "text-[15px]";

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${iconDim} shrink-0 transition-transform duration-200 group-hover:scale-105`}
      >
        <rect width="64" height="64" rx="14" fill="#201D1E" />
        <rect
          x="0.75"
          y="0.75"
          width="62.5"
          height="62.5"
          rx="13.25"
          stroke="#F4F7FC"
          strokeOpacity="0.14"
          strokeWidth="1.5"
        />
        <path
          d="M17 20C17 17.7909 18.7909 16 21 16H36.5L47 26.5V44C47 46.2091 45.2091 48 43 48H21C18.7909 48 17 46.2091 17 44V20Z"
          stroke="#F4F7FC"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M36 16V25C36 26.1046 36.8954 27 38 27H47"
          stroke="#F4F7FC"
          strokeOpacity="0.55"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M25 39L37 29M37 29H29.5M37 29V36.5"
          stroke="#F4F7FC"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <span
          className={`${textSize} tracking-tight text-[#1b191a] leading-none`}
        >
          <span className="font-medium">manda</span>
          <span className="font-bold">OS</span>
        </span>
      )}
    </span>
  );
}
