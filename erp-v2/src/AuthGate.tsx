import { FormEvent, useEffect, useState } from "react";
import { ShieldCheck, Eye, EyeOff } from "lucide-react";
import App from "./App";
import BrandLogo from "./BrandLogo";

type ModuleAccess = { module_code: string; can_view: boolean };
type Session = { token: string; companyName: string; fullName: string };
type Screen = "login" | "create";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const TOKEN_KEY = "ab_erp_v2_session";
const REMEMBER_KEY = "ab_erp_v2_remember";

function LoginIndustryIllustration() {
  return <svg className="industry-illustration" viewBox="0 0 920 650" role="img" aria-label="Smart manufacturing factory connected to ERP and IT systems">
    <defs>
      <linearGradient id="factoryShell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#244e70"/><stop offset="1" stopColor="#102a43"/></linearGradient>
      <linearGradient id="screenGlow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#37d3df"/><stop offset="1" stopColor="#3d82e8"/></linearGradient>
      <linearGradient id="floorGlow" x1="0" y1="0" x2="1" y2="0"><stop stopColor="#0d2439" stopOpacity="0"/><stop offset=".5" stopColor="#2bb9d0" stopOpacity=".38"/><stop offset="1" stopColor="#0d2439" stopOpacity="0"/></linearGradient>
      <filter id="softGlow"><feGaussianBlur stdDeviation="9"/></filter>
    </defs>
    <ellipse cx="470" cy="560" rx="380" ry="35" fill="#28c2db" opacity=".13" filter="url(#softGlow)"/>
    <path d="M65 550H850" stroke="url(#floorGlow)" strokeWidth="3"/>
    <g opacity=".38" stroke="#2c7598" strokeWidth="1.5" fill="none"><path d="M110 120L280 55L450 120L620 55L810 120"/><path d="M110 120V470M280 55V400M450 120V470M620 55V400M810 120V470"/><path d="M110 210H810M110 320H810M110 430H810"/></g>
    <g transform="translate(95 185)">
      <path d="M0 135L120 60L240 135V325H0Z" fill="url(#factoryShell)" stroke="#4c88a8" strokeWidth="3"/>
      <path d="M120 60V0H165V90" fill="#16344d" stroke="#4c88a8" strokeWidth="3"/>
      <path d="M165 0H200V94" fill="none" stroke="#2b789a" strokeWidth="8"/>
      <path d="M20 165H220M20 225H220" stroke="#396a89" strokeWidth="2"/>
      <g fill="#1c8eae" opacity=".78"><rect x="24" y="180" width="34" height="30" rx="3"/><rect x="72" y="180" width="34" height="30" rx="3"/><rect x="120" y="180" width="34" height="30" rx="3"/><rect x="168" y="180" width="34" height="30" rx="3"/><rect x="24" y="240" width="34" height="30" rx="3"/><rect x="72" y="240" width="34" height="30" rx="3"/><rect x="120" y="240" width="34" height="30" rx="3"/><rect x="168" y="240" width="34" height="30" rx="3"/></g>
      <path d="M0 325H240" stroke="#7bb3ce" strokeWidth="5"/>
    </g>
    <g transform="translate(360 275)">
      <path d="M0 245H330" stroke="#4b87a7" strokeWidth="8" strokeLinecap="round"/>
      <path d="M25 245V265M300 245V265" stroke="#4b87a7" strokeWidth="8"/>
      <rect x="60" y="176" width="66" height="66" rx="7" fill="#1b4665" stroke="#51a6c3" strokeWidth="3"/>
      <rect x="142" y="155" width="66" height="87" rx="7" fill="#1b4665" stroke="#51a6c3" strokeWidth="3"/>
      <rect x="224" y="190" width="66" height="52" rx="7" fill="#1b4665" stroke="#51a6c3" strokeWidth="3"/>
      <path d="M93 176V142L150 118L178 74" stroke="#42c5d4" strokeWidth="12" strokeLinecap="round" fill="none"/>
      <path d="M178 74L220 92L246 58" stroke="#42c5d4" strokeWidth="12" strokeLinecap="round" fill="none"/>
      <circle cx="178" cy="74" r="16" fill="#153b59" stroke="#76e3e8" strokeWidth="5"/>
      <circle cx="246" cy="58" r="12" fill="#153b59" stroke="#76e3e8" strokeWidth="5"/>
      <path d="M246 58L266 78L250 95" stroke="#76e3e8" strokeWidth="7" strokeLinecap="round" fill="none"/>
      <circle cx="93" cy="142" r="13" fill="#153b59" stroke="#76e3e8" strokeWidth="5"/>
    </g>
    <g transform="translate(515 75)">
      <rect width="290" height="165" rx="15" fill="#0b2035" stroke="#4c91b3" strokeWidth="2"/>
      <rect x="16" y="16" width="258" height="24" rx="6" fill="#183d59"/>
      <circle cx="31" cy="28" r="4" fill="#50d4d6"/><circle cx="45" cy="28" r="4" fill="#6da8ed"/><circle cx="59" cy="28" r="4" fill="#e7b65b"/>
      <rect x="18" y="57" width="75" height="87" rx="8" fill="#153a56"/>
      <path d="M31 120V99H43V120M50 120V82H62V120M69 120V68H81V120" fill="none" stroke="url(#screenGlow)" strokeWidth="7" strokeLinecap="round"/>
      <rect x="108" y="57" width="154" height="87" rx="8" fill="#153a56"/>
      <path d="M120 119L143 102L164 108L188 78L211 88L246 66" fill="none" stroke="#55d7d8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M120 126H249" stroke="#396b88" strokeWidth="2"/>
    </g>
    <g transform="translate(650 310)">
      <rect width="178" height="125" rx="13" fill="#0b2035" stroke="#4388a9" strokeWidth="2"/>
      <rect x="14" y="14" width="150" height="16" rx="5" fill="#183d59"/>
      <circle cx="42" cy="78" r="29" fill="none" stroke="#2c5674" strokeWidth="11"/>
      <path d="M42 49A29 29 0 0 1 69 91" fill="none" stroke="#4bd2d4" strokeWidth="11" strokeLinecap="round"/>
      <path d="M92 58H151M92 77H144M92 96H132" stroke="#4b88a9" strokeWidth="6" strokeLinecap="round"/>
    </g>
    <g fill="none" stroke="#43cbd8" strokeWidth="2" opacity=".75"><path d="M333 160C405 90 452 82 515 125"/><path d="M604 240C660 267 700 277 740 310"/><path d="M330 440C410 490 470 490 560 470"/></g>
    <g fill="#70e3e6"><circle cx="333" cy="160" r="5"/><circle cx="515" cy="125" r="5"/><circle cx="604" cy="240" r="5"/><circle cx="740" cy="310" r="5"/><circle cx="330" cy="440" r="5"/><circle cx="560" cy="470" r="5"/></g>
    <g transform="translate(100 505)" opacity=".9"><rect width="190" height="35" rx="17" fill="#143d5a" stroke="#397f9e"/><circle cx="20" cy="17" r="5" fill="#4bd2d4"/><path d="M38 17H166" stroke="#6ca9c4" strokeWidth="3" strokeLinecap="round"/></g>
  </svg>;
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

  return <main className={`auth-screen ab-auth-screen screen-${screen} cinematic-auth-screen`}>
    <section className="cinematic-scene" aria-label="AB Software Solution manufacturing and technology workspace">
      <div className="cinematic-scene-backdrop"/>
      <div className="login-hero-brand"><BrandLogo size={64}/><div><b>AB SOFTWARE SOLUTION</b><span>MANUFACTURING · ERP · IT</span></div></div>
      <div className="login-hero-visual"><LoginIndustryIllustration/></div>
      <div className="login-hero-copy"><span>ONE CONNECTED WORKSPACE</span><h1>Manufacturing, managed intelligently.</h1><p>Inventory, production, quality and dispatch — connected through one secure ERP platform.</p></div>
    </section>
    <section className="login-form-panel cinematic-login-panel">
      <div className="login-form-inner">
        <div className="login-form-brand"><BrandLogo size={88}/><div><b>AB SOFTWARE SOLUTION</b><span>ENTERPRISE RESOURCE PLANNING</span></div></div>
        <div className="login-form-heading">
          <span className="login-kicker">{setupMode ? "COMPANY ONBOARDING" : "SECURE COMPANY WORKSPACE"}</span>
          <h2>{setupMode ? "Create your admin account" : "Let's get started!"}</h2>
          <p>{setupMode ? "Set up your company administrator account." : "Please enter your account details to sign in."}</p>
        </div>
        <form onSubmit={setupMode ? createFirstAdmin : signIn} className="auth-form login-reference-form">
          {setupMode && <><label>Company Name<input value={companyName} onChange={e=>setCompanyName(e.target.value)} required placeholder="AB Software Solution"/></label><label>Admin Full Name<input value={fullName} onChange={e=>setFullName(e.target.value)} required placeholder="Your full name"/></label></>}
          {(setupMode || showCompanyCode || !companyCode) ? <label>Company Code<input autoComplete="organization" value={companyCode} onChange={e=>setCompanyCode(e.target.value)} placeholder="Enter company code" required/></label> : <div className="saved-company-code"><span>Company workspace <b>{companyCode.toUpperCase()}</b></span><button type="button" className="text-link" onClick={()=>setShowCompanyCode(true)}>Change</button></div>}
          <label>Username or Email<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Enter your email address" required/></label>
          <label>Password<div className="login-password-wrap"><input type={showPassword ? "text" : "password"} autoComplete={setupMode ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={setupMode ? "Minimum 10 characters" : "Enter your password"} minLength={setupMode ? 10 : undefined} required/><button type="button" className="password-visibility" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
          {setupMode && <label>Confirm Password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Enter password again" minLength={10} required/></label>}
          {!setupMode && <div className="login-options"><label className="remember-option"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> <span>Remember me</span></label><button type="button" className="forgot-password-link" onClick={()=>setShowForgotHelp(v=>!v)}>Forgot password?</button></div>}
          {!setupMode && showForgotHelp && <div className="forgot-help-panel" role="status"><b>Password reset</b><p>For security, your company administrator must reset your password from <strong>User Management → Reset Password</strong>. Contact your ERP administrator and ask them to issue a new password.</p><button type="button" className="text-link" onClick={()=>setShowForgotHelp(false)}>Close</button></div>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="auth-submit login-reference-submit" disabled={busy}>{busy ? (setupMode ? "Creating account..." : "Signing in...") : (setupMode ? "Create Admin Account" : "Sign In")}</button>
        </form>
        <div className="login-form-meta"><span><ShieldCheck size={15}/> Protected company-wise access · 8-hour secure session</span><span>© 2026 AB Software Solution</span></div>
        <button className="login-switch-mode" type="button" onClick={()=>{setScreen(setupMode?"login":"create");setError("");setPassword("");setConfirmPassword("");}}>{setupMode ? "Already have an account? Sign in" : "First-time company setup? Create admin account"}</button>
        {!setupMode && <p className="login-reset-note">Failed sign-in? Check your company code, email and password. Your account access is company-scoped.</p>}
      </div>
    </section>
  </main>;
}
