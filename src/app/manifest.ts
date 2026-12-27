import type { MetadataRoute } from "next";

/** Lets people put the app on their home screen. The colours are those of the page header. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Twiggy Genie",
    short_name: "Twiggy",
    description: "Order food by chat. Check the bill, then say yes.",
    start_url: "/",
    display: "standalone",
    background_color: "#e4eae7",
    theme_color: "#0c4b3a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Your orders", url: "/orders" }],
  };
}
