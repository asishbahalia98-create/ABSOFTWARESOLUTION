import { FormEvent, useEffect, useState } from "react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import App from "./App";

type ModuleAccess = { module_code: string; can_view: boolean };
type Session = { token: string; companyName: string; fullName: string };

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const TOKEN_KEY = "ab_erp_v2_session";

export default function AuthGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [companyCode, setCompanyCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupMode, setSetupMode] = useState(false);
  const [companyName, setCompanyName] = useState("AB SOFTWARE SOLUTION");
  const [fullName, setFullName] = useState("Ashish Bahalia");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [modules, setModules] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function loadAccess(token: string) {
    const headers = { Authorization: `Bearer ${token}` };
    const [profileResponse, accessResponse] = await Promise.all([
      fetch(`${API_BASE}/api/v1/auth/me`, { headers }),
      fetch(`${API_BASE}/api/v1/access/modules`, { headers })
    ]);
    if (!profileResponse.ok || !accessResponse.ok) throw new Error("Session invalid hai. Dobara login kijiye.");
    const profile = await profileResponse.json();
    const access = await accessResponse.json();
    const allowed = (access.data as ModuleAccess[]).filter(item => item.can_view).map(item => item.module_code);
    setModules(allowed);
    setSession({ token, companyName: profile.data.company_name, fullName: profile.data.full_name });
  }

  useEffect(() => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return;
    loadAccess(token).catch(() => {
      sessionStorage.removeItem(TOKEN_KEY);
      setError("Aapka session expire ho gaya. Dobara login kijiye.");
    });
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyCode: companyCode.trim(), email: email.trim(), password })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Login nahi ho paya.");
      sessionStorage.setItem(TOKEN_KEY, result.data.token);
      await loadAccess(result.data.token);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Server se connection nahi ho paya.");
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem(TOKEN_KEY);
    setSession(null);
    setModules([]);
    setPassword("");
  }

  async function createFirstAdmin(event: FormEvent) {
    event.preventDefault();
    if (password.length < 10) { setError("Password kam se kam 10 characters ka hona chahiye."); return; }
    if (password !== confirmPassword) { setError("Password aur confirm password match nahi karte."); return; }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/setup/bootstrap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName, companyCode: companyCode.trim() || "AB001", fullName, email, password })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Admin setup nahi ho paya.");
      sessionStorage.setItem(TOKEN_KEY, result.data.token);
      await loadAccess(result.data.token);
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Server se connection nahi ho paya.");
    } finally { setBusy(false); }
  }


  if (session) return <App allowedModules={modules} onLogout={signOut} userName={session.fullName} companyName={session.companyName} token={session.token} />;

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand"><div className="auth-logo">AB</div><div><b>AB SOFTWARE</b><span>ENTERPRISE RESOURCE PLANNING</span></div></div>
        <div className="auth-icon"><LockKeyhole size={22}/></div>
        <p className="auth-eyebrow">SECURE COMPANY WORKSPACE</p>
        <h1>{setupMode ? "Create company admin" : "Welcome back"}</h1>
        <p className="auth-subtitle">{setupMode ? "Pehla company admin account banaiye. Password aap khud set karenge." : "Apne company account se sign in kijiye."}</p>
        <button type="button" className="auth-setup-toggle auth-setup-toggle-top" onClick={()=>{setSetupMode(!setupMode);setError("");setPassword("");setConfirmPassword("");}}>{setupMode ? "Already have an account? Sign in" : "First time? Create company admin account"}</button>
        <form onSubmit={setupMode ? createFirstAdmin : signIn} className="auth-form">
          {setupMode && <>
            <label>Company Name<input value={companyName} onChange={e=>setCompanyName(e.target.value)} required/></label>
            <label>Admin Full Name<input value={fullName} onChange={e=>setFullName(e.target.value)} required/></label>
          </>}
          <label>Company Code<input autoComplete="organization" value={companyCode} onChange={e=>setCompanyCode(e.target.value)} placeholder="e.g. AB001" required/></label>
          <label>Email Address<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com" required/></label>
          <label>Password<input type="password" autoComplete={setupMode ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={setupMode ? "Minimum 10 characters" : "Enter your password"} minLength={setupMode ? 10 : undefined} required/></label>
          {setupMode && <label>Confirm Password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Password dobara likhiye" minLength={10} required/></label>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="auth-submit" disabled={busy}>{busy ? (setupMode ? "Creating account..." : "Signing in...") : (setupMode ? "Create Admin Account" : "Sign in to ERP")}</button>
        </form>
        <div className="auth-security"><ShieldCheck size={15}/><span>Secure session · Company-wise access · Module permissions</span></div>
        <p className="auth-foot">© 2026 AB Software Solution. All rights reserved.</p>
      </section>
    </main>
  );
}
