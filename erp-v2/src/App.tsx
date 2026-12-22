import { lazy, Suspense, useEffect, useMemo, useState } from "react";
const UserManagement = lazy(() => import("./UserManagement"));
const InventoryWorkspace = lazy(() => import("./InventoryWorkspace"));
const PurchaseOrderWorkspace = lazy(() => import("./PurchaseStockWorkspaces").then(m => ({default:m.PurchaseOrderWorkspace})));
const StockAdjustmentWorkspace = lazy(() => import("./PurchaseStockWorkspaces").then(m => ({default:m.StockAdjustmentWorkspace})));
const ProductionWorkspace = lazy(() => import("./ProductionWorkspace"));
const OperationsWorkspace = lazy(() => import("./OperationsWorkspace"));
const DashboardWorkspace = lazy(() => import("./DashboardWorkspace"));
const FinishedGoodsWorkspace = lazy(() => import("./FinishedGoodsWorkspace"));
const PPCWorkspace = lazy(() => import("./PPCWorkspace"));
const BillingWorkspace = lazy(() => import("./BillingWorkspace"));
const ApprovalWorkspace = lazy(() => import("./ApprovalWorkspace"));
const NotificationCenter = lazy(() => import("./NotificationCenter"));
import BrandLogo from "./BrandLogo";
import { currentLanguageLabel, toggleLanguage } from "./i18n";
const API=(import.meta.env.VITE_API_BASE_URL??"").replace(/\/$/,"");
import {
  Activity, Boxes, Building2, ChartNoAxesCombined, ChevronDown, ClipboardList,
  Factory, FileBarChart, FileText, Gauge, Layers3, Menu, Package, Search,
  Settings2, ShieldCheck, ShoppingCart, Truck, Users, Wallet, Wrench, X
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis
} from "recharts";

type Module = { label: string; icon: typeof Gauge; group: string };
const modules: Module[] = [
  { label: "Dashboard", icon: Gauge, group: "Workspace" },
  { label: "Inventory", icon: Boxes, group: "Operations" },
  { label: "Finished Goods", icon: Package, group: "Operations" },
  { label: "Purchase", icon: ShoppingCart, group: "Operations" },
  { label: "Purchase Orders", icon: ShoppingCart, group: "Operations" },
  { label: "Stock Adjustments", icon: Boxes, group: "Operations" },
  { label: "Production", icon: Factory, group: "Operations" },
  { label: "PPC", icon: ClipboardList, group: "Operations" },
  { label: "Sales", icon: Wallet, group: "Commercial" },
  { label: "Dispatch & POD", icon: Truck, group: "Commercial" },
  { label: "Quality Control", icon: ShieldCheck, group: "Operations" },
  { label: "Machines", icon: Wrench, group: "Operations" },
  { label: "Finance & Accounts", icon: Wallet, group: "Finance" },
  { label: "Invoicing", icon: FileText, group: "Finance" },
  { label: "Reports", icon: FileBarChart, group: "Insights" },
  { label: "Daily Tasks", icon: ClipboardList, group: "Workspace" },
  { label: "Approvals & Activity", icon: ShieldCheck, group: "Workspace" },
  { label: "User Management", icon: Users, group: "Administration" },
  { label: "Company Settings", icon: Building2, group: "Administration" }
];
const trend = [
  { day: "Mon", production: 820, dispatch: 680 },
  { day: "Tue", production: 940, dispatch: 760 },
  { day: "Wed", production: 880, dispatch: 810 },
  { day: "Thu", production: 1120, dispatch: 920 },
  { day: "Fri", production: 1050, dispatch: 980 },
  { day: "Sat", production: 1240, dispatch: 1080 },
  { day: "Sun", production: 990, dispatch: 900 }
];
const stock = [
  { name: "Raw material", value: 58, color: "#3678d8" },
  { name: "Finished goods", value: 27, color: "#20a58a" },
  { name: "Bought-out", value: 15, color: "#f0b44d" }
];

const moduleCodeByLabel: Record<string, string> = {
  "Dashboard":"dashboard","Inventory":"inventory","Finished Goods":"inventory","Stock Adjustments":"inventory","Purchase":"purchase","Purchase Orders":"purchase","Production":"production","PPC":"ppc",
  "Sales":"sales","Dispatch & POD":"dispatch","Quality Control":"quality","Machines":"machines",
  "Finance & Accounts":"finance","Invoicing":"finance","Reports":"reports","Daily Tasks":"tasks","Approvals & Activity":"approvals",
  "User Management":"user_management","Company Settings":"company_settings"
};

