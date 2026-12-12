import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Footer, Header } from "@/components/Header";
import { AuthProvider } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aksara — Serial Novels, Worldwide",
  description:
    "Aksara is an international serial-novel publishing ecosystem for readers and writers in multiple languages.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>
        <I18nProvider>
          <AuthProvider>
            <Header />
            <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">{children}</main>
            <Footer />
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
