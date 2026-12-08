import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ArrowLeft, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/Notice";
import { useAuth } from "@/auth/AuthProvider";
import { getSupabase, hasSupabaseConfiguration, supabaseConfigError } from "@/lib/supabase";
import { nextPathFromSearch, safeReturnPath } from "@/lib/return-path";

const emailSchema = z.object({ email: z.email("Enter a valid email address.") });
const passwordSchema = z.object({ password: z.string().min(8, "Password must be at least 8 characters."), confirm: z.string() }).refine((value) => value.password === value.confirm, { path: ["confirm"], message: "Passwords do not match." });

export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const [error, setError] = useState(""); const [sent, setSent] = useState(false);
  const next = nextPathFromSearch(`?${params.toString()}`, window.location.origin);
  const form = useForm<z.infer<typeof emailSchema>>({ resolver: zodResolver(emailSchema), defaultValues: { email: "" } });
  async function submit({ email }: z.infer<typeof emailSchema>) {
    setError("");
    const supabase = await getSupabase();
    if (!supabase) { setError(supabaseConfigError ?? "Authentication is not configured. Add your Supabase settings first."); return; }
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/update-password")}` });
    if (resetError) setError(resetError.message); else setSent(true);
  }
  return <AuthCard title="Reset your password" description="We’ll send a recovery link to the email on your account.">
    {sent ? <Notice tone="success">If an account uses that email, a password reset link is on its way.</Notice> : <form className="grid gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
      <Field label="Email" htmlFor="reset-email" error={form.formState.errors.email?.message}><Input id="reset-email" type="email" autoComplete="email" {...form.register("email")} /></Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" disabled={form.formState.isSubmitting || !hasSupabaseConfiguration}>Send recovery link</Button>
    </form>}
    <Link className="mt-5 inline-flex items-center gap-2 text-sm text-(--text-secondary) hover:text-(--text-primary)" to={`/login?next=${encodeURIComponent(next)}`}><ArrowLeft aria-hidden="true" className="size-4" />Back to sign in</Link>
  </AuthCard>;
}

export function AuthCallbackPage() {
  const [params] = useSearchParams(); const navigate = useNavigate();
  const { loading, user } = useAuth();
  const next = safeReturnPath(params.get("next"), window.location.origin) ?? "/dashboard";
  useEffect(() => { if (!loading && user) navigate(next, { replace: true }); }, [loading, navigate, next, user]);
  if (loading) return <AuthCard title="Finishing sign in" description="Restoring your secure TripSplit session…"><p role="status" className="text-sm text-(--text-secondary)">One moment.</p></AuthCard>;
  if (!hasSupabaseConfiguration) return <AuthCard title="Account access isn’t configured" description="The public homepage and demo still work without Supabase."><Notice tone="error">{supabaseConfigError ?? "Add Supabase settings to the local environment and restart the app."}</Notice><Link className="mt-5 inline-block text-sm text-(--brand-secondary)" to="/">Return to the public homepage</Link></AuthCard>;
  return <AuthCard title="Check your email" description="Open the TripSplit link from the same browser to finish signing in."><MailCheck className="size-7 text-(--brand-secondary)" aria-hidden="true" /><p className="mt-4 text-sm leading-6 text-(--text-secondary)">Your requested destination is kept as an internal app path. If you did not request this link, you can ignore this message.</p><Link className="mt-5 inline-block text-sm text-(--brand-secondary)" to="/login">Return to sign in</Link></AuthCard>;
}

export function PasswordUpdatePage() {
  const [error, setError] = useState(""); const [saved, setSaved] = useState(false); const navigate = useNavigate();
  const form = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema), defaultValues: { password: "", confirm: "" } });
  async function submit({ password }: z.infer<typeof passwordSchema>) {
    setError("");
    const supabase = await getSupabase();
    if (!supabase) { setError(supabaseConfigError ?? "Authentication is not configured."); return; }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) setError(updateError.message); else { setSaved(true); window.setTimeout(() => navigate("/dashboard", { replace: true }), 900); }
  }
  return <AuthCard title="Choose a new password" description="Set a new password for your TripSplit account.">
    {saved ? <Notice tone="success">Password updated. Taking you to your trips…</Notice> : <form className="grid gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
      <Field label="New password" htmlFor="new-password" hint="Use at least 8 characters." error={form.formState.errors.password?.message}><Input id="new-password" type="password" autoComplete="new-password" {...form.register("password")} /></Field>
      <Field label="Confirm password" htmlFor="confirm-password" error={form.formState.errors.confirm?.message}><Input id="confirm-password" type="password" autoComplete="new-password" {...form.register("confirm")} /></Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" disabled={form.formState.isSubmitting || !hasSupabaseConfiguration}>Update password</Button>
    </form>}
  </AuthCard>;
}

function AuthCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <section className="tallie-card mx-auto my-8 w-full max-w-[460px] p-5 sm:p-7">
    <p className="text-xs font-semibold uppercase tracking-[0.13em] text-(--brand-secondary)">TripSplit account</p>
    <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
    <p className="mb-6 mt-2 text-sm leading-6 text-(--text-secondary)">{description}</p>
    {children}
  </section>;
}
