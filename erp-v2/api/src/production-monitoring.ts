import { Router, type Request, type Response, type NextFunction } from "express";
import type { Pool, PoolClient } from "pg";
import { requirePermission } from "./auth.js";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => unknown;
type IdentityRequest = Request & { auth?: { companyId: string; userId: string } };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const nonempty = (v: unknown, max=500) => typeof v === "string" && v.trim().length>0 && v.trim().length<=max;
async function scoped<T>(pool:Pool, companyId:string, work:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await pool.connect();
 try{await client.query("BEGIN");await client.query("SELECT set_config('app.company_id',$1,true)",[companyId]);const result=await work(client);await client.query("COMMIT");return result;}
 catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
}
export function createProductionMonitoringRouter(pool:Pool, auth:AuthMiddleware){
 const router=Router();
 const identity=(req:Request)=>(req as IdentityRequest).auth!;
 const fail=(res:Response,error:unknown,code:string)=>{
  const pgCode=(error as {code?:string})?.code;
  if(pgCode==="23503")return res.status(400).json({success:false,error:{code:"INVALID_REFERENCE",message:"Selected machine is not available in this company"}});
  return res.status(500).json({success:false,error:{code,message:"Production monitoring request failed"}});
 };
 router.get("/production/delays",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await scoped(pool,companyId,async c=>(await c.query(`
   SELECT d.id,d.delay_date,d.planned_quantity,d.actual_quantity,d.reason,d.remarks,d.status,d.created_at,d.resolved_at,
    m.id machine_id,m.machine_code,m.machine_name,
    GREATEST(0,d.planned_quantity-d.actual_quantity)::numeric delayed_quantity
   FROM production_delay_events d JOIN machines m ON m.id=d.machine_id AND m.company_id=d.company_id
   WHERE d.company_id=$1 AND d.status<>'cancelled' ORDER BY d.delay_date DESC,d.created_at DESC LIMIT 300
  `,[companyId])).rows);return res.json({success:true,data});}catch(e){return fail(res,e,"PRODUCTION_DELAY_LIST_FAILED");}
 });
 router.post("/production/delays",auth,requirePermission(pool,"production","create"),async(req,res)=>{
  const b=req.body??{};
  if(!uuid.test(b.machineId??"")||!validDate(b.delayDate)||typeof b.plannedQuantity!=="number"||!Number.isFinite(b.plannedQuantity)||b.plannedQuantity<0||typeof b.actualQuantity!=="number"||!Number.isFinite(b.actualQuantity)||b.actualQuantity<0||!nonempty(b.reason)|| (b.remarks!=null&&typeof b.remarks!=="string"))
   return res.status(400).json({success:false,error:{code:"INVALID_PRODUCTION_DELAY",message:"Select machine/date, enter planned and actual quantities, and provide a delay reason"}});
  try{const who=identity(req);const data=await scoped(pool,who.companyId,async c=>(await c.query(`
   INSERT INTO production_delay_events(company_id,machine_id,delay_date,planned_quantity,actual_quantity,reason,remarks,created_by)
   SELECT $1,m.id,$3,$4,$5,$6,$7,$8 FROM machines m WHERE m.id=$2 AND m.company_id=$1 AND m.status<>'inactive'
   RETURNING id,delay_date,planned_quantity,actual_quantity,reason,remarks,status,created_at
  `,[who.companyId,b.machineId,b.delayDate,b.plannedQuantity,b.actualQuantity,b.reason.trim(),b.remarks??null,who.userId])).rows[0]);
   if(!data)return res.status(400).json({success:false,error:{code:"INVALID_MACHINE",message:"Select an active machine"}});return res.status(201).json({success:true,data});
  }catch(e){return fail(res,e,"PRODUCTION_DELAY_CREATE_FAILED");}
 });
 router.patch("/production/delays/:id/resolve",auth,requirePermission(pool,"production","edit"),async(req,res)=>{
  if(!uuid.test(req.params.id))return res.status(400).json({success:false,error:{code:"INVALID_ID",message:"Invalid delay record"}});
  try{const who=identity(req);const data=await scoped(pool,who.companyId,async c=>(await c.query("UPDATE production_delay_events SET status='resolved',resolved_at=now() WHERE company_id=$1 AND id=$2 AND status='open' RETURNING id,status,resolved_at",[who.companyId,req.params.id])).rows[0]);
   if(!data)return res.status(404).json({success:false,error:{code:"DELAY_NOT_OPEN",message:"Open production delay record not found"}});return res.json({success:true,data});
  }catch(e){return fail(res,e,"PRODUCTION_DELAY_RESOLVE_FAILED");}
 });
 router.get("/production/downtime",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await scoped(pool,companyId,async c=>(await c.query(`
   SELECT d.id,d.started_at,d.ended_at,d.reason,d.remarks,d.status,d.created_at,
    m.id machine_id,m.machine_code,m.machine_name,
    ROUND((EXTRACT(EPOCH FROM (COALESCE(d.ended_at,now())-d.started_at))/3600)::numeric,2) duration_hours
   FROM machine_downtime_events d JOIN machines m ON m.id=d.machine_id AND m.company_id=d.company_id
   WHERE d.company_id=$1 AND d.status<>'cancelled' ORDER BY d.started_at DESC LIMIT 300
  `,[companyId])).rows);return res.json({success:true,data});}catch(e){return fail(res,e,"MACHINE_DOWNTIME_LIST_FAILED");}
 });
 router.post("/production/downtime",auth,requirePermission(pool,"production","create"),async(req,res)=>{
  const b=req.body??{};const startedAt=typeof b.startedAt==="string"?new Date(b.startedAt):new Date(NaN);
  if(!uuid.test(b.machineId??"")||Number.isNaN(startedAt.getTime())||!nonempty(b.reason))return res.status(400).json({success:false,error:{code:"INVALID_DOWNTIME",message:"Select machine, start date/time and downtime reason"}});
  try{const who=identity(req);const data=await scoped(pool,who.companyId,async c=>(await c.query(`
   INSERT INTO machine_downtime_events(company_id,machine_id,started_at,reason,remarks,created_by)
   SELECT $1,m.id,$3,$4,$5,$6 FROM machines m WHERE m.id=$2 AND m.company_id=$1 AND m.status<>'inactive'
   RETURNING id,started_at,reason,remarks,status,created_at
  `,[who.companyId,b.machineId,startedAt.toISOString(),b.reason.trim(),typeof b.remarks==="string"?b.remarks:null,who.userId])).rows[0]);
   if(!data)return res.status(400).json({success:false,error:{code:"INVALID_MACHINE",message:"Select an active machine"}});return res.status(201).json({success:true,data});
  }catch(e){return fail(res,e,"MACHINE_DOWNTIME_CREATE_FAILED");}
 });
 router.patch("/production/downtime/:id/close",auth,requirePermission(pool,"production","edit"),async(req,res)=>{
  if(!uuid.test(req.params.id))return res.status(400).json({success:false,error:{code:"INVALID_ID",message:"Invalid downtime record"}});
  try{const who=identity(req);const data=await scoped(pool,who.companyId,async c=>(await c.query("UPDATE machine_downtime_events SET ended_at=now(),status='closed',closed_by=$3 WHERE company_id=$1 AND id=$2 AND status='open' RETURNING id,started_at,ended_at,status",[who.companyId,req.params.id,who.userId])).rows[0]);
   if(!data)return res.status(404).json({success:false,error:{code:"DOWNTIME_NOT_OPEN",message:"Open machine downtime record not found"}});return res.json({success:true,data});
  }catch(e){return fail(res,e,"MACHINE_DOWNTIME_CLOSE_FAILED");}
 });
 router.get("/production/rework-pending",auth,requirePermission(pool,"production","view"),async(req,res)=>{
  try{const companyId=identity(req).companyId;const data=await scoped(pool,companyId,async c=>(await c.query(`
   SELECT q.id,q.source_type,q.rework_quantity,
    GREATEST(0,q.rework_quantity-COALESCE((SELECT SUM(a.quantity) FROM qa_disposition_actions a
      WHERE a.company_id=q.company_id AND a.qa_work_item_id=q.id AND a.action_type='rework'
        AND a.status IN ('completed','cancelled')),0))::numeric pending_rework_quantity,
    q.disposition,q.status,m.material_code,m.material_name,m.unit,l.lot_number,q.created_at
   FROM qa_work_items q JOIN materials m ON m.id=q.material_id AND m.company_id=q.company_id
   JOIN stock_lots l ON l.id=q.lot_id AND l.company_id=q.company_id
   WHERE q.company_id=$1 AND q.rework_quantity>COALESCE((SELECT SUM(a.quantity) FROM qa_disposition_actions a
     WHERE a.company_id=q.company_id AND a.qa_work_item_id=q.id AND a.action_type='rework'
       AND a.status IN ('completed','cancelled')),0)
   ORDER BY q.created_at
  `,[companyId])).rows);return res.json({success:true,data});}catch(e){return fail(res,e,"PRODUCTION_REWORK_QUEUE_FAILED");}
 });
 return router;
}
