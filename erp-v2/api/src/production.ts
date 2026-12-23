import { Router, type Request, type Response, type NextFunction } from "express";
import type { Pool, PoolClient } from "pg";
import { requirePermission } from "./auth.js";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => unknown;
type ProductionRequest = Request & { auth?: { companyId: string; userId: string } };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const textValue = (v: unknown, max=200): v is string => typeof v==="string" && v.trim().length>0 && v.trim().length<=max;
const positive = (v: unknown): v is number => typeof v==="number" && Number.isFinite(v) && v>0;
const validDate = (v: unknown): v is string => typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
async function tx<T>(pool:Pool,companyId:string,work:(c:PoolClient)=>Promise<T>):Promise<T>{
 const c=await pool.connect(); try{await c.query("BEGIN");await c.query("SELECT set_config('app.company_id',$1,true)",[companyId]);const v=await work(c);await c.query("COMMIT");return v;}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
function fail(res:Response,e:unknown,fallback:string){
 const code=(e as {code?:string})?.code;
 if(code==="23505") return res.status(409).json({success:false,error:{code:"DUPLICATE_RECORD",message:"Production number or finished-goods lot already exists"}});
 if(code==="23503") return res.status(400).json({success:false,error:{code:"INVALID_REFERENCE",message:"Selected material or machine is not available in this company"}});
 if(code==="INVALID_MACHINE") return res.status(400).json({success:false,error:{code,message:"Select an active machine from the Machines master"}});
 return res.status(500).json({success:false,error:{code:fallback,message:"Production request could not be completed"}});
}
export function createProductionRouter(pool:Pool,auth:AuthMiddleware){
 const r=Router(); const identity=(req:Request)=>(req as ProductionRequest).auth!;
 r.get("/production/machines",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query("SELECT id,machine_code,machine_name,machine_type,location,status FROM machines WHERE company_id=$1 AND status<>'inactive' ORDER BY machine_code",[companyId]);return q.rows;});
   return res.json({success:true,data});
  }catch(e){return fail(res,e,"PRODUCTION_MACHINES_FAILED");}
 });
 r.get("/production/materials",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query(`SELECT m.id,m.material_code,m.material_name,m.category,m.unit,
    COALESCE(SUM(l.quantity_remaining),0) AS available_stock
    FROM materials m LEFT JOIN stock_lots l ON l.company_id=m.company_id AND l.material_id=m.id AND l.quantity_remaining>0
    WHERE m.company_id=$1 AND m.status='active' GROUP BY m.id ORDER BY m.category,m.material_code`,[companyId]);return q.rows;});return res.json({success:true,data});}
  catch(e){return fail(res,e,"PRODUCTION_MATERIALS_FAILED");}
 });
 r.post("/production/materials",auth,requirePermission(pool,"production","create"),async(req,res)=>{const b=req.body??{};if(!textValue(b.materialCode,60)||!textValue(b.materialName,200)||!["work_in_progress","assy","rework"].includes(b.category)||!textValue(b.unit,20))return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION_MATERIAL",message:"Enter material code, name, WIP / Assy / Rework category and unit"}});try{const cid=identity(req).companyId;const data=await tx(pool,cid,async c=>(await c.query("INSERT INTO materials(company_id,material_code,material_name,category,unit,minimum_stock,reorder_level) VALUES($1,$2,$3,$4,$5,0,0) RETURNING id,material_code,material_name,category,unit,status",[cid,b.materialCode.trim().toUpperCase(),b.materialName.trim(),b.category,b.unit.trim().toUpperCase()])).rows[0]);return res.status(201).json({success:true,data});}catch(e){return fail(res,e,"PRODUCTION_MATERIAL_CREATE_FAILED");}});
 r.get("/production",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query(`SELECT p.id,p.production_number,p.production_date,p.shift,p.machine_name,p.supervisor_name,p.remarks,p.status,
    COALESCE((SELECT json_agg(json_build_object('materialCode',m.material_code,'materialName',m.material_name,'category',m.category,'lotNumber',s.lot_number,'quantity',o.quantity_produced,'unitCost',o.unit_cost)) FROM production_outputs o JOIN materials m ON m.id=o.material_id AND m.company_id=o.company_id JOIN stock_lots s ON s.production_output_line_id=o.id AND s.company_id=o.company_id WHERE o.production_id=p.id AND o.company_id=p.company_id),'[]'::json) outputs,
    COALESCE((SELECT json_agg(json_build_object('consumptionId',pc.id,'materialCode',m.material_code,'materialName',m.material_name,'lotNumber',s.lot_number,'quantity',pc.quantity_consumed,'returnedQuantity',(SELECT COALESCE(SUM(prl.quantity_returned),0) FROM production_return_lines prl JOIN production_return_headers prh ON prh.id=prl.return_id AND prh.company_id=prl.company_id WHERE prl.company_id=pc.company_id AND prl.consumption_id=pc.id AND prh.status='posted'),'unitCost',pc.unit_cost)) FROM production_consumptions pc JOIN materials m ON m.id=pc.material_id AND m.company_id=pc.company_id JOIN stock_lots s ON s.id=pc.lot_id AND s.company_id=pc.company_id WHERE pc.production_id=p.id AND pc.company_id=p.company_id),'[]'::json) consumptions
    FROM production_orders p WHERE p.company_id=$1 ORDER BY p.production_date DESC,p.created_at DESC LIMIT 500`,[companyId]);return q.rows;});return res.json({success:true,data});}catch(e){return fail(res,e,"PRODUCTION_LIST_FAILED");}
 });
 r.get("/production/return-issues",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query(`SELECT h.id,h.issue_number,h.issue_date,h.issue_to,h.machine_id,mn.machine_code,mn.machine_name,
    COALESCE(json_agg(json_build_object('issueLineId',il.id,'materialId',il.material_id,'materialCode',m.material_code,
      'materialName',m.material_name,'unit',m.unit,'lotNumber',sl.lot_number,'quantityIssued',il.quantity_issued,
      'returnedQuantity',COALESCE(ret.returned_quantity,0),'remainingQuantity',GREATEST(0,il.quantity_issued-COALESCE(ret.returned_quantity,0)),
      'unitCost',il.unit_cost)) FILTER(WHERE il.id IS NOT NULL AND il.quantity_issued-COALESCE(ret.returned_quantity,0)>0.0005),'[]'::json) lines
    FROM issue_headers h JOIN machines mn ON mn.id=h.machine_id AND mn.company_id=h.company_id
    LEFT JOIN issue_lines il ON il.issue_id=h.id AND il.company_id=h.company_id
    LEFT JOIN materials m ON m.id=il.material_id AND m.company_id=il.company_id
    LEFT JOIN stock_lots sl ON sl.id=il.lot_id AND sl.company_id=il.company_id
    LEFT JOIN LATERAL (SELECT SUM(prl.quantity_returned) returned_quantity FROM production_return_lines prl
      JOIN production_return_headers prh ON prh.id=prl.return_id AND prh.company_id=prl.company_id
      WHERE prl.company_id=il.company_id AND prl.issue_line_id=il.id AND prh.status IN ('posted','pending_store')) ret ON true
    WHERE h.company_id=$1 AND h.status='posted' AND mn.status<>'inactive'
    GROUP BY h.id,mn.id HAVING COALESCE(SUM(il.quantity_issued-COALESCE(ret.returned_quantity,0)) FILTER(WHERE il.id IS NOT NULL),0)>0.0005
    ORDER BY h.issue_date DESC,h.created_at DESC LIMIT 500`,[companyId]);return q.rows;});return res.json({success:true,data});}
  catch(e){return fail(res,e,"PRODUCTION_RETURN_ISSUES_FAILED");}
 });
 r.post("/production",auth,requirePermission(pool,"production","create"),async(req,res)=>{
  const {productionNumber,productionDate,shift=null,machineId=null,supervisorName=null,remarks=null,consumptions,outputs}=req.body??{};
  if((productionNumber != null && productionNumber !== "" && !textValue(productionNumber,60))||!validDate(productionDate)||(shift!==null&&!textValue(shift,30))||!uuidPattern.test(machineId??"")||(supervisorName!==null&&!textValue(supervisorName,120))||(remarks!==null&&typeof remarks!=="string")||!Array.isArray(consumptions)||consumptions.length<1||consumptions.length>100||!Array.isArray(outputs)||outputs.length<1||outputs.length>50)
   return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION",message:"Enter production number/date, at least one RM consumption and one FG output"}});
  if(consumptions.some((x:any)=>!uuidPattern.test(x?.materialId??"")||!positive(x?.quantity))||outputs.some((x:any)=>!uuidPattern.test(x?.materialId??"")||(x?.lotNumber != null && x.lotNumber !== "" && !textValue(x?.lotNumber,80))||!positive(x?.quantity)))
   return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION_LINES",message:"Each RM/FG line needs a valid material and positive quantity; FG lot numbers are generated automatically"}});
  try{
   const companyId=identity(req).companyId,actorId=identity(req).userId;
   const data=await tx(pool,companyId,async c=>{
    const machine=(await c.query("SELECT machine_name FROM machines WHERE id=$1 AND company_id=$2 AND status<>'inactive' FOR SHARE",[machineId,companyId])).rows[0];
   if(!machine){const e:any=new Error("INVALID_MACHINE");e.code="INVALID_MACHINE";throw e;}
   const matchedPlan=(await c.query(`SELECT p.id,COUNT(DISTINCT pl.id)::int matched_lines
     FROM ppc_plans p JOIN ppc_plan_lines pl ON pl.plan_id=p.id AND pl.company_id=p.company_id
     WHERE p.company_id=$1 AND p.plan_date=$2 AND p.status NOT IN ('cancelled','superseded')
       AND pl.part_id=ANY($3::uuid[]) AND (pl.machine_id=$4 OR pl.machine_id IS NULL)
       AND pl.produced_quantity+0.0005<pl.planned_quantity
     GROUP BY p.id,p.created_at ORDER BY matched_lines DESC,p.created_at DESC LIMIT 1`,
     [companyId,productionDate,outputs.map((x:any)=>x.materialId),machineId])).rows[0]??null;
   const header=await c.query("INSERT INTO production_orders(company_id,production_number,production_date,shift,machine_name,supervisor_name,remarks,status,created_by,ppc_plan_id) VALUES($1,$2,$3,$4,$5,$6,$7,'qa_pending',$8,$9) RETURNING id,production_number,production_date,status,ppc_plan_id",[companyId,typeof productionNumber === "string" ? productionNumber.trim().toUpperCase() : "",productionDate,shift,machine.machine_name,supervisorName,remarks,actorId,matchedPlan?.id??null]);
    const productionId=header.rows[0].id;let consumptionLine=0;let totalCost=0;let totalInput=0;
    const consumed:any[]=[];
    for(const line of consumptions){
     const material=await c.query("SELECT id,category FROM materials WHERE id=$1 AND company_id=$2 AND status='active' FOR SHARE",[line.materialId,companyId]);
     if(!material.rowCount||!["raw_material","bought_out","packing","consumable","master_batch"].includes(material.rows[0].category)){const e:any=new Error("INVALID_RM");e.code="INVALID_RM";throw e;}
     let remaining=line.quantity;
     const lots=await c.query("SELECT id,lot_number,quantity_remaining,unit_cost FROM stock_lots WHERE company_id=$1 AND material_id=$2 AND quantity_remaining>0 ORDER BY received_at,id FOR UPDATE",[companyId,line.materialId]);
     const available=lots.rows.reduce((s:any,l:any)=>s+Number(l.quantity_remaining),0);
     if(available+0.0005<remaining){const e:any=new Error("INSUFFICIENT_STOCK");e.code="INSUFFICIENT_STOCK";e.available=available;e.materialId=line.materialId;throw e;}
     for(const lot of lots.rows){if(remaining<=0.0000001)break;const take=Math.min(remaining,Number(lot.quantity_remaining));await c.query("UPDATE stock_lots SET quantity_remaining=quantity_remaining-$1 WHERE id=$2 AND company_id=$3",[take,lot.id,companyId]);
      await c.query("INSERT INTO production_consumptions(company_id,production_id,line_no,material_id,lot_id,quantity_consumed,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7)",[companyId,productionId,++consumptionLine,line.materialId,lot.id,take,lot.unit_cost]);
      await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_out,unit_cost,created_by) VALUES($1,$2,$3,'material_issue','production',$4,$5,$6,$7)",[companyId,line.materialId,lot.id,productionId,take,lot.unit_cost,actorId]);
      totalCost+=take*Number(lot.unit_cost);totalInput+=take;consumed.push({materialId:line.materialId,lotNumber:lot.lot_number,quantity:take,unitCost:Number(lot.unit_cost)});remaining=Math.max(0,remaining-take);
     }
    }
    const outputRows:any[]=[];let outputLine=0;const totalOutputQuantity=outputs.reduce((sum:number,line:any)=>sum+line.quantity,0);const outputCost=totalOutputQuantity>0?totalCost/totalOutputQuantity:0;
    for(const output of outputs){
     const fg=await c.query("SELECT id,category FROM materials WHERE id=$1 AND company_id=$2 AND status='active' FOR SHARE",[output.materialId,companyId]);
     if(!fg.rowCount||!['finished_good','work_in_progress','assy','rework'].includes(fg.rows[0].category)){const e:any=new Error("INVALID_FG");e.code="INVALID_FG";throw e;}
     const planLine=matchedPlan?.id?(await c.query(`SELECT pl.id,pl.planned_quantity FROM ppc_plan_lines pl
       WHERE pl.company_id=$1 AND pl.plan_id=$2 AND pl.part_id=$3
         AND (pl.machine_id=$4 OR pl.machine_id IS NULL)
       ORDER BY (pl.machine_id=$4) DESC,pl.line_no LIMIT 1 FOR UPDATE`,
       [companyId,matchedPlan.id,output.materialId,machineId])).rows[0]??null:null;
     const inserted=await c.query("INSERT INTO production_outputs(company_id,production_id,line_no,material_id,lot_number,quantity_produced,unit_cost,ppc_plan_line_id,planned_quantity) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,material_id,lot_number,quantity_produced,unit_cost",[companyId,productionId,++outputLine,output.materialId,typeof output.lotNumber === "string" ? output.lotNumber.trim() : "",output.quantity,outputCost,planLine?.id??null,planLine?.planned_quantity??0]);
     const row=inserted.rows[0];
     const lot=await c.query("INSERT INTO stock_lots(company_id,material_id,production_output_line_id,lot_number,quantity_received,quantity_remaining,unit_cost,qa_status,location_code) VALUES($1,$2,$3,$4,$5,0,$6,'pending','QA-HOLD') RETURNING id",[companyId,row.material_id,row.id,row.lot_number,row.quantity_produced,row.unit_cost]);
     await c.query("INSERT INTO qa_work_items(company_id,source_type,source_id,source_line_id,material_id,lot_id,quantity,status,created_by) VALUES($1,'production_fg',$2,$3,$4,$5,$6,'pending',$7)",[companyId,productionId,row.id,row.material_id,lot.rows[0].id,row.quantity_produced,actorId]);
     outputRows.push({materialId:row.material_id,category:fg.rows[0].category,lotId:lot.rows[0].id,lotNumber:row.lot_number,quantity:Number(row.quantity_produced),unitCost:Number(row.unit_cost),qaStatus:"pending"});
    }
    return {...header.rows[0],consumed,outputs:outputRows,totalMaterialCost:Number(totalCost.toFixed(4))};
   });
   return res.status(201).json({success:true,data});
  }catch(e){const code=(e as {code?:string})?.code;if(code==="INSUFFICIENT_STOCK")return res.status(409).json({success:false,error:{code,message:"Insufficient FIFO stock; production entry was not posted",available:(e as any).available,materialId:(e as any).materialId}});if(code==="INVALID_RM")return res.status(400).json({success:false,error:{code,message:"RM consumption must select active raw/bought-out/packing/consumable/WIP material"}});if(code==="INVALID_FG")return res.status(400).json({success:false,error:{code,message:"Production output must select an active Finished Good, WIP, Assy or Rework material"}});return fail(res,e,"PRODUCTION_CREATE_FAILED");}
 });

 r.get("/production/returns",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query(`SELECT h.id,h.return_number,h.return_date,h.remarks,h.status,
    p.production_number,ih.issue_number,COALESCE(p.production_number,ih.issue_number) AS reference_number,
    COALESCE(rm.machine_name,p.machine_name) AS machine_name,rm.machine_code,
    COALESCE(json_agg(json_build_object('materialCode',m.material_code,'materialName',m.material_name,'lotNumber',s.lot_number,'quantity',l.quantity_returned,'unitCost',l.unit_cost,'issueLineId',l.issue_line_id)) FILTER(WHERE l.id IS NOT NULL),'[]'::json) lines
    FROM production_return_headers h
    LEFT JOIN production_orders p ON p.id=h.production_id AND p.company_id=h.company_id
    LEFT JOIN issue_headers ih ON ih.id=h.issue_id AND ih.company_id=h.company_id
    LEFT JOIN machines rm ON rm.id=h.machine_id AND rm.company_id=h.company_id
    LEFT JOIN production_return_lines l ON l.return_id=h.id AND l.company_id=h.company_id
    LEFT JOIN materials m ON m.id=l.material_id AND m.company_id=l.company_id
    LEFT JOIN stock_lots s ON s.id=l.lot_id AND s.company_id=l.company_id
    WHERE h.company_id=$1 GROUP BY h.id,p.id,ih.id,rm.id ORDER BY h.return_date DESC,h.created_at DESC LIMIT 500`,[companyId]);return q.rows;});return res.json({success:true,data});}
  catch(e){return fail(res,e,"PRODUCTION_RETURN_LIST_FAILED");}
 });
 r.post("/production/returns",auth,requirePermission(pool,"production","create"),async(req,res)=>{
  const {returnNumber,returnDate,productionId=null,issueId=null,machineId=null,remarks=null,lines}=req.body??{};
  const issueMode=typeof issueId==="string"&&uuidPattern.test(issueId);
  const legacyMode=!issueId&&typeof productionId==="string"&&uuidPattern.test(productionId)&&typeof machineId==="string"&&uuidPattern.test(machineId);
  if((returnNumber != null && returnNumber !== "" && !textValue(returnNumber,60))||!validDate(returnDate)||(!issueMode&&!legacyMode)||(issueMode&&!uuidPattern.test(machineId??""))||(remarks!==null&&typeof remarks!=="string")||!Array.isArray(lines)||lines.length<1||lines.length>100||
    lines.some((x:any)=>!(issueMode?uuidPattern.test(x?.issueLineId??""):uuidPattern.test(x?.consumptionId??""))||!positive(x?.quantity))||
    new Set(lines.map((x:any)=>issueMode?x.issueLineId:x.consumptionId)).size!==lines.length)
   return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION_RETURN",message:"Select an Issue Slip or legacy production batch and enter valid return quantities"}});
  try{const companyId=identity(req).companyId,actorId=identity(req).userId;const data=await tx(pool,companyId,async c=>{
   let actualMachineId=machineId;
   if(issueMode){
    const issue=await c.query("SELECT h.id,h.machine_id,m.machine_code,m.machine_name FROM issue_headers h JOIN machines m ON m.id=h.machine_id AND m.company_id=h.company_id WHERE h.id=$1 AND h.company_id=$2 AND h.status='posted' AND m.status<>'inactive' FOR UPDATE OF h",[issueId,companyId]);
    if(!issue.rowCount||!issue.rows[0].machine_id){const e:any=new Error("ISSUE_NOT_FOUND");e.code="ISSUE_NOT_FOUND";throw e;}
    actualMachineId=issue.rows[0].machine_id;if(machineId!==actualMachineId){const e:any=new Error("INVALID_RETURN_MACHINE");e.code="INVALID_RETURN_MACHINE";throw e;}
   }else{
    const machine=await c.query("SELECT id FROM machines WHERE id=$1 AND company_id=$2 AND status<>'inactive'",[machineId,companyId]);
    if(!machine.rowCount){const e:any=new Error("INVALID_RETURN_MACHINE");e.code="INVALID_RETURN_MACHINE";throw e;}
    const production=await c.query("SELECT id FROM production_orders WHERE id=$1 AND company_id=$2",[productionId,companyId]);
    if(!production.rowCount){const e:any=new Error("PRODUCTION_NOT_FOUND");e.code="PRODUCTION_NOT_FOUND";throw e;}
   }
   const header=issueMode
    ?await c.query("INSERT INTO production_return_headers(company_id,return_number,return_date,issue_id,machine_id,remarks,status,created_by) VALUES($1,$2,$3,$4,$5,$6,'pending_store',$7) RETURNING id,return_number,return_date",[companyId,typeof returnNumber === "string" ? returnNumber.trim().toUpperCase() : "",returnDate,issueId,actualMachineId,remarks,actorId])
    :await c.query("INSERT INTO production_return_headers(company_id,return_number,return_date,production_id,machine_id,remarks,status,created_by) VALUES($1,$2,$3,$4,$5,$6,'pending_store',$7) RETURNING id,return_number,return_date",[companyId,typeof returnNumber === "string" ? returnNumber.trim().toUpperCase() : "",returnDate,productionId,actualMachineId,remarks,actorId]);
   const returned:any[]=[];
   for(const line of lines){
    let materialId:string,lotId:string,unitCost:number,lotNumber:string,productionForLine:string|null=null,consumptionId:string|null=null,issueLineId:string|null=null;
    if(issueMode){
     const q=await c.query(`SELECT il.id,il.material_id,il.lot_id,il.quantity_issued,il.unit_cost,sl.lot_number
      FROM issue_lines il JOIN issue_headers ih ON ih.id=il.issue_id AND ih.company_id=il.company_id
      JOIN stock_lots sl ON sl.id=il.lot_id AND sl.company_id=il.company_id
      WHERE il.id=$1 AND ih.id=$2 AND ih.company_id=$3 AND ih.status='posted' FOR UPDATE OF il,sl`,[line.issueLineId,issueId,companyId]);
     if(!q.rowCount){const e:any=new Error("ISSUE_LINE_NOT_FOUND");e.code="ISSUE_LINE_NOT_FOUND";throw e;}
     const previous=await c.query("SELECT COALESCE(SUM(l.quantity_returned),0) total FROM production_return_lines l JOIN production_return_headers h ON h.id=l.return_id AND h.company_id=l.company_id WHERE l.company_id=$1 AND l.issue_line_id=$2 AND h.status IN ('posted','pending_store')",[companyId,line.issueLineId]);
     const remaining=Number(q.rows[0].quantity_issued)-Number(previous.rows[0].total);
     if(line.quantity>remaining+0.0005){const e:any=new Error("RETURN_EXCEEDS_ISSUED");e.code="RETURN_EXCEEDS_ISSUED";e.remaining=Math.max(0,remaining);throw e;}
     materialId=q.rows[0].material_id;lotId=q.rows[0].lot_id;unitCost=Number(q.rows[0].unit_cost);lotNumber=q.rows[0].lot_number;issueLineId=line.issueLineId;
    }else{
     const q=await c.query(`SELECT pc.id,pc.production_id,pc.material_id,pc.lot_id,pc.quantity_consumed,pc.unit_cost,s.lot_number
      FROM production_consumptions pc JOIN stock_lots s ON s.id=pc.lot_id AND s.company_id=pc.company_id
      WHERE pc.id=$1 AND pc.production_id=$2 AND pc.company_id=$3 FOR UPDATE OF pc,s`,[line.consumptionId,productionId,companyId]);
     if(!q.rowCount){const e:any=new Error("CONSUMPTION_NOT_FOUND");e.code="CONSUMPTION_NOT_FOUND";throw e;}
     const previous=await c.query("SELECT COALESCE(SUM(l.quantity_returned),0) total FROM production_return_lines l JOIN production_return_headers h ON h.id=l.return_id AND h.company_id=l.company_id WHERE l.company_id=$1 AND l.consumption_id=$2 AND h.status IN ('posted','pending_store')",[companyId,line.consumptionId]);
     const remaining=Number(q.rows[0].quantity_consumed)-Number(previous.rows[0].total);
     if(line.quantity>remaining+0.0005){const e:any=new Error("RETURN_EXCEEDS_CONSUMED");e.code="RETURN_EXCEEDS_CONSUMED";e.remaining=Math.max(0,remaining);throw e;}
     materialId=q.rows[0].material_id;lotId=q.rows[0].lot_id;unitCost=Number(q.rows[0].unit_cost);lotNumber=q.rows[0].lot_number;productionForLine=productionId;consumptionId=line.consumptionId;
    }
    const returnLine=await c.query("INSERT INTO production_return_lines(company_id,return_id,production_id,consumption_id,issue_line_id,material_id,lot_id,quantity_returned,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",[companyId,header.rows[0].id,productionForLine,consumptionId,issueLineId,materialId,lotId,line.quantity,unitCost]);
    await c.query("INSERT INTO qa_work_items(company_id,source_type,source_id,source_line_id,material_id,lot_id,quantity,status,created_by) VALUES($1,'production_return',$2,$3,$4,$5,$6,'pending',$7)",[companyId,header.rows[0].id,returnLine.rows[0].id,materialId,lotId,line.quantity,actorId]);
    returned.push({materialId,lotNumber,quantity:line.quantity,storeStatus:"pending"});
   }
   return {...header.rows[0],machineId:actualMachineId,returned};
  });return res.status(201).json({success:true,data});}
  catch(e){const code=(e as {code?:string})?.code;if(code==="INVALID_RETURN_MACHINE")return res.status(400).json({success:false,error:{code,message:"Select an active machine from this company"}});if(code==="ISSUE_NOT_FOUND")return res.status(400).json({success:false,error:{code,message:"Selected Issue Slip has no active machine or is unavailable"}});if(code==="ISSUE_LINE_NOT_FOUND")return res.status(400).json({success:false,error:{code,message:"Selected material line does not belong to this Issue Slip"}});if(code==="PRODUCTION_NOT_FOUND")return res.status(400).json({success:false,error:{code,message:"Selected production batch is not available in this company"}});if(code==="CONSUMPTION_NOT_FOUND")return res.status(400).json({success:false,error:{code,message:"Selected RM consumption does not belong to this production batch"}});if(code==="RETURN_EXCEEDS_CONSUMED"||code==="RETURN_EXCEEDS_ISSUED")return res.status(409).json({success:false,error:{code,message:"Return quantity exceeds the unreturned issued/consumed quantity",remaining:(e as any).remaining}});return fail(res,e,"PRODUCTION_RETURN_CREATE_FAILED");}
 });

 r.delete("/production/returns/:id", auth, requirePermission(pool,"production","delete"),async(req,res)=>{if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_RETURN_ID",message:"Invalid production return id"}});try{const companyId=identity(req).companyId;const d=await tx(pool,companyId,async c=>{const h=(await c.query("SELECT id,status FROM production_return_headers WHERE company_id=$1 AND id=$2 FOR UPDATE",[companyId,req.params.id])).rows[0];if(!h)throw Object.assign(new Error("RETURN_NOT_FOUND"),{code:"RETURN_NOT_FOUND"});if(h.status==="posted")throw Object.assign(new Error("RETURN_ALREADY_STORED"),{code:"RETURN_ALREADY_STORED"});if(h.status==="cancelled")throw Object.assign(new Error("RETURN_CANCELLED"),{code:"RETURN_CANCELLED"});const received=await c.query("SELECT 1 FROM qa_work_items WHERE company_id=$1 AND source_type='production_return' AND source_id=$2 AND store_received=true LIMIT 1",[companyId,h.id]);if(received.rowCount)throw Object.assign(new Error("RETURN_ALREADY_STORED"),{code:"RETURN_ALREADY_STORED"});await c.query("UPDATE qa_work_items SET accepted_quantity=0,rejected_quantity=quantity,status='rejected',store_received=true,remarks='Production return cancelled by user',updated_at=now() WHERE company_id=$1 AND source_type='production_return' AND source_id=$2 AND store_received=false",[companyId,h.id]);await c.query("UPDATE production_return_headers SET status='cancelled' WHERE company_id=$1 AND id=$2",[companyId,h.id]);return {id:h.id,status:"cancelled"};});return res.json({success:true,data:d});}catch(e){const code=(e as any)?.code;if(code==="RETURN_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"Production return not found"}});if(code==="RETURN_ALREADY_STORED")return res.status(409).json({success:false,error:{code,message:"Return has already been accepted into Store; it cannot be deleted safely"}});if(code==="RETURN_CANCELLED")return res.status(409).json({success:false,error:{code,message:"Return already cancelled"}});return fail(res,e,"PRODUCTION_RETURN_CANCEL_FAILED");}});
 r.delete("/production/:id", auth, requirePermission(pool,"production","delete"),async(req,res)=>{
   if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION_ID",message:"Invalid production id"}});
   try{const companyId=identity(req).companyId,actorId=identity(req).userId;const data=await tx(pool,companyId,async c=>{
    const p=(await c.query("SELECT id,status,ppc_plan_id FROM production_orders WHERE company_id=$1 AND id=$2 FOR UPDATE",[companyId,req.params.id])).rows[0];
    if(!p)throw Object.assign(new Error("PRODUCTION_NOT_FOUND"),{code:"PRODUCTION_NOT_FOUND"});
    if(p.status==="cancelled")throw Object.assign(new Error("PRODUCTION_CANCELLED"),{code:"PRODUCTION_CANCELLED"});
    const returns=await c.query("SELECT 1 FROM production_return_headers WHERE company_id=$1 AND production_id=$2 AND status<>'cancelled' LIMIT 1",[companyId,p.id]);
    if(returns.rowCount)throw Object.assign(new Error("PRODUCTION_HAS_RETURNS"),{code:"PRODUCTION_HAS_RETURNS"});
    const outputs=(await c.query("SELECT o.id,o.material_id,o.quantity_produced,o.actual_produced_quantity,o.ok_quantity,o.rejected_quantity,l.id lot_id,l.quantity_remaining FROM production_outputs o JOIN stock_lots l ON l.company_id=o.company_id AND l.production_output_line_id=o.id WHERE o.company_id=$1 AND o.production_id=$2 FOR UPDATE OF l",[companyId,p.id])).rows;
    for(const out of outputs){const dispatched=await c.query("SELECT 1 FROM dispatch_lines dl JOIN dispatch_headers dh ON dh.id=dl.dispatch_id AND dh.company_id=dl.company_id WHERE dl.company_id=$1 AND dl.lot_id=$2 AND dh.status='dispatched' LIMIT 1",[companyId,out.lot_id]);if(dispatched.rowCount)throw Object.assign(new Error("PRODUCTION_FG_DISPATCHED"),{code:"PRODUCTION_FG_DISPATCHED"});}
    for(const out of outputs){const approved=(await c.query("SELECT COALESCE(SUM(quantity_in),0) qty FROM stock_ledger WHERE company_id=$1 AND lot_id=$2 AND reference_type='production' AND reference_id=$3",[companyId,out.lot_id,p.id])).rows[0];const qty=Number(approved.qty);if(qty>0){await c.query("UPDATE stock_lots SET quantity_remaining=0,qa_status='rejected',location_code='REJECTION' WHERE company_id=$1 AND id=$2",[companyId,out.lot_id]);await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_out,unit_cost,created_by) SELECT $1,$2,$3,'adjustment_out','production_reversal',$4,$5,unit_cost,$6 FROM stock_lots WHERE company_id=$1 AND id=$3",[companyId,out.material_id,out.lot_id,p.id,qty,actorId]);}}
    const consumptions=(await c.query("SELECT material_id,lot_id,quantity_consumed,unit_cost FROM production_consumptions WHERE company_id=$1 AND production_id=$2 FOR UPDATE",[companyId,p.id])).rows;
    for(const x of consumptions){await c.query("UPDATE stock_lots SET quantity_remaining=quantity_remaining+$1 WHERE company_id=$2 AND id=$3",[x.quantity_consumed,companyId,x.lot_id]);await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_in,unit_cost,created_by) VALUES($1,$2,$3,'adjustment_in','production_reversal',$4,$5,$6,$7)",[companyId,x.material_id,x.lot_id,p.id,x.quantity_consumed,x.unit_cost,actorId]);}
    await c.query("UPDATE qa_work_items SET accepted_quantity=0,rejected_quantity=quantity,status='rejected',remarks='Production entry cancelled',updated_at=now() WHERE company_id=$1 AND source_type='production_fg' AND source_id=$2 AND status='pending'",[companyId,p.id]);
    await c.query("UPDATE production_orders SET status='cancelled' WHERE company_id=$1 AND id=$2",[companyId,p.id]);
    if(p.ppc_plan_id){await c.query(`UPDATE ppc_plan_lines pl SET produced_quantity=GREATEST(0,pl.produced_quantity-x.produced),ok_quantity=GREATEST(0,pl.ok_quantity-x.ok),rejected_quantity=GREATEST(0,pl.rejected_quantity-x.rejected) FROM (SELECT ppc_plan_line_id,SUM(COALESCE(NULLIF(actual_produced_quantity,0),quantity_produced)) produced,SUM(ok_quantity) ok,SUM(rejected_quantity) rejected FROM production_outputs WHERE company_id=$1 AND production_id=$2 AND ppc_plan_line_id IS NOT NULL GROUP BY ppc_plan_line_id) x WHERE pl.company_id=$1 AND pl.id=x.ppc_plan_line_id`,[companyId,p.id]);await c.query("UPDATE ppc_plans SET status='issued' WHERE company_id=$1 AND id=$2",[companyId,p.ppc_plan_id]);}
    return {id:p.id,status:"cancelled",reversedConsumptions:consumptions.length,reversedFgLots:outputs.length};
   });return res.json({success:true,data});}
   catch(e){const code=(e as any)?.code;if(code==="PRODUCTION_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"Production entry not found"}});if(code==="PRODUCTION_CANCELLED")return res.status(409).json({success:false,error:{code,message:"Production entry already cancelled"}});if(code==="PRODUCTION_HAS_RETURNS")return res.status(409).json({success:false,error:{code,message:"Production has return entries; cancel the return records first"}});if(code==="PRODUCTION_FG_DISPATCHED")return res.status(409).json({success:false,error:{code,message:"FG from this production has already been dispatched; production cannot be reversed"}});return fail(res,e,"PRODUCTION_CANCEL_FAILED");}
  });
 return r;
}
