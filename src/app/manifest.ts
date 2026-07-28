import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Global Durood Network",
    short_name: "Durood",
    description:
      "Read and count Durood in a multilingual worldwide circle.",
    start_url: "/en",
    display: "standalone",
    background_color: "#f7f4ec",
    theme_color: "#0b1026",
    orientation: "portrait-primary",
    categories: ["lifestyle", "education"],
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/maskable-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
