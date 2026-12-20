import {useCallback,useEffect,useMemo,useState} from "react";
import {AlertCircle,Download,RefreshCw} from "lucide-react";
import {Area,AreaChart,Bar,BarChart,CartesianGrid,Cell,Legend,Pie,PieChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
const API=(import.meta.env.VITE_API_BASE_URL??"").replace(/\/$/,"");
const PALETTE=["#3678d8","#20a58a","#f0b44d","#8b6bd6","#e46b72","#35a9c8","#7e91a8"];
export default function DashboardWorkspace({token,onNavigate}:{token:string;onNavigate:(module:string)=>void}){
 const [data,setData]=useState<any>(null);const [error,setError]=useState("");const [loading,setLoading]=useState(false);const [lastUpdated,setLastUpdated]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const r=await fetch(API+"/api/v1/dashboard/summary",{headers:{Authorization:"Bearer "+token,"Cache-Control":"no-cache"},cache:"no-store"});
   const p=await r.json();if(!r.ok)throw new Error(p?.error?.message??"Dashboard report access unavailable");
   setData(p.data);setLastUpdated(new Date().toLocaleTimeString("en-IN"));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load dashboard");}
  finally{setLoading(false);}
 },[token]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),30000);const onFocus=()=>{if(document.visibilityState==="visible")void load();};window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onFocus);return()=>{window.clearInterval(timer);window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onFocus);};},[load]);
 const stock=useMemo(()=>((data?.stock??[]).map((x:any)=>({name:String(x.category??"Other").replaceAll("_"," "),value:Number(x.quantity??0),amount:Number(x.value??0)})).filter((x:any)=>x.value>0||x.amount>0)),[data]);
 const plan=useMemo(()=>((data?.planVsActual??[]).map((x:any)=>({day:String(x.plan_day).slice(5,10),planned:Number(x.planned),actual:Number(x.actual)}))),[data]);
 const monthly=useMemo(()=>((data?.monthlyPlanVsActual??[]).map((x:any)=>({month:String(x.plan_month).slice(0,7),planned:Number(x.planned),actual:Number(x.actual)}))),[data]);
 const top=(data?.topRmConsumption??[]).map((x:any)=>({...x,quantity:Number(x.quantity)}));
 const topSales=(data?.topSales??[]).map((x:any)=>({...x,sales_value:Number(x.sales_value)}));
 const warehouseStock:any[]=data?.warehouseStock??[];
 const warehouseSeries:string[]=Array.from(new Set<string>(warehouseStock.map((x:any)=>String(x.category??"Other").replaceAll("_"," "))));
 const warehouseChart=Array.from(new Set(warehouseStock.map((x:any)=>String(x.location_name??x.location_code??"Unassigned")) )).map((location:string)=>{const row:any={location};warehouseSeries.forEach(category=>row[category]=warehouseStock.filter((x:any)=>String(x.location_name??x.location_code??"Unassigned")===location&&String(x.category??"Other").replaceAll("_"," ")===category).reduce((n:number,x:any)=>n+Number(x.quantity??0),0));return row;});
 const totalStock=stock.reduce((n:number,x:any)=>n+x.value,0);
 const totalValue=stock.reduce((n:number,x:any)=>n+x.amount,0);
 return <div className="dashboard-live">
  <div className="workspace-toolbar"><div><b>Live company dashboard</b><small style={{display:"block",color:"#8793a5",marginTop:4}}>Company ERP records · Auto refresh every 30 seconds{lastUpdated?" · Updated "+lastUpdated:""}</small></div><div className="workspace-actions"><button className="outline-btn" onClick={()=>window.print()}><Download size={15}/> Print / Save PDF</button><button className="outline-btn" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> {loading?"Updating…":"Refresh"}</button></div></div>
  {error&&<div className="workspace-alert error"><AlertCircle size={16}/>{error}<button className="text-link" onClick={()=>onNavigate("Reports")}>Open reports</button></div>}
  {!data&&!error&&<div className="workspace-empty">Loading company dashboard…</div>}
  {data&&<>
   <div className="kpi-grid">
    <Kpi label="Production this month" value={Number(data.production?.quantity??0).toLocaleString("en-IN")+" pcs"}/>
    <Kpi label="Dispatch this month" value={Number(data.dispatch?.quantity??0).toLocaleString("en-IN")+" pcs"}/>
    <Kpi label="Pending POD / Tasks" value={Number(data.pendingPod??0)+" / "+Number(data.pendingTasks??0)}/>
    <Kpi label="Available stock / value" value={totalStock.toLocaleString("en-IN")+" · "+money(totalValue)}/>
   </div>
   <div className="chart-grid">
    <section className="panel"><div className="panel-head"><div><h3>Category-wise stock report</h3><p>Live available stock quantity by material category</p></div><button className="text-link" onClick={()=>onNavigate("Inventory")}>Open inventory</button></div>
     {stock.length?<><div style={{height:260}}><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stock} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={62} outerRadius={96} paddingAngle={3} label={({name,percent}:any)=>name+" "+(percent*100).toFixed(0)+"%"}>{stock.map((x:any,i:number)=><Cell key={x.name} fill={PALETTE[i%PALETTE.length]}/>)}</Pie><Tooltip formatter={(v:any)=>Number(v).toLocaleString("en-IN")+" qty"}/><Legend/></PieChart></ResponsiveContainer></div><div className="workspace-footnote">Total quantity: {totalStock.toLocaleString("en-IN")} · Stock value: {money(totalValue)}</div></>:<div className="workspace-empty">Category-wise stock will appear after material stock is posted and approved.</div>}
    </section>
    <section className="panel"><div className="panel-head"><div><h3>Warehouse-wise stock graph</h3><p>Category split by warehouse location</p></div></div>
     {warehouseChart.length?<div style={{height:290}}><ResponsiveContainer width="100%" height="100%"><BarChart data={warehouseChart} margin={{top:12,right:12,left:8,bottom:8}}><CartesianGrid strokeDasharray="3 5" vertical={false}/><XAxis dataKey="location"/><YAxis/><Tooltip/><Legend/>{warehouseSeries.map((category:string,i:number)=><Bar key={category} dataKey={category} stackId="stock" fill={PALETTE[i%PALETTE.length]} radius={i===warehouseSeries.length-1?[6,6,0,0]:[0,0,0,0]}/>)}</BarChart></ResponsiveContainer></div>:<div className="workspace-empty">Warehouse-wise stock is not available yet.</div>}
    </section>
   </div>
   <section className="panel"><div className="panel-head"><div><h3>Daily dispatch plan vs actual</h3><p>Daily customer plan compared with posted dispatch · last 30 days</p></div></div><div className="chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={plan}><defs><linearGradient id="livePlan" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3678d8" stopOpacity={0.2}/><stop offset="95%" stopColor="#3678d8" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false}/><XAxis dataKey="day"/><YAxis/><Tooltip/><Legend/><Area type="monotone" dataKey="planned" stroke="#3678d8" fill="url(#livePlan)" strokeWidth={2}/><Area type="monotone" dataKey="actual" stroke="#20a58a" fill="#20a58a22" strokeWidth={2}/></AreaChart></ResponsiveContainer></div></section>
   <section className="panel"><div className="panel-head"><div><h3>Monthly dispatch plan vs actual</h3><p>Monthly planned quantity compared with posted dispatch</p></div></div><div className="chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={monthly}><CartesianGrid strokeDasharray="3 5" vertical={false}/><XAxis dataKey="month"/><YAxis/><Tooltip/><Legend/><Bar dataKey="planned" fill="#3678d8" radius={[6,6,0,0]}/><Bar dataKey="actual" fill="#20a58a" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div></section>
   <div className="lower-grid">
    <section className="panel"><div className="panel-head"><div><h3>Top 10 RM consumption</h3><p>Posted production consumption by material</p></div></div>{top.length?<div style={{height:280}}><ResponsiveContainer width="100%" height="100%"><BarChart data={top} layout="vertical" margin={{left:10,right:20}}><CartesianGrid strokeDasharray="3 5" horizontal={false}/><XAxis type="number"/><YAxis type="category" dataKey="material_code" width={85}/><Tooltip/><Bar dataKey="quantity" radius={[0,8,8,0]}>{top.map((x:any,i:number)=><Cell key={x.material_code} fill={i<3?"#e46b72":i<7?"#f0b44d":"#20a58a"}/>)}</Bar></BarChart></ResponsiveContainer></div>:<div className="workspace-empty">No posted RM consumption records yet.</div>}</section>
    <section className="panel"><div className="panel-head"><div><h3>Stock health</h3><p>Compared with material minimum and reorder levels</p></div><button className="text-link" onClick={()=>onNavigate("Inventory")}>Open inventory</button></div>{!data.stockHealth?<div className="workspace-empty">No stock data available.</div>:<><Health label="Below minimum" value={Number(data.stockHealth.below_minimum??0)+" materials"} count={data.stockHealth.below_minimum} total={data.stockHealth.total_materials} color="#e46b72"/><Health label="At reorder level" value={Number(data.stockHealth.at_reorder??0)+" materials"} count={data.stockHealth.at_reorder} total={data.stockHealth.total_materials} color="#f0b44d"/><Health label="Healthy stock" value={Math.max(0,Number(data.stockHealth.total_materials??0)-Number(data.stockHealth.below_minimum??0)-Number(data.stockHealth.at_reorder??0))+" materials"} count={Math.max(0,Number(data.stockHealth.total_materials??0)-Number(data.stockHealth.below_minimum??0)-Number(data.stockHealth.at_reorder??0))} total={data.stockHealth.total_materials} color="#20a58a"/><div className="workspace-footnote">Total active materials: {data.stockHealth.total_materials}</div></>}</section>
   </div>
   <section className="panel"><div className="panel-head"><div><h3>Top 10 customers by sales</h3><p>Posted dispatch invoice value</p></div><button className="text-link" onClick={()=>onNavigate("Sales")}>Customer sales</button></div>{topSales.length?<div style={{height:300}}><ResponsiveContainer width="100%" height="100%"><BarChart data={topSales} layout="vertical" margin={{left:12,right:24}}><CartesianGrid strokeDasharray="3 5" horizontal={false}/><XAxis type="number"/><YAxis type="category" dataKey="customer_name" width={130}/><Tooltip formatter={(v:any)=>money(Number(v))}/><Bar dataKey="sales_value" fill="#3678d8" radius={[0,8,8,0]}/></BarChart></ResponsiveContainer></div>:<div className="workspace-empty">No invoiced dispatches yet.</div>}</section>
   <section className="panel"><div className="panel-head"><div><h3>Warehouse & category stock details</h3><p>Exact quantities and stock value for each location</p></div></div><div style={{overflowX:"auto"}}><table><thead><tr><th>Category</th><th>Warehouse</th><th>Available Qty</th><th>Stock Value</th></tr></thead><tbody>{warehouseStock.map((x:any,i:number)=><tr key={i}><td><b>{String(x.category||"Uncategorised").replaceAll("_"," ")}</b></td><td>{x.location_name||x.location_code||"Unassigned"}</td><td>{Number(x.quantity).toLocaleString("en-IN")}</td><td>{money(Number(x.value))}</td></tr>)}</tbody></table>{!warehouseStock.length&&<div className="workspace-empty">Warehouse stock data is not available yet.</div>}</div></section>
   <div className="workspace-footnote">Dashboard figures are loaded from this company's saved ERP records. Graphs refresh automatically every 30 seconds and when you return to this tab.</div>
  </>}
 </div>;
}
function Kpi({label,value}:{label:string;value:string}){return <section className="kpi-card"><div className="kpi-top">{label}</div><div className="kpi-value">{value}</div></section>;}
function Health({label,value,count,total,color}:{label:string;value:string;count:any;total:any;color:string}){const width=(Number(total)>0?100*Number(count)/Number(total):0)+"%";return <div className="health-row"><div><span>{label}</span><b>{value}</b></div><div className="progress"><i style={{width,background:color}}/></div></div>;}
function money(v:number){return "₹ "+v.toLocaleString("en-IN",{maximumFractionDigits:0});}
