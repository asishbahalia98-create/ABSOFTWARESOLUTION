import { FormEvent, useEffect, useState } from "react";
import { ShieldCheck, Eye, EyeOff } from "lucide-react";
import App from "./App";
import BrandLogo from "./BrandLogo";
import { currentLanguageLabel, installLanguageSupport, toggleLanguage } from "./i18n";

type ModuleAccess = { module_code: string; can_view: boolean };
type Session = { token: string; companyName: string; fullName: string };
type Screen = "login" | "create";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const TOKEN_KEY = "ab_erp_v2_session";
const REMEMBER_KEY = "ab_erp_v2_remember";


function Mascot() {
  return <div className="mascot-stage memoji-login-scene" aria-label="A friendly character walks to a laptop and opens the AB Software Solution login screen">
    <div className="scene-glow"/>
    <div className="scene-floor"/>
    <div className="desk"><div className="desk-top"/><div className="desk-leg desk-leg-left"/><div className="desk-leg desk-leg-right"/></div>
    <div className="login-laptop">
      <div className="laptop-lid"><div className="laptop-screen">
        
        <div className="mini-login-title">Welcome back</div><div className="mini-login-line"/>
        <div className="mini-login-field">Company code</div><div className="mini-login-field">Email</div><div className="mini-login-field short">Password</div>
        <div className="mini-login-button">SIGN IN</div>
      </div></div>
      <div className="laptop-base"><span/></div>
    </div>
    <div className="memoji-person">
      <div className="memoji-shadow"/>
      <div className="memoji-head"><div className="memoji-hair"/><i className="memoji-ear left"/><i className="memoji-ear right"/><div className="memoji-brow left"/><div className="memoji-brow right"/><i className="memoji-eye left"/><i className="memoji-eye right"/><div className="memoji-nose"/><div className="memoji-smile"/></div>
      <div className="memoji-neck"/>
      <div className="memoji-shirt"><span className="memoji-collar"/></div>
      <div className="memoji-arm left"/><div className="memoji-arm right"/>
      <div className="memoji-trouser"/>
      <div className="memoji-leg left"><i/></div><div className="memoji-leg right"><i/></div>
    </div>
    <div className="scene-caption"><span>ONE CONNECTED WORKSPACE</span><b>AB SOFTWARE SOLUTION</b></div>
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
  const [showCompanyCode, setShowCompanyCode] = useState(!localStorage.getItem("ab_erp_v2_company_code"));
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const setupMode = screen === "create";

  async function loadAccess(token: string) {
    const headers = { Authorization: `Bearer ${token}` };
    const [profileResponse, accessResponse] = await Promise.all([
      fetch(`${API_BASE}/api/v1/auth/me`, { headers }),
      fetch(`${API_BASE}/api/v1/access/modules`, { headers })
    ]);
    if (!profileResponse.ok || !accessResponse.ok) throw new Error("Your session is invalid. Please sign in again.");
    const profile = await profileResponse.json();
    const access = await accessResponse.json();
    setModules((access.data as ModuleAccess[]).filter(item => item.can_view).map(item => item.module_code));
    setSession({ token, companyName: profile.data.company_name, fullName: profile.data.full_name });
  }

  useEffect(() => {
    const root = document.querySelector(".ab-auth-screen");
    if (root instanceof HTMLElement) return installLanguageSupport(root);
  }, [screen]);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    const savedCompanyCode = localStorage.getItem("ab_erp_v2_company_code");
    if (savedCompanyCode) setCompanyCode(savedCompanyCode);
    if (token) loadAccess(token).catch(() => { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); setError("Your previous session has expired. Please sign in again."); });
    return;
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyCode: companyCode.trim(), email: email.trim(), password }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Unable to sign in.");
      sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
      localStorage.setItem("ab_erp_v2_company_code", companyCode.trim().toUpperCase());
      (rememberMe ? localStorage : sessionStorage).setItem(TOKEN_KEY, result.data.token);
      const access = (result.data.modules as ModuleAccess[]).filter(item => item.can_view).map(item => item.module_code);
      setModules(access);
      setSession({ token: result.data.token, companyName: result.data.company.name, fullName: result.data.user.fullName });
      setPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to connect to the server."); }
    finally { setBusy(false); }
  }

  function signOut() { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); setSession(null); setModules([]); setPassword(""); setScreen("login"); }

  async function createFirstAdmin(event: FormEvent) {
    event.preventDefault();
    if (password.length < 10) { setError("Password must contain at least 10 characters."); return; }
    if (password !== confirmPassword) { setError("Password and confirmation do not match."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/setup/bootstrap`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyName, companyCode: companyCode.trim() || "AB001", fullName, email, password }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Unable to complete administrator setup.");
      sessionStorage.setItem(TOKEN_KEY, result.data.token); await loadAccess(result.data.token); setPassword(""); setConfirmPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to connect to the server."); }
    finally { setBusy(false); }
  }

  if (session) return <App allowedModules={modules} onLogout={signOut} userName={session.fullName} companyName={session.companyName} token={session.token} />;

  return <main className={"auth-screen ab-auth-screen screen-" + screen + " ab-enterprise-login ab-design2-login"}>
    <section className="oracle-login-layout">
      <div className="oracle-login-hero">
        <div className="oracle-hero-brand"><BrandLogo size={78}/><div><strong>AB SOFTWARE SOLUTION</strong><span>ENTERPRISE RESOURCE PLANNING</span></div></div>
        <div className="oracle-hero-building" aria-hidden="true">
          <svg className="oracle-factory-art" viewBox="0 0 900 520" role="presentation">
            <defs>
              <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#9bcdf5"/><stop offset="1" stopColor="#e7f4ff"/></linearGradient>
              <linearGradient id="glass" x2="1" y2="1"><stop stopColor="#183f68"/><stop offset=".45" stopColor="#397eae"/><stop offset="1" stopColor="#b6d8ef"/></linearGradient>
              <linearGradient id="roof" x2="0" y2="1"><stop stopColor="#f9fdff"/><stop offset="1" stopColor="#aac9e2"/></linearGradient>
              <linearGradient id="grass" x2="0" y2="1"><stop stopColor="#78a98a"/><stop offset="1" stopColor="#d6e9d8"/></linearGradient>
            </defs>
            <rect width="900" height="520" fill="url(#sky)"/>
            <circle cx="730" cy="95" r="56" fill="#fff" opacity=".42"/>
            <path d="M0 340 Q180 300 360 340 T900 320 V520 H0Z" fill="url(#grass)"/>
            <path d="M0 405 L900 365 V520 H0Z" fill="#d7e7e8"/>
            <path d="M105 210 L490 145 L490 445 L105 480Z" fill="url(#glass)" stroke="#e8f6ff" strokeWidth="8"/>
            <path d="M105 210 L490 145 L490 180 L105 247Z" fill="url(#roof)"/>
            <path d="M490 145 L820 190 L820 420 L490 445Z" fill="#d7eafa" stroke="#f8fcff" strokeWidth="8"/>
            <path d="M490 145 L820 190 L820 220 L490 178Z" fill="#f8fcff"/>
            <g stroke="#d8efff" strokeWidth="8" opacity=".95">
              <path d="M195 195 V472 M290 178 V463 M390 162 V454"/>
              <path d="M105 300 L490 235 M105 380 L490 315 M105 450 L490 395"/>
              <path d="M575 158 V438 M670 171 V430 M755 183 V424"/>
              <path d="M490 255 L820 280 M490 340 L820 350"/>
            </g>
            <path d="M70 480 L855 435 L900 520 H0Z" fill="#b8d3d6" opacity=".8"/>
            <g fill="#367d5a"><circle cx="75" cy="395" r="50"/><circle cx="125" cy="405" r="40"/><circle cx="850" cy="375" r="54"/><circle cx="790" cy="390" r="38"/></g>
            <g fill="#eaf7ff" opacity=".65"><rect x="130" y="260" width="45" height="48"/><rect x="225" y="245" width="45" height="48"/><rect x="320" y="228" width="45" height="48"/><rect x="515" y="215" width="40" height="35"/><rect x="610" y="228" width="40" height="35"/><rect x="705" y="242" width="40" height="35"/></g>
          </svg>
        </div>
        <div className="oracle-hero-copy"><h1>Grow Your Business<br/>with Smart ERP</h1><p>One connected workspace for inventory, production, quality and dispatch.</p></div>
        <div className="oracle-hero-footer">© 2026 AB Software Solution</div>
      </div>
      <section className="oracle-login-side" aria-label="Secure ERP sign in">
        <div className="oracle-login-card">
          <div className="oracle-login-top"><div><span className="oracle-login-kicker">{setupMode ? "COMPANY ONBOARDING" : "AB SOFTWARE SOLUTION"}</span><h2>{setupMode ? "Create Admin Account" : "Login to ERP"}</h2></div><button type="button" className="language-toggle" onClick={toggleLanguage} aria-label="Switch application language">{currentLanguageLabel()}</button></div>
          <form onSubmit={setupMode ? createFirstAdmin : signIn} className="auth-form oracle-reference-form">
            {setupMode && <><label>Company Name<input value={companyName} onChange={e=>setCompanyName(e.target.value)} required placeholder="AB Software Solution"/></label><label>Admin Full Name<input value={fullName} onChange={e=>setFullName(e.target.value)} required placeholder="Your full name"/></label></>}
            {(setupMode || showCompanyCode || !companyCode) ? <label>Company Code<input autoComplete="organization" value={companyCode} onChange={e=>setCompanyCode(e.target.value)} placeholder="Enter company code" required/></label> : <div className="saved-company-code"><span>Company workspace <b>{companyCode.toUpperCase()}</b></span><button type="button" className="text-link" onClick={()=>setShowCompanyCode(true)}>Change</button></div>}
            <label>Email Address<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="User ID" required/></label>
            <label>Password<div className="login-password-wrap"><input type={showPassword ? "text" : "password"} autoComplete={setupMode ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" minLength={setupMode ? 10 : undefined} required/><button type="button" className="password-visibility" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
            {setupMode && <label>Confirm Password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Enter password again" minLength={10} required/></label>}
            {!setupMode && <div className="login-options"><label className="remember-option"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> <span>Remember Me</span></label><button type="button" className="forgot-password-link" onClick={()=>setShowForgotHelp(v=>!v)}>Forgot Password?</button></div>}
            {!setupMode && showForgotHelp && <div className="forgot-help-panel" role="status"><b>Password reset</b><p>For security, your company administrator must reset your password from User Management → Reset Password.</p><button type="button" className="text-link" onClick={()=>setShowForgotHelp(false)}>Close</button></div>}
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button className="auth-submit oracle-login-submit" disabled={busy}>{busy ? (setupMode ? "Creating account..." : "Logging in...") : (setupMode ? "Create Admin Account" : "Login")}</button>
          </form>
          <div className="oracle-login-copyright">Protected company-wise access · Secure 8-hour session</div>
          <button className="login-switch-mode" type="button" onClick={()=>{setScreen(setupMode?"login":"create");setError("");setPassword("");setConfirmPassword("");}}>{setupMode ? "Already have an account? Sign in" : "First-time company setup? Create admin account"}</button>
        </div>
      </section>
    </section>
  </main>;
}
