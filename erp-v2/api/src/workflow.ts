import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";

type AuthRequest = Request & { auth?: { userId:string; companyId:string; roleId:string; roleCode:string } };
type Gate = { approvalType:string; moduleCode:string; roleCode:string; label:string; referenceNo:string; requestAction?:"create"|"edit" };
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const configs=(req:Request):Gate|null=>{
 const b=req.body??{},path=req.path,method=req.method;
 if(method==="POST"&&path==="/purchase/orders"&&typeof b.poNumber==="string"&&typeof b.poDate==="string"&&uuid.test(b.supplierId??"")&&Number(b.discountPercent??0)>=0&&Number(b.discountPercent??0)<=100&&Number(b.gstPercent??0)>=0&&Number(b.gstPercent??0)<=100&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>uuid.test(x?.materialId??"")&&Number(x?.quantity)>0&&Number.isFinite(Number(x?.unitPrice))&&Number(x?.unitPrice)>=0))
  return {approvalType:"material_purchase",moduleCode:"purchase",roleCode:"purchase_manager",label:"Purchase Order",referenceNo:b.poNumber};
 if(method==="POST"&&path==="/grns"&&typeof b.grnNumber==="string"&&typeof b.grnDate==="string"&&uuid.test(b.purchaseOrderId??"")&&uuid.test(b.supplierId??"")&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>uuid.test(x?.purchaseOrderLineId??"")&&uuid.test(x?.materialId??"")&&typeof x?.lotNumber==="string"&&Number(x?.quantity)>0&&Number.isFinite(Number(x?.unitCost))&&Number(x?.unitCost)>=0))
  return {approvalType:"material_purchase",moduleCode:"purchase",roleCode:"purchase_manager",label:"GRN Inward",referenceNo:b.grnNumber};
 if(method==="POST"&&path==="/stock/adjustments"&&typeof b.adjustmentNumber==="string"&&typeof b.adjustmentDate==="string"&&typeof b.reason==="string"&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>uuid.test(x?.materialId??"")&&["in","out"].includes(x?.direction)&&Number(x?.quantity)>0&&(x.direction==="in"?typeof x?.lotNumber==="string"&&x.lotNumber.trim().length>0:uuid.test(x?.lotId??""))))
  return {approvalType:"stock_adjustment",moduleCode:"inventory",roleCode:"store_manager",label:"Stock Adjustment",referenceNo:b.adjustmentNumber};
 if(method==="POST"&&path==="/issues"&&typeof b.issueNumber==="string"&&typeof b.issueDate==="string"&&typeof b.issueTo==="string"&&uuid.test(b.machineId??"")&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>uuid.test(x?.materialId??"")&&Number(x?.quantity)>0))
  return {approvalType:"material_issue",moduleCode:"inventory",roleCode:"store_manager",label:"Material Issue",referenceNo:b.issueNumber};
 if(method==="POST"&&/^\/ppc\/requisitions\/[0-9a-f-]+\/issue$/i.test(path)&&typeof b.issueNumber==="string"&&typeof b.issueDate==="string"&&uuid.test(b.machineId??"")&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>uuid.test(x?.materialId??"")&&Number(x?.quantity)>0))
  return {approvalType:"material_issue",moduleCode:"inventory",roleCode:"store_manager",label:"PPC Material Issue",referenceNo:b.issueNumber};
 if(method==="POST"&&path==="/production/returns"&&typeof b.returnNumber==="string"&&typeof b.returnDate==="string"&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>Number(x?.quantity)>0))
  return {approvalType:"production_return",moduleCode:"production",roleCode:"production_manager",label:"Production Return",referenceNo:b.returnNumber};
 if(method==="POST"&&path==="/dispatch"&&typeof b.dispatchNumber==="string"&&typeof b.dispatchDate==="string"&&uuid.test(b.customerId??"")&&Array.isArray(b.lines)&&b.lines.length&&b.lines.every((x:any)=>uuid.test(x?.materialId??"")&&Number(x?.quantity)>0))
  return {approvalType:"dispatch",moduleCode:"dispatch",roleCode:"dispatch_manager",label:"Dispatch",referenceNo:b.dispatchNumber};
 if(method==="POST"&&/^\/dispatch\/[0-9a-f-]+\/cancel$/i.test(path)&&typeof b.dispatchNumber==="string"&&typeof b.reason==="string"&&b.reason.trim().length>0)
  return {approvalType:"dispatch",moduleCode:"dispatch",roleCode:"dispatch_manager",label:"Dispatch Cancellation",referenceNo:b.dispatchNumber,requestAction:"edit"};
 if(method==="POST"&&path==="/quality"&&(Number(b.rejectedQuantity)>0||Number(b.holdQuantity)>0||Number(b.reworkQuantity)>0||Number(b.scrapQuantity)>0)&&typeof b.inspectionNumber==="string")
  return {approvalType:"qa_rejection",moduleCode:"quality",roleCode:"qa_manager",label:"QA Rejection",referenceNo:b.inspectionNumber};
 if(method==="PATCH"&&/^\/qa\/items\/[0-9a-f-]+\/inspect$/i.test(path)&&(Number(b.rejectedQuantity)>0||Number(b.holdQuantity)>0||Number(b.reworkQuantity)>0||Number(b.scrapQuantity)>0)&&typeof b.inspectionNumber==="string")
  return {approvalType:"qa_rejection",moduleCode:"quality",roleCode:"qa_manager",label:"QA Rejection",referenceNo:b.inspectionNumber};
 if(method==="POST"&&path==="/qa/dispositions"&&typeof b.actionNumber==="string"&&uuid.test(b.qaWorkItemId??"")&&Number(b.quantity)>0&&typeof b.reason==="string"&&b.reason.trim().length>0&&b.actionType==="rework"&&uuid.test(b.machineId??"")&&typeof b.plannedDate==="string")
  return {approvalType:"qa_rework",moduleCode:"quality",roleCode:"qa_manager",label:"QA Rework",referenceNo:b.actionNumber};
 if(method==="POST"&&path==="/qa/dispositions"&&typeof b.actionNumber==="string"&&uuid.test(b.qaWorkItemId??"")&&Number(b.quantity)>0&&typeof b.reason==="string"&&b.reason.trim().length>0&&b.actionType==="scrap_disposal"&&typeof b.disposalMethod==="string")
  return {approvalType:"qa_scrap_disposal",moduleCode:"quality",roleCode:"qa_manager",label:"QA Scrap Disposal",referenceNo:b.actionNumber};
 return null;
};
async function companyQuery<T>(pool:Pool,cid:string,fn:(c:import("pg").PoolClient)=>Promise<T>):Promise<T>{
 const c=await pool.connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.company_id',$1,true)",[cid]);const v=await fn(c);await c.query("COMMIT");return v;}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
function safeBody(value:unknown):unknown{
 if(Array.isArray(value))return value.slice(0,100).map(safeBody);
 if(!value||typeof value!=="object")return value;
 const out:Record<string,unknown>={};
 for(const [key,v] of Object.entries(value as Record<string,unknown>)){
  if(/password|token|secret|authorization|hash|credential/i.test(key))out[key]="[REDACTED]";
  else out[key]=safeBody(v);
 }
 return out;
}
export function createAuditMiddleware(pool:Pool){
 return (req:AuthRequest,res:Response,next:NextFunction)=>{
  if(!req.auth||!["POST","PUT","PATCH","DELETE"].includes(req.method))return next();
  const auth={...req.auth},method=req.method,path=req.originalUrl.split("?")[0],serialized=JSON.stringify(safeBody(req.body??{})),body=serialized.length<=12000?serialized:JSON.stringify({truncated:true,preview:serialized.slice(0,11000)});
  res.once("finish",()=>{if(res.statusCode<200||res.statusCode>=400)return;void companyQuery(pool,auth.companyId,async c=>{
   const match=path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
   await c.query("INSERT INTO audit_events(company_id,actor_user_id,event_type,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
    [auth.companyId,auth.userId,(method.toLowerCase()+" "+path).slice(0,80),"api_request",match?.[0]??null,JSON.stringify({method,path,statusCode:res.statusCode,body:JSON.parse(body||"{}")})]);
  }).catch(error=>console.error("Audit append failed",error instanceof Error?error.message:"unknown"));});
  next();
 };
}
export function createWorkflowApprovalGate(pool:Pool){
 return async(req:AuthRequest,res:Response,next:NextFunction)=>{
  const cfg=configs(req),auth=req.auth;if(!cfg||!auth)return next();if(auth.roleCode==="company_admin"&&process.env.NODE_ENV==="test"&&req.header("x-erp-test-admin-bypass")==="1")return next();
  try{
   const approvalId=String(req.header("x-approval-id")??"");
   if(!approvalId&&auth.roleCode!=="company_admin"){const actionColumn=cfg.requestAction==="edit"?"can_edit":"can_create";const allowed=await pool.query(`SELECT ${actionColumn} AS allowed FROM role_module_permissions p JOIN modules m ON m.id=p.module_id WHERE p.role_id=$1 AND m.module_code=$2`,[auth.roleId,cfg.moduleCode]);
   if(allowed.rows[0]?.allowed!==true)return res.status(403).json({success:false,error:{code:"PERMISSION_DENIED",message:(cfg.requestAction==="edit"?"Edit":"Create")+" permission is required before submitting this transaction for approval"}});
   }
   if(approvalId){
    if(!uuid.test(approvalId))return res.status(400).json({success:false,error:{code:"INVALID_APPROVAL_ID",message:"Invalid approval reference"}});
    const validation=await companyQuery(pool,auth.companyId,async c=>{
     const row=(await c.query("SELECT id,status,action_path,action_method,payload,execution_started_at,executed_at FROM approval_requests WHERE company_id=$1 AND id=$2 FOR UPDATE",[auth.companyId,approvalId])).rows[0];
     if(!row||row.status!=="approved"||row.action_path!==req.path||row.action_method!==req.method||!row.payload)return "APPROVAL_NOT_VALID";
     const same=(await c.query("SELECT $1::jsonb = $2::jsonb AS matches",[JSON.stringify(row.payload),JSON.stringify(req.body??{})])).rows[0]?.matches;
     if(!same)return "APPROVAL_PAYLOAD_MISMATCH";
     if(row.executed_at||row.execution_started_at)return "APPROVAL_ALREADY_USED";
     await c.query("UPDATE approval_requests SET execution_started_at=now() WHERE company_id=$1 AND id=$2",[auth.companyId,approvalId]);
     return "ok";
    });
    if(validation!=="ok")return res.status(409).json({success:false,error:{code:validation,message:validation==="APPROVAL_PAYLOAD_MISMATCH"?"Transaction details differ from the approved request":validation==="APPROVAL_ALREADY_USED"?"This approval has already been used or is being executed":"An approved request matching this transaction is required"}});
    res.once("finish",()=>{void companyQuery(pool,auth.companyId,async c=>{
     if(res.statusCode>=200&&res.statusCode<300)await c.query("UPDATE approval_requests SET executed_at=now(),executed_by=$1 WHERE company_id=$2 AND id=$3 AND executed_at IS NULL",[auth.userId,auth.companyId,approvalId]);
     else await c.query("UPDATE approval_requests SET execution_started_at=NULL WHERE company_id=$1 AND id=$2 AND executed_at IS NULL",[auth.companyId,approvalId]);
    }).catch(()=>undefined);});
    return next();
   }
   const b=req.body??{};
   const quantity=(rows:any[])=>rows.reduce((n:number,x:any)=>n+Number(x?.quantity??0),0);
   const lineCount=Array.isArray(b.lines)?b.lines.length:0;
   const subtotal=Array.isArray(b.lines)?b.lines.reduce((n:number,x:any)=>n+Number(x?.quantity??0)*Number(x?.unitPrice??0),0):0;
   const discount=Number(b.discountPercent??0),gst=Number(b.gstPercent??0);
   const purchaseTotal=Number((subtotal-subtotal*discount/100+(subtotal-subtotal*discount/100)*gst/100).toFixed(2));
   let impact="";
   if(cfg.approvalType==="material_purchase"&&req.path==="/purchase/orders")impact=" · "+lineCount+" materials · ₹"+purchaseTotal.toLocaleString("en-IN",{maximumFractionDigits:2});
   else if(cfg.approvalType==="material_purchase"&&req.path==="/grns")impact=" · "+lineCount+" lots · "+quantity(b.lines).toLocaleString("en-IN")+" received qty";
   else if(cfg.approvalType==="stock_adjustment"){const inward=quantity((b.lines??[]).filter((x:any)=>x.direction==="in")),outward=quantity((b.lines??[]).filter((x:any)=>x.direction==="out"));impact=" · "+lineCount+" lines · "+inward.toLocaleString("en-IN")+" inward / "+outward.toLocaleString("en-IN")+" outward";}
   else if(Array.isArray(b.lines))impact=" · "+lineCount+" lines · "+quantity(b.lines).toLocaleString("en-IN")+" quantity";
   else if(cfg.label==="Dispatch Cancellation")impact=" · Stock reversal requested";
   else if(cfg.approvalType==="qa_rework"||cfg.approvalType==="qa_scrap_disposal")impact=" · "+Number(b.quantity??0).toLocaleString("en-IN")+" qty · "+String(b.reason??"").slice(0,120);
   else if(cfg.approvalType==="qa_rejection")impact=" · "+Number(b.rejectedQuantity??0).toLocaleString("en-IN")+" rejected · "+Number(b.holdQuantity??0).toLocaleString("en-IN")+" hold · "+Number(b.reworkQuantity??0).toLocaleString("en-IN")+" rework · "+Number(b.scrapQuantity??0).toLocaleString("en-IN")+" scrap";
   const summary=cfg.label+" · "+cfg.referenceNo+impact+" requested for approval";
   const row=await companyQuery(pool,auth.companyId,async c=>{
    const a=(await c.query("INSERT INTO approval_requests(company_id,approval_type,module_code,required_role_code,entity_type,reference_no,summary,requested_by,payload,action_path,action_method) VALUES($1,$2,$3,$4,'workflow_transaction',$5,$6,$7,$8::jsonb,$9,$10) RETURNING id",
     [auth.companyId,cfg.approvalType,cfg.moduleCode,cfg.roleCode,String(cfg.referenceNo).slice(0,80),summary,auth.userId,JSON.stringify(b),req.path,req.method])).rows[0];
    await c.query("INSERT INTO audit_events(company_id,actor_user_id,event_type,entity_type,entity_id,details) VALUES($1,$2,'approval.requested','approval_request',$3,$4::jsonb)",
     [auth.companyId,auth.userId,a.id,JSON.stringify({approvalType:cfg.approvalType,referenceNo:cfg.referenceNo,actionPath:req.path})]);
    await c.query(`INSERT INTO notifications(company_id,user_id,notification_type,title,message,entity_type,entity_id)
      SELECT $1,cu.user_id,'approval.pending',$2,$3,'approval_request',$4
      FROM company_users cu JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id
      LEFT JOIN role_module_permissions p ON p.role_id=r.id
      LEFT JOIN modules m ON m.id=p.module_id AND m.module_code=$5
      WHERE cu.company_id=$1 AND cu.status='active'
       AND (r.role_code='company_admin' OR r.role_code=$6 OR (m.module_code=$5 AND p.can_approve=true))
      ON CONFLICT DO NOTHING`,
     [auth.companyId,"Approval required: "+cfg.label,cfg.referenceNo+" is waiting for approval.",a.id,cfg.moduleCode,cfg.roleCode]);
    return a;
   });
   return res.status(202).json({success:true,data:{approvalRequired:true,approvalId:row.id,status:"pending",referenceNo:cfg.referenceNo,message:"Transaction saved as an approval request. No stock or dispatch posting has occurred yet."}});
  }catch(error){console.error("Approval gate failed",error instanceof Error?error.message:"unknown");return res.status(500).json({success:false,error:{code:"APPROVAL_GATE_FAILED",message:"Unable to submit this transaction for approval"}});}
 };
}
