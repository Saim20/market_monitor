import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileHeader } from "@/components/layout/mobile-header";

export const metadata: Metadata = {
  title: "Market Monitor Dashboard",
  description: "Manage and monitor market price data",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <div className="flex h-screen">
          {/* Desktop Sidebar */}
          <div className="hidden lg:block">
            <Sidebar />
          </div>
          
          <div className="flex-1 flex flex-col min-w-0">
            {/* Mobile Header */}
            <MobileHeader />
            
            {/* Main Content */}
            <main className="flex-1 overflow-auto bg-[var(--muted)] p-4 sm:p-6 lg:p-8">
              <div className="max-w-7xl mx-auto">
                {children}
              </div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
