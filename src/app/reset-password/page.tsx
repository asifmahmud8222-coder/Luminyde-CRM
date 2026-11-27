"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCRM } from "@/components/crm-provider";
import { Button, EmptyState } from "@/components/ui";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { remoteMode, passwordSetupMode } = useCRM();

  useEffect(() => {
    if (!remoteMode) {
      router.replace("/");
    }
  }, [remoteMode, router]);

  // While passwordSetupMode is active, AppShell renders PasswordResetScreen directly.
  if (passwordSetupMode) return null;

  return (
    <div className="panel">
      <EmptyState
        title="Password updated"
        description="Your session is active and ready to use."
        action={<Button variant="primary" onClick={() => router.replace("/")}>Go to overview</Button>}
      />
    </div>
  );
}
