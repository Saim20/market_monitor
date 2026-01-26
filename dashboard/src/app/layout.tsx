import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileHeader } from "@/components/layout/mobile-header";

export const metadata: Metadata = {
  title: "Market Monitor Dashboard",
  description: "Manage and monitor market price data across Bangladesh",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full dark">
      <body className="h-full antialiased bg-background">
        <div className="flex h-full">
          {/* Desktop Sidebar - static, not fixed */}
          <div className="hidden lg:block lg:shrink-0">
            <Sidebar />
          </div>
          
          <div className="flex-1 flex flex-col min-w-0">
            {/* Mobile Header */}
            <MobileHeader />
            
            {/* Main Content */}
            <main className="flex-1 overflow-auto">
              <div className="px-4 py-6 sm:px-6 lg:px-8">
                <div className="max-w-6xl mx-auto space-y-6">
                  {children}
                </div>
              </div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
