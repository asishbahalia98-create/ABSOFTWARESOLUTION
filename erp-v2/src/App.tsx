import { useMemo, useState } from "react";
import UserManagement from "./UserManagement";
import InventoryWorkspace from "./InventoryWorkspace";
import ProductionWorkspace from "./ProductionWorkspace";
import OperationsWorkspace from "./OperationsWorkspace";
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
  { label: "Purchase", icon: ShoppingCart, group: "Operations" },
  { label: "Production", icon: Factory, group: "Operations" },
  { label: "Sales", icon: Wallet, group: "Commercial" },
  { label: "Dispatch & POD", icon: Truck, group: "Commercial" },
  { label: "Quality Control", icon: ShieldCheck, group: "Operations" },
  { label: "Machines", icon: Wrench, group: "Operations" },
  { label: "Finance & Accounts", icon: Wallet, group: "Finance" },
  { label: "Reports", icon: FileBarChart, group: "Insights" },
  { label: "Daily Tasks", icon: ClipboardList, group: "Workspace" },
  { label: "Masters", icon: Layers3, group: "Administration" },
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
  "Dashboard":"dashboard","Inventory":"inventory","Purchase":"purchase","Production":"production",
  "Sales":"sales","Dispatch & POD":"dispatch","Quality Control":"quality","Machines":"machines",
  "Finance & Accounts":"finance","Reports":"reports","Daily Tasks":"tasks","Masters":"masters",
  "User Management":"user_management","Company Settings":"company_settings"
};

