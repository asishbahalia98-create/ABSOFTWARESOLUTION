import { Router, type Request, type Response, type NextFunction } from "express";
import type { Pool, PoolClient } from "pg";
import { requirePermission } from "./auth.js";

type AuthMiddleware=(req:Request,res:Response,next:NextFunction)=>unknown;
type AuthRequest=Request&{auth?:{companyId:string;userId:string}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text=(v:unknown,max=200):v is string=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=max;
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const nonnegative=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
async function tx<T>(pool:Pool,cid:string,fn:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await pool.connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.company_id',$1,true)",[cid]);const out=await fn(c);await c.query("COMMIT");return out;}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}}
function fail(res:Response,error:unknown,code:string){const pg=(error as {code?:string})?.code;if(pg==="23505")return res.status(409).json({success:false,error:{code:"DUPLICATE_DOCUMENT",message:"Document number or lot already exists"}});if(pg==="23503")return res.status(400).json({success:false,error:{code:"INVALID_REFERENCE",message:"Selected supplier, material or lot is not valid for this company"}});return res.status(500).json({success:false,error:{code,message:"Transaction could not be completed"}});}
export function createPurchasingRouter(pool:Pool,auth:AuthMiddleware){
 const router=Router();const identity=(req:Request)=>(req as AuthRequest).auth!;
 router.get("/purchase/orders",auth,requirePermission(pool,"purchase","view"),async(req,res)=>{
  try{const data=await tx(pool,identity(req).companyId,async c=>(await c.query(`SELECT h.id,h.po_number,h.po_date,h.expected_date,h.status,h.subtotal,h.discount_percent,h.discount_amount,h.gst_percent,h.gst_amount,h.total_amount,h.remarks,h.supplier_id,s.supplier_code,s.supplier_name,
   COALESCE(json_agg(json_build_object('id',l.id,'materialId',l.material_id,'materialCode',m.material_code,'materialName',m.material_name,'quantity',l.quantity,'receivedQuantity',COALESCE((SELECT SUM(gl.quantity_received) FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id WHERE gl.company_id=l.company_id AND gl.purchase_order_line_id=l.id AND gh.status<>'cancelled'),0),'pendingQuantity',GREATEST(0,l.quantity-COALESCE((SELECT SUM(gl.quantity_received) FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id WHERE gl.company_id=l.company_id AND gl.purchase_order_line_id=l.id AND gh.status<>'cancelled'),0)),'unitPrice',l.unit_price,'lineTotal',l.line_total,'unit',m.unit)) FILTER(WHERE l.id IS NOT NULL),'[]'::json) lines
   FROM purchase_order_headers h JOIN suppliers s ON s.id=h.supplier_id AND s.company_id=h.company_id
   LEFT JOIN purchase_order_lines l ON l.purchase_order_id=h.id AND l.company_id=h.company_id
   LEFT JOIN materials m ON m.id=l.material_id AND m.company_id=l.company_id
   WHERE h.company_id=$1 GROUP BY h.id,s.id ORDER BY h.po_date DESC,h.created_at DESC LIMIT 500`,[identity(req).companyId])).rows);return res.json({success:true,data});}catch(e){return fail(res,e,"PURCHASE_ORDER_LIST_FAILED");}
 });
 router.post("/purchase/orders",auth,requirePermission(pool,"purchase","create"),async(req,res)=>{
  const b=req.body??{},lines=b.lines;
  if(!text(b.poNumber,60)||!date(b.poDate)||!uuid.test(b.supplierId??"")||(b.expectedDate!==null&&b.expectedDate!==undefined&&!date(b.expectedDate))||(b.remarks!==undefined&&b.remarks!==null&&typeof b.remarks!=="string")||!Number.isFinite(Number(b.discountPercent??0))||Number(b.discountPercent??0)<0||Number(b.discountPercent??0)>100||!Number.isFinite(Number(b.gstPercent??0))||Number(b.gstPercent??0)<0||Number(b.gstPercent??0)>100||!Array.isArray(lines)||lines.length<1||lines.length>100||lines.some((x:any)=>!uuid.test(x?.materialId??"")||!positive(x?.quantity)||!nonnegative(x?.unitPrice))){return res.status(400).json({success:false,error:{code:"INVALID_PURCHASE_ORDER",message:"Enter PO number, date, supplier and at least one valid material line"}});}
  try{const cid=identity(req).companyId,actor=identity(req).userId;const data=await tx(pool,cid,async c=>{
   const supplier=await c.query("SELECT id FROM suppliers WHERE company_id=$1 AND id=$2 AND status='active' FOR SHARE",[cid,b.supplierId]);if(!supplier.rowCount)throw Object.assign(new Error("SUPPLIER_NOT_FOUND"),{code:"23503"});
   const subtotal=Number(lines.reduce((sum:number,l:any)=>sum+Number(l.quantity)*Number(l.unitPrice),0).toFixed(2));
   const discountPercent=Number(b.discountPercent??0),gstPercent=Number(b.gstPercent??0);
   const discountAmount=Number((subtotal*discountPercent/100).toFixed(2));
   const taxableAmount=Number((subtotal-discountAmount).toFixed(2));
   const gstAmount=Number((taxableAmount*gstPercent/100).toFixed(2));
   const total=Number((taxableAmount+gstAmount).toFixed(2));
   const h=(await c.query("INSERT INTO purchase_order_headers(company_id,po_number,po_date,expected_date,supplier_id,remarks,status,subtotal,discount_percent,discount_amount,gst_percent,gst_amount,total_amount,created_by) VALUES($1,$2,$3,$4,$5,$6,'approved',$7,$8,$9,$10,$11,$12,$13) RETURNING id,po_number,po_date,expected_date,status,subtotal,discount_percent,discount_amount,gst_percent,gst_amount,total_amount",
    [cid,b.poNumber.trim().toUpperCase(),b.poDate,b.expectedDate||null,b.supplierId,b.remarks||null,subtotal,discountPercent,discountAmount,gstPercent,gstAmount,total,actor])).rows[0];
   const created=[];for(let i=0;i<lines.length;i++){const l=lines[i];const m=await c.query("SELECT id FROM materials WHERE company_id=$1 AND id=$2 AND status='active' FOR SHARE",[cid,l.materialId]);if(!m.rowCount)throw Object.assign(new Error("MATERIAL_NOT_FOUND"),{code:"23503"});const row=(await c.query("INSERT INTO purchase_order_lines(company_id,purchase_order_id,line_no,material_id,quantity,unit_price,line_total) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,material_id,quantity,unit_price,line_total",[cid,h.id,i+1,l.materialId,l.quantity,l.unitPrice,Number(l.quantity)*Number(l.unitPrice)])).rows[0];created.push(row);}
   return {...h,lines:created};
  });return res.status(201).json({success:true,data});}catch(e){return fail(res,e,"PURCHASE_ORDER_CREATE_FAILED");}
 });
 router.get("/stock/adjustments",auth,requirePermission(pool,"inventory","view"),async(req,res)=>{
  try{const data=await tx(pool,identity(req).companyId,async c=>(await c.query(`SELECT h.id,h.adjustment_number,h.adjustment_date,h.reason,h.remarks,h.status,
   COALESCE(json_agg(json_build_object('materialCode',m.material_code,'materialName',m.material_name,'lotNumber',COALESCE(sl.lot_number,l.lot_number),'direction',l.direction,'quantity',l.quantity,'unitCost',l.unit_cost,'unit',m.unit)) FILTER(WHERE l.id IS NOT NULL),'[]'::json) lines
   FROM stock_adjustment_headers h LEFT JOIN stock_adjustment_lines l ON l.adjustment_id=h.id AND l.company_id=h.company_id
   LEFT JOIN materials m ON m.id=l.material_id AND m.company_id=l.company_id LEFT JOIN stock_lots sl ON sl.id=l.lot_id AND sl.company_id=l.company_id
   WHERE h.company_id=$1 GROUP BY h.id ORDER BY h.adjustment_date DESC,h.created_at DESC LIMIT 500`,[identity(req).companyId])).rows);return res.json({success:true,data});}catch(e){return fail(res,e,"STOCK_ADJUSTMENT_LIST_FAILED");}
 });
 router.post("/stock/adjustments",auth,requirePermission(pool,"inventory","create"),async(req,res)=>{
  const b=req.body??{},lines=b.lines;
  if(!text(b.adjustmentNumber,60)||!date(b.adjustmentDate)||!text(b.reason,120)||(b.remarks!==undefined&&b.remarks!==null&&typeof b.remarks!=="string")||!Array.isArray(lines)||lines.length<1||lines.length>100||lines.some((x:any)=>!uuid.test(x?.materialId??"")||!["in","out"].includes(x?.direction)||!positive(x?.quantity)||(x.direction==="in"&&!text(x?.lotNumber,80))||(x.direction==="out"&&!uuid.test(x?.lotId??""))||(x.unitCost!==undefined&&!nonnegative(x.unitCost))))return res.status(400).json({success:false,error:{code:"INVALID_STOCK_ADJUSTMENT",message:"Enter adjustment number, date, reason and valid in/out material lines; inward lines need a new lot number and outward lines need an existing lot"}});
  try{const cid=identity(req).companyId,actor=identity(req).userId;const data=await tx(pool,cid,async c=>{
   const h=(await c.query("INSERT INTO stock_adjustment_headers(company_id,adjustment_number,adjustment_date,reason,remarks,status,created_by) VALUES($1,$2,$3,$4,$5,'posted',$6) RETURNING id,adjustment_number,adjustment_date,reason,status",[cid,b.adjustmentNumber.trim().toUpperCase(),b.adjustmentDate,b.reason.trim(),b.remarks||null,actor])).rows[0];
   const created=[];for(let i=0;i<lines.length;i++){const l=lines[i];const material=(await c.query("SELECT id,unit FROM materials WHERE company_id=$1 AND id=$2 AND status='active' FOR SHARE",[cid,l.materialId])).rows[0];if(!material)throw Object.assign(new Error("MATERIAL_NOT_FOUND"),{code:"23503"});
    if(l.direction==="in"){
     const line=(await c.query("INSERT INTO stock_adjustment_lines(company_id,adjustment_id,line_no,material_id,direction,lot_number,quantity,unit_cost) VALUES($1,$2,$3,$4,'in',$5,$6,$7) RETURNING id",[cid,h.id,i+1,l.materialId,l.lotNumber.trim(),l.quantity,l.unitCost??0])).rows[0];
     const lot=(await c.query("INSERT INTO stock_lots(company_id,material_id,stock_adjustment_line_id,lot_number,received_at,quantity_received,quantity_remaining,unit_cost,qa_status,location_code) VALUES($1,$2,$3,$4,$5::date,$6,$6,$7,'approved','RM-WH') RETURNING id,lot_number,quantity_remaining",[cid,l.materialId,line.id,l.lotNumber.trim(),b.adjustmentDate,l.quantity,l.unitCost??0])).rows[0];
     await c.query("UPDATE stock_adjustment_lines SET lot_id=$1 WHERE company_id=$2 AND id=$3",[lot.id,cid,line.id]);
     await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_in,unit_cost,occurred_at,created_by) VALUES($1,$2,$3,'adjustment_in','stock_adjustment',$4,$5,$6,$7::date,$8)",[cid,l.materialId,lot.id,h.id,l.quantity,l.unitCost??0,b.adjustmentDate,actor]);
     created.push({materialId:l.materialId,lotId:lot.id,lotNumber:lot.lot_number,direction:"in",quantity:l.quantity});
    }else{
     const lot=(await c.query("SELECT id,lot_number,quantity_remaining,unit_cost FROM stock_lots WHERE company_id=$1 AND material_id=$2 AND id=$3 AND qa_status='approved' FOR UPDATE",[cid,l.materialId,l.lotId])).rows[0];
     if(!lot)throw Object.assign(new Error("LOT_NOT_FOUND"),{code:"23503"});
     if(Number(lot.quantity_remaining)<Number(l.quantity))throw Object.assign(new Error("INSUFFICIENT_STOCK"),{code:"INSUFFICIENT_STOCK"});
     const line=(await c.query("INSERT INTO stock_adjustment_lines(company_id,adjustment_id,line_no,material_id,lot_id,direction,lot_number,quantity,unit_cost) VALUES($1,$2,$3,$4,$5,'out',$6,$7,$8) RETURNING id",[cid,h.id,i+1,l.materialId,lot.id,lot.lot_number,l.quantity,lot.unit_cost])).rows[0];
     await c.query("UPDATE stock_lots SET quantity_remaining=quantity_remaining-$1 WHERE company_id=$2 AND id=$3",[l.quantity,cid,lot.id]);
     await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_out,unit_cost,occurred_at,created_by) VALUES($1,$2,$3,'adjustment_out','stock_adjustment',$4,$5,$6,$7::date,$8)",[cid,l.materialId,lot.id,h.id,l.quantity,lot.unit_cost,b.adjustmentDate,actor]);
     created.push({materialId:l.materialId,lotId:lot.id,lotNumber:lot.lot_number,direction:"out",quantity:l.quantity});
    }
   }return {...h,lines:created};
  });return res.status(201).json({success:true,data});}catch(e){if((e as any)?.code==="INSUFFICIENT_STOCK")return res.status(409).json({success:false,error:{code:"INSUFFICIENT_STOCK",message:"Adjustment quantity exceeds the selected lot's available stock"}});return fail(res,e,"STOCK_ADJUSTMENT_CREATE_FAILED");}
 });
 return router;
}
