import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useRoles, useSession } from "@/hooks/useAuth";
import { adminExists, claimFirstAdmin } from "@/lib/admin-setup.functions";
import { translateAuthError } from "@/lib/auth-errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/site/Logo";

const DEMO_EMAIL = "mariannaolivierodesigner+demo@gmail.com";
const DEMO_PASSWORD = "DemoAccesso2026";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Accesso gestionale — Studio Longobardi" },
      {
        name: "description",
        content:
          "Area riservata dello staff dello Studio Longobardi: accedi per gestire calendario, appuntamenti, ferie e registro modifiche.",
      },
      { property: "og:title", content: "Accesso gestionale — Studio Longobardi" },
      {
        property: "og:description",
        content: "Area riservata dello staff dello Studio Longobardi.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "/admin" }],
  }),
  component: AdminGate,
});

function AdminGate() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, loading } = useSession();
  const { isStaff, isPending } = useRoles(user?.id);
  const [busy, setBusy] = useState(false);

  const checkAdmin = useServerFn(adminExists);
  const claim = useServerFn(claimFirstAdmin);

  const bootstrap = useQuery({
    queryKey: ["admin-exists"],
    enabled: !!user && !isPending && !isStaff,
    queryFn: () => checkAdmin({}),
  });

  const claimMutation = useMutation({
    mutationFn: () => claim({}),
    onSuccess: async () => {
      toast.success("Sei ora amministratore dello studio.");
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      navigate({ to: "/staff" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    if (!loading && user && isStaff) navigate({ to: "/staff", replace: true });
  }, [loading, user, isStaff, navigate]);

  async function login(email: string, password: string) {
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) toast.error(translateAuthError(error.message));
  }

  function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    return login(String(fd.get("email") ?? ""), String(fd.get("password") ?? ""));
  }

  return (
    <div className="bg-calm flex min-h-dvh flex-col items-center justify-center px-5 py-12">
      <Link to="/" className="mb-8">
        <Logo />
      </Link>

      <div className="surface-card w-full max-w-md p-6 md:p-8">
        <h1 className="font-display text-2xl">Accesso demo al gestionale</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Area riservata allo staff: calendario, appuntamenti, ferie e permessi, registro modifiche.
        </p>

        {!user ? (
          <>
            <div className="mt-6 rounded-xl border border-dashed border-current/30 p-4 text-sm">
              <p className="font-semibold">Accesso demo, non serve registrarsi</p>
            <button
              type="button"
              onClick={() => login(DEMO_EMAIL, DEMO_PASSWORD)}
              disabled={busy}
              className="mt-3 min-h-12 w-full cursor-pointer rounded-xl bg-foreground px-4 py-3 text-base font-semibold text-background disabled:opacity-60"
            >
              {busy ? "Accesso in corso…" : "Entra nella demo"}
            </button>
            <p className="mt-3 opacity-70">Un tocco e sei dentro. Dati di accesso:</p>
              <p className="mt-2 break-all">
                Email: <span className="select-all font-mono">{DEMO_EMAIL}</span>
              </p>
              <p className="mt-1">
                Password: <span className="select-all font-mono">{DEMO_PASSWORD}</span>
              </p>
            </div>
            <form onSubmit={signIn} className="mt-6 space-y-4">
              <div>
                <Label htmlFor="ad-email">Email</Label>
                <Input
                  id="ad-email"
                  name="email"
                  type="email"
                  required
                  defaultValue={DEMO_EMAIL}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="ad-pw">Password</Label>
                <Input
                  id="ad-pw"
                  name="password"
                  type="password"
                  required
                  defaultValue={DEMO_PASSWORD}
                  className="mt-1.5"
                />
              </div>
              <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>
                Accedi
              </Button>
            </form>
          </>
        ) : (
          <div className="mt-6 space-y-4">
            <p className="text-sm">
              Sei collegato come <strong>{user.email}</strong>.
            </p>
            {isPending || bootstrap.isLoading ? (
              <p className="text-muted-foreground text-sm">Verifica del profilo in corso…</p>
            ) : bootstrap.data?.exists === false ? (
              <>
                <p className="text-muted-foreground text-sm">
                  Nessun amministratore è ancora attivo. Puoi attivare questo account come
                  amministratore dello studio.
                </p>
                <Button
                  variant="hero"
                  size="lg"
                  className="w-full"
                  disabled={claimMutation.isPending}
                  onClick={() => claimMutation.mutate()}
                >
                  Attiva questo account come amministratore
                </Button>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                Questo account non ha ancora i permessi dello staff. Chiedi all'amministratore dello
                studio di assegnarti un ruolo, poi ricarica la pagina.
              </p>
            )}
            <Button
              variant="outline"
              className="w-full"
              onClick={async () => {
                await supabase.auth.signOut();
                queryClient.clear();
              }}
            >
              Esci
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
