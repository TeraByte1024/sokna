import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { LoginForm } from "@/components/login-form";
import { LoadingIndicator } from "@/components/ui/loading-indicator";

export default function Page() {
  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm space-y-4">
        <Link
          href="/"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          홈으로
        </Link>
        <Suspense fallback={<LoadingIndicator className="h-64 py-0" />}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
