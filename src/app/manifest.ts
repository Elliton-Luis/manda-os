import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "mandaOS — Ordens de Serviço Simplificadas",
    short_name: "mandaOS",
    description:
      "Crie ordens de serviço em segundos e mande o comprovante direto no WhatsApp do cliente.",
    start_url: "/app",
    display: "standalone",
    background_color: "#eef2f7",
    theme_color: "#201d1e",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
