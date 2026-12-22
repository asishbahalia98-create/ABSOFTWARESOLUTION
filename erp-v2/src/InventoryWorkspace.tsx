import { useCallback, useEffect, useMemo, useState, useRef, type FormEvent, type ReactNode } from "react";
import { AlertCircle, Boxes, ClipboardList, Plus, RefreshCw, Truck } from "lucide-react";
import QRCode from "qrcode";

type Material = { id:string; material_code:string; material_name:string; category:string; unit:string; minimum_stock:string; maximum_stock:string|null; reorder_level:string; status:string };
type Supplier = { id:string; supplier_code:string; supplier_name:string; gstin:string|null; phone:string|null; email:string|null; address:string|null; status:string };
type GrnLine = { lineId:string; materialCode:string; materialName:string; lotNumber:string; quantity:number|string; unitCost:number|string };
type Grn = { id:string; grn_number:string; grn_date:string; po_number?:string|null; supplier_code:string; supplier_name:string; status:string; lines:GrnLine[] };
type OpeningEntry={id:string;reference_no:string;stock_date:string;status:string;remarks:string|null;lines:any[]};
type Issue = { id:string; issue_number:string; issue_date:string; issue_to:string; machine_code?:string|null; machine_name?:string|null; status:string; lines:{lineId:string;materialCode:string;materialName:string;unit:string;lotNumber:string;quantity:number|string;unitCost:number|string}[] };
type ModuleAccess = { module_code:string; can_create:boolean };
type StockLot = { material_id:string; material_code:string; material_name:string; unit:string; lot_id:string|null; lot_number:string|null; received_at:string|null; quantity_remaining:string|null; unit_cost:string|null; total_stock:string };
type StockReportRow = { material_id:string; material_code:string; material_name:string; unit:string; bucket_date:string; opening_stock:string; inward:string; issue:string; closing_stock:string; stock_status:string };
type ClosingStockRow = {material_id:string;material_code:string;material_name:string;unit:string;minimum_stock:string;reorder_level:string;maximum_stock:string|null;inward:string;issue:string;closing_stock:string;average_unit_cost:string;closing_stock_value:string;stock_status:"red"|"yellow"|"green"};
type LedgerRow={id:string;occurred_at:string;transaction_type:string;reference_type:string;reference_id:string;material_id:string;material_code:string;material_name:string;category:string;unit:string;lot_number:string|null;quantity_in:string;quantity_out:string;unit_cost:string;running_balance:string;created_by_name:string|null};

const API = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const headers = (token:string) => ({ "Content-Type":"application/json", Authorization:`Bearer ${token}` });