export default function App({ allowedModules, onLogout, userName, companyName, token }: { allowedModules: string[]; onLogout: () => void; userName: string; companyName: string; token: string }) {
  const visibleModules = modules.filter(m => allowedModules.includes(moduleCodeByLabel[m.label]));
  const initialModule = visibleModules.some(m => m.label === "Dashboard") ? "Dashboard" : (visibleModules[0]?.label ?? "Dashboard");
  const [active, setActive] = useState(initialModule);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("EN");
  const [showPermissionDemo, setShowPermissionDemo] = useState(false);
  const [allowed, setAllowed] = useState<string[]>(["Dashboard", "Inventory", "Production", "Reports"]);
  const filtered = useMemo(() => visibleModules.filter(m => m.label.toLowerCase().includes(search.toLowerCase())), [search, allowedModules.join("|")]);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">AB</div>
          <div><strong>AB SOFTWARE</strong><span>ENTERPRISE ERP</span></div>
          <button className="icon-btn mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="company-switch"><div className="company-icon">AB</div><div><b>{companyName}</b><small>Company workspace</small></div><ChevronDown size={15}/></div>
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
          <div className="top-actions"><div className="search-global"><Search size={16}/><input placeholder="Search anything..."/></div><button className="language" onClick={() => setLanguage(language === "EN" ? "HI" : "EN")}>{language} <ChevronDown size={13}/></button><button className="outline-btn" onClick={onLogout}>Log out</button></div>
        </header>

        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">MANUFACTURING INTELLIGENCE</div><h1>{active === "Dashboard" ? "Business overview" : active}</h1><p>Monitor inventory, production and dispatch performance.</p></div><div className="heading-actions"><button className="outline-btn"><FileText size={16}/> Export report</button>{allowedModules.includes("user_management") && <button className="primary-btn" onClick={() => setActive("User Management")}><Users size={16}/> Manage users</button>}</div></div>
          {active === "Dashboard" && <div className="demo-banner"><span className="demo-dot"/> Preview workspace · Sample figures only · Dashboard live reporting is not connected yet</div>}

          {active === "User Management" ? <UserManagement token={token} /> : active === "Inventory" || active === "Purchase" ? <InventoryWorkspace token={token} mode={active} /> : active === "Production" ? <ProductionWorkspace token={token} /> : ["Dispatch & POD","Daily Tasks","Quality Control","Machines","Sales","Reports"].includes(active) ? <OperationsWorkspace token={token} mode={active} /> : active === "Dashboard" ? <>
            <div className="kpi-grid">
              <Kpi title="Total inventory value" value="₹ 42.8L" change="+8.4%" icon={Package} tone="blue" note="vs previous month"/>
              <Kpi title="Production this month" value="28,460" suffix=" pcs" change="+12.6%" icon={Factory} tone="green" note="vs previous month"/>
              <Kpi title="Dispatch this month" value="24,890" suffix=" pcs" change="+6.2%" icon={Truck} tone="purple" note="vs previous month"/>
              <Kpi title="Pending POD" value="18" change="Needs follow-up" icon={FileText} tone="amber" note="delivery confirmations"/>
            </div>
            <div className="chart-grid">
              <section className="panel trend-panel"><div className="panel-head"><div><h3>Production vs dispatch</h3><p>Weekly output and dispatch trend · sample data</p></div><button className="select-pill">This week <ChevronDown size={13}/></button></div><div className="legend"><span><i className="blue-key"/> Production</span><span><i className="green-key"/> Dispatch</span></div><div className="chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend} margin={{top:8,right:8,left:-18,bottom:0}}><defs><linearGradient id="prodFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3678d8" stopOpacity={0.18}/><stop offset="95%" stopColor="#3678d8" stopOpacity={0}/></linearGradient><linearGradient id="dispatchFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#20a58a" stopOpacity={0.16}/><stop offset="95%" stopColor="#20a58a" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf1f6"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:"#8b96a8",fontSize:12}}/><YAxis axisLine={false} tickLine={false} tick={{fill:"#8b96a8",fontSize:11}}/><Tooltip/><Area type="monotone" dataKey="production" stroke="#3678d8" strokeWidth={2.5} fill="url(#prodFill)"/><Area type="monotone" dataKey="dispatch" stroke="#20a58a" strokeWidth={2.5} fill="url(#dispatchFill)"/></AreaChart></ResponsiveContainer></div></section>
              <section className="panel stock-panel"><div className="panel-head"><div><h3>Inventory composition</h3><p>Stock category distribution · sample data</p></div><button className="more-btn">•••</button></div><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stock} dataKey="value" nameKey="name" innerRadius={67} outerRadius={91} paddingAngle={4} cornerRadius={6} stroke="none">{stock.map(s=><Cell key={s.name} fill={s.color}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer><div className="donut-center"><strong>100%</strong><span>Stock mix</span></div></div><div className="stock-legend">{stock.map(s=><div key={s.name}><span><i style={{background:s.color}}/>{s.name}</span><b>{s.value}%</b></div>)}</div></section>
            </div>
            <div className="lower-grid"><section className="panel"><div className="panel-head"><div><h3>Stock health</h3><p>Inventory status overview · sample data</p></div><button className="text-link" onClick={() => setActive("Inventory")}>View inventory →</button></div><div className="health-list"><Health label="Healthy stock" value="72%" width="72%" color="#20a58a"/><Health label="Near reorder level" value="19%" width="19%" color="#f0b44d"/><Health label="Below minimum" value="9%" width="9%" color="#e46b72"/></div></section><section className="panel activity-panel"><div className="panel-head"><div><h3>Quick actions</h3><p>Common operations</p></div></div><div className="quick-actions"><Quick label="Create GRN" icon={Package} onClick={()=>setActive("Purchase")}/><Quick label="Production entry" icon={Factory} onClick={()=>setActive("Production")}/><Quick label="New dispatch" icon={Truck} onClick={()=>setActive("Dispatch & POD")}/><Quick label="View reports" icon={ChartNoAxesCombined} onClick={()=>setActive("Reports")}/></div></section></div>
            <section className="panel table-panel"><div className="panel-head"><div><h3>Recent operations</h3><p>Illustrative activity feed · sample data</p></div><button className="text-link" onClick={()=>setActive("Reports")}>View all →</button></div><div className="table-scroll"><table><thead><tr><th>Reference</th><th>Module</th><th>Date</th><th>Quantity</th><th>Status</th></tr></thead><tbody><tr><td><b>GRN-26041</b></td><td>Purchase</td><td>20 Dec 2026</td><td>1,250 KG</td><td><span className="status accepted">Accepted</span></td></tr><tr><td><b>PROD-26088</b></td><td>Production</td><td>20 Dec 2026</td><td>3,600 PCS</td><td><span className="status completed">Completed</span></td></tr><tr><td><b>DSP-26029</b></td><td>Dispatch</td><td>19 Dec 2026</td><td>2,400 PCS</td><td><span className="status pending">POD pending</span></td></tr></tbody></table></div></section>
          </> : <section className="panel module-placeholder"><div className="placeholder-icon"><Layers3 size={25}/></div><h2>{active}</h2><p>This module is included in the approved ERP scope. Its forms, validations, database connection and workflow are part of the upcoming implementation stages.</p><div className="placeholder-tags"><span>Company scoped</span><span>Role permissions</span><span>Audit trail</span></div></section>}
          <footer>© 2026 AB Software Solution. All rights reserved. <span>ERP V2 · Development preview</span></footer>
        </div>
      </main>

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