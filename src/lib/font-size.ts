export type FontSizeOption = "normal" | "large" | "xlarge";

export const FONT_SIZE_STORAGE_KEY = "os-facil:v1:fontSize";

export const FONT_SIZE_OPTIONS: {
  key: FontSizeOption;
  label: string;
  px: string;
}[] = [
  { key: "normal", label: "Padrão", px: "16px" },
  { key: "large", label: "Grande", px: "17.5px" },
  { key: "xlarge", label: "Extra grande", px: "19.5px" },
];

export function getSavedFontSize(): FontSizeOption {
  if (typeof window === "undefined") return "large";
  try {
    const raw = window.localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    if (raw === "normal" || raw === "large" || raw === "xlarge") {
      return raw;
    }
  } catch {
    // Ignora falha de leitura no localStorage
  }
  return "large";
}

export function applyFontSize(size: FontSizeOption, persist = true): void {
  if (typeof window === "undefined") return;
  const found =
    FONT_SIZE_OPTIONS.find((opt) => opt.key === size) ?? FONT_SIZE_OPTIONS[1];
  document.documentElement.style.fontSize = found.px;
  if (persist) {
    try {
      window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, found.key);
    } catch {
      // Ignora falha de escrita no localStorage
    }
  }
}