export default function InventoryWorkspace({ token, mode }: { token:string; mode:"Inventory"|"Purchase" }) {
  const [tab,setTab] = useState(mode === "Inventory" ? "Materials" : "GRN Inward");
  const [materials,setMaterials] = useState<Material[]>([]);
  const [suppliers,setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders,setPurchaseOrders] = useState<any[]>([]);
  const [grns,setGrns] = useState<Grn[]>([]);
  const [openingEntries,setOpeningEntries]=useState<OpeningEntry[]>([]);
  const [issues,setIssues] = useState<Issue[]>([]);
  const [machines,setMachines] = useState<any[]>([]);
  const [lots,setLots] = useState<StockLot[]>([]);
  const [access,setAccess] = useState<Record<string,ModuleAccess>>({});
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [showForm,setShowForm] = useState(false);
  const [materialForm,setMaterialForm] = useState({ materialCode:"",materialName:"",category:"raw_material",unit:"KG",minimumStock:"0",maximumStock:"",reorderLevel:"0" });
  const [supplierForm,setSupplierForm] = useState({ supplierCode:"",supplierName:"",gstin:"",phone:"",email:"",address:"" });
  const [grnForm,setGrnForm] = useState({ grnNumber:"",grnDate:new Date().toISOString().slice(0,10),purchaseOrderId:"",supplierId:"",supplierInvoiceNo:"",supplierInvoiceDate:"",remarks:"" });
  const [lines,setLines] = useState([{ materialId:"",purchaseOrderLineId:"",lotNumber:"",quantity:"",unitCost:"0" }]);
  const [issueForm,setIssueForm] = useState({ issueNumber:"",issueDate:new Date().toISOString().slice(0,10),issueTo:"",machineId:"",purpose:"",remarks:"" });
  const [issueLines,setIssueLines] = useState([{ materialId:"",quantity:"" }]);
  const [openingForm,setOpeningForm] = useState({referenceNo:"",stockDate:new Date().toISOString().slice(0,10),remarks:""});
  const [openingLines,setOpeningLines] = useState([{materialId:"",lotNumber:"OPENING",quantity:"",unitCost:"0"}]);
  const [stockReport,setStockReport] = useState<StockReportRow[]>([]);
  const [closingStock,setClosingStock] = useState<ClosingStockRow[]>([]);
  const [ledgerRows,setLedgerRows]=useState<LedgerRow[]>([]);
  const [ledgerMaterialId,setLedgerMaterialId]=useState("");
  const [ledgerFrom,setLedgerFrom]=useState(new Date().toISOString().slice(0,8)+"01");
  const [ledgerTo,setLedgerTo]=useState(new Date().toISOString().slice(0,10));
  const [storeReturns,setStoreReturns] = useState<any[]>([]);
  const [ppcRequisitions,setPpcRequisitions] = useState<any[]>([]);
  const [selectedPpcReq,setSelectedPpcReq] = useState<any|null>(null);
  const [ppcIssueForm,setPpcIssueForm] = useState({issueNumber:"",issueDate:new Date().toISOString().slice(0,10),machineId:""});
  const [ppcIssueLines,setPpcIssueLines] = useState<{materialId:string;quantity:string}[]>([]);
  const [qaQueue,setQaQueue] = useState<any[]>([]);
  const [warehouseLocations,setWarehouseLocations] = useState<any[]>([]);
  const notifiedStoreItems = useRef<Set<string>>(new Set());
  const [reportFrom,setReportFrom] = useState(new Date().toISOString().slice(0,8)+"01");
  const [reportTo,setReportTo] = useState(new Date().toISOString().slice(0,10));
  const [reportGranularity,setReportGranularity] = useState<"day"|"month">("day");

  const request = useCallback(async (path:string, init:RequestInit = {}) => {
    const response = await fetch(`${API}/api/v1${path}`, { ...init, headers:headers(token) });
    const payload = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(payload?.error?.message ?? `Request failed (${response.status})`);
    return payload.data;
  },[token]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [m,s,g,l,i,a,store,locations,qa,ppcReqs,opening] = await Promise.all([
        request("/materials"),
        request("/suppliers").catch(e=>{ if(mode==="Purchase") throw e; return []; }),
        request("/grns").catch(e=>{ if(mode==="Purchase") throw e; return []; }),
        request("/stock/fifo").catch(e=>{ if(mode==="Inventory") throw e; return []; }),
        request("/issues").catch(e=>{ if(mode==="Inventory") throw e; return []; }),
        request("/access/modules"),
        mode==="Inventory"?request("/store/queue").catch(()=>[]):Promise.resolve([]),
        mode==="Inventory"?request("/warehouse/locations").catch(()=>[]):Promise.resolve([]),
        mode==="Inventory"?request("/qa/queue").catch(()=>[]):Promise.resolve([]),
        mode==="Inventory"?request("/ppc/requisitions").catch(()=>[]):Promise.resolve([]),
        mode==="Inventory"?request("/stock/opening").catch(()=>[]):Promise.resolve([])
      ]);
      const po = mode==="Purchase" ? await request("/purchase/orders").catch(()=>[]) : [];
      const mc = mode==="Inventory" ? await request("/machines").catch(()=>[]) : [];
      setMaterials(m ?? []); setSuppliers(s ?? []); setPurchaseOrders(po ?? []); setGrns(g ?? []); setLots(l ?? []); setIssues(i ?? []); setMachines((mc??[]).filter((x:any)=>x.status!=="inactive"));
      setAccess(Object.fromEntries((a ?? []).map((item:ModuleAccess)=>[item.module_code,item])));
      setStoreReturns(store??[]);setWarehouseLocations(locations??[]);setQaQueue(qa??[]);setPpcRequisitions(ppcReqs??[]);setOpeningEntries(opening??[]);
    } catch(e) { setError(e instanceof Error ? e.message : "Data load failed"); }
    finally { setLoading(false); }
  },[request,mode]);

  useEffect(()=>{ void load(); },[load]);
  useEffect(()=>{if(mode!=="Inventory")return;const timer=window.setInterval(()=>void load(),20000);return()=>window.clearInterval(timer);},[mode,load]);
  useEffect(()=>{for(const item of storeReturns){if(!notifiedStoreItems.current.has(item.id)){notifiedStoreItems.current.add(item.id);window.alert("Store Entry Pending: Return "+item.document_number+" · "+item.material_code+" · Lot "+item.lot_number+" · Qty "+item.quantity+".");}}},[storeReturns]);

  const loadClosingStock = useCallback(async()=>{
    try { const rows=await request("/stock/closing"); setClosingStock(rows??[]); }
    catch(e){setError(e instanceof Error?e.message:"Unable to load closing stock");}
  },[request]);

  const loadStockReport = useCallback(async()=>{
    try { const rows=await request(`/stock/report?from=${reportFrom}&to=${reportTo}&granularity=${reportGranularity}`); setStockReport(rows??[]); }
    catch(e){setError(e instanceof Error?e.message:"Unable to load stock report");}
  },[request,reportFrom,reportTo,reportGranularity]);
  const loadLedger=useCallback(async()=>{
    try{const rows=await request(`/stock/ledger?materialId=${encodeURIComponent(ledgerMaterialId)}&from=${ledgerFrom}&to=${ledgerTo}`);setLedgerRows(rows??[]);}
    catch(e){setError(e instanceof Error?e.message:"Unable to load material ledger");}
  },[request,ledgerMaterialId,ledgerFrom,ledgerTo]);
  useEffect(()=>{if(tab==="Stock Report") void loadStockReport();if(tab==="Closing Stock") void loadClosingStock();if(tab==="Material Ledger")void loadLedger();},[tab,loadStockReport,loadClosingStock,loadLedger]);

  async function downloadStockPdf(granularity:"day"|"month") {
    setError("");
    try {
      const rows:StockReportRow[]=await request(`/stock/report?from=${reportFrom}&to=${reportTo}&granularity=${granularity}`);
      const label=granularity==="day"?"Day-wise":"Monthly";
      const body=(rows??[]).map(r=>`<tr><td>${esc(granularity==="month"?new Date(r.bucket_date).toLocaleDateString("en-IN",{month:"short",year:"numeric"}):new Date(r.bucket_date).toLocaleDateString("en-IN"))}</td><td>${esc(r.material_code)} · ${esc(r.material_name)}</td><td>${Number(r.opening_stock).toLocaleString("en-IN")}</td><td>${Number(r.inward).toLocaleString("en-IN")}</td><td>${Number(r.issue).toLocaleString("en-IN")}</td><td>${Number(r.closing_stock).toLocaleString("en-IN")}</td><td>${esc(r.stock_status)}</td></tr>`).join("");
      const w=window.open("","_blank","width=1100,height=800"); if(!w) throw new Error("Please allow pop-ups to print the PDF");
      w.document.write(`<!doctype html><html><head><title>Material Stock ${label} Report</title><style>body{font:12px Arial;padding:24px;color:#172033}h1{font-size:20px;margin:0 0 5px}p{margin:5px 0 18px;color:#555}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:7px;text-align:left}th{background:#edf1f6}@media print{body{padding:8mm}button{display:none}}</style></head><body><h1>AB SOFTWARE SOLUTION</h1><h2>Material Stock ${label} Report</h2><p>Period: ${esc(reportFrom)} to ${esc(reportTo)}</p><table><thead><tr><th>Date / Month</th><th>Material</th><th>Inward</th><th>Issue</th><th>Closing</th><th>Status</th></tr></thead><tbody>${body||"<tr><td colspan='7'>No stock movement found</td></tr>"}</tbody></table><script>window.onload=()=>window.print()<\/script></body></html>`);
      w.document.close(); setNotice(label+" stock PDF ready. Choose Save as PDF in the print dialog.");
    } catch(e) { setError(e instanceof Error?e.message:"Unable to create stock PDF"); }
  }

  async function deleteEntry(path:string,id:string,label:string){if(!window.confirm(label+" ko delete / inactive karna hai? Linked stock ya posted history hone par system delete block karega."))return;try{await request(path+"/"+id,{method:"DELETE"});setNotice(label+" delete / inactive ho gaya.");await load();}catch(e){setError(e instanceof Error?e.message:"Delete action failed");}}
  const canCreate = access[mode==="Inventory"?"inventory":"purchase"]?.can_create === true;
  const esc = (v:unknown) => String(v ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
  const printSlip = async (title:string, ref:string, dateValue:string, party:string, lines:any[], machine="", existingWindow:Window|null=null) => {
    const w=existingWindow??window.open("","_blank","width=760,height=850"); if(!w) return;
    const payload={company:"AB SOFTWARE SOLUTION",documentType:title,reference:ref,date:dateValue,party,machine};
    if(title==="GRN Inward Tags"||title==="Production Return Tags"){const isReturn=title==="Production Return Tags";const tags=await Promise.all(lines.map(async(line:any)=>{const qaOk=String(line.qaStatus??"").toLowerCase()==="approved"||String(line.qaStatus??"").toLowerCase()==="qa ok";const stamp=isReturn?"<div class='stamp'>RETURN ACCEPTED</div>":qaOk?"<div class='stamp'>QA OK</div>":"<div class='pending'>QA PENDING</div>";const qr=await QRCode.toDataURL(JSON.stringify({...payload,materialCode:line.materialCode,lotNumber:line.lotNumber,quantity:line.quantity,qaStatus:qaOk?"QA OK":"PENDING QA",warehouse:line.warehouseCode??""}),{width:160,margin:1});return "<div class='tag'><img width='125' height='125' src='"+qr+"'><h3>AB SOFTWARE SOLUTION · "+(isReturn?"PRODUCTION RETURN TAG":"GRN TAG")+"</h3><b>"+esc(ref)+"</b><p>"+esc(line.materialCode)+" · "+esc(line.materialName)+"</p><p>Lot: "+esc(line.lotNumber)+"</p><p>Qty: "+esc(line.quantity)+" "+esc(line.unit??"")+"</p><p>Date: "+esc(dateValue)+"</p><p>Warehouse: "+esc(line.warehouseCode??"QA-HOLD")+"</p>"+stamp+"</div>";}));w.document.write("<html><head><title>"+esc(title)+"</title><style>body{font:13px Arial;padding:20px}.tag{border:1px dashed #333;padding:14px;margin:10px;width:250px;display:inline-block;page-break-inside:avoid;text-align:center}h3{font-size:14px}.stamp{border:4px double #16834a;color:#16834a;border-radius:50%;width:86px;height:86px;display:flex;align-items:center;justify-content:center;font-weight:900;margin:12px auto;transform:rotate(-12deg)}.pending{border:2px solid #b7791f;color:#925b10;padding:8px;margin:10px;font-weight:900}</style></head><body>"+tags.join("")+"</body></html>");w.document.close();w.focus();w.print();return;}
    const qr=await QRCode.toDataURL(JSON.stringify({...payload,lines:lines.map(x=>({materialCode:x.materialCode,lotNumber:x.lotNumber,quantity:x.quantity}))}),{width:180,margin:1});
    const body=lines.map((line:any)=>"<tr><td>"+esc(line.materialCode)+"</td><td>"+esc(line.materialName)+"</td><td>"+esc(line.lotNumber)+"</td><td>"+esc(line.quantity)+"</td><td>"+esc(line.unit??"")+"</td><td>"+esc(line.unitCost??"")+"</td></tr>").join("");
    w.document.write("<html><head><title>"+esc(title)+"</title><style>body{font:13px Arial;padding:28px;color:#222}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{border:1px solid #bbb;padding:9px;text-align:left}th{background:#eee}.meta{line-height:1.8}.qr{float:right;width:150px;text-align:center}.qr img{width:130px;height:130px}</style></head><body><div class='qr'><img src='"+qr+"'><small>Scan for document & lot details</small></div><h1>AB SOFTWARE SOLUTION</h1><h2>"+esc(title)+"</h2><div class='meta'><b>Reference:</b> "+esc(ref)+"<br><b>Date:</b> "+esc(dateValue)+"<br><b>Party:</b> "+esc(party)+"<br><b>Machine No.:</b> "+esc(machine||"—")+"</div><table><thead><tr><th>Code</th><th>Material</th><th>Lot</th><th>Qty</th><th>Unit</th><th>Unit cost</th></tr></thead><tbody>"+body+"</tbody></table></body></html>");
    w.document.close();w.focus();w.print();
  };


  const stockByMaterial = useMemo(()=> {
    const map = new Map<string,StockLot>();
    lots.forEach(row=>map.set(row.material_id,row));
    return map;
  },[lots]);

  async function submitMaterial(e:FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    try {
      await request("/materials",{method:"POST",body:JSON.stringify({
        materialCode:materialForm.materialCode,materialName:materialForm.materialName,category:materialForm.category,unit:materialForm.unit,
        minimumStock:Number(materialForm.minimumStock),maximumStock:materialForm.maximumStock===""?null:Number(materialForm.maximumStock),reorderLevel:Number(materialForm.reorderLevel)
      })});
      setMaterialForm({materialCode:"",materialName:"",category:"raw_material",unit:"KG",minimumStock:"0",maximumStock:"",reorderLevel:"0"});
      setShowForm(false); setNotice("Material master saved."); await load();
    } catch(e) { setError(e instanceof Error?e.message:"Unable to save material"); }
  }

  async function submitSupplier(e:FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    try {
      await request("/suppliers",{method:"POST",body:JSON.stringify({
        supplierCode:supplierForm.supplierCode,supplierName:supplierForm.supplierName,gstin:supplierForm.gstin||null,
        phone:supplierForm.phone||null,email:supplierForm.email||null,address:supplierForm.address||null
      })});
      setSupplierForm({supplierCode:"",supplierName:"",gstin:"",phone:"",email:"",address:""});
      setShowForm(false); setNotice("Supplier master saved."); await load();
    } catch(e) { setError(e instanceof Error?e.message:"Unable to save supplier"); }
  }

  async function submitIssue(e:FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    try {
      const result = await request("/issues",{method:"POST",body:JSON.stringify({...issueForm,purpose:issueForm.purpose||null,remarks:issueForm.remarks||null,lines:issueLines.map(x=>({...x,quantity:Number(x.quantity)}))})});
      setIssueForm({issueNumber:"",issueDate:new Date().toISOString().slice(0,10),issueTo:"",machineId:"",purpose:"",remarks:""});
      setIssueLines([{materialId:"",quantity:""}]); setShowForm(false);
      setNotice(result.approvalRequired?"Material Issue "+issueForm.issueNumber+" approval ke liye submit ho gaya. FIFO stock abhi deduct nahi hua.":"Material issue posted. FIFO lots deducted: "+(result.allocations??[]).map((x:{lotNumber:string;quantity:number})=>x.lotNumber+" ("+x.quantity+")").join(", ")); await load();
    } catch(e) { setError(e instanceof Error?e.message:"Unable to post material issue"); }
  }

  async function submitGrn(e:FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    try {
      const result = await request("/grns",{method:"POST",body:JSON.stringify({
        ...grnForm,supplierInvoiceNo:grnForm.supplierInvoiceNo||null,supplierInvoiceDate:grnForm.supplierInvoiceDate||null,remarks:grnForm.remarks||null,
        lines:lines.map(x=>({...x,quantity:Number(x.quantity),unitCost:Number(x.unitCost)}))
      })});
      setGrnForm({grnNumber:"",grnDate:new Date().toISOString().slice(0,10),purchaseOrderId:"",supplierId:"",supplierInvoiceNo:"",supplierInvoiceDate:"",remarks:""});
      setLines([{materialId:"",purchaseOrderLineId:"",lotNumber:"",quantity:"",unitCost:"0"}]); setShowForm(false); setNotice(result.approvalRequired?"GRN "+grnForm.grnNumber+" purchase approval ke liye submit ho gaya. Abhi GRN/QA stock record post nahi hua.":"GRN saved. Incoming QA inspection is pending; stock will be added only after QA approval."); await load();
    } catch(e) { setError(e instanceof Error?e.message:"Unable to post GRN"); }
  }

  const selectedPurchaseOrder = purchaseOrders.find((x:any)=>x.id===grnForm.purchaseOrderId);
  const selectedSupplier = suppliers.find(s=>s.id===grnForm.supplierId);
  const tabs = mode==="Inventory" ? ["Materials","Opening Stock","FIFO Stock","Material Ledger","Material Issue","QA Inspection","Store Returns","Store Requisitions","Stock Report","Closing Stock"] : ["GRN Inward","Suppliers"];
  return <section className="workspace-panel">
    <div className="workspace-toolbar">
      <div className="workspace-tabs">{tabs.map(x=><button key={x} className={tab===x?"active":""} onClick={()=>{setTab(x);setShowForm(false);setError("");}}>{x}</button>)}</div>
      <div className="workspace-actions"><button className="outline-btn" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button>{(tab==="Store Returns"||tab==="Store Requisitions")&&<button className="outline-btn" onClick={()=>void load()}><RefreshCw size={15}/> Refresh queue</button>}{canCreate && tab!=="Store Returns" && tab!=="QA Inspection" && tab!=="Material Ledger" && <button className="primary-btn" onClick={()=>{setShowForm(v=>!v);setError("");}}><Plus size={16}/>{showForm?"Close form":tab==="Materials"?"Add material":tab==="Suppliers"?"Add supplier":tab==="Material Issue"?"New material issue":tab==="QA Inspection"?"":tab==="Opening Stock"?"Add opening stock":tab==="Stock Report"?"Refresh stock report":tab==="Closing Stock"?"Refresh closing stock":"Create GRN"}</button>}</div>
    </div>
    {error && <div className="workspace-alert error"><AlertCircle size={16}/>{error}</div>}
    {notice && <div className="workspace-alert success">{notice}</div>}
    {showForm && tab==="Materials" && <form className="workspace-form" onSubmit={submitMaterial}>
      <h3>New material</h3><div className="form-grid">
        <Field label="Material code"><input required maxLength={60} value={materialForm.materialCode} onChange={e=>setMaterialForm({...materialForm,materialCode:e.target.value})}/></Field>
        <Field label="Material name"><input required value={materialForm.materialName} onChange={e=>setMaterialForm({...materialForm,materialName:e.target.value})}/></Field>
        <Field label="Category"><select value={materialForm.category} onChange={e=>setMaterialForm({...materialForm,category:e.target.value})}><option value="raw_material">Raw material</option><option value="bought_out">Bought-out</option><option value="packing">Packing</option><option value="consumable">Consumable</option><option value="work_in_progress">Work in progress (WIP)</option></select></Field>
        <Field label="Unit"><input required maxLength={20} value={materialForm.unit} onChange={e=>setMaterialForm({...materialForm,unit:e.target.value})}/></Field>
        <Field label="Minimum stock"><input type="number" min="0" step="0.001" value={materialForm.minimumStock} onChange={e=>setMaterialForm({...materialForm,minimumStock:e.target.value})}/></Field>
        <Field label="Maximum stock"><input type="number" min="0" step="0.001" value={materialForm.maximumStock} onChange={e=>setMaterialForm({...materialForm,maximumStock:e.target.value})}/></Field>
        <Field label="Reorder level"><input type="number" min="0" step="0.001" value={materialForm.reorderLevel} onChange={e=>setMaterialForm({...materialForm,reorderLevel:e.target.value})}/></Field>
      </div><button className="primary-btn" type="submit">Save material</button>
    </form>}
    {showForm && tab==="Suppliers" && <form className="workspace-form" onSubmit={submitSupplier}>
      <h3>New supplier</h3><div className="form-grid">
        <Field label="Supplier code"><input required value={supplierForm.supplierCode} onChange={e=>setSupplierForm({...supplierForm,supplierCode:e.target.value})}/></Field>
        <Field label="Supplier name"><input required value={supplierForm.supplierName} onChange={e=>setSupplierForm({...supplierForm,supplierName:e.target.value})}/></Field>
        <Field label="GSTIN"><input maxLength={15} value={supplierForm.gstin} onChange={e=>setSupplierForm({...supplierForm,gstin:e.target.value})}/></Field>
        <Field label="Phone"><input value={supplierForm.phone} onChange={e=>setSupplierForm({...supplierForm,phone:e.target.value})}/></Field>
        <Field label="Email"><input type="email" value={supplierForm.email} onChange={e=>setSupplierForm({...supplierForm,email:e.target.value})}/></Field>
        <Field label="Address"><input value={supplierForm.address} onChange={e=>setSupplierForm({...supplierForm,address:e.target.value})}/></Field>
      </div><button className="primary-btn" type="submit">Save supplier</button>
    </form>}
    {showForm && tab==="Opening Stock" && <form className="workspace-form" onSubmit={async e=>{e.preventDefault();setError("");setNotice("");try{await request("/stock/opening",{method:"POST",body:JSON.stringify({...openingForm,remarks:openingForm.remarks||null,lines:openingLines.map(x=>({...x,quantity:Number(x.quantity),unitCost:Number(x.unitCost)}))})});setOpeningForm({referenceNo:"",stockDate:new Date().toISOString().slice(0,10),remarks:""});setOpeningLines([{materialId:"",lotNumber:"OPENING",quantity:"",unitCost:"0"}]);setShowForm(false);setNotice("Opening stock saved and added to stock ledger.");await load();await loadStockReport();}catch(err){setError(err instanceof Error?err.message:"Unable to save opening stock");}}}>
      <h3>Opening stock entry</h3><div className="form-grid">
        <Field label="Reference number"><input required value={openingForm.referenceNo} onChange={e=>setOpeningForm({...openingForm,referenceNo:e.target.value})}/></Field>
        <Field label="Opening stock date"><input required type="date" value={openingForm.stockDate} onChange={e=>setOpeningForm({...openingForm,stockDate:e.target.value})}/></Field>
        <Field label="Remarks"><input value={openingForm.remarks} onChange={e=>setOpeningForm({...openingForm,remarks:e.target.value})}/></Field>
      </div><div className="grn-lines-head"><b>Material-wise opening quantity</b><button type="button" className="text-link" onClick={()=>setOpeningLines(old=>[...old,{materialId:"",lotNumber:"OPENING",quantity:"",unitCost:"0"}])}>+ Add line</button></div>
      {openingLines.map((line,index)=><div className="grn-line" key={index}><Field label="Material"><select required value={line.materialId} onChange={e=>setOpeningLines(old=>old.map((x,i)=>i===index?{...x,materialId:e.target.value}:x))}><option value="">Select material</option>{materials.map(m=><option key={m.id} value={m.id}>{m.material_code} · {m.material_name}</option>)}</select></Field><Field label="Lot / batch number"><input required value={line.lotNumber} onChange={e=>setOpeningLines(old=>old.map((x,i)=>i===index?{...x,lotNumber:e.target.value}:x))}/></Field><Field label="Opening quantity"><input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>setOpeningLines(old=>old.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))}/></Field><Field label="Unit cost"><input required type="number" min="0" step="0.0001" value={line.unitCost} onChange={e=>setOpeningLines(old=>old.map((x,i)=>i===index?{...x,unitCost:e.target.value}:x))}/></Field>{openingLines.length>1&&<button type="button" className="remove-line" onClick={()=>setOpeningLines(old=>old.filter((_,i)=>i!==index))}>Remove</button>}</div>)}
      <p className="workspace-footnote">Opening stock creates a dated lot and an inward ledger entry; it is not posted as a supplier GRN.</p><button className="primary-btn" type="submit">Save opening stock</button>
    </form>}
    {showForm && tab==="Material Issue" && <form className="workspace-form" onSubmit={submitIssue}>
      <h3>New material issue · FIFO allocation</h3><div className="form-grid">
        <Field label="Issue number"><input required value={issueForm.issueNumber} onChange={e=>setIssueForm({...issueForm,issueNumber:e.target.value})}/></Field>
        <Field label="Issue date"><input required type="date" value={issueForm.issueDate} onChange={e=>setIssueForm({...issueForm,issueDate:e.target.value})}/></Field>
        <Field label="Issued to / department"><input required value={issueForm.issueTo} onChange={e=>setIssueForm({...issueForm,issueTo:e.target.value})}/></Field>
        <Field label="Machine No. / Machine"><select required value={issueForm.machineId} onChange={e=>setIssueForm({...issueForm,machineId:e.target.value})}><option value="">Select machine</option>{machines.map((m:any)=><option key={m.id} value={m.id}>{m.machine_code} · {m.machine_name}</option>)}</select></Field>
        <Field label="Purpose"><input value={issueForm.purpose} onChange={e=>setIssueForm({...issueForm,purpose:e.target.value})}/></Field>
        <Field label="Remarks"><input value={issueForm.remarks} onChange={e=>setIssueForm({...issueForm,remarks:e.target.value})}/></Field>
      </div>
      <div className="grn-lines-head"><b>Required materials</b><button type="button" className="text-link" onClick={()=>setIssueLines(old=>[...old,{materialId:"",quantity:""}])}>+ Add line</button></div>
      {issueLines.map((line,index)=><div className="grn-line" key={index}>
        <Field label="Material"><select required value={line.materialId} onChange={e=>setIssueLines(old=>old.map((x,i)=>i===index?{...x,materialId:e.target.value}:x))}><option value="">Select material</option>{materials.map(m=><option key={m.id} value={m.id}>{m.material_code} · {m.material_name}</option>)}</select></Field>
        <Field label="Issue quantity"><input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>setIssueLines(old=>old.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))}/></Field>
        {issueLines.length>1 && <button type="button" className="remove-line" onClick={()=>setIssueLines(old=>old.filter((_,i)=>i!==index))}>Remove</button>}
      </div>)}
      <p className="workspace-footnote">FIFO rule: oldest available lot is consumed first. Insufficient stock blocks the complete issue; partial posting is not allowed.</p>
      <button className="primary-btn" type="submit">Post issue & deduct stock</button>
    </form>}
    {showForm && tab==="GRN Inward" && <form className="workspace-form" onSubmit={submitGrn}>
      <h3>New goods receipt note · PO-linked receipt</h3><p className="workspace-footnote">Approved Purchase Order select kijiye. Partial GRN allowed hai; received quantity PO balance se zyada nahi ho sakti. QA pass hone tak stock usable inventory mein nahi aayega.</p><div className="form-grid">
        <Field label="GRN number"><input required value={grnForm.grnNumber} onChange={e=>setGrnForm({...grnForm,grnNumber:e.target.value})}/></Field>
        <Field label="GRN date"><input required type="date" value={grnForm.grnDate} onChange={e=>setGrnForm({...grnForm,grnDate:e.target.value})}/></Field>
        <Field label="Approved Purchase Order"><select required value={grnForm.purchaseOrderId} onChange={e=>{const po=purchaseOrders.find((x:any)=>x.id===e.target.value);setGrnForm({...grnForm,purchaseOrderId:e.target.value,supplierId:po?.supplier_id??""});setLines([{materialId:"",purchaseOrderLineId:"",lotNumber:"",quantity:"",unitCost:"0"}]);}}><option value="">Select approved PO</option>{purchaseOrders.filter((x:any)=>x.status!=="cancelled"&&x.status!=="received").map((po:any)=><option key={po.id} value={po.id}>{po.po_number} · {po.supplier_code} · Pending ₹{Number(po.total_amount??0).toLocaleString("en-IN")}</option>)}</select></Field>
        <Field label="Supplier (auto from PO)"><input readOnly value={selectedSupplier?selectedSupplier.supplier_code+" · "+selectedSupplier.supplier_name:"Select a Purchase Order first"}/></Field>
        <Field label="Supplier invoice no."><input value={grnForm.supplierInvoiceNo} onChange={e=>setGrnForm({...grnForm,supplierInvoiceNo:e.target.value})}/></Field>
        <Field label="Invoice date"><input type="date" value={grnForm.supplierInvoiceDate} onChange={e=>setGrnForm({...grnForm,supplierInvoiceDate:e.target.value})}/></Field>
        <Field label="Remarks"><input value={grnForm.remarks} onChange={e=>setGrnForm({...grnForm,remarks:e.target.value})}/></Field>
      </div>
      {selectedPurchaseOrder&&<p className="workspace-footnote">PO {selectedPurchaseOrder.po_number} · Expected delivery: {selectedPurchaseOrder.expected_date??"Not set"} · Supplier: {selectedSupplier?.phone??"No phone"} · GSTIN: {selectedSupplier?.gstin??"Not set"}</p>}
      <div className="grn-lines-head"><b>PO material / supplier batch details · {lines.length} lines</b><button type="button" className="text-link" disabled={!selectedPurchaseOrder} onClick={()=>setLines(old=>[...old,{materialId:"",purchaseOrderLineId:"",lotNumber:"",quantity:"",unitCost:"0"}])}>+ Add lot line</button></div>
      {lines.map((line,index)=>{const poLine=selectedPurchaseOrder?.lines?.find((x:any)=>x.id===line.purchaseOrderLineId);return <div className="grn-line" key={index}>
        <Field label="Purchase Order material"><select required disabled={!selectedPurchaseOrder} value={line.purchaseOrderLineId} onChange={e=>{const item=selectedPurchaseOrder?.lines?.find((x:any)=>x.id===e.target.value);setLines(old=>old.map((x,i)=>i===index?{...x,purchaseOrderLineId:e.target.value,materialId:item?.materialId??"",unitCost:String(item?.unitPrice??0)}:x));}}><option value="">Select PO line</option>{(selectedPurchaseOrder?.lines??[]).filter((x:any)=>Number(x.pendingQuantity)>0).map((x:any)=><option key={x.id} value={x.id}>{x.materialCode} · Balance {Number(x.pendingQuantity).toLocaleString("en-IN")} {x.unit} · ₹{Number(x.unitPrice).toLocaleString("en-IN")}</option>)}</select></Field>
        <Field label="Supplier batch / lot number"><input required value={line.lotNumber} onChange={e=>setLines(old=>old.map((x,i)=>i===index?{...x,lotNumber:e.target.value}:x))}/></Field>
        <Field label="Received quantity"><input required type="number" min="0.001" max={poLine?Number(poLine.pendingQuantity):undefined} step="0.001" value={line.quantity} onChange={e=>setLines(old=>old.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))}/><small>PO balance: {poLine?Number(poLine.pendingQuantity).toLocaleString("en-IN")+" "+poLine.unit:"Select PO line"}</small></Field>
        <Field label="PO unit rate (auto)"><input readOnly value={line.unitCost}/></Field>
        {lines.length>1 && <button type="button" className="remove-line" onClick={()=>setLines(old=>old.filter((_,i)=>i!==index))}>Remove</button>}
      </div>;})}
      <button className="primary-btn" type="submit" disabled={!selectedPurchaseOrder||!lines.every(x=>x.purchaseOrderLineId&&Number(x.quantity)>0&&Number(x.quantity)<=Number(selectedPurchaseOrder.lines.find((p:any)=>p.id===x.purchaseOrderLineId)?.pendingQuantity??0))}>Submit GRN for separate approval & QA</button>
    </form>}
    {loading && <div className="workspace-empty">Loading company records…</div>}
    {!loading && tab==="Opening Stock" && <div className="workspace-table"><div className="grn-lines-head"><b>Opening stock history</b><span>{openingEntries.length} entries</span></div><table><thead><tr><th>Reference</th><th>Date</th><th>Items</th><th>Status</th><th>Action</th></tr></thead><tbody>{openingEntries.map(x=><tr key={x.id}><td><b>{x.reference_no}</b></td><td>{new Date(x.stock_date).toLocaleDateString("en-IN")}</td><td>{(x.lines??[]).map((l:any)=>l.materialCode+" · "+l.quantity+" "+(l.unit??"")).join(", ")}</td><td>{x.status}</td><td><button className="outline-btn" disabled={x.status==="cancelled"} onClick={()=>void deleteEntry("/stock/opening",x.id,"Opening stock (reversal)")}>Delete / Reverse</button></td></tr>)}</tbody></table>{!openingEntries.length&&<div className="workspace-empty">No opening stock entries yet.</div>}</div>}
    {!loading && tab==="Materials" && <div className="workspace-table"><table><thead><tr><th>Code</th><th>Material</th><th>Category</th><th>Unit</th><th>Min / Reorder</th><th>Available stock</th><th>Status</th><th>Action</th></tr></thead><tbody>{materials.map(m=><tr key={m.id}><td><b>{m.material_code}</b></td><td>{m.material_name}</td><td>{m.category.replaceAll("_"," ")}</td><td>{m.unit}</td><td>{m.minimum_stock} / {m.reorder_level}</td><td>{stockByMaterial.get(m.id)?.total_stock ?? "0"}</td><td><span className="status accepted">{m.status}</span></td><td><button className="outline-btn" onClick={()=>void deleteEntry("/materials",m.id,"Material")}>Delete</button></td></tr>)}</tbody></table>{!materials.length&&<div className="workspace-empty"><Boxes/>No material records yet. Add the first material master record.</div>}</div>}
    {!loading && tab==="QA Inspection" && <div className="workspace-table"><div className="grn-lines-head"><b>Incoming / FG QA Inspection Queue</b><span>{qaQueue.length} pending</span></div><p className="workspace-footnote">Inspection OK hone ke baad accepted quantity selected warehouse mein inward hogi aur closing stock mein add hogi. Rejected quantity stock mein add nahi hogi.</p><table><thead><tr><th>GRN / Production</th><th>Material / Lot</th><th>Received qty</th><th>Inspection no.</th><th>Inspection date</th><th>Result</th><th>Accepted</th><th>Rejected</th><th>Destination warehouse</th><th>Action</th></tr></thead><tbody>{qaQueue.map(item=><tr key={item.id}><td><b>{item.document_number}</b></td><td>{item.material_code} · {item.material_name}<small>Lot: {item.lot_number}</small></td><td>{item.quantity} {item.unit}</td><td><input id={"qa-no-"+item.id} placeholder="QA-001" /></td><td><input id={"qa-date-"+item.id} type="date" defaultValue={new Date().toISOString().slice(0,10)} /></td><td><select id={"qa-result-"+item.id} defaultValue="pass"><option value="pass">OK / Pass</option><option value="conditional">Partial / Conditional</option><option value="fail">Reject</option></select></td><td><input id={"qa-accepted-"+item.id} type="number" min="0" step="0.001" defaultValue={item.quantity} /></td><td><input id={"qa-rejected-"+item.id} type="number" min="0" step="0.001" defaultValue="0" /></td><td><select required id={"qa-location-"+item.id} defaultValue=""><option value="">-- Select destination warehouse --</option>{warehouseLocations.map(loc=><option key={loc.id} value={loc.location_code}>{loc.location_name} · {loc.location_code}</option>)}</select></td><td><button className="primary-btn" onClick={async()=>{const val=(id:string)=>(document.getElementById(id) as HTMLInputElement|HTMLSelectElement|null)?.value??"";const accepted=Number(val("qa-accepted-"+item.id));const rejected=Number(val("qa-rejected-"+item.id));const result=val("qa-result-"+item.id);const locationCode=val("qa-location-"+item.id);if(accepted>0&&!locationCode){setError("QA OK stock post karne se pehle destination warehouse select kijiye.");return;}const tagWindow=item.source_type==="grn_incoming"&&accepted>0?window.open("","_blank","width=760,height=850"):null;try{const qaResult=await request("/qa/items/"+item.id+"/inspect",{method:"PATCH",body:JSON.stringify({inspectionNumber:val("qa-no-"+item.id),inspectionDate:val("qa-date-"+item.id),result,acceptedQuantity:accepted,rejectedQuantity:rejected,locationCode,remarks:"QA inspection completed"})});if(qaResult.approvalRequired){if(tagWindow&&!tagWindow.closed)tagWindow.close();setNotice("QA rejection approval ke liye submit ho gaya. Approval se pehle accepted stock release nahi hua.");await load();return;}setNotice("QA inspection saved. Accepted material moved to selected warehouse and added to stock ledger.");if(item.source_type==="grn_incoming"&&accepted>0){void printSlip("GRN Inward Tags",item.document_number,new Date().toISOString().slice(0,10),"QA Approved",[{materialCode:item.material_code,materialName:item.material_name,lotNumber:item.lot_number,quantity:accepted,unit:item.unit,unitCost:item.unit_cost??"",qaStatus:"approved",warehouseCode:locationCode}],"",tagWindow);}await load();}catch(e){if(tagWindow&&!tagWindow.closed)tagWindow.close();setError(e instanceof Error?e.message:"QA inspection failed");}}}>QA OK / Partial / Reject · Save & Post</button><button className="outline-btn" onClick={()=>void deleteEntry("/qa/items",item.id,"Pending QA entry")}>Delete / Cancel</button></td></tr>)}</tbody></table>{!qaQueue.length&&<div className="workspace-empty">No incoming or finished-goods QA inspections are pending.</div>}</div>}
    {selectedPpcReq && <div className="modal-backdrop" onClick={()=>setSelectedPpcReq(null)}><div className="permission-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">STORE · MATERIAL ISSUE</div><h2>{selectedPpcReq.requisition_number}</h2><p>Plan: {selectedPpcReq.plan_number} · BOM-linked machine · FIFO issue</p></div><button className="icon-btn" onClick={()=>setSelectedPpcReq(null)}>×</button></div><form className="workspace-form" onSubmit={async e=>{e.preventDefault();setError("");setNotice("");try{const result=await request("/ppc/requisitions/"+selectedPpcReq.id+"/issue",{method:"POST",body:JSON.stringify({...ppcIssueForm,lines:ppcIssueLines.map(x=>({materialId:x.materialId,quantity:Number(x.quantity)}))})});setNotice("Store issue "+result.issue_number+" posted. FIFO stock deduct ho gaya.");setSelectedPpcReq(null);await load();}catch(err){setError(err instanceof Error?err.message:"Store issue failed");}}}><div className="form-grid"><Field label="Issue number"><input required value={ppcIssueForm.issueNumber} onChange={e=>setPpcIssueForm({...ppcIssueForm,issueNumber:e.target.value})}/></Field><Field label="Issue date"><input required type="date" value={ppcIssueForm.issueDate} onChange={e=>setPpcIssueForm({...ppcIssueForm,issueDate:e.target.value})}/></Field><Field label="Machine No. (auto from BOM)"><select required value={ppcIssueForm.machineId} onChange={e=>{const machineId=e.target.value;setPpcIssueForm({...ppcIssueForm,machineId});setPpcIssueLines((selectedPpcReq.lines??[]).filter((x:any)=>Number(x.pendingQuantity)>0&&(!x.machineId||x.machineId===machineId)).map((x:any)=>({materialId:x.materialId,quantity:String(x.pendingQuantity)})));}}><option value="">Select machine</option>{Array.from(new Map((selectedPpcReq.lines??[]).filter((x:any)=>x.machineId).map((x:any)=>[x.machineId,{id:x.machineId,code:x.machineCode,name:x.machineName}])).values()).map((m:any)=><option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}{!(selectedPpcReq.lines??[]).some((x:any)=>x.machineId)&&machines.map((m:any)=><option key={m.id} value={m.id}>{m.machine_code} · {m.machine_name}</option>)}</select></Field></div><div className="workspace-table"><table><thead><tr><th>Material</th><th>Required</th><th>Already issued</th><th>Available</th><th>Issue now</th></tr></thead><tbody>{(selectedPpcReq.lines??[]).filter((x:any)=>!x.machineId||x.machineId===ppcIssueForm.machineId).map((x:any)=>{const line=ppcIssueLines.find(v=>v.materialId===x.materialId);return <tr key={x.materialId}><td>{x.materialCode} · {x.materialName}</td><td>{x.requiredQuantity} {x.unit}</td><td>{x.issuedQuantity}</td><td>{x.availableStock} {x.unit}</td><td><input type="number" min="0" max={x.pendingQuantity} step="0.001" value={line?.quantity??"0"} onChange={e=>setPpcIssueLines(old=>old.map(v=>v.materialId===x.materialId?{...v,quantity:e.target.value}:v))}/></td></tr>})}</tbody></table></div><p className="workspace-footnote">Issue qty pending requisition se zyada nahi ho sakti. Material stock mein available approved FIFO lots se hi issue hoga.</p><div className="modal-foot"><button type="button" className="outline-btn" onClick={()=>setSelectedPpcReq(null)}>Cancel</button><button className="primary-btn" type="submit">Confirm FIFO Issue</button></div></form></div></div>}
    {!loading && tab==="Store Returns" && <div className="workspace-table"><div className="grn-lines-head"><b>Production Return · QA-approved Store Receipt Queue</b><span>{storeReturns.length} pending</span></div><p className="workspace-footnote">Sirf QA accepted quantity yahan aayegi. ACCEPT stock add karega; REJECT par stock add nahi hoga.</p><table><thead><tr><th>Return</th><th>Production / Machine</th><th>Material / Lot</th><th>QA Accepted Qty</th><th>Store Location</th><th>Action</th></tr></thead><tbody>{storeReturns.map(item=><tr key={item.id}><td><b>{item.document_number}</b></td><td>{item.production_number??item.reference_number??"—"}<small>{item.machine_code??""} · {item.machine_name??""}</small></td><td>{item.material_code} · {item.material_name}<small>Lot: {item.lot_number}</small></td><td>{item.quantity} {item.unit}</td><td><select id={"store-location-"+item.id} defaultValue=""><option value="">-- Select warehouse --</option>{warehouseLocations.map(loc=><option key={loc.id} value={loc.location_code}>{loc.location_name} · {loc.location_code}</option>)}</select></td><td><button className="primary-btn" onClick={async()=>{const select=document.getElementById("store-location-"+item.id) as HTMLSelectElement|null;const locationCode=select?.value??"";if(!locationCode){setError("ACCEPT se pehle warehouse select kijiye.");return;}const printWindow=window.open("","_blank","width=760,height=850");try{await request("/store/items/"+item.id+"/receive",{method:"PATCH",body:JSON.stringify({decision:"accept",locationCode})});setNotice("Production Return ACCEPTED. QA accepted quantity stock mein add hui.");void printSlip("Production Return Tags",item.document_number,new Date().toISOString().slice(0,10),"Production Return",[{materialCode:item.material_code,materialName:item.material_name,lotNumber:item.lot_number,quantity:Number(item.quantity),unit:item.unit,qaStatus:"approved",warehouseCode:locationCode}],"",printWindow);await load();}catch(e){if(printWindow&&!printWindow.closed)printWindow.close();setError(e instanceof Error?e.message:"Store receipt failed");}}}>ACCEPT · Add Stock & Tag</button> <button className="outline-btn" onClick={async()=>{try{await request("/store/items/"+item.id+"/receive",{method:"PATCH",body:JSON.stringify({decision:"reject"})});setNotice("Production Return REJECTED. Stock mein kuch add nahi hua.");await load();}catch(e){setError(e instanceof Error?e.message:"Store rejection failed");}}}>REJECT</button></td></tr>)}</tbody></table>{!storeReturns.length&&<div className="workspace-empty">No QA-approved production returns waiting for Store entry.</div>}</div>}
    {!loading && tab==="Closing Stock" && <div className="workspace-table"><div className="form-grid" style={{padding:16,gridTemplateColumns:"repeat(3,minmax(0,1fr))"}}><div><b>Red · Low stock</b><div>{closingStock.filter(x=>x.stock_status==="red").length} materials</div></div><div><b>Yellow · Reorder / excess</b><div>{closingStock.filter(x=>x.stock_status==="yellow").length} materials</div></div><div><b>Green · Healthy</b><div>{closingStock.filter(x=>x.stock_status==="green").length} materials</div></div></div><table><thead><tr><th>Material code</th><th>Material name</th><th>Inward</th><th>Issue</th><th>Closing qty</th><th>Avg. unit cost</th><th>Closing stock value</th><th>Min / Reorder</th><th>Status</th></tr></thead><tbody>{closingStock.map(r=><tr key={r.material_id}><td><b>{r.material_code}</b></td><td>{r.material_name}</td><td>{Number(r.inward).toLocaleString()} {r.unit}</td><td>{Number(r.issue).toLocaleString()} {r.unit}</td><td>{Number(r.closing_stock).toLocaleString()} {r.unit}</td><td>₹{Number(r.average_unit_cost).toLocaleString("en-IN",{maximumFractionDigits:2})}</td><td><b>₹{Number(r.closing_stock_value).toLocaleString("en-IN",{maximumFractionDigits:2})}</b></td><td>{r.minimum_stock} / {r.reorder_level} {r.unit}</td><td><span className={"status "+(r.stock_status==="red"?"stock-red":r.stock_status==="yellow"?"stock-yellow":"stock-green")}>{r.stock_status.toUpperCase()}</span></td></tr>)}</tbody></table>{!closingStock.length&&<div className="workspace-empty">No active materials found.</div>}</div>}
    {!loading && tab==="Material Ledger" && <div className="workspace-table"><div className="form-grid" style={{padding:16,gridTemplateColumns:"repeat(4,minmax(0,1fr))"}}><Field label="Material filter"><select value={ledgerMaterialId} onChange={e=>setLedgerMaterialId(e.target.value)}><option value="">All materials</option>{materials.map(m=><option key={m.id} value={m.id}>{m.material_code} · {m.material_name}</option>)}</select></Field><Field label="From date"><input type="date" value={ledgerFrom} onChange={e=>setLedgerFrom(e.target.value)}/></Field><Field label="To date"><input type="date" value={ledgerTo} onChange={e=>setLedgerTo(e.target.value)}/></Field><div style={{display:"flex",alignItems:"end"}}><button className="primary-btn" type="button" onClick={()=>void loadLedger()}>Apply filters</button></div></div><div className="workspace-footnote">Complete date-wise movement: opening / inward / issue / return / adjustment / dispatch with running balance. Running balance is calculated from the complete material history before applying the visible date range.</div><table><thead><tr><th>Date & Time</th><th>Material</th><th>Transaction</th><th>Reference</th><th>Lot</th><th>Inward</th><th>Outward</th><th>Unit cost</th><th>Running balance</th><th>Posted by</th></tr></thead><tbody>{ledgerRows.map(x=><tr key={x.id}><td>{new Date(x.occurred_at).toLocaleString("en-IN")}</td><td><b>{x.material_code}</b><small>{x.material_name}</small></td><td>{x.transaction_type.replaceAll("_"," ")}</td><td>{x.reference_type.replaceAll("_"," ")}<small>{(x.reference_id??"—").slice(0,8)}</small></td><td>{x.lot_number??"—"}</td><td>{Number(x.quantity_in).toLocaleString("en-IN")} {x.unit}</td><td>{Number(x.quantity_out).toLocaleString("en-IN")} {x.unit}</td><td>₹{Number(x.unit_cost).toLocaleString("en-IN",{maximumFractionDigits:4})}</td><td><b>{Number(x.running_balance).toLocaleString("en-IN")} {x.unit}</b></td><td>{x.created_by_name??"System"}</td></tr>)}</tbody></table>{!ledgerRows.length&&<div className="workspace-empty">Selected material/date range ke liye stock ledger entry nahi hai.</div>}</div>}
    {!loading && tab==="Stock Report" && <div className="workspace-table"><div className="form-grid" style={{padding:16}}><Field label="From date"><input type="date" value={reportFrom} onChange={e=>setReportFrom(e.target.value)}/></Field><Field label="To date"><input type="date" value={reportTo} onChange={e=>setReportTo(e.target.value)}/></Field><Field label="Report view"><select value={reportGranularity} onChange={e=>setReportGranularity(e.target.value as "day"|"month")}><option value="day">Day-wise</option><option value="month">Month-wise</option></select></Field><div style={{display:"flex",alignItems:"end",gap:8,flexWrap:"wrap"}}><button className="primary-btn" type="button" onClick={()=>void loadStockReport()}>Generate report</button><button className="outline-btn" type="button" onClick={()=>void downloadStockPdf("day")}>Download Day-wise PDF</button><button className="outline-btn" type="button" onClick={()=>void downloadStockPdf("month")}>Download Monthly PDF</button></div></div><table><thead><tr><th>Date / Month</th><th>Material</th><th>Opening Stock</th><th>Inward</th><th>Issue</th><th>Closing Stock</th><th>Stock Status</th></tr></thead><tbody>{stockReport.map((r,i)=><tr key={r.material_id+"-"+r.bucket_date+"-"+i}><td>{reportGranularity==="month"?new Date(r.bucket_date).toLocaleDateString(undefined,{month:"short",year:"numeric"}):new Date(r.bucket_date).toLocaleDateString()}</td><td><b>{r.material_code}</b><small>{r.material_name}</small></td><td>{Number(r.opening_stock).toLocaleString()} {r.unit}</td><td>{Number(r.inward).toLocaleString()} {r.unit}</td><td>{Number(r.issue).toLocaleString()} {r.unit}</td><td><b>{Number(r.closing_stock).toLocaleString()} {r.unit}</b></td><td><span className={"status "+(r.stock_status==="Healthy"?"stock-green":r.stock_status==="Reorder"?"stock-yellow":"stock-red")}>{r.stock_status}</span></td></tr>)}</tbody></table>{!stockReport.length&&<div className="workspace-empty">No stock movement for the selected period.</div>}</div>}
    {!loading && tab==="FIFO Stock" && <div className="workspace-table"><table><thead><tr><th>Material</th><th>Lot</th><th>Received</th><th>Available</th><th>Unit cost</th><th>FIFO order</th></tr></thead><tbody>{lots.map((l,i)=><tr key={l.lot_id??l.material_id}><td><b>{l.material_code}</b><small>{l.material_name}</small></td><td>{l.lot_number??"—"}</td><td>{l.received_at?new Date(l.received_at).toLocaleDateString():"—"}</td><td>{l.quantity_remaining??"0"} {l.unit}</td><td>{l.unit_cost??"—"}</td><td><span className="status accepted">{l.lot_id?i+1:"No stock"}</span></td></tr>)}</tbody></table>{!lots.length&&<div className="workspace-empty">No available stock lots yet.</div>}</div>}
    {!loading && tab==="Material Issue" && <div className="workspace-table"><div className="grn-lines-head"><b>PPC Production Plan · Pending Material Requisitions</b><span>{ppcRequisitions.filter(x=>x.status!=="issued"&&x.status!=="cancelled").length} pending</span></div><p className="workspace-footnote">PPC Production Plan se bani requisition isi Material Issue section mein aayegi. Machine BOM se auto-map hogi. Manual Material Issue ka option bhi upar New material issue button mein available hai.</p><table><thead><tr><th>Requisition / Plan</th><th>Machine No.</th><th>Material requirements</th><th>Status</th><th>Action</th></tr></thead><tbody>{ppcRequisitions.filter(req=>req.status!=="issued"&&req.status!=="cancelled").map(req=>{const machineRows=Array.from(new Map((req.lines??[]).filter((x:any)=>x.machineId).map((x:any)=>[x.machineId,{id:x.machineId,code:x.machineCode,name:x.machineName}])).values()) as any[];return <tr key={req.id}><td><b>{req.requisition_number}</b><small>{req.plan_number}</small></td><td>{machineRows.map((m:any)=>m.code+" · "+m.name).join(", ")||"Legacy / select manually"}</td><td>{(req.lines??[]).map((x:any)=>x.materialCode+" · "+x.pendingQuantity+" / "+x.requiredQuantity+" "+x.unit).join(", ")}</td><td><span className="status">{String(req.status).replaceAll("_"," ").toUpperCase()}</span></td><td><button className="primary-btn" onClick={()=>{const first=machineRows[0]?.id??machines[0]?.id??"";setSelectedPpcReq(req);setPpcIssueForm({issueNumber:"PPC-ISS-"+Date.now(),issueDate:new Date().toISOString().slice(0,10),machineId:first});setPpcIssueLines((req.lines??[]).filter((x:any)=>Number(x.pendingQuantity)>0&&(!x.machineId||x.machineId===first)).map((x:any)=>({materialId:x.materialId,quantity:String(x.pendingQuantity)})));setError("");}}>Issue from plan</button></td></tr>;})}</tbody></table>{!ppcRequisitions.some(x=>x.status!=="issued"&&x.status!=="cancelled")&&<div className="workspace-empty">Abhi koi pending PPC requisition nahi hai. PPC mein Production Plan save karke Material Requisition bhejiye.</div>}</div>}
    {!loading && tab==="Material Issue" && <div className="workspace-table"><table><thead><tr><th>Issue no.</th><th>Date</th><th>Issued to</th><th>Machine No.</th><th>Material / FIFO lot allocation</th><th>Status</th><th>Slip</th><th>Action</th></tr></thead><tbody>{issues.map(x=><tr key={x.id}><td><b>{x.issue_number}</b></td><td>{new Date(x.issue_date).toLocaleDateString()}</td><td>{x.issue_to}</td><td>{x.machine_code??"—"}{x.machine_name?<small>{x.machine_name}</small>:null}</td><td>{x.lines?.map((line,index)=><div key={line.lineId??index}>{line.materialCode} · {line.quantity} {line.unit} <small>Lot {line.lotNumber}</small></div>)}</td><td><span className="status accepted">{x.status}</span></td><td><button className="text-link" onClick={()=>printSlip("Material Issue Slip",x.issue_number,x.issue_date,x.issue_to,x.lines??[],x.machine_code?x.machine_code+" · "+(x.machine_name??""): "")}>Print slip / PDF</button></td><td><button className="outline-btn" disabled={x.status==="cancelled"} onClick={()=>void deleteEntry("/issues",x.id,"Material Issue (FIFO stock reversal)")}>Delete / Reverse</button></td></tr>)}</tbody></table>{!issues.length&&<div className="workspace-empty"><ClipboardList/>No material issues yet. Post a GRN first to create available FIFO stock.</div>}</div>}
    {!loading && tab==="Suppliers" && <div className="workspace-table"><table><thead><tr><th>Code</th><th>Supplier</th><th>GSTIN</th><th>Phone</th><th>Email</th><th>Status</th><th>Action</th></tr></thead><tbody>{suppliers.map(s=><tr key={s.id}><td><b>{s.supplier_code}</b></td><td>{s.supplier_name}</td><td>{s.gstin??"—"}</td><td>{s.phone??"—"}</td><td>{s.email??"—"}</td><td><span className="status accepted">{s.status}</span></td><td><button className="outline-btn" onClick={()=>void deleteEntry("/suppliers",s.id,"Supplier")}>Delete</button></td></tr>)}</tbody></table>{!suppliers.length&&<div className="workspace-empty"><Truck/>No supplier records yet.</div>}</div>}
    {!loading && tab==="GRN Inward" && <div className="workspace-table"><table><thead><tr><th>GRN no.</th><th>PO no.</th><th>Date</th><th>Supplier</th><th>Items</th><th>Status</th><th>GRN tags</th><th>Action</th></tr></thead><tbody>{grns.map(g=><tr key={g.id}><td><b>{g.grn_number}</b></td><td>{g.po_number??"—"}</td><td>{new Date(g.grn_date).toLocaleDateString()}</td><td>{g.supplier_code} · {g.supplier_name}</td><td>{g.lines?.length??0} line(s)</td><td><span className="status accepted">{g.status}</span></td><td><button className="text-link" onClick={()=>printSlip("GRN Inward Tags",g.grn_number,g.grn_date,g.supplier_name,g.lines??[])}>Print tags / PDF</button></td><td><button className="outline-btn" disabled={g.status==="cancelled"} onClick={()=>void deleteEntry("/grns",g.id,"GRN (only if stock has not been released)")}>Delete / Cancel</button></td></tr>)}</tbody></table>{!grns.length&&<div className="workspace-empty"><ClipboardList/>No GRN records yet. Add a supplier and material before posting the first GRN.</div>}</div>}
    <div className="workspace-footnote">Company-scoped records · API permission checks enabled · FIFO lots are ordered by received date.</div>
  </section>;
}

function Field({label,children}:{label:string;children:ReactNode}) {
  return <label className="workspace-field"><span>{label}</span>{children}</label>;
}

function downloadCsv(filename:string,rows:any[]){if(!rows.length)return;const columns=Object.keys(rows[0]);const quote=(v:unknown)=>'"'+String(v??"").replaceAll('"','""')+'"';const csv=[columns.map(quote).join(","),...rows.map(row=>columns.map(k=>quote(row[k])).join(","))].join("\r\n");const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8;"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);}
