import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "WARLORDS · Behavioural Fraud Intelligence",
  description:
    "Explainable, agentic fraud intelligence for banks. A synthetic-data proof of concept by Team WARLORDS.",
};

export const viewport: Viewport = {
  themeColor: "#050814",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#050814] font-sans text-slate-200 antialiased">
        {children}
        <Toaster
          theme="dark"
          position="top-right"
          toastOptions={{
            style: {
              background: "#0d162e",
              border: "1px solid rgba(148,163,184,0.16)",
              color: "#e2e8f0",
            },
          }}
        />
      </body>
    </html>
  );
}
