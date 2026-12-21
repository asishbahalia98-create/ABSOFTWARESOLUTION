import { FormEvent, useEffect, useState } from "react";
import { LockKeyhole, ShieldCheck, UserRoundPlus, ArrowRight } from "lucide-react";
import App from "./App";
import BrandLogo from "./BrandLogo";

type ModuleAccess = { module_code: string; can_view: boolean };
type Session = { token: string; companyName: string; fullName: string };
type Screen = "intro" | "choice" | "login" | "create";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const TOKEN_KEY = "ab_erp_v2_session";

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
    <div className="mascot-logo-flight"><BrandLogo size={86}/></div>
    <div className="mascot-spark spark-a">✦</div><div className="mascot-spark spark-b">✧</div>
  </div>;
}

export default function AuthGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [screen, setScreen] = useState<Screen>("intro");
  const [companyCode, setCompanyCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("AB SOFTWARE SOLUTION");
  const [fullName, setFullName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [modules, setModules] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token) loadAccess(token).catch(() => { sessionStorage.removeItem(TOKEN_KEY); });
    const introTimer = window.setTimeout(() => setScreen(current => current === "intro" ? "choice" : current), 5700);
    return () => window.clearTimeout(introTimer);
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyCode: companyCode.trim(), email: email.trim(), password }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Login nahi ho paya.");
      sessionStorage.setItem(TOKEN_KEY, result.data.token);
      const access = (result.data.modules as ModuleAccess[]).filter(item => item.can_view).map(item => item.module_code);
      setModules(access);
      setSession({ token: result.data.token, companyName: result.data.company.name, fullName: result.data.user.fullName });
      setPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Server se connection nahi ho paya."); }
    finally { setBusy(false); }
  }

  function signOut() { sessionStorage.removeItem(TOKEN_KEY); setSession(null); setModules([]); setPassword(""); setScreen("choice"); }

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

  return <main className={`auth-screen ab-auth-screen screen-${screen}`}>
    <div className="auth-ambient ambient-a"/><div className="auth-ambient ambient-b"/>
    {screen === "intro" && <section className="intro-scene" onClick={() => setScreen("choice")}>
      <div className="intro-brand"><BrandLogo size={78}/><div><strong>AB SOFTWARE SOLUTION</strong><span>SMART MANUFACTURING · ONE CONNECTED ERP</span></div></div>
      <Mascot/>
      <div className="intro-copy"><span>WELCOME TO YOUR WORKSPACE</span><h1>Business in motion.</h1><p>Your operations. Connected beautifully.</p></div>
      <button className="intro-skip" onClick={(event) => {event.stopPropagation();setScreen("choice");}}>Continue <ArrowRight size={15}/></button>
      <div className="intro-progress"><i/></div>
    </section>}

    {screen === "choice" && <section className="auth-choice glass-surface">
      <div className="auth-brand"><BrandLogo size={58}/><div><b>AB SOFTWARE SOLUTION</b><span>ENTERPRISE RESOURCE PLANNING</span></div></div>
      <div className="choice-kicker">YOUR WORKSPACE AWAITS</div><h1>Let's get started.</h1><p className="auth-subtitle">Aage badhne ke liye ek option choose kijiye.</p>
      <div className="choice-actions">
        <button className="choice-card" onClick={() => {setScreen("login");setError("");}}><span className="choice-icon"><LockKeyhole/></span><b>Login</b><small>Apne company account mein sign in karein</small><ArrowRight className="choice-arrow"/></button>
        <button className="choice-card" onClick={() => {setScreen("create");setError("");}}><span className="choice-icon"><UserRoundPlus/></span><b>Create Account</b><small>Naya company admin account setup karein</small><ArrowRight className="choice-arrow"/></button>
      </div>
      <p className="auth-foot">© 2026 AB Software Solution. All rights reserved.</p>
    </section>}

    {(screen === "login" || screen === "create") && <section className="auth-card glass-surface auth-form-card">
      <button className="auth-back" type="button" onClick={() => {setScreen("choice");setError("");setPassword("");}}>← Back to options</button>
      <div className="auth-brand"><BrandLogo size={54}/><div><b>AB SOFTWARE SOLUTION</b><span>ENTERPRISE RESOURCE PLANNING</span></div></div>
      <div className="auth-icon">{setupMode ? <UserRoundPlus size={22}/> : <LockKeyhole size={22}/>}</div>
      <p className="auth-eyebrow">SECURE COMPANY WORKSPACE</p>
      <h1>{setupMode ? "Create company admin" : "Welcome back"}</h1>
      <p className="auth-subtitle">{setupMode ? "Pehla company admin account banaiye. Password aap khud set karenge." : "Apne company account se sign in kijiye."}</p>
      <form onSubmit={setupMode ? createFirstAdmin : signIn} className="auth-form">
        {setupMode && <><label>Company Name<input value={companyName} onChange={e=>setCompanyName(e.target.value)} required/></label><label>Admin Full Name<input value={fullName} onChange={e=>setFullName(e.target.value)} required/></label></>}
        <label>Company Code<input autoComplete="organization" value={companyCode} onChange={e=>setCompanyCode(e.target.value)} placeholder="e.g. AB001" required/></label>
        <label>Email Address<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com" required/></label>
        <label>Password<input type="password" autoComplete={setupMode ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={setupMode ? "Minimum 10 characters" : "Enter your password"} minLength={setupMode ? 10 : undefined} required/></label>
        {setupMode && <label>Confirm Password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Password dobara likhiye" minLength={10} required/></label>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? (setupMode ? "Creating account..." : "Signing in...") : (setupMode ? "Create Admin Account" : "Sign in to ERP")}</button>
      </form>
      <div className="auth-security"><ShieldCheck size={15}/><span>Secure session · Company-wise access · Module permissions</span></div>
      <p className="auth-foot">© 2026 AB Software Solution. All rights reserved.</p>
    </section>}
  </main>;
}
