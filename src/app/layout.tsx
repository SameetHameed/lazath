import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lazath Temp Email",
  description:
    "Create a temporary email address, copy it in one tap, and read incoming mail in a live inbox.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-white text-[#0F172A]">
        {children}
      </body>
    </html>
  );
}
