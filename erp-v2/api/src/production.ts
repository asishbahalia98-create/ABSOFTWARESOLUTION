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
 if(code==="23503") return res.status(400).json({success:false,error:{code:"INVALID_REFERENCE",message:"Selected material is not available in this company"}});
 return res.status(500).json({success:false,error:{code:fallback,message:"Production request could not be completed"}});
}
export function createProductionRouter(pool:Pool,auth:AuthMiddleware){
 const r=Router(); const identity=(req:Request)=>(req as ProductionRequest).auth!;
 r.get("/production/materials",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query(`SELECT m.id,m.material_code,m.material_name,m.category,m.unit,
    COALESCE(SUM(l.quantity_remaining),0) AS available_stock
    FROM materials m LEFT JOIN stock_lots l ON l.company_id=m.company_id AND l.material_id=m.id AND l.quantity_remaining>0
    WHERE m.company_id=$1 AND m.status='active' GROUP BY m.id ORDER BY m.category,m.material_code`,[companyId]);return q.rows;});return res.json({success:true,data});}
  catch(e){return fail(res,e,"PRODUCTION_MATERIALS_FAILED");}
 });
 r.get("/production",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await tx(pool,companyId,async c=>{
   const q=await c.query(`SELECT p.id,p.production_number,p.production_date,p.shift,p.machine_name,p.supervisor_name,p.remarks,p.status,
    COALESCE((SELECT json_agg(json_build_object('materialCode',m.material_code,'materialName',m.material_name,'lotNumber',s.lot_number,'quantity',o.quantity_produced,'unitCost',o.unit_cost)) FROM production_outputs o JOIN materials m ON m.id=o.material_id AND m.company_id=o.company_id JOIN stock_lots s ON s.production_output_line_id=o.id AND s.company_id=o.company_id WHERE o.production_id=p.id AND o.company_id=p.company_id),'[]'::json) outputs,
    COALESCE((SELECT json_agg(json_build_object('materialCode',m.material_code,'materialName',m.material_name,'lotNumber',s.lot_number,'quantity',pc.quantity_consumed,'unitCost',pc.unit_cost)) FROM production_consumptions pc JOIN materials m ON m.id=pc.material_id AND m.company_id=pc.company_id JOIN stock_lots s ON s.id=pc.lot_id AND s.company_id=pc.company_id WHERE pc.production_id=p.id AND pc.company_id=p.company_id),'[]'::json) consumptions
    FROM production_orders p WHERE p.company_id=$1 ORDER BY p.production_date DESC,p.created_at DESC LIMIT 500`,[companyId]);return q.rows;});return res.json({success:true,data});}catch(e){return fail(res,e,"PRODUCTION_LIST_FAILED");}
 });
 r.post("/production",auth,requirePermission(pool,"production","create"),async(req,res)=>{
  const {productionNumber,productionDate,shift=null,machineName=null,supervisorName=null,remarks=null,consumptions,outputs}=req.body??{};
  if(!textValue(productionNumber,60)||!validDate(productionDate)||(shift!==null&&!textValue(shift,30))||(machineName!==null&&!textValue(machineName,100))||(supervisorName!==null&&!textValue(supervisorName,120))||(remarks!==null&&typeof remarks!=="string")||!Array.isArray(consumptions)||consumptions.length<1||consumptions.length>100||!Array.isArray(outputs)||outputs.length<1||outputs.length>50)
   return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION",message:"Enter production number/date, at least one RM consumption and one FG output"}});
  if(consumptions.some((x:any)=>!uuidPattern.test(x?.materialId??"")||!positive(x?.quantity))||outputs.some((x:any)=>!uuidPattern.test(x?.materialId??"")||!textValue(x?.lotNumber,80)||!positive(x?.quantity)))
   return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION_LINES",message:"Each RM/FG line needs a valid material, positive quantity and FG lot number"}});
  try{
   const companyId=identity(req).companyId,actorId=identity(req).userId;
   const data=await tx(pool,companyId,async c=>{
    const header=await c.query("INSERT INTO production_orders(company_id,production_number,production_date,shift,machine_name,supervisor_name,remarks,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,production_number,production_date,status",[companyId,productionNumber.trim().toUpperCase(),productionDate,shift,machineName,supervisorName,remarks,actorId]);
    const productionId=header.rows[0].id;let consumptionLine=0;let totalCost=0;let totalInput=0;
    const consumed:any[]=[];
    for(const line of consumptions){
     const material=await c.query("SELECT id,category FROM materials WHERE id=$1 AND company_id=$2 AND status='active' FOR SHARE",[line.materialId,companyId]);
     if(!material.rowCount||material.rows[0].category==="finished_good"){const e:any=new Error("INVALID_RM");e.code="INVALID_RM";throw e;}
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
     if(!fg.rowCount||fg.rows[0].category!=="finished_good"){const e:any=new Error("INVALID_FG");e.code="INVALID_FG";throw e;}
     const inserted=await c.query("INSERT INTO production_outputs(company_id,production_id,line_no,material_id,lot_number,quantity_produced,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,material_id,lot_number,quantity_produced,unit_cost",[companyId,productionId,++outputLine,output.materialId,output.lotNumber.trim(),output.quantity,outputCost]);
     const row=inserted.rows[0];
     const lot=await c.query("INSERT INTO stock_lots(company_id,material_id,production_output_line_id,lot_number,quantity_received,quantity_remaining,unit_cost) VALUES($1,$2,$3,$4,$5,$5,$6) RETURNING id",[companyId,row.material_id,row.id,row.lot_number,row.quantity_produced,row.unit_cost]);
     await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_in,unit_cost,created_by) VALUES($1,$2,$3,'production_output','production',$4,$5,$6,$7)",[companyId,row.material_id,lot.rows[0].id,productionId,row.quantity_produced,row.unit_cost,actorId]);
     outputRows.push({materialId:row.material_id,lotId:lot.rows[0].id,lotNumber:row.lot_number,quantity:Number(row.quantity_produced),unitCost:Number(row.unit_cost)});
    }
    return {...header.rows[0],consumed,outputs:outputRows,totalMaterialCost:Number(totalCost.toFixed(4))};
   });
   return res.status(201).json({success:true,data});
  }catch(e){const code=(e as {code?:string})?.code;if(code==="INSUFFICIENT_STOCK")return res.status(409).json({success:false,error:{code,message:"Insufficient FIFO stock; production entry was not posted",available:(e as any).available,materialId:(e as any).materialId}});if(code==="INVALID_RM")return res.status(400).json({success:false,error:{code,message:"RM consumption must select active raw/bought-out/packing/consumable material"}});if(code==="INVALID_FG")return res.status(400).json({success:false,error:{code,message:"Production output must select an active Finished Good material"}});return fail(res,e,"PRODUCTION_CREATE_FAILED");}
 });
 return r;
}
