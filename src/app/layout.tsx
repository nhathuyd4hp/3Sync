import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Sidebar } from "@/components/Sidebar";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "vietnamese"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin", "vietnamese"] });

export const metadata: Metadata = {
  title: "SyncHub",
  description: "Đồng bộ object giữa các kho lưu trữ S3",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${inter.variable} ${mono.variable} antialiased`}>
      <body className="min-h-screen font-sans text-sm">
        <div className="flex min-h-screen flex-wrap max-sm:content-start">
          <Sidebar />
          <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 px-4 py-6 sm:px-10 sm:py-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
