import { FormEvent, useEffect, useState } from "react";
import { LockKeyhole, ShieldCheck, UserRoundPlus, ArrowRight, Eye, EyeOff, Factory, Cog, PackageCheck, Truck } from "lucide-react";
import App from "./App";
import BrandLogo from "./BrandLogo";

type ModuleAccess = { module_code: string; can_view: boolean };
type Session = { token: string; companyName: string; fullName: string };
type Screen = "login" | "create";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const TOKEN_KEY = "ab_erp_v2_session";
const REMEMBER_KEY = "ab_erp_v2_remember";

function Mascot() {
  return <div className="mascot-stage" aria-label="Animated AB mascot launching the company logo">
    <div className="mascot-orbit orbit-one"/><div className="mascot-orbit orbit-two"/>
    <div className="mascot-shadow"/>
    <div className="mascot-boy">
      <div className="mascot-hair"/><div className="mascot-head"><i/><b/><span/></div>
      <div className="mascot-neck"/><div className="mascot-body"><span>AB</span></div>
      <div className="mascot-arm arm-left"/><div className="mascot-arm arm-right"/>
      <div className="mascot-leg leg-left"/><div className="mascot-leg leg-right"/>
      <div className="mascot-shoe shoe-left"/><div className="mascot-shoe shoe-right"/>
    </div>
    <div className="mascot-holo" aria-hidden="true"><span className="holo-card holo-factory"><Factory size={20}/><small>PRODUCTION</small></span><span className="holo-card holo-quality"><PackageCheck size={19}/><small>QUALITY</small></span><span className="holo-card holo-dispatch"><Truck size={19}/><small>DISPATCH</small></span><span className="holo-gear"><Cog size={34}/></span></div>
    <div className="mascot-logo-flight"><BrandLogo size={72}/></div>
    <div className="mascot-spark spark-a">✦</div><div className="mascot-spark spark-b">✧</div><div className="mascot-spark spark-c">✧</div>
  </div>;
}