export default function App({ allowedModules, onLogout, userName, companyName, token }: { allowedModules: string[]; onLogout: () => void; userName: string; companyName: string; token: string }) {
  const [billingEnabled,setBillingEnabled]=useState(false);
  const [passwordModal,setPasswordModal]=useState(false);
  const [currentPassword,setCurrentPassword]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [confirmNewPassword,setConfirmNewPassword]=useState("");
  const [passwordMessage,setPasswordMessage]=useState("");
  const [passwordError,setPasswordError]=useState("");
  const [passwordSaving,setPasswordSaving]=useState(false);
  useEffect(()=>{fetch(API+"/api/v1/billing/features",{headers:{Authorization:"Bearer "+token}}).then(r=>r.ok?r.json():null).then(p=>setBillingEnabled(!!p?.data?.invoice_enabled)).catch(()=>setBillingEnabled(false));},[token]);
  async function changeOwnPassword(event: React.FormEvent) {
    event.preventDefault(); setPasswordError(""); setPasswordMessage("");
    if (newPassword.length < 10) { setPasswordError("New password must contain at least 10 characters."); return; }
    if (newPassword !== confirmNewPassword) { setPasswordError("New password and confirmation do not match."); return; }
    setPasswordSaving(true);
    try {
      const response = await fetch(API + "/api/v1/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ currentPassword, newPassword }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Password could not be changed.");
      setPasswordMessage("Password updated successfully.");
      setCurrentPassword(""); setNewPassword(""); setConfirmNewPassword("");
    } catch (e) { setPasswordError(e instanceof Error ? e.message : "Password change failed"); }
    finally { setPasswordSaving(false); }
  }
  const visibleModules = modules.filter(m => allowedModules.includes(moduleCodeByLabel[m.label]) && (m.label!=="Invoicing" || billingEnabled));
  const initialModule = visibleModules.some(m => m.label === "Dashboard") ? "Dashboard" : (visibleModules[0]?.label ?? "Dashboard");
  const [active, setActive] = useState(initialModule);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [globalQuery, setGlobalQuery] = useState("");
  const [globalResults, setGlobalResults] = useState<Array<{id:string;module:string;moduleLabel:string;label:string;reference:string;status:string|null}>>([]);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchLoading, setGlobalSearchLoading] = useState(false);
  useEffect(() => {
    const query = globalQuery.trim();
    if (query.length < 2) { setGlobalResults([]); setGlobalSearchLoading(false); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setGlobalSearchLoading(true);
      try {
        const response = await fetch(API + "/api/v1/search?q=" + encodeURIComponent(query), { headers: { Authorization: "Bearer " + token }, signal: controller.signal });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message || "Search unavailable");
        setGlobalResults(Array.isArray(payload.data) ? payload.data : []);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) setGlobalResults([]);
      } finally { if (!controller.signal.aborted) setGlobalSearchLoading(false); }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [globalQuery, token]);
  const globalMatches = useMemo(() => visibleModules.filter(m => m.label.toLowerCase().includes(search.toLowerCase())), [search, allowedModules.join("|")]);
  const [showPermissionDemo, setShowPermissionDemo] = useState(false);
  const [allowed, setAllowed] = useState<string[]>(["Dashboard", "Inventory", "Production", "Reports"]);
  const filtered = useMemo(() => visibleModules.filter(m => m.label.toLowerCase().includes(search.toLowerCase())), [search, allowedModules.join("|")]);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <BrandLogo size={42} className="brand-mark-svg"/>
          <div><strong>AB SOFTWARE SOLUTION</strong><span>ENTERPRISE RESOURCE PLANNING</span></div>
          <button className="icon-btn mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="company-switch"><BrandLogo size={30} className="company-switch-logo"/><div><b>{companyName}</b><small>Company workspace</small></div><ChevronDown size={15}/></div>
        <div className="nav-search"><Search size={15}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search modules"/></div>
        <nav>
          {["Workspace", "Operations", "Commercial", "Finance", "Insights", "Administration"].map(group => {
            const items = filtered.filter(m => m.group === group);
            if (!items.length) return null;
            return <section className="nav-group" key={group}><p>{group}</p>{items.map(item => {
              const Icon = item.icon;
              return <button key={item.label} className={`nav-item ${active === item.label ? "selected" : ""}`} onClick={() => {setActive(item.label);setSidebarOpen(false);}}>
                <Icon size={17}/><span>{item.label}</span>{item.label === "Reports" && <i className="nav-dot"/>}
              </button>;
            })}</section>;
          })}
        </nav>
        <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><Activity size={17}/></div><b>ERP workspace</b><span>Manufacturing operations in one place.</span></div><div className="profile"><div className="avatar">AA</div><div><b>{userName}</b><small>Signed-in account</small></div><Settings2 size={17}/></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="top-left"><button className="icon-btn mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu/></button><div className="crumb">Workspace <span>/</span> <b>{active}</b></div></div>
          <div className="topbar-company-brand"><BrandLogo size={34}/><div><b>AB SOFTWARE SOLUTION</b><span>{companyName || "Company Workspace"}</span></div></div>
          <div className="top-actions"><div className="global-search-wrap"><div className="search-global"><Search size={16}/><input value={globalQuery} onFocus={()=>setGlobalSearchOpen(true)} onBlur={()=>setGlobalSearchOpen(false)} onChange={e=>{setGlobalQuery(e.target.value);setGlobalSearchOpen(true);}} onKeyDown={e=>{if(e.key==="Escape")setGlobalSearchOpen(false);if(e.key==="Enter"&&globalResults[0]){const match=globalResults[0];const moduleLabel=modules.find(m=>moduleCodeByLabel[m.label]===match.module)?.label;if(moduleLabel)setActive(moduleLabel);setGlobalSearchOpen(false);setGlobalQuery("");setSidebarOpen(false);}}} placeholder="Search all company records…"/></div>{globalSearchOpen&&globalQuery.trim().length>=2&&<div className="global-search-results" role="listbox">{globalSearchLoading?<div className="global-search-empty">Searching company records…</div>:globalResults.length?globalResults.map((item,index)=><button type="button" className="global-search-result" key={item.module+":"+item.id+":"+index} onMouseDown={e=>e.preventDefault()} onClick={()=>{const moduleLabel=modules.find(m=>moduleCodeByLabel[m.label]===item.module)?.label;if(moduleLabel)setActive(moduleLabel);setGlobalSearchOpen(false);setGlobalQuery("");setSidebarOpen(false);}}><span><b>{item.label}</b><small>{item.moduleLabel} · {item.reference}</small></span>{item.status&&<i>{item.status}</i>}</button>):<div className="global-search-empty">No matching records found.</div>}</div>}</div><Suspense fallback={<span className="notification-loading" aria-hidden="true"/>}><NotificationCenter token={token}/></Suspense><button type="button" className="language-toggle" onClick={toggleLanguage} title="Switch English / Roman Hindi" aria-label="Switch application language">{currentLanguageLabel()}</button><button className="outline-btn" onClick={()=>{setPasswordModal(true);setPasswordError("");setPasswordMessage("");}}>Change password</button><button className="outline-btn" onClick={onLogout}>Log out</button></div>
        </header>

        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">MANUFACTURING INTELLIGENCE</div><h1>{active === "Dashboard" ? "Business overview" : active}</h1><p>Monitor inventory, production and dispatch performance.</p></div><div className="heading-actions"><button className="outline-btn" onClick={()=>window.print()}><FileText size={16}/> Export / Print PDF</button></div></div>
          

          <Suspense fallback={<section className="panel workspace-loading" role="status">Loading workspace…</section>}>
          {active === "Purchase Orders" ? <PurchaseOrderWorkspace token={token} /> : active === "Stock Adjustments" ? <StockAdjustmentWorkspace token={token} /> : active === "Invoicing" ? <BillingWorkspace token={token} /> : active === "Approvals & Activity" ? <ApprovalWorkspace token={token} /> : active === "User Management" ? <UserManagement token={token} /> : active === "Finished Goods" ? <FinishedGoodsWorkspace token={token} onNavigate={setActive} /> : active === "Inventory" || active === "Purchase" ? <InventoryWorkspace token={token} mode={active} /> : active === "Production" ? <><PPCWorkspace token={token} initialTab="Production Entry" /><ProductionWorkspace token={token} hideEntry /></> : active === "PPC" ? <PPCWorkspace token={token} /> : ["Dispatch & POD","Daily Tasks","Quality Control","Machines","Sales","Finance & Accounts","Reports","Masters","Company Settings"].includes(active) ? <OperationsWorkspace token={token} mode={active} companyName={companyName} userName={userName} /> : active === "Dashboard" ? <DashboardWorkspace token={token} companyName={companyName} userName={userName} onNavigate={setActive} /> : <section className="panel module-placeholder"><div className="placeholder-icon"><Layers3 size={25}/></div><h2>{active}</h2><p>This module is included in the approved ERP scope. Its forms, validations, database connection and workflow are part of the upcoming implementation stages.</p><div className="placeholder-tags"><span>Company scoped</span><span>Role permissions</span><span>Audit trail</span></div></section>}
          </Suspense>
          <footer>© 2026 AB Software Solution. All rights reserved. <span>ERP V2 · Company Workspace</span></footer>
        </div>
      </main>

      {passwordModal && <div className="modal-backdrop" onClick={()=>setPasswordModal(false)}><section className="permission-modal" role="dialog" aria-modal="true" aria-labelledby="change-password-title" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">ACCOUNT SECURITY</div><h2 id="change-password-title">Change password</h2><p>Verify your current password and set a new password.</p></div><button type="button" className="icon-btn" onClick={()=>setPasswordModal(false)}><X/></button></div>{passwordError&&<p role="alert" className="form-error">{passwordError}</p>}{passwordMessage&&<p role="status" className="form-success">{passwordMessage}</p>}<form className="auth-form" onSubmit={changeOwnPassword}><label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} required/></label><label>New password<input type="password" autoComplete="new-password" minLength={10} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required/></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength={10} value={confirmNewPassword} onChange={e=>setConfirmNewPassword(e.target.value)} required/></label><div className="modal-foot"><button type="button" className="outline-btn" onClick={()=>setPasswordModal(false)}>Close</button><button className="primary-btn" disabled={passwordSaving}>{passwordSaving?"Saving…":"Update password"}</button></div></form></section></div>}
      {showPermissionDemo && <div className="modal-backdrop" onClick={()=>setShowPermissionDemo(false)}><div className="permission-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">ACCESS CONTROL</div><h2>Sub-user module access</h2><p>Illustrative permission setup for a company sub-user.</p></div><button className="icon-btn" onClick={()=>setShowPermissionDemo(false)}><X/></button></div><div className="permission-note">Only selected modules will appear for this user. API-level enforcement is required before production use.</div><div className="permission-list">{modules.filter(m=>m.label!=="User Management"&&m.label!=="Company Settings").map(m=><label key={m.label}><span>{m.label}</span><input type="checkbox" checked={allowed.includes(m.label)} onChange={e=>setAllowed(old=>e.target.checked?[...old,m.label]:old.filter(x=>x!==m.label))}/></label>)}</div><div className="modal-foot"><span>{allowed.length} modules selected</span><button className="primary-btn" onClick={()=>setShowPermissionDemo(false)}>Close preview</button></div></div></div>}
    </div>
  );
}

function Kpi({title,value,suffix="",change,icon:Icon,tone,note}:{title:string;value:string;suffix?:string;change:string;icon:typeof Gauge;tone:string;note:string}) {
  return <section className="kpi-card"><div className="kpi-top"><span>{title}</span><div className={`kpi-icon ${tone}`}><Icon size={18}/></div></div><div className="kpi-value">{value}<small>{suffix}</small></div><div className="kpi-foot"><b className={tone==="amber"?"neutral-change":"positive-change"}>{change}</b><span>{note}</span></div></section>;
}
function Health({label,value,width,color}:{label:string;value:string;width:string;color:string}) {
  return <div className="health-row"><div><span>{label}</span><b>{value}</b></div><div className="progress"><i style={{width,background:color}}/></div></div>;
}
function Quick({label,icon:Icon,onClick}:{label:string;icon:typeof Gauge;onClick:()=>void}) {
  return <button className="quick-action" onClick={onClick}><span><Icon size={18}/></span><b>{label}</b></button>;
}