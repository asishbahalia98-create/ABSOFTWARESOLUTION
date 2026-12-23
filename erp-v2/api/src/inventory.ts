import { Router, type Request, type Response, type NextFunction } from "express";
import type { Pool, PoolClient } from "pg";
import { requirePermission } from "./auth.js";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => unknown;
type InventoryRequest = Request & { auth?: { companyId: string; userId: string; roleCode: string } };

async function inCompanyTransaction<T>(pool: Pool, companyId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.company_id',$1,true)", [companyId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

const textValue = (value: unknown, max = 200): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
const positiveNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;
const nonNegativeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value + "T00:00:00Z").toISOString().slice(0,10) === value;

function sendError(res: Response, error: unknown, fallback: string) {
  const code = (error as { code?: string })?.code;
  if (code === "23505") return res.status(409).json({ success: false, error: { code: "DUPLICATE_RECORD", message: "Code or document number already exists in this company" } });
  if (code === "23503") return res.status(400).json({ success: false, error: { code: "INVALID_REFERENCE", message: "Selected supplier or material is not available in this company" } });
  return res.status(500).json({ success: false, error: { code: fallback, message: "Inventory request could not be completed" } });
}

export function createInventoryRouter(pool: Pool, auth: AuthMiddleware) {
  const router = Router();
  const identity = (req: Request) => (req as InventoryRequest).auth!;
  const requireStockReportView = async (req:Request,res:Response,next:NextFunction) => { if(!req.auth)return res.status(401).json({success:false,error:{code:"AUTH_REQUIRED",message:"Sign in required"}}); if(req.auth.roleCode==="company_admin")return next(); const moduleCode=req.query.scope==="production"?"production":"inventory"; try{const p=await pool.query("SELECT can_view FROM role_module_permissions p JOIN modules m ON m.id=p.module_id WHERE p.role_id=$1 AND m.module_code=$2",[req.auth.roleId,moduleCode]); if(p.rows[0]?.can_view===true)return next(); return res.status(403).json({success:false,error:{code:"PERMISSION_DENIED",message:"View permission for the selected stock module is required"}});}catch{return res.status(500).json({success:false,error:{code:"PERMISSION_CHECK_FAILED",message:"Unable to verify stock report access"}});} };

  const requireMaterialView = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Sign in required" } });
    if (req.auth.roleCode === "company_admin") return next();
    try {
      const result = await pool.query(
        `SELECT COALESCE(bool_or(p.can_view),false) AS allowed
         FROM role_module_permissions p JOIN modules m ON m.id=p.module_id
         WHERE p.role_id=$1 AND m.module_code IN ('inventory','purchase')`,
        [req.auth.roleId]
      );
      if (result.rows[0]?.allowed === true) return next();
      return res.status(403).json({ success: false, error: { code: "PERMISSION_DENIED", message: "Inventory or Purchase View permission is required" } });
    } catch {
      return res.status(500).json({ success: false, error: { code: "PERMISSION_CHECK_FAILED", message: "Unable to verify material access" } });
    }
  };

  router.get("/materials", auth, requireMaterialView, async (req, res) => {
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          `SELECT m.id,m.material_code,m.material_name,m.category,m.unit,m.minimum_stock,m.maximum_stock,m.reorder_level,m.status,m.created_at,
       (SELECT gl.unit_cost FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id
        WHERE gl.company_id=m.company_id AND gl.material_id=m.id AND gh.status IN ('posted','qa_reviewed')
        ORDER BY gh.grn_date DESC,gh.created_at DESC,gl.line_no DESC LIMIT 1) latest_grn_unit_cost
       FROM materials m WHERE m.company_id=$1 AND m.category=ANY(ARRAY['raw_material','bought_out','packing','consumable','master_batch']) ORDER BY m.material_name`,
          [companyId]
        );
        return result.rows;
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "MATERIAL_LIST_FAILED"); }
  });

  router.post("/materials", auth, requirePermission(pool, "inventory", "create"), async (req, res) => {
    const { materialCode, materialName, category, unit, minimumStock = 0, maximumStock = null, reorderLevel = 0 } = req.body ?? {};
    const categories = ["raw_material", "bought_out", "packing", "consumable", "master_batch"];
    if (!textValue(materialCode, 60) || !textValue(materialName) || !categories.includes(category) ||
        !textValue(unit, 20) || !nonNegativeNumber(minimumStock) ||
        (maximumStock !== null && (!nonNegativeNumber(maximumStock) || maximumStock < minimumStock)) ||
        !nonNegativeNumber(reorderLevel)) {
      return res.status(400).json({ success: false, error: { code: "INVALID_MATERIAL", message: "Enter valid code, name, category, unit and non-negative stock levels" } });
    }
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          "INSERT INTO materials(company_id,material_code,material_name,category,unit,minimum_stock,maximum_stock,reorder_level) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,material_code,material_name,category,unit,minimum_stock,maximum_stock,reorder_level,status",
          [companyId, materialCode.trim().toUpperCase(), materialName.trim(), category, unit.trim().toUpperCase(), minimumStock, maximumStock, reorderLevel]
        );
        return result.rows[0];
      });
      return res.status(201).json({ success: true, data });
    } catch (error) { return sendError(res, error, "MATERIAL_CREATE_FAILED"); }
  });

  router.delete("/materials/:id", auth, requirePermission(pool,"inventory","delete"), async(req,res)=>{
    if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_MATERIAL_ID",message:"Invalid material id"}});
    try{const cid=identity(req).companyId;const d=await inCompanyTransaction(pool,cid,async c=>{const m=(await c.query("SELECT id FROM materials WHERE company_id=$1 AND id=$2 AND category=ANY(ARRAY['raw_material','bought_out','packing','consumable','master_batch']) FOR UPDATE",[cid,req.params.id])).rows[0];if(!m)throw Object.assign(new Error("MATERIAL_NOT_FOUND"),{code:"MATERIAL_NOT_FOUND"});const refs=await c.query(`SELECT EXISTS(SELECT 1 FROM stock_lots WHERE company_id=$1 AND material_id=$2) a,EXISTS(SELECT 1 FROM stock_ledger WHERE company_id=$1 AND material_id=$2) b,EXISTS(SELECT 1 FROM grn_lines WHERE company_id=$1 AND material_id=$2) c,EXISTS(SELECT 1 FROM issue_lines WHERE company_id=$1 AND material_id=$2) d,EXISTS(SELECT 1 FROM ppc_bom_lines WHERE company_id=$1 AND material_id=$2) e`,[cid,req.params.id]);if(Object.values(refs.rows[0]).some(Boolean))throw Object.assign(new Error("MATERIAL_IN_USE"),{code:"MATERIAL_IN_USE"});await c.query("UPDATE materials SET status='inactive' WHERE company_id=$1 AND id=$2",[cid,req.params.id]);return {id:req.params.id,status:"inactive"};});return res.json({success:true,data:d});}
    catch(e){const code=(e as any)?.code;if(code==="MATERIAL_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"Material not found"}});if(code==="MATERIAL_IN_USE")return res.status(409).json({success:false,error:{code,message:"Material has stock, GRN, issue or BOM history and cannot be deleted"}});return sendError(res,e,"MATERIAL_DELETE_FAILED");}
  });

  router.get("/suppliers", auth, requirePermission(pool, "purchase", "view"), async (req, res) => {
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          "SELECT id,supplier_code,supplier_name,gstin,phone,email,address,status FROM suppliers WHERE company_id=$1 ORDER BY supplier_name",
          [companyId]
        );
        return result.rows;
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "SUPPLIER_LIST_FAILED"); }
  });

  router.post("/suppliers", auth, requirePermission(pool, "purchase", "create"), async (req, res) => {
    const { supplierCode, supplierName, gstin = null, phone = null, email = null, address = null } = req.body ?? {};
    if (!textValue(supplierCode, 40) || !textValue(supplierName) ||
        (gstin !== null && !textValue(gstin, 15)) || (phone !== null && !textValue(phone, 30)) ||
        (email !== null && (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
        (address !== null && typeof address !== "string")) {
      return res.status(400).json({ success: false, error: { code: "INVALID_SUPPLIER", message: "Enter valid supplier details" } });
    }
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          "INSERT INTO suppliers(company_id,supplier_code,supplier_name,gstin,phone,email,address) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,supplier_code,supplier_name,gstin,phone,email,address,status",
          [companyId, supplierCode.trim().toUpperCase(), supplierName.trim(), gstin, phone, email?.trim().toLowerCase() ?? null, address]
        );
        return result.rows[0];
      });
      return res.status(201).json({ success: true, data });
    } catch (error) { return sendError(res, error, "SUPPLIER_CREATE_FAILED"); }
  });

  router.delete("/suppliers/:id", auth, requirePermission(pool,"purchase","delete"), async(req,res)=>{
    if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_SUPPLIER_ID",message:"Invalid supplier id"}});
    try{const cid=identity(req).companyId;const d=await inCompanyTransaction(pool,cid,async c=>(await c.query("UPDATE suppliers SET status='inactive' WHERE company_id=$1 AND id=$2 RETURNING id,status",[cid,req.params.id])).rows[0]);if(!d)return res.status(404).json({success:false,error:{code:"SUPPLIER_NOT_FOUND",message:"Supplier not found"}});return res.json({success:true,data:d});}
    catch(e){return sendError(res,e,"SUPPLIER_DELETE_FAILED");}
  });

  router.get("/grns", auth, requirePermission(pool, "purchase", "view"), async (req, res) => {
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          `SELECT g.id,g.grn_number,g.grn_date,g.purchase_order_id,po.po_number,g.supplier_invoice_no,g.supplier_invoice_date,g.status,g.remarks,
                  s.supplier_code,s.supplier_name,
                  COALESCE(json_agg(json_build_object('lineId',l.id,'materialCode',m.material_code,'materialName',m.material_name,
                    'lotNumber',l.lot_number,'quantity',l.quantity_received,'unitCost',l.unit_cost,'unit',m.unit,'qaStatus',COALESCE(qw.status,'pending'),'warehouseCode',sl.location_code))
                    FILTER (WHERE l.id IS NOT NULL),'[]'::json) AS lines
           FROM grn_headers g JOIN suppliers s ON s.id=g.supplier_id AND s.company_id=g.company_id
           LEFT JOIN purchase_order_headers po ON po.id=g.purchase_order_id AND po.company_id=g.company_id
           LEFT JOIN grn_lines l ON l.grn_id=g.id AND l.company_id=g.company_id
           LEFT JOIN materials m ON m.id=l.material_id AND m.company_id=l.company_id
            LEFT JOIN qa_work_items qw ON qw.company_id=l.company_id AND qw.source_type='grn_incoming' AND qw.source_line_id=l.id
            LEFT JOIN stock_lots sl ON sl.company_id=l.company_id AND sl.grn_line_id=l.id
           WHERE g.company_id=$1 GROUP BY g.id,s.id,po.id ORDER BY g.grn_date DESC,g.created_at DESC LIMIT 500`,
          [companyId]
        );
        return result.rows;
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "GRN_LIST_FAILED"); }
  });

  router.post("/grns", auth, requirePermission(pool, "purchase", "create"), async (req, res) => {
    const { grnNumber, grnDate, purchaseOrderId, supplierId, supplierInvoiceNo = null, supplierInvoiceDate = null, remarks = null, lines } = req.body ?? {};
    if (!textValue(grnNumber, 60) || typeof grnDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(grnDate) ||
        !uuidPattern.test(purchaseOrderId) || !uuidPattern.test(supplierId) || !Array.isArray(lines) || lines.length < 1 || lines.length > 100 ||
        (supplierInvoiceNo !== null && !textValue(supplierInvoiceNo, 80)) ||
        (supplierInvoiceDate !== null && (typeof supplierInvoiceDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(supplierInvoiceDate))) ||
        (remarks !== null && typeof remarks !== "string")) {
      return res.status(400).json({ success: false, error: { code: "INVALID_GRN", message: "Enter GRN number, date, supplier and at least one valid item line" } });
    }
    for (const line of lines) {
      if (typeof line?.materialId !== "string" || !uuidPattern.test(line.materialId) || !uuidPattern.test(line?.purchaseOrderLineId) || !textValue(line?.lotNumber, 80) ||
          !positiveNumber(line?.quantity) || !nonNegativeNumber(line?.unitCost)) {
        return res.status(400).json({ success: false, error: { code: "INVALID_GRN_LINE", message: "Each GRN line needs a material, lot number, positive quantity and non-negative unit cost" } });
      }
    }
    try {
      const companyId = identity(req).companyId;
      const actorId = identity(req).userId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const po = (await client.query("SELECT id,supplier_id,status FROM purchase_order_headers WHERE company_id=$1 AND id=$2 FOR UPDATE", [companyId, purchaseOrderId])).rows[0];
        if (!po || po.status === "cancelled" || po.status === "received") { const e:any = new Error("PURCHASE_ORDER_NOT_RECEIVABLE"); e.code = "PURCHASE_ORDER_NOT_RECEIVABLE"; throw e; }
        if (po.supplier_id !== supplierId) { const e:any = new Error("PURCHASE_ORDER_SUPPLIER_MISMATCH"); e.code = "PURCHASE_ORDER_SUPPLIER_MISMATCH"; throw e; }
        const requestedByLine = new Map<string, number>();
        for (const line of lines) requestedByLine.set(line.purchaseOrderLineId, (requestedByLine.get(line.purchaseOrderLineId) ?? 0) + Number(line.quantity));
        const poLines = (await client.query(`SELECT pol.id,pol.material_id,pol.quantity,pol.unit_price,
          COALESCE((SELECT SUM(gl.quantity_received) FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id WHERE gl.company_id=pol.company_id AND gl.purchase_order_line_id=pol.id AND gh.status<>'cancelled'),0) received_quantity
          FROM purchase_order_lines pol WHERE pol.company_id=$1 AND pol.purchase_order_id=$2 AND pol.id=ANY($3::uuid[]) FOR UPDATE OF pol`,
          [companyId,purchaseOrderId,Array.from(requestedByLine.keys())])).rows;
        if (poLines.length !== requestedByLine.size) { const e:any = new Error("PURCHASE_ORDER_LINE_INVALID"); e.code = "PURCHASE_ORDER_LINE_INVALID"; throw e; }
        for (const poLine of poLines) {
          const requested = requestedByLine.get(poLine.id) ?? 0;
          if (lines.some((line:any)=>line.purchaseOrderLineId===poLine.id && line.materialId!==poLine.material_id)) { const e:any = new Error("PURCHASE_ORDER_MATERIAL_MISMATCH"); e.code = "PURCHASE_ORDER_MATERIAL_MISMATCH"; throw e; }
          if (Number(poLine.received_quantity) + requested > Number(poLine.quantity) + 0.0005) { const e:any = new Error("PURCHASE_ORDER_OVER_RECEIPT"); e.code = "PURCHASE_ORDER_OVER_RECEIPT"; e.remaining = Math.max(0,Number(poLine.quantity)-Number(poLine.received_quantity)); e.requested = requested; throw e; }
        }
        if (supplierInvoiceNo) {
          const invoiceKey = String(supplierInvoiceNo).trim().toUpperCase();
          await client.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[companyId,supplierId+":"+invoiceKey]);
          const existing = await client.query(
            "SELECT grn_number FROM grn_headers WHERE company_id=$1 AND supplier_id=$2 AND upper(trim(supplier_invoice_no))=$3 LIMIT 1",
            [companyId,supplierId,invoiceKey]
          );
          if (existing.rowCount) {
            const duplicate:any = new Error("DUPLICATE_SUPPLIER_INVOICE");
            duplicate.code = "DUPLICATE_SUPPLIER_INVOICE";
            duplicate.existingGrnNumber = existing.rows[0].grn_number;
            throw duplicate;
          }
        }
        const header = await client.query(
          "INSERT INTO grn_headers(company_id,grn_number,grn_date,purchase_order_id,supplier_id,supplier_invoice_no,supplier_invoice_date,remarks,status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending_qa',$9) RETURNING id,grn_number,grn_date,purchase_order_id,status",
          [companyId, grnNumber.trim().toUpperCase(), grnDate, purchaseOrderId, supplierId, supplierInvoiceNo, supplierInvoiceDate, remarks, actorId]
        );
        const createdLines = [];
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index];
          const inserted = await client.query(
            "INSERT INTO grn_lines(company_id,grn_id,line_no,material_id,purchase_order_line_id,lot_number,quantity_received,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,material_id,lot_number,quantity_received,unit_cost",
            [companyId, header.rows[0].id, index + 1, line.materialId, line.purchaseOrderLineId, line.lotNumber.trim(), line.quantity, line.unitCost]
          );
          const row = inserted.rows[0];
          const lot = await client.query(
            "INSERT INTO stock_lots(company_id,material_id,grn_line_id,lot_number,quantity_received,quantity_remaining,unit_cost,qa_status,location_code) VALUES($1,$2,$3,$4,$5,0,$6,'pending','QA-HOLD') RETURNING id",
            [companyId, row.material_id, row.id, row.lot_number, row.quantity_received, row.unit_cost]
          );
          await client.query(
            "INSERT INTO qa_work_items(company_id,source_type,source_id,source_line_id,material_id,lot_id,quantity,status,created_by) VALUES($1,'grn_incoming',$2,$3,$4,$5,$6,'pending',$7)",
            [companyId, header.rows[0].id, row.id, row.material_id, lot.rows[0].id, row.quantity_received, actorId]
          );
          createdLines.push({ id: row.id, lotId: lot.rows[0].id, lotNumber: row.lot_number, quantity: row.quantity_received });
        }
        await client.query(`UPDATE purchase_order_headers h SET status=CASE
          WHEN EXISTS(SELECT 1 FROM purchase_order_lines pol WHERE pol.company_id=h.company_id AND pol.purchase_order_id=h.id
            AND COALESCE((SELECT SUM(gl.quantity_received) FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id WHERE gl.company_id=pol.company_id AND gl.purchase_order_line_id=pol.id AND gh.status<>'cancelled'),0) + 0.0005 < pol.quantity)
          THEN CASE WHEN EXISTS(SELECT 1 FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id JOIN purchase_order_lines pol ON pol.id=gl.purchase_order_line_id AND pol.company_id=gl.company_id WHERE gl.company_id=h.company_id AND pol.purchase_order_id=h.id AND gh.status<>'cancelled') THEN 'partially_received' ELSE 'approved' END
          ELSE 'received' END WHERE h.company_id=$1 AND h.id=$2`,[companyId,purchaseOrderId]);
        return { ...header.rows[0], lines: createdLines };
      });
      return res.status(201).json({ success: true, data });
    } catch (error) {
      const duplicate = error as {code?:string;existingGrnNumber?:string;remaining?:number;requested?:number};
      if (duplicate.code === "PURCHASE_ORDER_NOT_RECEIVABLE") return res.status(409).json({success:false,error:{code:duplicate.code,message:"Purchase Order is not open for receipt"}});
      if (duplicate.code === "PURCHASE_ORDER_SUPPLIER_MISMATCH") return res.status(400).json({success:false,error:{code:duplicate.code,message:"GRN supplier must match the selected Purchase Order"}});
      if (duplicate.code === "PURCHASE_ORDER_LINE_INVALID") return res.status(400).json({success:false,error:{code:duplicate.code,message:"One or more selected PO lines do not belong to this Purchase Order"}});
      if (duplicate.code === "PURCHASE_ORDER_MATERIAL_MISMATCH") return res.status(400).json({success:false,error:{code:duplicate.code,message:"GRN material must match its selected Purchase Order line"}});
      if (duplicate.code === "PURCHASE_ORDER_OVER_RECEIPT") return res.status(409).json({success:false,error:{code:duplicate.code,message:"GRN quantity exceeds the Purchase Order's remaining quantity",remaining:duplicate.remaining,requested:duplicate.requested}});
      if (duplicate.code === "DUPLICATE_SUPPLIER_INVOICE") {
        return res.status(409).json({success:false,error:{code:duplicate.code,message:"This supplier invoice is already recorded in GRN "+duplicate.existingGrnNumber+". Add all material and lot lines under that single GRN; duplicate invoice GRN is blocked.",existingGrnNumber:duplicate.existingGrnNumber}});
      }
      return sendError(res, error, "GRN_CREATE_FAILED");
    }
  });

  router.delete("/grns/:id", auth, requirePermission(pool,"purchase","delete"), async(req,res)=>{
    if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_GRN_ID",message:"Invalid GRN id"}});
    try{const cid=identity(req).companyId;const d=await inCompanyTransaction(pool,cid,async c=>{const h=(await c.query("SELECT id,status,purchase_order_id FROM grn_headers WHERE company_id=$1 AND id=$2 FOR UPDATE",[cid,req.params.id])).rows[0];if(!h)throw Object.assign(new Error("GRN_NOT_FOUND"),{code:"GRN_NOT_FOUND"});if(h.status==="cancelled")throw Object.assign(new Error("GRN_CANCELLED"),{code:"GRN_CANCELLED"});const posted=await c.query("SELECT 1 FROM stock_ledger WHERE company_id=$1 AND reference_type='grn' AND reference_id=$2 LIMIT 1",[cid,h.id]);if(posted.rowCount)throw Object.assign(new Error("GRN_STOCK_POSTED"),{code:"GRN_STOCK_POSTED"});const items=(await c.query("SELECT id,lot_id,quantity FROM qa_work_items WHERE company_id=$1 AND source_type='grn_incoming' AND source_id=$2 FOR UPDATE",[cid,h.id])).rows;for(const item of items){await c.query("UPDATE qa_work_items SET accepted_quantity=0,rejected_quantity=quantity,status='rejected',remarks='GRN cancelled by user',updated_at=now() WHERE company_id=$1 AND id=$2",[cid,item.id]);await c.query("UPDATE stock_lots SET quantity_remaining=0,qa_status='rejected',location_code='REJECTION' WHERE company_id=$1 AND id=$2",[cid,item.lot_id]);}await c.query("UPDATE grn_headers SET status='cancelled' WHERE company_id=$1 AND id=$2",[cid,h.id]);if(h.purchase_order_id){await c.query(`UPDATE purchase_order_headers po SET status=CASE WHEN EXISTS(SELECT 1 FROM purchase_order_lines pol WHERE pol.company_id=po.company_id AND pol.purchase_order_id=po.id AND COALESCE((SELECT SUM(gl.quantity_received) FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id WHERE gl.company_id=pol.company_id AND gl.purchase_order_line_id=pol.id AND gh.status<>'cancelled'),0)+0.0005<pol.quantity) THEN CASE WHEN EXISTS(SELECT 1 FROM grn_lines gl JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id JOIN purchase_order_lines pol ON pol.id=gl.purchase_order_line_id AND pol.company_id=gl.company_id WHERE gl.company_id=po.company_id AND pol.purchase_order_id=po.id AND gh.status<>'cancelled') THEN 'partially_received' ELSE 'approved' END ELSE 'received' END WHERE po.company_id=$1 AND po.id=$2`,[cid,h.purchase_order_id]);}return {id:h.id,status:"cancelled",cancelledQaLines:items.length};});return res.json({success:true,data:d});}
    catch(e){const code=(e as any)?.code;if(code==="GRN_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"GRN not found"}});if(code==="GRN_CANCELLED")return res.status(409).json({success:false,error:{code,message:"GRN already cancelled"}});if(code==="GRN_STOCK_POSTED")return res.status(409).json({success:false,error:{code,message:"QA-approved GRN stock already entered the ledger; use stock reversal workflow instead"}});return sendError(res,e,"GRN_CANCEL_FAILED");}
  });

  router.get("/issues", auth, requirePermission(pool, "inventory", "view"), async (req, res) => {
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          `SELECT h.id,h.issue_number,h.issue_date,h.issue_to,h.purpose,h.remarks,h.status,h.machine_id,
                  mn.machine_code,mn.machine_name,
                  COALESCE(json_agg(json_build_object('lineId',l.id,'materialCode',m.material_code,
                    'materialName',m.material_name,'unit',m.unit,'lotNumber',sl.lot_number,
                    'quantity',l.quantity_issued,'unitCost',l.unit_cost))
                    FILTER (WHERE l.id IS NOT NULL),'[]'::json) AS lines
           FROM issue_headers h
           LEFT JOIN machines mn ON mn.id=h.machine_id AND mn.company_id=h.company_id
           LEFT JOIN issue_lines l ON l.issue_id=h.id AND l.company_id=h.company_id
           LEFT JOIN materials m ON m.id=l.material_id AND m.company_id=l.company_id
           LEFT JOIN stock_lots sl ON sl.id=l.lot_id AND sl.company_id=l.company_id
           WHERE h.company_id=$1
           GROUP BY h.id,mn.id ORDER BY h.issue_date DESC,h.created_at DESC LIMIT 500`,
          [companyId]
        );
        return result.rows;
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "ISSUE_LIST_FAILED"); }
  });

  router.post("/issues", auth, requirePermission(pool, "inventory", "create"), async (req, res) => {
    const { issueNumber, issueDate, issueTo, machineId, purpose = null, remarks = null, lines } = req.body ?? {};
    if ((issueNumber != null && issueNumber !== "" && !textValue(issueNumber, 60)) || !validDate(issueDate) || !textValue(issueTo, 160) || !uuidPattern.test(machineId ?? "") ||
        (purpose !== null && !textValue(purpose, 160)) ||
        (remarks !== null && typeof remarks !== "string") ||
        !Array.isArray(lines) || lines.length < 1 || lines.length > 100) {
      return res.status(400).json({ success: false, error: { code: "INVALID_ISSUE", message: "Enter issue number, valid date, issue-to name and at least one item" } });
    }
    for (const line of lines) {
      if (typeof line?.materialId !== "string" || !uuidPattern.test(line.materialId) || !positiveNumber(line?.quantity)) {
        return res.status(400).json({ success: false, error: { code: "INVALID_ISSUE_LINE", message: "Each issue line needs a valid material and positive quantity" } });
      }
    }
    try {
      const companyId = identity(req).companyId;
      const actorId = identity(req).userId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const machine = await client.query("SELECT id FROM machines WHERE id=$1 AND company_id=$2 AND status<>'inactive' FOR SHARE", [machineId, companyId]);
        if (!machine.rowCount) {
          const error = new Error("MACHINE_NOT_FOUND") as Error & { code?: string };
          error.code = "MACHINE_NOT_FOUND";
          throw error;
        }
        const header = await client.query(
          "INSERT INTO issue_headers(company_id,issue_number,issue_date,issue_to,machine_id,purpose,remarks,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,issue_number,issue_date,status",
          [companyId, typeof issueNumber === "string" ? issueNumber.trim().toUpperCase() : "", issueDate, issueTo.trim(), machineId, purpose, remarks, actorId]
        );
        const allocations: Array<{ materialId: string; lotId: string; lotNumber: string; quantity: number; unitCost: number }> = [];
        let lineNo = 0;
        for (const requested of lines) {
          const material = await client.query(
            "SELECT id,material_code,material_name,unit FROM materials WHERE id=$1 AND company_id=$2 AND status='active' FOR SHARE",
            [requested.materialId, companyId]
          );
          if (!material.rowCount) {
            const error = new Error("MATERIAL_NOT_FOUND") as Error & { code?: string };
            error.code = "MATERIAL_NOT_FOUND";
            throw error;
          }
          let remaining = requested.quantity as number;
          const lots = await client.query(
            `SELECT id,lot_number,quantity_remaining,unit_cost
             FROM stock_lots
             WHERE company_id=$1 AND material_id=$2 AND quantity_remaining>0
             ORDER BY received_at,id
             FOR UPDATE`,
            [companyId, requested.materialId]
          );
          const available = lots.rows.reduce((sum, lot) => sum + Number(lot.quantity_remaining), 0);
          if (available + 0.0005 < remaining) {
            const error = new Error("INSUFFICIENT_STOCK") as Error & { code?: string; available?: number };
            error.code = "INSUFFICIENT_STOCK";
            error.available = available;
            throw error;
          }
          for (const lot of lots.rows) {
            if (remaining <= 0.0000001) break;
            const take = Math.min(remaining, Number(lot.quantity_remaining));
            await client.query(
              "UPDATE stock_lots SET quantity_remaining=quantity_remaining-$1 WHERE id=$2 AND company_id=$3",
              [take, lot.id, companyId]
            );
            await client.query(
              "INSERT INTO issue_lines(company_id,issue_id,line_no,material_id,lot_id,quantity_issued,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7)",
              [companyId, header.rows[0].id, ++lineNo, requested.materialId, lot.id, take, lot.unit_cost]
            );
            await client.query(
              "INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_out,unit_cost,created_by) VALUES($1,$2,$3,'material_issue','issue',$4,$5,$6,$7)",
              [companyId, requested.materialId, lot.id, header.rows[0].id, take, lot.unit_cost, actorId]
            );
            allocations.push({ materialId: requested.materialId, lotId: lot.id, lotNumber: lot.lot_number, quantity: take, unitCost: Number(lot.unit_cost) });
            remaining = Math.max(0, remaining - take);
          }
        }
        return { ...header.rows[0], allocations };
      });
      return res.status(201).json({ success: true, data });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === "INSUFFICIENT_STOCK") {
        return res.status(409).json({ success: false, error: { code, message: "Available FIFO stock is less than the requested issue quantity", available: (error as { available?: number }).available ?? 0 } });
      }
      if (code === "MATERIAL_NOT_FOUND") return res.status(400).json({ success: false, error: { code, message: "A selected material is inactive or not available in this company" } });
      if (code === "MACHINE_NOT_FOUND") return res.status(400).json({ success: false, error: { code, message: "Select an active machine from this company" } });
      return sendError(res, error, "ISSUE_CREATE_FAILED");
    }
  });

  router.delete("/issues/:id", auth, requirePermission(pool,"inventory","delete"), async(req,res)=>{
    if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_ISSUE_ID",message:"Invalid issue id"}});
    try{const cid=identity(req).companyId,uid=identity(req).userId;const d=await inCompanyTransaction(pool,cid,async c=>{const h=(await c.query("SELECT id,status FROM issue_headers WHERE company_id=$1 AND id=$2 FOR UPDATE",[cid,req.params.id])).rows[0];if(!h)throw Object.assign(new Error("ISSUE_NOT_FOUND"),{code:"ISSUE_NOT_FOUND"});if(h.status==="cancelled")throw Object.assign(new Error("ISSUE_CANCELLED"),{code:"ISSUE_CANCELLED"});const lines=(await c.query("SELECT material_id,lot_id,quantity_issued,unit_cost FROM issue_lines WHERE company_id=$1 AND issue_id=$2 FOR UPDATE",[cid,h.id])).rows;for(const line of lines){const used=await c.query("SELECT 1 FROM production_consumptions WHERE company_id=$1 AND lot_id=$2 LIMIT 1",[cid,line.lot_id]);if(used.rowCount)throw Object.assign(new Error("ISSUE_CONSUMED"),{code:"ISSUE_CONSUMED"});}for(const line of lines){await c.query("UPDATE stock_lots SET quantity_remaining=quantity_remaining+$1 WHERE company_id=$2 AND id=$3",[line.quantity_issued,cid,line.lot_id]);await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_in,unit_cost,created_by) VALUES($1,$2,$3,'adjustment_in','issue_reversal',$4,$5,$6,$7)",[cid,line.material_id,line.lot_id,h.id,line.quantity_issued,line.unit_cost,uid]);}const links=(await c.query("SELECT requisition_id FROM ppc_requisition_issues WHERE company_id=$1 AND issue_id=$2",[cid,h.id])).rows;for(const link of links){await c.query("UPDATE ppc_requisition_lines rl SET issued_quantity=GREATEST(0,rl.issued_quantity-COALESCE((SELECT SUM(il.quantity_issued) FROM issue_lines il WHERE il.company_id=$1 AND il.issue_id=$2 AND il.material_id=rl.material_id),0)) WHERE rl.company_id=$1 AND rl.requisition_id=$3",[cid,h.id,link.requisition_id]);await c.query("DELETE FROM ppc_requisition_issues WHERE company_id=$1 AND requisition_id=$2 AND issue_id=$3",[cid,link.requisition_id,h.id]);await c.query("UPDATE ppc_requisitions SET status=CASE WHEN EXISTS(SELECT 1 FROM ppc_requisition_lines z WHERE z.company_id=$1 AND z.requisition_id=$2 AND z.issued_quantity>0) THEN 'partially_issued' ELSE 'pending' END WHERE company_id=$1 AND id=$2",[cid,link.requisition_id]);}await c.query("UPDATE issue_headers SET status='cancelled' WHERE company_id=$1 AND id=$2",[cid,h.id]);return {id:h.id,status:"cancelled",reversedLines:lines.length};});return res.json({success:true,data:d});}
    catch(e){const code=(e as any)?.code;if(code==="ISSUE_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"Issue not found"}});if(code==="ISSUE_CANCELLED")return res.status(409).json({success:false,error:{code,message:"Issue already cancelled"}});if(code==="ISSUE_CONSUMED")return res.status(409).json({success:false,error:{code,message:"Issued material has already been consumed in production; issue cannot be reversed"}});return sendError(res,e,"ISSUE_CANCEL_FAILED");}
  });

  router.get("/stock/fifo", auth, requirePermission(pool, "inventory", "view"), async (req, res) => {
    try {
      const companyId = identity(req).companyId;
      const materialId = typeof req.query.materialId === "string" ? req.query.materialId : null;
      if (materialId && !uuidPattern.test(materialId)) return res.status(400).json({ success: false, error: { code: "INVALID_MATERIAL_ID", message: "Material ID must be a valid UUID" } });
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          `SELECT m.id AS material_id,m.material_code,m.material_name,m.unit,
                  l.id AS lot_id,l.lot_number,l.received_at,l.quantity_received,l.quantity_remaining,l.unit_cost,
                  COALESCE(SUM(l.quantity_remaining) OVER (PARTITION BY m.id),0) AS total_stock
           FROM materials m LEFT JOIN stock_lots l
             ON l.material_id=m.id AND l.company_id=m.company_id AND l.quantity_remaining > 0
           WHERE m.company_id=$1 AND m.status='active' AND ($2::uuid IS NULL OR m.id=$2::uuid)
           ORDER BY m.material_code,l.received_at NULLS LAST,l.id`,
          [companyId, materialId]
        );
        return result.rows;
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "FIFO_STOCK_FAILED"); }
  });



  router.get("/stock/ledger",auth,requirePermission(pool,"inventory","view"),async(req,res)=>{
    try{
      const companyId=identity(req).companyId;
      const materialId=typeof req.query.materialId==="string"&&req.query.materialId?req.query.materialId:null;
      const fromDate=typeof req.query.from==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.from)?req.query.from:null;
      const toDate=typeof req.query.to==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.to)?req.query.to:null;
      if(materialId&&!uuidPattern.test(materialId))return res.status(400).json({success:false,error:{code:"INVALID_MATERIAL_ID",message:"Material ID must be a valid UUID"}});
      if(req.query.from&&!fromDate||req.query.to&&!toDate)return res.status(400).json({success:false,error:{code:"INVALID_LEDGER_DATE",message:"Use YYYY-MM-DD for ledger date filters"}});
      const data=await inCompanyTransaction(pool,companyId,async client=>{
        const result=await client.query(`WITH ledger AS (
          SELECT sl.id,sl.occurred_at,sl.transaction_type,sl.reference_type,sl.reference_id,
            m.id material_id,m.material_code,m.material_name,m.category,m.unit,
            l.lot_number,sl.quantity_in,sl.quantity_out,sl.unit_cost,u.full_name created_by_name,
            SUM(sl.quantity_in-sl.quantity_out) OVER(PARTITION BY sl.material_id ORDER BY sl.occurred_at,sl.id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) running_balance
          FROM stock_ledger sl JOIN materials m ON m.id=sl.material_id AND m.company_id=sl.company_id
          LEFT JOIN stock_lots l ON l.id=sl.lot_id AND l.company_id=sl.company_id
          LEFT JOIN app_users u ON u.id=sl.created_by
          WHERE sl.company_id=$1 AND ($2::uuid IS NULL OR sl.material_id=$2)
        )
        SELECT * FROM ledger WHERE ($3::date IS NULL OR occurred_at::date >= $3)
          AND ($4::date IS NULL OR occurred_at::date <= $4)
        ORDER BY occurred_at DESC,id DESC LIMIT 2000`,[companyId,materialId,fromDate,toDate]);
        return result.rows;
      });
      return res.json({success:true,data});
    }catch(error){return sendError(res,error,"STOCK_LEDGER_FAILED");}
  });

  router.get("/stock/closing", auth, requirePermission(pool, "inventory", "view"), async (req, res) => {
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          `SELECT m.id AS material_id,m.material_code,m.material_name,m.category,m.unit,
                  m.minimum_stock,m.reorder_level,m.maximum_stock,
                  COALESCE((SELECT SUM(ledger.quantity_in) FROM stock_ledger ledger WHERE ledger.company_id=m.company_id AND ledger.material_id=m.id),0) AS inward,
                  COALESCE((SELECT SUM(ledger.quantity_out) FROM stock_ledger ledger WHERE ledger.company_id=m.company_id AND ledger.material_id=m.id),0) AS issue,
                  COALESCE(SUM(sl.quantity_remaining),0) AS closing_stock,
                  COALESCE(latest_grn.unit_cost,0) AS average_unit_cost,
                  COALESCE(SUM(sl.quantity_remaining),0)*COALESCE(latest_grn.unit_cost,0) AS closing_stock_value,
                  latest_grn.unit_cost AS latest_grn_unit_price,
                  latest_grn.grn_date AS latest_grn_date
           FROM materials m
           LEFT JOIN stock_lots sl ON sl.company_id=m.company_id AND sl.material_id=m.id
           LEFT JOIN LATERAL (
             SELECT gl.unit_cost,gh.grn_date
             FROM grn_lines gl
             JOIN grn_headers gh ON gh.id=gl.grn_id AND gh.company_id=gl.company_id
             WHERE gl.company_id=m.company_id AND gl.material_id=m.id
               AND gh.status IN ('posted','qa_reviewed')
               AND EXISTS (SELECT 1 FROM stock_lots approved_lot
                 WHERE approved_lot.company_id=gl.company_id AND approved_lot.grn_line_id=gl.id
                   AND approved_lot.qa_status='approved')
             ORDER BY gh.grn_date DESC,gh.created_at DESC,gl.line_no DESC
             LIMIT 1
           ) latest_grn ON true
           WHERE m.company_id=$1 AND m.status='active'
           GROUP BY m.id,latest_grn.unit_cost,latest_grn.grn_date
           ORDER BY m.material_code`,
          [companyId]
        );
        return result.rows.map(row => ({
          ...row,
          stock_status: Number(row.closing_stock) <= Number(row.minimum_stock) ? "red" :
            Number(row.closing_stock) <= Number(row.reorder_level) ? "yellow" :
            row.maximum_stock !== null && Number(row.closing_stock) > Number(row.maximum_stock) ? "yellow" : "green"
        }));
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "CLOSING_STOCK_FAILED"); }
  });

  router.get("/stock/report", auth, requireStockReportView, async (req, res) => {
    const fromDate = typeof req.query.from === "string" ? req.query.from : new Date().toISOString().slice(0, 8) + "01";
    const toDate = typeof req.query.to === "string" ? req.query.to : new Date().toISOString().slice(0, 10);
    const granularity = req.query.granularity === "month" ? "month" : "day";
    const scope = req.query.scope === "production" ? "production" : "inventory";
    if (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate) {
      return res.status(400).json({ success: false, error: { code: "INVALID_REPORT_RANGE", message: "Enter a valid report date range" } });
    }
    try {
      const companyId = identity(req).companyId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const result = await client.query(
          `WITH buckets AS (
             SELECT generate_series(
               date_trunc($4, $2::date)::date,
               date_trunc($4, $3::date)::date,
               CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END
             )::date AS bucket_date
           )
           SELECT m.id AS material_id,m.material_code,m.material_name,m.category,m.unit,
                  b.bucket_date,
                  COALESCE((SELECT SUM(sl.quantity_in-sl.quantity_out)
                    FROM stock_ledger sl
                    WHERE sl.company_id=m.company_id AND sl.material_id=m.id
                      AND sl.occurred_at < b.bucket_date::timestamptz),0) AS opening_stock,
                  COALESCE((SELECT SUM(sl.quantity_in)
                    FROM stock_ledger sl
                    WHERE sl.company_id=m.company_id AND sl.material_id=m.id
                      AND sl.occurred_at >= b.bucket_date::timestamptz
                      AND sl.occurred_at < (b.bucket_date + CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::timestamptz),0) AS inward,
                  COALESCE((SELECT SUM(sl.quantity_out)
                    FROM stock_ledger sl
                    WHERE sl.company_id=m.company_id AND sl.material_id=m.id
                      AND sl.occurred_at >= b.bucket_date::timestamptz
                      AND sl.occurred_at < (b.bucket_date + CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::timestamptz),0) AS issue,
                  COALESCE((SELECT SUM(sl.quantity_in-sl.quantity_out)
                    FROM stock_ledger sl
                    WHERE sl.company_id=m.company_id AND sl.material_id=m.id
                      AND sl.occurred_at < (b.bucket_date + CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::timestamptz),0) AS closing_stock,
                  m.minimum_stock,m.reorder_level,m.maximum_stock
           FROM materials m CROSS JOIN buckets b
           WHERE m.company_id=$1 AND m.status='active' AND (( $5='inventory' AND m.category=ANY(ARRAY['raw_material','bought_out','packing','consumable','master_batch']) ) OR ( $5='production' AND m.category=ANY(ARRAY['work_in_progress','assy','rework']) ))
           ORDER BY b.bucket_date DESC,m.material_code`,
          [companyId, fromDate, toDate, granularity, scope]
        );
        return result.rows.map(row => ({
          ...row,
          stock_status: Number(row.closing_stock) <= Number(row.minimum_stock) ? "Below Minimum" :
            Number(row.closing_stock) <= Number(row.reorder_level) ? "Reorder" :
            row.maximum_stock !== null && Number(row.closing_stock) > Number(row.maximum_stock) ? "Above Maximum" : "Healthy"
        }));
      });
      return res.json({ success: true, data });
    } catch (error) { return sendError(res, error, "STOCK_REPORT_FAILED"); }
  });

  router.get("/stock/opening",auth,requirePermission(pool,"inventory","view"),async(req,res)=>{try{const cid=identity(req).companyId;const data=await inCompanyTransaction(pool,cid,async c=>(await c.query(`SELECT h.id,h.reference_no,h.stock_date,h.status,h.remarks,COALESCE(json_agg(json_build_object('lineId',l.id,'materialId',l.material_id,'materialCode',m.material_code,'materialName',m.material_name,'unit',m.unit,'lotNumber',l.lot_number,'quantity',l.quantity,'unitCost',l.unit_cost)) FILTER(WHERE l.id IS NOT NULL),'[]'::json) lines FROM opening_stock_headers h LEFT JOIN opening_stock_lines l ON l.company_id=h.company_id AND l.opening_stock_id=h.id LEFT JOIN materials m ON m.company_id=l.company_id AND m.id=l.material_id WHERE h.company_id=$1 GROUP BY h.id ORDER BY h.stock_date DESC,h.created_at DESC LIMIT 500`,[cid])).rows);return res.json({success:true,data});}catch(e){return sendError(res,e,"OPENING_STOCK_LIST_FAILED");}});
  router.delete("/stock/opening/:id", auth, requirePermission(pool,"inventory","delete"),async(req,res)=>{if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_OPENING_ID",message:"Invalid opening stock id"}});try{const cid=identity(req).companyId,uid=identity(req).userId;const d=await inCompanyTransaction(pool,cid,async c=>{const h=(await c.query("SELECT id,status FROM opening_stock_headers WHERE company_id=$1 AND id=$2 FOR UPDATE",[cid,req.params.id])).rows[0];if(!h)throw Object.assign(new Error("OPENING_NOT_FOUND"),{code:"OPENING_NOT_FOUND"});if(h.status==="cancelled")throw Object.assign(new Error("OPENING_CANCELLED"),{code:"OPENING_CANCELLED"});const lots=(await c.query("SELECT l.id,l.material_id,l.quantity_remaining,l.unit_cost FROM stock_lots l JOIN opening_stock_lines ol ON ol.id=l.opening_stock_line_id AND ol.company_id=l.company_id WHERE l.company_id=$1 AND ol.opening_stock_id=$2 FOR UPDATE OF l",[cid,h.id])).rows;for(const lot of lots){const used=await c.query("SELECT 1 FROM stock_ledger WHERE company_id=$1 AND lot_id=$2 AND quantity_out>0 LIMIT 1",[cid,lot.id]);if(used.rowCount)throw Object.assign(new Error("OPENING_STOCK_USED"),{code:"OPENING_STOCK_USED"});}for(const lot of lots){const qty=Number(lot.quantity_remaining);if(qty>0){await c.query("UPDATE stock_lots SET quantity_remaining=0,qa_status='rejected',location_code='REJECTION' WHERE company_id=$1 AND id=$2",[cid,lot.id]);await c.query("INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_out,unit_cost,created_by) VALUES($1,$2,$3,'adjustment_out','opening_stock_reversal',$4,$5,$6,$7)",[cid,lot.material_id,lot.id,h.id,qty,lot.unit_cost,uid]);}}await c.query("UPDATE opening_stock_headers SET status='cancelled' WHERE company_id=$1 AND id=$2",[cid,h.id]);return {id:h.id,status:"cancelled",reversedLots:lots.length};});return res.json({success:true,data:d});}catch(e){const code=(e as any)?.code;if(code==="OPENING_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"Opening stock entry not found"}});if(code==="OPENING_CANCELLED")return res.status(409).json({success:false,error:{code,message:"Opening stock entry already cancelled"}});if(code==="OPENING_STOCK_USED")return res.status(409).json({success:false,error:{code,message:"Opening stock lot has already been issued/consumed; cannot reverse safely"}});return sendError(res,e,"OPENING_STOCK_CANCEL_FAILED");}});
  router.post("/stock/opening", auth, requirePermission(pool, "inventory", "create"), async (req, res) => {
    const { referenceNo, stockDate, remarks = null, lines } = req.body ?? {};
    if (!textValue(referenceNo, 60) || !validDate(stockDate) || !Array.isArray(lines) || lines.length < 1 || lines.length > 200 ||
        (remarks !== null && typeof remarks !== "string")) {
      return res.status(400).json({ success: false, error: { code: "INVALID_OPENING_STOCK", message: "Enter reference number, date and at least one opening-stock item" } });
    }
    for (const line of lines) {
      if (typeof line?.materialId !== "string" || !uuidPattern.test(line.materialId) ||
          !textValue(line?.lotNumber, 80) || !positiveNumber(line?.quantity) || !nonNegativeNumber(line?.unitCost)) {
        return res.status(400).json({ success: false, error: { code: "INVALID_OPENING_LINE", message: "Each line needs a material, lot number, positive quantity and non-negative unit cost" } });
      }
    }
    try {
      const companyId = identity(req).companyId;
      const actorId = identity(req).userId;
      const data = await inCompanyTransaction(pool, companyId, async client => {
        const header = await client.query(
          "INSERT INTO opening_stock_headers(company_id,reference_no,stock_date,remarks,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,reference_no,stock_date,status",
          [companyId, referenceNo.trim().toUpperCase(), stockDate, remarks, actorId]
        );
        const created = [];
        for (let i=0;i<lines.length;i++) {
          const line=lines[i];
          const material=await client.query("SELECT id FROM materials WHERE id=$1 AND company_id=$2 AND status='active' FOR SHARE",[line.materialId,companyId]);
          if (!material.rowCount) {
            const error = new Error("MATERIAL_NOT_FOUND") as Error & { code?: string }; error.code="MATERIAL_NOT_FOUND"; throw error;
          }
          const inserted=await client.query(
            "INSERT INTO opening_stock_lines(company_id,opening_stock_id,line_no,material_id,lot_number,quantity,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,material_id,lot_number,quantity,unit_cost",
            [companyId,header.rows[0].id,i+1,line.materialId,line.lotNumber.trim(),line.quantity,line.unitCost]
          );
          const row=inserted.rows[0];
          const lot=await client.query(
            "INSERT INTO stock_lots(company_id,material_id,opening_stock_line_id,lot_number,received_at,quantity_received,quantity_remaining,unit_cost) VALUES($1,$2,$3,$4,$5::date,$6,$6,$7) RETURNING id",
            [companyId,row.material_id,row.id,row.lot_number,stockDate,row.quantity,row.unit_cost]
          );
          await client.query(
            "INSERT INTO stock_ledger(company_id,material_id,lot_id,transaction_type,reference_type,reference_id,quantity_in,unit_cost,occurred_at,created_by) VALUES($1,$2,$3,'adjustment_in','opening_stock',$4,$5,$6,$7::date,$8)",
            [companyId,row.material_id,lot.rows[0].id,header.rows[0].id,row.quantity,row.unit_cost,stockDate,actorId]
          );
          created.push({materialId:row.material_id,lotId:lot.rows[0].id,lotNumber:row.lot_number,quantity:row.quantity});
        }
        return {...header.rows[0],lines:created};
      });
      return res.status(201).json({success:true,data});
    } catch (error) {
      const code=(error as {code?:string})?.code;
      if(code==="MATERIAL_NOT_FOUND") return res.status(400).json({success:false,error:{code,message:"Selected material is not active in this company"}});
      return sendError(res,error,"OPENING_STOCK_CREATE_FAILED");
    }
  });

  // Finished Goods master: separate customer-mapped part catalogue, sharing the
  // existing lot/ledger engine so production receipts and dispatches stay in sync.
  router.get("/fg/parts", auth, requirePermission(pool, "inventory", "view"), async (req, res) => {
    try {
      const companyId=identity(req).companyId;
      const data=await inCompanyTransaction(pool,companyId,async client=>{
        const [parts,customers]=await Promise.all([
          client.query(`SELECT m.id,m.material_code AS part_number,m.material_name AS part_name,m.unit,m.customer_id,c.customer_code,c.customer_name,m.status,
            m.minimum_coverage_days,m.maximum_coverage_days,
            COALESCE((SELECT SUM(l.quantity_remaining) FROM stock_lots l WHERE l.company_id=m.company_id AND l.material_id=m.id AND l.qa_status='approved'),0) AS available_stock,
            COALESCE(fs.scheduled_quantity,0) AS monthly_schedule,
            COALESCE(fs.scheduled_quantity/EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day')),0)*m.minimum_coverage_days AS minimum_stock,
            COALESCE(fs.scheduled_quantity/EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day')),0)*m.maximum_coverage_days AS maximum_stock,
            (COALESCE((SELECT SUM(l.quantity_remaining) FROM stock_lots l WHERE l.company_id=m.company_id AND l.material_id=m.id AND l.qa_status='approved'),0) <
             COALESCE(fs.scheduled_quantity/EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day')),0)*m.minimum_coverage_days) AS is_below_stock
            FROM materials m LEFT JOIN customers c ON c.id=m.customer_id AND c.company_id=m.company_id
            LEFT JOIN LATERAL (SELECT scheduled_quantity FROM fg_monthly_schedules z WHERE z.company_id=m.company_id AND z.material_id=m.id AND z.schedule_month=date_trunc('month',CURRENT_DATE)::date LIMIT 1) fs ON true
            WHERE m.company_id=$1 AND m.category='finished_good' ORDER BY m.material_code`,[companyId]),
          client.query("SELECT id,customer_code,customer_name FROM customers WHERE company_id=$1 AND status='active' ORDER BY customer_name",[companyId])
        ]);
        return {parts:parts.rows,customers:customers.rows};
      });
      return res.json({success:true,data});
    } catch(error){return sendError(res,error,"FG_MASTER_LIST_FAILED");}
  });

  router.post("/fg/parts", auth, requirePermission(pool,"inventory","create"), async(req,res)=>{
    const {partNumber,partName,customerId,unit="PCS",minimumDays=7,maximumDays=30}=req.body??{};
    if(!textValue(partNumber,60)||!textValue(partName)||!uuidPattern.test(customerId??"")||!textValue(unit,20)||
      !Number.isInteger(minimumDays)||minimumDays<0||!Number.isInteger(maximumDays)||maximumDays<minimumDays||maximumDays>730)
      return res.status(400).json({success:false,error:{code:"INVALID_FG_PART",message:"Part, customer, unit and valid minimum/maximum coverage days are required"}});
    try{
      const companyId=identity(req).companyId;
      const data=await inCompanyTransaction(pool,companyId,async client=>{
        const customer=await client.query("SELECT id FROM customers WHERE id=$1 AND company_id=$2 AND status='active'",[customerId,companyId]);
        if(!customer.rowCount){const e:any=new Error("FG_CUSTOMER_NOT_FOUND");e.code="FG_CUSTOMER_NOT_FOUND";throw e;}
        const result=await client.query("INSERT INTO materials(company_id,material_code,material_name,category,unit,minimum_coverage_days,maximum_coverage_days,customer_id) VALUES($1,$2,$3,'finished_good',$4,$5,$6,$7) RETURNING id,material_code AS part_number,material_name AS part_name,unit,customer_id,status,minimum_coverage_days,maximum_coverage_days",
          [companyId,partNumber.trim().toUpperCase(),partName.trim(),unit.trim().toUpperCase(),minimumDays,maximumDays,customerId]);
        return result.rows[0];
      });
      return res.status(201).json({success:true,data});
    }catch(error){const code=(error as {code?:string})?.code;if(code==="FG_CUSTOMER_NOT_FOUND")return res.status(400).json({success:false,error:{code,message:"Select an active customer from this company"}});return sendError(res,error,"FG_PART_CREATE_FAILED");}
  });

  router.delete("/fg/parts/:id", auth, requirePermission(pool,"inventory","delete"), async(req,res)=>{
    if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_FG_PART_ID",message:"Invalid FG part id"}});
    try{const companyId=identity(req).companyId;const result=await inCompanyTransaction(pool,companyId,async client=>{
      const part=await client.query("SELECT id FROM materials WHERE company_id=$1 AND id=$2 AND category='finished_good' FOR UPDATE",[companyId,req.params.id]);
      if(!part.rowCount){const e:any=new Error("FG_PART_NOT_FOUND");e.code="FG_PART_NOT_FOUND";throw e;}
      const refs=await client.query(`SELECT
        EXISTS(SELECT 1 FROM stock_lots WHERE company_id=$1 AND material_id=$2) AS has_lots,
        EXISTS(SELECT 1 FROM stock_ledger WHERE company_id=$1 AND material_id=$2) AS has_ledger,
        EXISTS(SELECT 1 FROM fg_monthly_schedules WHERE company_id=$1 AND material_id=$2) AS has_schedule,
        EXISTS(SELECT 1 FROM ppc_boms WHERE company_id=$1 AND part_id=$2) AS has_bom`,[companyId,req.params.id]);
      if(Object.values(refs.rows[0]).some(Boolean)){const e:any=new Error("FG_PART_IN_USE");e.code="FG_PART_IN_USE";throw e;}
      await client.query("UPDATE materials SET status='inactive' WHERE company_id=$1 AND id=$2",[companyId,req.params.id]);
      return {id:req.params.id,status:"inactive"};
    });return res.json({success:true,data:result});}
    catch(error){const code=(error as any)?.code;if(code==="FG_PART_NOT_FOUND")return res.status(404).json({success:false,error:{code,message:"FG part not found"}});if(code==="FG_PART_IN_USE")return res.status(409).json({success:false,error:{code,message:"Part has stock, ledger, schedule or BOM history; it cannot be deleted"}});return sendError(res,error,"FG_PART_DELETE_FAILED");}
  });

  router.get("/fg/schedules", auth, requirePermission(pool,"inventory","view"), async(req,res)=>{
    try{const companyId=identity(req).companyId;const data=await inCompanyTransaction(pool,companyId,async client=>(await client.query(
      `SELECT s.id,s.material_id,s.schedule_month,s.scheduled_quantity,s.remarks,m.material_code AS part_number,m.material_name AS part_name,m.unit,c.customer_name
       FROM fg_monthly_schedules s JOIN materials m ON m.id=s.material_id AND m.company_id=s.company_id
       LEFT JOIN customers c ON c.id=m.customer_id AND c.company_id=m.company_id
       WHERE s.company_id=$1 ORDER BY s.schedule_month DESC,m.material_code LIMIT 1000`,[companyId])).rows);
      return res.json({success:true,data});
    }catch(error){return sendError(res,error,"FG_SCHEDULE_LIST_FAILED");}
  });

  router.post("/fg/schedules", auth, requirePermission(pool,"inventory","create"), async(req,res)=>{
    const {materialId,scheduleMonth,scheduledQuantity,remarks=null}=req.body??{};
    if(!uuidPattern.test(materialId??"")||!validDate(scheduleMonth)||!scheduleMonth.endsWith("-01")||!nonNegativeNumber(scheduledQuantity)||(remarks!==null&&typeof remarks!=="string"))
      return res.status(400).json({success:false,error:{code:"INVALID_FG_SCHEDULE",message:"Select a finished-good part, month and non-negative schedule quantity"}});
    try{const companyId=identity(req).companyId,actorId=identity(req).userId;const data=await inCompanyTransaction(pool,companyId,async client=>{
      const part=await client.query("SELECT id FROM materials WHERE id=$1 AND company_id=$2 AND category='finished_good' AND status='active'",[materialId,companyId]);
      if(!part.rowCount){const e:any=new Error("FG_PART_NOT_FOUND");e.code="FG_PART_NOT_FOUND";throw e;}
      const saved=await client.query(`INSERT INTO fg_monthly_schedules(company_id,material_id,schedule_month,scheduled_quantity,remarks,created_by)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(company_id,material_id,schedule_month)
        DO UPDATE SET scheduled_quantity=EXCLUDED.scheduled_quantity,remarks=EXCLUDED.remarks,updated_at=now()
        RETURNING id,material_id,schedule_month,scheduled_quantity,remarks`,[companyId,materialId,scheduleMonth,scheduledQuantity,remarks,actorId]);
      return saved.rows[0];
    });return res.status(201).json({success:true,data});}
    catch(error){const code=(error as {code?:string})?.code;if(code==="FG_PART_NOT_FOUND")return res.status(400).json({success:false,error:{code,message:"Selected finished-good part is not active in this company"}});return sendError(res,error,"FG_SCHEDULE_SAVE_FAILED");}
  });

  router.delete("/fg/schedules/:id", auth, requirePermission(pool,"inventory","delete"), async(req,res)=>{
    if(!uuidPattern.test(String(req.params.id)))return res.status(400).json({success:false,error:{code:"INVALID_SCHEDULE_ID",message:"Invalid schedule id"}});
    try{const companyId=identity(req).companyId;const result=await inCompanyTransaction(pool,companyId,async client=>{
      const d=await client.query("DELETE FROM fg_monthly_schedules WHERE company_id=$1 AND id=$2 RETURNING id",[companyId,req.params.id]);
      if(!d.rowCount){const e:any=new Error("FG_SCHEDULE_NOT_FOUND");e.code="FG_SCHEDULE_NOT_FOUND";throw e;}return d.rows[0];
    });return res.json({success:true,data:result});}
    catch(error){if((error as any)?.code==="FG_SCHEDULE_NOT_FOUND")return res.status(404).json({success:false,error:{code:"FG_SCHEDULE_NOT_FOUND",message:"Schedule not found"}});return sendError(res,error,"FG_SCHEDULE_DELETE_FAILED");}
  });

  router.get("/fg/stock", auth, requirePermission(pool,"inventory","view"), async(req,res)=>{
    try{const companyId=identity(req).companyId;const data=await inCompanyTransaction(pool,companyId,async client=>(await client.query(
      `SELECT m.id AS material_id,m.material_code AS part_number,m.material_name AS part_name,m.unit,c.customer_name,
        m.minimum_coverage_days,m.maximum_coverage_days,
        COALESCE(SUM(l.quantity_remaining),0) AS closing_stock,
        COALESCE((SELECT SUM(x.quantity_in) FROM stock_ledger x WHERE x.company_id=m.company_id AND x.material_id=m.id AND x.reference_type='opening_stock'),0) AS opening_stock,
        COALESCE((SELECT SUM(x.quantity_in) FROM stock_ledger x WHERE x.company_id=m.company_id AND x.material_id=m.id AND x.reference_type<>'opening_stock'),0) AS inward,
        COALESCE((SELECT SUM(x.quantity_out) FROM stock_ledger x WHERE x.company_id=m.company_id AND x.material_id=m.id),0) AS outward,
        COALESCE(s.scheduled_quantity,0) AS monthly_schedule,
        COALESCE(s.scheduled_quantity / EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day')),0) AS average_daily_demand,
        CASE WHEN COALESCE(s.scheduled_quantity,0)>0 THEN
          COALESCE(s.scheduled_quantity / EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day')),0)*m.minimum_coverage_days ELSE 0 END AS below_stock,
        CASE WHEN COALESCE(s.scheduled_quantity,0)>0 THEN
          COALESCE(s.scheduled_quantity / EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day')),0)*m.maximum_coverage_days ELSE 0 END AS maximum_stock,
        CASE WHEN COALESCE(s.scheduled_quantity,0)>0 THEN
          COALESCE(SUM(l.quantity_remaining),0)/(s.scheduled_quantity / EXTRACT(DAY FROM (date_trunc('month',CURRENT_DATE)+interval '1 month - 1 day'))) ELSE NULL END AS days_coverage
       FROM materials m LEFT JOIN customers c ON c.id=m.customer_id AND c.company_id=m.company_id
       LEFT JOIN stock_lots l ON l.company_id=m.company_id AND l.material_id=m.id AND l.qa_status='approved'
       LEFT JOIN LATERAL (SELECT scheduled_quantity FROM fg_monthly_schedules fs
         WHERE fs.company_id=m.company_id AND fs.material_id=m.id AND fs.schedule_month=date_trunc('month',CURRENT_DATE)::date
         LIMIT 1) s ON true
       WHERE m.company_id=$1 AND m.category='finished_good' AND m.status='active'
       GROUP BY m.id,c.customer_name,s.scheduled_quantity ORDER BY m.material_code`,[companyId])).rows.map(row=>{
        const daily=Number(row.average_daily_demand),coverage=daily>0?Number(row.closing_stock)/daily:null;
        return {...row,stock_status:coverage===null?"no_schedule":coverage<Number(row.minimum_coverage_days)?"red":coverage>Number(row.maximum_coverage_days)?"green":"yellow"};
      }));
      return res.json({success:true,data});
    }catch(error){return sendError(res,error,"FG_STOCK_LIST_FAILED");}
  });

  router.get("/fg/stock/report", auth, requirePermission(pool,"inventory","view"), async(req,res)=>{
    const fromDate=typeof req.query.from==="string"?req.query.from:new Date().toISOString().slice(0,8)+"01";
    const toDate=typeof req.query.to==="string"?req.query.to:new Date().toISOString().slice(0,10);
    const granularity=req.query.granularity==="month"?"month":"day";
    if(!validDate(fromDate)||!validDate(toDate)||fromDate>toDate)
      return res.status(400).json({success:false,error:{code:"INVALID_REPORT_RANGE",message:"Enter a valid report date range"}});
    try{
      const companyId=identity(req).companyId;
      const data=await inCompanyTransaction(pool,companyId,async client=>(await client.query(
       `WITH buckets AS (
          SELECT generate_series(date_trunc($4,$2::date)::date,date_trunc($4,$3::date)::date,
            CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::date AS bucket_date
        )
        SELECT m.id AS material_id,m.material_code AS part_number,m.material_name AS part_name,m.unit,c.customer_name,
          b.bucket_date,
          COALESCE((SELECT SUM(x.quantity_in-x.quantity_out) FROM stock_ledger x
            WHERE x.company_id=m.company_id AND x.material_id=m.id AND x.occurred_at<b.bucket_date::timestamptz),0) AS opening_stock,
          COALESCE((SELECT SUM(x.quantity_in) FROM stock_ledger x WHERE x.company_id=m.company_id AND x.material_id=m.id
            AND x.occurred_at>=b.bucket_date::timestamptz AND x.occurred_at<(b.bucket_date+CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::timestamptz),0) AS inward,
          COALESCE((SELECT SUM(x.quantity_out) FROM stock_ledger x WHERE x.company_id=m.company_id AND x.material_id=m.id
            AND x.occurred_at>=b.bucket_date::timestamptz AND x.occurred_at<(b.bucket_date+CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::timestamptz),0) AS issue,
          COALESCE((SELECT SUM(x.quantity_in-x.quantity_out) FROM stock_ledger x WHERE x.company_id=m.company_id AND x.material_id=m.id
            AND x.occurred_at<(b.bucket_date+CASE WHEN $4='month' THEN interval '1 month' ELSE interval '1 day' END)::timestamptz),0) AS closing_stock,
          COALESCE(fs.scheduled_quantity,0) AS monthly_schedule,m.minimum_coverage_days,m.maximum_coverage_days
        FROM materials m CROSS JOIN buckets b
        LEFT JOIN customers c ON c.id=m.customer_id AND c.company_id=m.company_id
        LEFT JOIN LATERAL (SELECT scheduled_quantity FROM fg_monthly_schedules x WHERE x.company_id=m.company_id AND x.material_id=m.id
          AND x.schedule_month=date_trunc('month',b.bucket_date)::date LIMIT 1) fs ON true
        WHERE m.company_id=$1 AND m.category='finished_good' AND m.status='active'
        ORDER BY b.bucket_date DESC,m.material_code`,[companyId,fromDate,toDate,granularity])).rows.map(row=>{
          const days=new Date(Date.UTC(new Date(row.bucket_date).getUTCFullYear(),new Date(row.bucket_date).getUTCMonth()+1,0)).getUTCDate();
          const daily=Number(row.monthly_schedule)/days,coverage=daily>0?Number(row.closing_stock)/daily:null;
          const below=daily*Number(row.minimum_coverage_days),maximum=daily*Number(row.maximum_coverage_days);
          return {...row,below_stock:below,maximum_stock:maximum,days_coverage:coverage,
            stock_status:coverage===null?"No Schedule":coverage<Number(row.minimum_coverage_days)?"red":coverage>Number(row.maximum_coverage_days)?"green":"yellow"};
        }));
      return res.json({success:true,data});
    }catch(error){return sendError(res,error,"FG_STOCK_REPORT_FAILED");}
  });

  return router;
}
