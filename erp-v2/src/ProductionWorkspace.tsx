import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertCircle, Factory, RefreshCw } from "lucide-react";

type Material={id:string;material_code:string;material_name:string;category:string;unit:string;available_stock:string};
type Line={materialId:string;quantity:string};
type OutputLine={materialId:string;lotNumber:string;quantity:string};
type Production={id:string;production_number:string;production_date:string;shift:string|null;machine_name:string|null;supervisor_name:string|null;status:string;outputs:any[];consumptions:any[]};
const API=(import.meta.env.VITE_API_BASE_URL??"").replace(/\/$/,"");
export default function ProductionWorkspace({token}:{token:string}){
 const [materials,setMaterials]=useState<Material[]>([]);const [records,setRecords]=useState<Production[]>([]);
 const [consumptions,setConsumptions]=useState<Line[]>([{materialId:"",quantity:""}]);
 const [outputs,setOutputs]=useState<OutputLine[]>([{materialId:"",lotNumber:"",quantity:""}]);
 const [form,setForm]=useState({productionNumber:"",productionDate:new Date().toISOString().slice(0,10),shift:"",machineName:"",supervisorName:"",remarks:""});
 const [loading,setLoading]=useState(false);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const request=useCallback(async(path:string,init:RequestInit={})=>{const r=await fetch(API+"/api/v1"+path,{...init,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token}});const p=await r.json().catch(()=>({}));if(!r.ok)throw new Error(p?.error?.message??"Request failed ("+r.status+")");return p.data;},[token]);
 const load=useCallback(async()=>{setLoading(true);setError("");try{const [m,p]=await Promise.all([request("/production/materials"),request("/production")]);setMaterials(m??[]);setRecords(p??[]);}catch(e){setError(e instanceof Error?e.message:"Production data load failed");}finally{setLoading(false);}},[request]);
 useEffect(()=>{void load();},[load]);
 const rm=materials.filter(m=>m.category!=="finished_good");const fg=materials.filter(m=>m.category==="finished_good");
 const updateRm=(i:number,k:keyof Line,v:string)=>setConsumptions(old=>old.map((x,n)=>n===i?{...x,[k]:v}:x));
 const updateFg=(i:number,k:keyof OutputLine,v:string)=>setOutputs(old=>old.map((x,n)=>n===i?{...x,[k]:v}:x));
 async function submit(e:FormEvent){e.preventDefault();setSaving(true);setError("");setNotice("");try{const p=await request("/production",{method:"POST",body:JSON.stringify({...form,shift:form.shift||null,machineName:form.machineName||null,supervisorName:form.supervisorName||null,remarks:form.remarks||null,consumptions:consumptions.map(x=>({...x,quantity:Number(x.quantity)})),outputs:outputs.map(x=>({...x,quantity:Number(x.quantity)}))})});setNotice("Production posted. RM FIFO consumption "+(p.consumed??[]).map((x:any)=>x.lotNumber+" ("+x.quantity+")").join(", ")+"; FG lots created "+(p.outputs??[]).map((x:any)=>x.lotNumber).join(", ")+".");setForm({productionNumber:"",productionDate:new Date().toISOString().slice(0,10),shift:"",machineName:"",supervisorName:"",remarks:""});setConsumptions([{materialId:"",quantity:""}]);setOutputs([{materialId:"",lotNumber:"",quantity:""}]);await load();}catch(e){setError(e instanceof Error?e.message:"Unable to post production");}finally{setSaving(false);}}
 return <section className="workspace-panel">
  <div className="workspace-toolbar"><div><b>Production Entry</b><small style={{display:"block",color:"#7b8798",marginTop:4}}>RM consumption with FIFO lot traceability · Finished goods lot receipt</small></div><div className="workspace-actions"><button className="outline-btn" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div></div>
  {error&&<div className="workspace-alert error"><AlertCircle size={16}/>{error}</div>}{notice&&<div className="workspace-alert success">{notice}</div>}
  <form className="workspace-form" onSubmit={submit}><h3>New production batch</h3><div className="form-grid">
   <Field label="Production number"><input required maxLength={60} value={form.productionNumber} onChange={e=>setForm({...form,productionNumber:e.target.value})}/></Field>
   <Field label="Production date"><input required type="date" value={form.productionDate} onChange={e=>setForm({...form,productionDate:e.target.value})}/></Field>
   <Field label="Shift"><select value={form.shift} onChange={e=>setForm({...form,shift:e.target.value})}><option value="">Select shift</option><option>General</option><option>A</option><option>B</option><option>C</option></select></Field>
   <Field label="Machine / line"><input value={form.machineName} onChange={e=>setForm({...form,machineName:e.target.value})}/></Field>
   <Field label="Supervisor"><input value={form.supervisorName} onChange={e=>setForm({...form,supervisorName:e.target.value})}/></Field>
   <Field label="Remarks"><input value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})}/></Field>
  </div>
  <div className="grn-lines-head"><b>Raw material consumption</b><button type="button" className="text-link" onClick={()=>setConsumptions(old=>[...old,{materialId:"",quantity:""}])}>+ Add RM</button></div>
  {consumptions.map((x,i)=><div className="grn-line" key={i}><Field label="Material"><select required value={x.materialId} onChange={e=>updateRm(i,"materialId",e.target.value)}><option value="">Select RM</option>{rm.map(m=><option key={m.id} value={m.id}>{m.material_code} · {m.material_name} (Stock: {m.available_stock} {m.unit})</option>)}</select></Field><Field label="Consumed quantity"><input required type="number" min="0.001" step="0.001" value={x.quantity} onChange={e=>updateRm(i,"quantity",e.target.value)}/></Field>{consumptions.length>1&&<button type="button" className="remove-line" onClick={()=>setConsumptions(old=>old.filter((_,n)=>n!==i))}>Remove</button>}</div>)}
  <div className="grn-lines-head"><b>Finished goods output / lot</b><button type="button" className="text-link" onClick={()=>setOutputs(old=>[...old,{materialId:"",lotNumber:"",quantity:""}])}>+ Add FG</button></div>
  {outputs.map((x,i)=><div className="grn-line" key={i}><Field label="Finished good"><select required value={x.materialId} onChange={e=>updateFg(i,"materialId",e.target.value)}><option value="">Select FG material</option>{fg.map(m=><option key={m.id} value={m.id}>{m.material_code} · {m.material_name}</option>)}</select></Field><Field label="FG lot number"><input required maxLength={80} value={x.lotNumber} onChange={e=>updateFg(i,"lotNumber",e.target.value)}/></Field><Field label="Produced quantity"><input required type="number" min="0.001" step="0.001" value={x.quantity} onChange={e=>updateFg(i,"quantity",e.target.value)}/></Field>{outputs.length>1&&<button type="button" className="remove-line" onClick={()=>setOutputs(old=>old.filter((_,n)=>n!==i))}>Remove</button>}</div>)}
  <p className="workspace-footnote">Posting deducts RM from oldest available FIFO lots and creates a new FG stock lot with a production ledger entry. If any RM stock is insufficient, the complete batch is rolled back.</p>
  <button className="primary-btn" type="submit" disabled={saving}>{saving?"Posting…":"Post production & update FG stock"}</button>
  </form>
  <div className="workspace-table"><div className="grn-lines-head"><b>Production history</b><span>{records.length} records</span></div><table><thead><tr><th>Production no.</th><th>Date</th><th>RM consumed</th><th>FG output / lot</th><th>Status</th></tr></thead><tbody>{records.map(p=><tr key={p.id}><td><b>{p.production_number}</b></td><td>{p.production_date}</td><td>{(p.consumptions??[]).map((x:any)=>x.materialCode+" · "+x.quantity+" ("+x.lotNumber+")").join(", ")}</td><td>{(p.outputs??[]).map((x:any)=>x.materialCode+" · "+x.quantity+" ("+x.lotNumber+")").join(", ")}</td><td><span className="status accepted">{p.status}</span></td></tr>)}</tbody></table>{!records.length&&!loading&&<div className="workspace-empty"><Factory/>No production entries yet.</div>}{loading&&<div className="workspace-empty">Loading production records…</div>}</div>
 </section>;
}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="field"><span>{label}</span>{children}</label>;}
