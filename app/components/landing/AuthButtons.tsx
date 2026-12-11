"use client";

import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { ArrowRight } from "lucide-react";
import { Button } from "../ui/primitives";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

export function SignInButton({ size = "md", label = "Connect Gmail" }: { size?: "sm" | "md"; label?: string }) {
  const { status } = useSession();
  if (status === "authenticated") {
    return (
      <Link href="/dashboard/jobs">
        <Button size={size} variant="secondary">Open dashboard <ArrowRight className="size-3.5" /></Button>
      </Link>
    );
  }
  return (
    <Button
      size={size}
      variant="secondary"
      loading={status === "loading"}
      icon={<GoogleMark />}
      onClick={() => signIn("google", { callbackUrl: "/dashboard/jobs" })}
    >
      {label}
    </Button>
  );
}