export default function AuthGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [screen, setScreen] = useState<Screen>("login");
  const [companyCode, setCompanyCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("AB SOFTWARE SOLUTION");
  const [fullName, setFullName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [modules, setModules] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const setupMode = screen === "create";

  async function loadAccess(token: string) {
    const headers = { Authorization: `Bearer ${token}` };
    const [profileResponse, accessResponse] = await Promise.all([
      fetch(`${API_BASE}/api/v1/auth/me`, { headers }),
      fetch(`${API_BASE}/api/v1/access/modules`, { headers })
    ]);
    if (!profileResponse.ok || !accessResponse.ok) throw new Error("Session invalid hai. Dobara login kijiye.");
    const profile = await profileResponse.json();
    const access = await accessResponse.json();
    setModules((access.data as ModuleAccess[]).filter(item => item.can_view).map(item => item.module_code));
    setSession({ token, companyName: profile.data.company_name, fullName: profile.data.full_name });
  }

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    if (token) loadAccess(token).catch(() => { sessionStorage.removeItem(TOKEN_KEY); });
    return;
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyCode: companyCode.trim(), email: email.trim(), password }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Login nahi ho paya.");
      sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
      (rememberMe ? localStorage : sessionStorage).setItem(TOKEN_KEY, result.data.token);
      const access = (result.data.modules as ModuleAccess[]).filter(item => item.can_view).map(item => item.module_code);
      setModules(access);
      setSession({ token: result.data.token, companyName: result.data.company.name, fullName: result.data.user.fullName });
      setPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Server se connection nahi ho paya."); }
    finally { setBusy(false); }
  }

  function signOut() { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); setSession(null); setModules([]); setPassword(""); setScreen("login"); }

  async function createFirstAdmin(event: FormEvent) {
    event.preventDefault();
    if (password.length < 10) { setError("Password kam se kam 10 characters ka hona chahiye."); return; }
    if (password !== confirmPassword) { setError("Password aur confirm password match nahi karte."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/setup/bootstrap`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyName, companyCode: companyCode.trim() || "AB001", fullName, email, password }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Admin setup nahi ho paya.");
      sessionStorage.setItem(TOKEN_KEY, result.data.token); await loadAccess(result.data.token); setPassword(""); setConfirmPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Server se connection nahi ho paya."); }
    finally { setBusy(false); }
  }

  if (session) return <App allowedModules={modules} onLogout={signOut} userName={session.fullName} companyName={session.companyName} token={session.token} />;

  return <main className={`auth-screen ab-auth-screen screen-${screen} login-reference-layout`}>
    <div className="auth-ambient ambient-a"/><div className="auth-ambient ambient-b"/>
    <section className="login-hero-panel">
      <div className="login-pattern"/>
      <div className="login-brand-lockup"><BrandLogo size={76}/></div>
      <div className="login-hero-visual"><Mascot/></div>
      <div className="login-hero-copy">
        <span>AB SOFTWARE SOLUTION · SMART MANUFACTURING ERP</span>
        <h1>One Factory.<br/><em>Every Process Connected.</em></h1>
        <p>From raw material inward to production, quality and customer dispatch—manage your complete manufacturing journey in one connected workspace.</p>
      </div>
      <div className="login-hero-foot">SMART MANUFACTURING · CONNECTED OPERATIONS · BETTER CONTROL</div>
    </section>
    <section className="login-form-panel">
      <div className="login-form-inner">
        <div className="login-form-brand"><BrandLogo size={48}/><div><b>AB SOFTWARE SOLUTION</b><span>ENTERPRISE RESOURCE PLANNING</span></div></div>
        <div className="login-form-heading">
          <span className="login-kicker">{setupMode ? "COMPANY ONBOARDING" : "SECURE COMPANY WORKSPACE"}</span>
          <h2>{setupMode ? "Create your admin account" : "Let's get started!"}</h2>
          <p>{setupMode ? "Set up your company administrator account." : "Please enter your account details to sign in."}</p>
        </div>
        <form onSubmit={setupMode ? createFirstAdmin : signIn} className="auth-form login-reference-form">
          {setupMode && <><label>Company Name<input value={companyName} onChange={e=>setCompanyName(e.target.value)} required placeholder="AB Software Solution"/></label><label>Admin Full Name<input value={fullName} onChange={e=>setFullName(e.target.value)} required placeholder="Your full name"/></label></>}
          <label>Company Code<input autoComplete="organization" value={companyCode} onChange={e=>setCompanyCode(e.target.value)} placeholder="Enter company code" required/></label>
          <label>Username or Email<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Enter your email address" required/></label>
          <label>Password<div className="login-password-wrap"><input type={showPassword ? "text" : "password"} autoComplete={setupMode ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={setupMode ? "Minimum 10 characters" : "Enter your password"} minLength={setupMode ? 10 : undefined} required/><button type="button" className="password-visibility" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
          {setupMode && <label>Confirm Password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Enter password again" minLength={10} required/></label>}
          {!setupMode && <div className="login-options"><label className="remember-option"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> <span>Remember me</span></label><span className="forgot-password-note">Forgot password? Contact your company administrator.</span></div>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="auth-submit login-reference-submit" disabled={busy}>{busy ? (setupMode ? "Creating account..." : "Signing in...") : (setupMode ? "Create Admin Account" : "Sign In")}</button>
        </form>
        <div className="login-form-meta"><span><ShieldCheck size={15}/> Secure company-wise access</span><span>© 2026 AB Software Solution</span></div>
        <button className="login-switch-mode" type="button" onClick={()=>{setScreen(setupMode?"login":"create");setError("");setPassword("");setConfirmPassword("");}}>{setupMode ? "Already have an account? Sign in" : "First-time company setup? Create admin account"}</button>
        {!setupMode && <p className="login-reset-note">Password reset ke liye apne company administrator se sampark karein.</p>}
      </div>
    </section>
  </main>;
}
