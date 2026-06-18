import { isSelfMode, getMcpResourceUrl } from "@/lib/env";
import { getWebCaller } from "@/auth/web-auth";
import { getAuthStatus, type AuthStatus } from "@/services/identity";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/connect/CopyButton";

export const metadata = { title: "Connect · Liaison" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const justConnected = sp.linkedin === "connected";
  const linkedinError =
    typeof sp.linkedin_error === "string" ? sp.linkedin_error : undefined;

  const selfMode = isSelfMode();
  const mcpUrl = getMcpResourceUrl();
  const selfTokenPlaceholder = "<YOUR_SELF_MCP_TOKEN>";
  const claudeAddCommand = selfMode
    ? `claude mcp add --transport http liaison ${mcpUrl} --header "Authorization: Bearer ${selfTokenPlaceholder}"`
    : `claude mcp add --transport http liaison ${mcpUrl}`;
  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        liaison: selfMode
          ? {
              url: mcpUrl,
              headers: { Authorization: `Bearer ${selfTokenPlaceholder}` },
            }
          : { url: mcpUrl },
      },
    },
    null,
    2,
  );

  // In hosted mode this redirects to sign-in when needed (must not be caught).
  const resolved = await getWebCaller({ ensureSignedIn: !selfMode });

  let status: AuthStatus | null = null;
  let statusError: string | null = null;
  try {
    status = resolved ? await getAuthStatus(resolved.caller) : null;
  } catch (err) {
    statusError = err instanceof Error ? err.message : "Could not load status";
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Connect</h1>
          <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {selfMode ? "self-hosted" : "hosted"}
          </span>
        </div>
        <p className="max-w-2xl text-muted-foreground">
          Wire Claude to your LinkedIn through Liaison. Add the MCP endpoint to
          Claude, then connect your LinkedIn account below.
        </p>
      </header>

      {justConnected && (
        <Banner tone="success">LinkedIn connected. You&apos;re all set.</Banner>
      )}
      {linkedinError && (
        <Banner tone="error">
          LinkedIn connection failed: {linkedinError.replace(/_/g, " ")}
        </Banner>
      )}

      {/* 1 — Add to Claude ------------------------------------------------ */}
      <section
        aria-labelledby="add-to-claude"
        className="rounded-2xl border border-border bg-card p-6 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="add-to-claude" className="text-lg font-semibold">
              1. Add Liaison to Claude
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Connect Claude to this Streamable HTTP endpoint — via the Claude
              Code CLI or a config file.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            endpoint live
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <code className="flex-1 overflow-x-auto rounded-lg border border-border bg-muted px-3 py-2 font-mono text-sm">
            {mcpUrl}
          </code>
          <CopyButton value={mcpUrl} label="Copy URL" />
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Claude Code (terminal)
            </span>
            <CopyButton value={claudeAddCommand} label="Copy command" />
          </div>
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted px-3 py-3 font-mono text-xs leading-relaxed">
            {claudeAddCommand}
          </pre>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Or a config file (.mcp.json / Claude Desktop)
            </span>
            <CopyButton value={claudeConfig} label="Copy config" />
          </div>
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted px-3 py-3 font-mono text-xs leading-relaxed">
            {claudeConfig}
          </pre>
        </div>

        <p className="mt-4 text-sm text-muted-foreground">
          {selfMode ? (
            <>
              Replace <code className="font-mono">{selfTokenPlaceholder}</code> with
              the <code className="font-mono">SELF_MCP_TOKEN</code> from your{" "}
              <code className="font-mono">.env</code>. Self mode uses a static
              bearer, not OAuth — pass it as a header so Claude doesn&apos;t attempt
              a sign-in flow. The MCP is never open: without the token, requests are
              rejected.
            </>
          ) : (
            <>
              No token needed here — Claude runs OAuth (PKCE) against Liaison. On
              first connect, sign in with the same account you use here and approve
              access.
            </>
          )}
        </p>
      </section>

      {/* 2 — Connect LinkedIn -------------------------------------------- */}
      <section
        aria-labelledby="connect-linkedin"
        className="rounded-2xl border border-border bg-card p-6 shadow-sm"
      >
        <h2 id="connect-linkedin" className="text-lg font-semibold">
          2. Connect LinkedIn
        </h2>

        {statusError ? (
          <Banner tone="error" className="mt-4">
            {statusError}
          </Banner>
        ) : status?.connectedToLinkedIn ? (
          <div className="mt-4 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm">
              <span className="inline-block size-2 rounded-full bg-emerald-500" />
              <span className="font-medium">Connected</span>
              {status.tokenExpired && (
                <span className="text-destructive">— token expired, reconnect</span>
              )}
            </div>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <Field label="Account tier" value={status.tier ?? "member"} />
              <Field
                label="Token expires"
                value={
                  status.tokenExpiresAt
                    ? new Date(status.tokenExpiresAt).toLocaleString()
                    : "—"
                }
              />
              <Field label="Person URN" value={status.personUrn ?? "—"} mono />
              <Field
                label="Granted scopes"
                value={status.scopes.join(", ") || "—"}
                mono
              />
            </dl>
            <div className="pt-1">
              <Button asChild variant="outline" size="sm">
                {/* Full navigation: this API route issues a server-side OAuth redirect. */}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a href="/api/oauth/linkedin/start">Reconnect</a>
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">
              No LinkedIn account connected yet. You&apos;ll be asked to sign in
              and approve the permissions Liaison needs.
            </p>
            <Button asChild>
              {/* Full navigation: this API route issues a server-side OAuth redirect. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/api/oauth/linkedin/start">Connect LinkedIn</a>
            </Button>
          </div>
        )}
      </section>

      {/* 3 — What's tracked ---------------------------------------------- */}
      <section
        aria-labelledby="tracking"
        className="rounded-2xl border border-dashed border-border p-6"
      >
        <h2 id="tracking" className="text-sm font-semibold">
          What Liaison can and can&apos;t see
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {(status?.notes ?? [
            "Personal-profile impressions and follower analytics are not available via LinkedIn's Consumer API. Liaison's personal analytics are first-party.",
          ]).map((note) => (
            <li key={note}>{note}</li>
          ))}
          <li>
            We store only your LinkedIn person URN (plus an encrypted token) —
            never names, emails, or connections.
          </li>
        </ul>
      </section>
    </div>
  );
}

function Field({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-sm break-all" : "text-sm"}>{value}</dd>
    </div>
  );
}

function Banner({
  tone,
  children,
  className,
}: {
  tone: "success" | "error";
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    success:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    error: "border-destructive/30 bg-destructive/10 text-destructive",
  } as const;
  return (
    <div
      role="status"
      className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]} ${className ?? ""}`}
    >
      {children}
    </div>
  );
}
