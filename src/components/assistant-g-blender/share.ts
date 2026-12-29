import type { Metadata } from "next";

/**
 * Share preview for Assistant G with the Blender assets (AIL-339; at /assistant-g/ since AIL-342): title, text and a 1200 x 630 picture of the room with Mariam,
 * with absolute URLs: the GitHub Pages site when built with a base path (the real site), else the test host
 * (override with NEXT_PUBLIC_SHARE_ORIGIN).
 */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const ORIGIN = process.env.NEXT_PUBLIC_SHARE_ORIGIN ?? (BASE ? "https://easyvibesuxui-sketch.github.io" : "https://seu-blender.23-88-49-185.sslip.io");

const TEXT = {
  ka: {
    title: "SEU Development-ის ვირტუალური შოურუმი",
    description: "მარიამი გაჩვენებთ SEU-ს პროექტებს 3D მაკეტებზე: აირჩიეთ ბლოკი, სართული და ბინა, ნახეთ მზე და ჩრდილები და დაჯავშნეთ ვიზიტი.",
    path: "/assistant-g/",
    locale: "ka_GE",
    alt: "SEU Development-ის შოურუმი: მარიამი და სამი პროექტის მაკეტი",
  },
  en: {
    title: "SEU Development virtual showroom",
    description: "Mariam shows you SEU's projects on 3D models: pick a block, a floor and an apartment, see the sun and shadows, and book a visit.",
    path: "/en/assistant-g/",
    locale: "en_US",
    alt: "The SEU Development showroom: Mariam and the three project models",
  },
} as const;

export function blenderMetadata(lang: "ka" | "en"): Metadata {
  const t = TEXT[lang];
  const url = `${ORIGIN}${BASE}${t.path}`;
  const image = { url: `${ORIGIN}${BASE}/assistant-g/og.jpg`, width: 1200, height: 630, alt: t.alt };
  return {
    title: { absolute: t.title },
    description: t.description,
    robots: { index: false },
    alternates: { canonical: url, languages: { ka: `${ORIGIN}${BASE}${TEXT.ka.path}`, en: `${ORIGIN}${BASE}${TEXT.en.path}` } },
    openGraph: { type: "website", siteName: "SEU Development", title: t.title, description: t.description, url, locale: t.locale, images: [image] },
    twitter: { card: "summary_large_image", title: t.title, description: t.description, images: [image] },
    // Attribution for Mariam's photo-scanned figure (CC BY 4.0 asks for the title, author, source and licence).
    other: {
      "asset-credits":
        'Mariam: "Claudia Rigged 002" by Renderpeople (https://sketchfab.com/3d-models/claudia-rigged-002-3d-rigged-business-women-c659bd0accab47c6bbe390cf822a2b92), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), posed and animated for SEU',
    },
  };
}
