"use client";
import { SessionProvider } from "next-auth/react";
import { Toaster } from "react-hot-toast";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      {children}
      <Toaster
        position="bottom-center"
        toastOptions={{
          duration: 3000,
          className: "!bg-foreground !text-background !text-sm !rounded-lg !shadow-lg !px-3 !py-2",
          success: { iconTheme: { primary: "var(--brand)", secondary: "var(--background)" } },
        }}
      />
    </SessionProvider>
  );
}
