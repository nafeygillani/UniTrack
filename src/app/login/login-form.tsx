"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2Icon, MailCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendMagicLink, type MagicLinkState } from "./actions";

const CALLBACK_ERRORS: Record<string, string> = {
  link_invalid: "That sign-in link is invalid or has expired. Request a new one below.",
};

export function LoginForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/";
  const callbackError = CALLBACK_ERRORS[searchParams.get("error") ?? ""];

  const [state, formAction, pending] = useActionState<MagicLinkState, FormData>(
    sendMagicLink,
    { status: "idle" },
  );

  if (state.status === "sent") {
    return (
      <div className="space-y-3 text-center" role="status">
        <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted">
          <MailCheckIcon className="size-5" />
        </span>
        <p className="font-medium">Check your inbox</p>
        <p className="text-sm text-muted-foreground">
          We sent a sign-in link to <span className="font-medium text-foreground">{state.email}</span>.
          Open it in this browser to continue.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          aria-invalid={state.status === "error" || undefined}
        />
      </div>
      {state.status === "error" || callbackError ? (
        <p className="text-sm text-destructive" role="alert">
          {state.status === "error" ? state.message : callbackError}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : null}
        Email me a sign-in link
      </Button>
    </form>
  );
}
