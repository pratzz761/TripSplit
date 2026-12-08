import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/Notice";
import { getSupabase, hasSupabaseConfiguration, supabaseConfigError } from "@/lib/supabase";
import { nextPathFromSearch } from "@/lib/return-path";

const loginSchema = z.object({ email: z.email("Enter a valid email address."), password: z.string().min(8, "Password must be at least 8 characters.") });
const signupSchema = loginSchema.extend({ displayName: z.string().trim().min(2, "Enter at least 2 characters.").max(60, "Keep your name under 60 characters.") });
type LoginValues = z.infer<typeof loginSchema>;
type SignupValues = z.infer<typeof signupSchema>;

export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const next = nextPathFromSearch(`?${searchParams.toString()}`, window.location.origin);
  const form = useForm<LoginValues | SignupValues>({ resolver: zodResolver(mode === "signup" ? signupSchema : loginSchema), defaultValues: mode === "signup" ? { displayName: "", email: "", password: "" } : { email: "", password: "" } });

  async function submit(values: LoginValues | SignupValues) {
    setError(""); setMessage("");
    const supabase = await getSupabase();
    if (!supabase) { setError(supabaseConfigError ?? "Authentication is not configured. Set up Supabase to sign in."); return; }
    try {
      if (mode === "signup") {
        const signup = values as SignupValues;
        const { data, error: authError } = await supabase.auth.signUp({
          email: signup.email,
          password: signup.password,
          options: {
            data: { display_name: signup.displayName },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });
        if (authError) throw authError;
        if (data.session) navigate(next, { replace: true });
        else setMessage("Check your email to confirm your account. This tab will keep your requested destination ready.");
        return;
      }
      const { error: authError } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password });
      if (authError) throw authError;
      navigate(next, { replace: true });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "We could not complete that request. Please try again.");
    }
  }

  const { register, handleSubmit, formState: { errors, isSubmitting } } = form;

  return (
    <div className="mx-auto grid min-h-[65vh] w-full max-w-[980px] items-center gap-8 py-8 lg:grid-cols-[1fr_420px]">
      <section className="hidden lg:block">
        <span className="mb-5 inline-flex size-12 items-center justify-center rounded-2xl border border-(--brand-secondary)/30 bg-(--brand-secondary)/8 text-(--brand-secondary)"><LockKeyhole aria-hidden="true" className="size-5" /></span>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-(--brand-secondary)">A clear place for the whole trip</p>
        <h1 className="mt-4 max-w-md font-editorial text-5xl leading-[1.08] text-(--text-primary)">{mode === "signup" ? "Start planning with your people." : "Welcome back to your trip."}</h1>
        <p className="mt-5 max-w-md text-base leading-7 text-(--text-secondary)">Keep the route, shared costs and final settlement together in one calm workspace.</p>
      </section>
      <section className="tallie-card p-5 sm:p-7" aria-labelledby="auth-title">
        <p className="text-xs font-semibold uppercase tracking-[0.13em] text-(--brand-secondary)">{mode === "signup" ? "Create your account" : "Account access"}</p>
        <h1 id="auth-title" className="mt-2 text-2xl font-semibold tracking-tight text-(--text-primary)">{mode === "signup" ? "Join TripSplit" : "Sign in"}</h1>
        <p className="mt-2 text-sm leading-6 text-(--text-secondary)">{mode === "signup" ? "Create an account to continue with your trip." : "Sign in to continue where you left off."}</p>
        <form className="mt-6 grid gap-4" onSubmit={handleSubmit(submit)} noValidate>
          {mode === "signup" && <Field label="Name" htmlFor="display-name" error={"displayName" in errors ? errors.displayName?.message : undefined}><Input id="display-name" autoComplete="name" maxLength={60} {...register("displayName" as const)} /></Field>}
          <Field label="Email" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" inputMode="email" {...register("email")} /></Field>
          <Field label="Password" htmlFor="password" error={errors.password?.message} hint={mode === "signup" ? "Use at least 8 characters." : undefined}>
            <div className="relative"><Input id="password" type={showPassword ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} className="pr-12" {...register("password")} /><button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-(--text-muted) hover:text-(--text-primary)" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}</button></div>
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          {message && <Notice tone="success">{message}</Notice>}
          {!hasSupabaseConfiguration && !supabaseConfigError && <Notice>Public pages work without Supabase. Add the two values from <code className="font-financial text-xs">.env.example</code> to enable account access.</Notice>}
          {supabaseConfigError && <Notice tone="error">{supabaseConfigError}</Notice>}
          <Button type="submit" disabled={isSubmitting || !hasSupabaseConfiguration} className="mt-1 w-full">{isSubmitting ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}<ArrowRight aria-hidden="true" className="size-4" /></Button>
        </form>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          {mode === "login" ? <Link className="text-(--text-secondary) underline-offset-4 hover:text-(--text-primary) hover:underline" to={`/forgot-password?next=${encodeURIComponent(next)}`}>Forgot password?</Link> : <span />}
          <Link className="text-(--brand-secondary) hover:underline" to={`/${mode === "login" ? "signup" : "login"}?next=${encodeURIComponent(next)}`}>{mode === "login" ? "Create an account" : "I already have an account"}</Link>
        </div>
      </section>
    </div>
  );
}
