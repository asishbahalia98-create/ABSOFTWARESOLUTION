import { Router, type Request, type Response, type NextFunction } from "express";
import type { Pool, PoolClient } from "pg";
import { authenticate } from "./auth.js";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => unknown;
type DashboardRequest = Request & { auth?: { companyId: string; roleId: string; roleCode: string } };

async function scoped<T>(pool: Pool, companyId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.company_id',$1,true)", [companyId]);
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function createDashboardRouter(pool: Pool, auth: AuthMiddleware) {
  const router = Router();
  const allowDashboard: AuthMiddleware = async (req, res, next) => {
    const identity = (req as DashboardRequest).auth;
    if (!identity) return res.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Sign in required" } });
    if (identity.roleCode === "company_admin") return next();
    try {
      const result = await pool.query(
        "SELECT COALESCE(bool_or(can_view),false) AS allowed FROM role_module_permissions WHERE role_id=$1",
        [identity.roleId]
      );
      if (result.rows[0]?.allowed) return next();
      return res.status(403).json({ success: false, error: { code: "DASHBOARD_FORBIDDEN", message: "Dashboard view permission is required" } });
    } catch {
      return res.status(500).json({ success: false, error: { code: "DASHBOARD_PERMISSION_FAILED", message: "Unable to verify dashboard access" } });
    }
  };
  router.get("/dashboard/summary", auth, allowDashboard, async (req, res) => {
    try {
      const companyId = (req as DashboardRequest).auth!.companyId;
      const data = await scoped(pool, companyId, async client => {
        const stockByMaterial = (await client.query(`
          SELECT m.id,m.material_code,m.material_name,m.category,m.unit,m.minimum_stock,m.maximum_stock,m.reorder_level,
            COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)::numeric AS available_stock,
            COALESCE(SUM(l.quantity_remaining*l.unit_cost) FILTER(WHERE l.qa_status='approved'),0)::numeric AS stock_value,
            CASE WHEN COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)<m.minimum_stock THEN 'below_stock'
              WHEN m.maximum_stock IS NOT NULL AND COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)>m.maximum_stock THEN 'overstock'
              WHEN m.reorder_level>0 AND COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)<=m.reorder_level THEN 'reorder'
              ELSE 'healthy' END AS stock_status
          FROM materials m LEFT JOIN stock_lots l ON l.company_id=m.company_id AND l.material_id=m.id AND l.quantity_remaining>0
          WHERE m.company_id=$1 AND m.status='active'
          GROUP BY m.id ORDER BY m.material_code
        `, [companyId])).rows;
        const stock = (await client.query(`
          SELECT m.category,COALESCE(SUM(l.quantity_remaining),0)::numeric quantity,
            COALESCE(SUM(l.quantity_remaining*l.unit_cost),0)::numeric value
          FROM materials m LEFT JOIN stock_lots l ON l.company_id=m.company_id AND l.material_id=m.id
            AND l.quantity_remaining>0 AND l.qa_status='approved'
          WHERE m.company_id=$1 AND m.status='active' GROUP BY m.category ORDER BY m.category
        `, [companyId])).rows;
        const warehouseStock = (await client.query(`
          SELECT m.category,l.location_code,COALESCE(w.location_name,l.location_code,'Unassigned') location_name,
            m.unit,COALESCE(SUM(l.quantity_remaining),0)::numeric quantity,
            COALESCE(SUM(l.quantity_remaining*l.unit_cost),0)::numeric value
          FROM stock_lots l JOIN materials m ON m.id=l.material_id AND m.company_id=l.company_id
          LEFT JOIN warehouse_locations w ON w.company_id=l.company_id AND w.location_code=l.location_code
          WHERE l.company_id=$1 AND l.qa_status='approved' AND l.quantity_remaining>0 AND m.status='active'
          GROUP BY m.category,l.location_code,w.location_name,m.unit ORDER BY location_name,m.category
        `, [companyId])).rows;
        const planVsActual = (await client.query(`
          WITH plan AS (
            SELECT plan_date,SUM(planned_quantity)::numeric planned
            FROM dispatch_plan_lines
            WHERE company_id=$1 AND plan_date>=CURRENT_DATE-29 AND plan_date<=CURRENT_DATE
            GROUP BY plan_date
          ), actual AS (
            SELECT h.dispatch_date plan_date,SUM(dl.quantity_dispatched)::numeric actual
            FROM dispatch_headers h JOIN dispatch_lines dl ON dl.dispatch_id=h.id AND dl.company_id=h.company_id
            WHERE h.company_id=$1 AND h.status='dispatched'
              AND h.dispatch_date>=CURRENT_DATE-29 AND h.dispatch_date<=CURRENT_DATE
            GROUP BY h.dispatch_date
          )
          SELECT COALESCE(p.plan_date,a.plan_date) plan_day,COALESCE(p.planned,0)::numeric planned,
            COALESCE(a.actual,0)::numeric actual
          FROM plan p FULL JOIN actual a ON a.plan_date=p.plan_date
          ORDER BY plan_day
        `, [companyId])).rows;
        const monthlyPlanVsActual = (await client.query(`
          WITH plan AS (
            SELECT date_trunc('month',plan_date)::date plan_month,SUM(planned_quantity)::numeric planned
            FROM dispatch_plan_lines
            WHERE company_id=$1 AND plan_date>=date_trunc('month',CURRENT_DATE)-interval '11 months'
            GROUP BY 1
          ), actual AS (
            SELECT date_trunc('month',h.dispatch_date)::date plan_month,
              SUM(dl.quantity_dispatched)::numeric actual
            FROM dispatch_headers h JOIN dispatch_lines dl ON dl.dispatch_id=h.id AND dl.company_id=h.company_id
            WHERE h.company_id=$1 AND h.status='dispatched'
              AND h.dispatch_date>=date_trunc('month',CURRENT_DATE)-interval '11 months'
            GROUP BY 1
          ), billing AS (
            SELECT date_trunc('month',dispatch_date)::date plan_month,SUM(invoice_amount)::numeric invoice_value
            FROM dispatch_headers
            WHERE company_id=$1 AND status='dispatched' AND COALESCE(NULLIF(invoice_number,''),'')<>''
              AND dispatch_date>=date_trunc('month',CURRENT_DATE)-interval '11 months'
            GROUP BY 1
          )
          SELECT COALESCE(p.plan_month,a.plan_month,b.plan_month) plan_month,
            COALESCE(p.planned,0)::numeric planned,COALESCE(a.actual,0)::numeric actual,
            COALESCE(b.invoice_value,0)::numeric invoice_value
          FROM plan p FULL JOIN actual a ON a.plan_month=p.plan_month
          FULL JOIN billing b ON b.plan_month=COALESCE(p.plan_month,a.plan_month)
          ORDER BY plan_month
        `, [companyId])).rows;
        const topRmConsumption = (await client.query(`
          SELECT m.material_code,m.material_name,m.unit,SUM(pc.quantity_consumed)::numeric quantity
          FROM production_consumptions pc JOIN materials m ON m.id=pc.material_id AND m.company_id=pc.company_id
          JOIN production_orders p ON p.id=pc.production_id AND p.company_id=pc.company_id
          WHERE pc.company_id=$1 AND p.status<>'cancelled' AND m.category='raw_material'
          GROUP BY m.id ORDER BY quantity DESC LIMIT 10
        `, [companyId])).rows;
        const topSales = (await client.query(`
          SELECT c.customer_code,c.customer_name,COALESCE(SUM(h.invoice_amount),0)::numeric sales_value,
            COUNT(h.id)::int dispatches
          FROM customers c LEFT JOIN dispatch_headers h ON h.customer_id=c.id AND h.company_id=c.company_id
            AND h.status='dispatched' AND COALESCE(NULLIF(h.invoice_number,''),'')<>''
          WHERE c.company_id=$1
          GROUP BY c.id ORDER BY sales_value DESC,c.customer_name LIMIT 10
        `, [companyId])).rows;
        const pendingPod = Number((await client.query(
          "SELECT COUNT(*)::int AS total FROM dispatch_headers WHERE company_id=$1 AND status='dispatched' AND pod_status IN ('pending','rejected')",
          [companyId]
        )).rows[0]?.total ?? 0);
        const stockHealth = {
          total_materials: stockByMaterial.length,
          below_minimum: stockByMaterial.filter(x => x.stock_status === "below_stock").length,
          at_reorder: stockByMaterial.filter(x => x.stock_status === "reorder").length,
          overstock: stockByMaterial.filter(x => x.stock_status === "overstock").length
        };
        return { stock, warehouseStock, planVsActual, monthlyPlanVsActual, topRmConsumption, topSales, stockHealth, pendingPod };
      });
      return res.json({ success: true, data });
    } catch (error) {
      console.error("Dashboard summary failed", error);
      return res.status(500).json({ success: false, error: { code: "DASHBOARD_SUMMARY_FAILED", message: "Unable to load company dashboard data" } });
    }
  });

  router.get("/dashboard/management", auth, allowDashboard, async (req, res) => {
    try {
      const companyId = (req as DashboardRequest).auth!.companyId;
      const data = await scoped(pool, companyId, async client => {
        const stockByMaterial = (await client.query(`
          SELECT m.id,m.material_code,m.material_name,m.category,m.unit,m.minimum_stock,m.maximum_stock,m.reorder_level,
            COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)::numeric available_stock,
            COALESCE(SUM(l.quantity_remaining*l.unit_cost) FILTER(WHERE l.qa_status='approved'),0)::numeric stock_value,
            CASE WHEN COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)<m.minimum_stock THEN 'below_stock'
              WHEN m.maximum_stock IS NOT NULL AND COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)>m.maximum_stock THEN 'overstock'
              WHEN m.reorder_level>0 AND COALESCE(SUM(l.quantity_remaining) FILTER(WHERE l.qa_status='approved'),0)<=m.reorder_level THEN 'reorder'
              ELSE 'healthy' END stock_status
          FROM materials m LEFT JOIN stock_lots l ON l.company_id=m.company_id AND l.material_id=m.id AND l.quantity_remaining>0
          WHERE m.company_id=$1 AND m.status='active' GROUP BY m.id ORDER BY m.material_code
        `, [companyId])).rows;
        const pendingPurchase = (await client.query(`
          SELECT h.id,h.po_number,h.po_date,h.expected_date,(h.expected_date<CURRENT_DATE) AS is_overdue,
            s.supplier_name,m.material_code,m.material_name,
            pl.quantity,COALESCE(SUM(gl.quantity_received),0)::numeric received_quantity,
            GREATEST(0,pl.quantity-COALESCE(SUM(gl.quantity_received),0))::numeric pending_quantity,
            h.status
          FROM purchase_order_headers h JOIN suppliers s ON s.id=h.supplier_id AND s.company_id=h.company_id
          JOIN purchase_order_lines pl ON pl.purchase_order_id=h.id AND pl.company_id=h.company_id
          JOIN materials m ON m.id=pl.material_id AND m.company_id=pl.company_id
          LEFT JOIN grn_lines gl ON gl.purchase_order_line_id=pl.id AND gl.company_id=pl.company_id
          WHERE h.company_id=$1 AND h.status IN ('approved','partially_received')
          GROUP BY h.id,s.id,pl.id,m.id HAVING pl.quantity>COALESCE(SUM(gl.quantity_received),0)
          ORDER BY h.expected_date NULLS LAST,h.po_date
        `, [companyId])).rows;
        const pendingRequisitions = (await client.query(`
          SELECT r.id,r.requisition_number,r.status,p.plan_number,p.plan_date,
            COUNT(rl.id)::int line_count,SUM(GREATEST(0,rl.required_quantity-rl.issued_quantity))::numeric pending_quantity
          FROM ppc_requisitions r JOIN ppc_plans p ON p.id=r.plan_id AND p.company_id=r.company_id
          LEFT JOIN ppc_requisition_lines rl ON rl.requisition_id=r.id AND rl.company_id=r.company_id
          WHERE r.company_id=$1 AND r.status IN ('pending','partially_issued')
          GROUP BY r.id,p.id ORDER BY p.plan_date
        `, [companyId])).rows;
        const pendingDispatch = (await client.query(`
          WITH planned AS (
            SELECT plan_date,customer_id,material_id,SUM(planned_quantity)::numeric planned_quantity
            FROM dispatch_plan_lines WHERE company_id=$1 AND plan_date<=CURRENT_DATE
            GROUP BY plan_date,customer_id,material_id
          ), actual AS (
            SELECT h.dispatch_date plan_date,h.customer_id,dl.material_id,SUM(dl.quantity_dispatched)::numeric actual_quantity
            FROM dispatch_headers h JOIN dispatch_lines dl ON dl.dispatch_id=h.id AND dl.company_id=h.company_id
            WHERE h.company_id=$1 AND h.status='dispatched' AND h.dispatch_date<=CURRENT_DATE
            GROUP BY h.dispatch_date,h.customer_id,dl.material_id
          )
          SELECT p.plan_date,p.planned_quantity,c.customer_code,c.customer_name,m.material_code,m.material_name,m.unit,
            GREATEST(0,p.planned_quantity-COALESCE(a.actual_quantity,0))::numeric pending_quantity
          FROM planned p JOIN customers c ON c.id=p.customer_id AND c.company_id=$1
          JOIN materials m ON m.id=p.material_id AND m.company_id=$1
          LEFT JOIN actual a ON a.plan_date=p.plan_date AND a.customer_id=p.customer_id AND a.material_id=p.material_id
          WHERE p.planned_quantity>COALESCE(a.actual_quantity,0)
          ORDER BY p.plan_date,c.customer_name
        `, [companyId])).rows;
        const productionDelay = (await client.query(`
          SELECT p.id AS plan_id,p.plan_number,p.plan_date,l.id AS plan_line_id,
            m.material_code,m.material_name,m.unit,l.planned_quantity::numeric planned_quantity,
            COALESCE(l.produced_quantity,0)::numeric actual_quantity,
            GREATEST(0,l.planned_quantity-COALESCE(l.produced_quantity,0))::numeric delayed_quantity,
            CURRENT_DATE-p.plan_date AS days_delayed
          FROM ppc_plans p JOIN ppc_plan_lines l ON l.plan_id=p.id AND l.company_id=p.company_id
          JOIN materials m ON m.id=l.part_id AND m.company_id=l.company_id
          WHERE p.company_id=$1 AND p.plan_date<CURRENT_DATE AND p.status NOT IN ('cancelled','superseded')
            AND l.planned_quantity>COALESCE(l.produced_quantity,0)+0.0005
          ORDER BY p.plan_date,m.material_code
        `, [companyId])).rows;
        const machineDowntime = (await client.query(`
          SELECT d.id,d.downtime_number,d.downtime_category,d.reason,d.started_at,d.status,
            ROUND((EXTRACT(EPOCH FROM (now()-d.started_at))/60)::numeric,2) AS duration_minutes,
            m.machine_code,m.machine_name,m.location
          FROM machine_downtime_events d JOIN machines m ON m.id=d.machine_id AND m.company_id=d.company_id
          WHERE d.company_id=$1 AND d.status='open' ORDER BY d.started_at
        `, [companyId])).rows;
        const reworkPending = (await client.query(`
          SELECT q.id AS qa_work_item_id,q.source_type,q.quantity AS source_quantity,
            q.rework_quantity::numeric rework_quantity,
            GREATEST(0,q.rework_quantity-COALESCE(done.completed_quantity,0))::numeric pending_rework_quantity,
            q.status AS qa_status,q.created_at,m.material_code,m.material_name,m.unit,l.lot_number,
            COUNT(a.id)::int rework_actions,
            STRING_AGG(DISTINCT a.action_number,', ' ORDER BY a.action_number) action_numbers
          FROM qa_work_items q
          JOIN materials m ON m.id=q.material_id AND m.company_id=q.company_id
          JOIN stock_lots l ON l.id=q.lot_id AND l.company_id=q.company_id
          LEFT JOIN LATERAL (SELECT SUM(x.quantity) completed_quantity FROM qa_disposition_actions x
            WHERE x.company_id=q.company_id AND x.qa_work_item_id=q.id
              AND x.action_type='rework' AND x.status='completed') done ON true
          LEFT JOIN qa_disposition_actions a ON a.company_id=q.company_id AND a.qa_work_item_id=q.id
            AND a.action_type='rework' AND a.status IN ('approved','awaiting_qa','completed')
          WHERE q.company_id=$1 AND q.rework_quantity>COALESCE(done.completed_quantity,0)+0.0005
          GROUP BY q.id,m.id,l.id,done.completed_quantity ORDER BY q.created_at
        `, [companyId])).rows;
        const pendingApprovals = (await client.query(`
          SELECT id,reference_no,approval_type,module_code,summary,status,requested_at
          FROM approval_requests WHERE company_id=$1 AND status='pending' ORDER BY requested_at
        `, [companyId])).rows;
        const openTasks = (await client.query(`
          SELECT t.id,t.task_title,t.description,t.due_date,t.priority,t.status,u.full_name assigned_user
          FROM daily_tasks t LEFT JOIN app_users u ON u.id=t.assigned_to
          WHERE t.company_id=$1 AND t.status IN ('pending','in_progress')
          ORDER BY t.due_date NULLS LAST,t.priority DESC,t.created_at DESC
        `, [companyId])).rows;
        const overduePod = (await client.query(`
          SELECT h.id,h.dispatch_number,h.dispatch_date,h.invoice_number,h.pod_status,c.customer_name,
            CURRENT_DATE-h.dispatch_date AS days_pending
          FROM dispatch_headers h JOIN customers c ON c.id=h.customer_id AND c.company_id=h.company_id
          WHERE h.company_id=$1 AND h.status='dispatched' AND h.pod_status IN ('pending','rejected')
            AND h.dispatch_date<=CURRENT_DATE-2 ORDER BY h.dispatch_date
        `, [companyId])).rows;
        const qaPending = (await client.query(`
          SELECT q.id,q.source_type,q.quantity,q.accepted_quantity,q.rejected_quantity,q.hold_quantity,
            q.rework_quantity,q.scrap_quantity,q.disposition,q.status,m.material_code,m.material_name,
            m.unit,l.lot_number,q.created_at
          FROM qa_work_items q JOIN materials m ON m.id=q.material_id AND m.company_id=q.company_id
          JOIN stock_lots l ON l.id=q.lot_id AND l.company_id=q.company_id
          WHERE q.company_id=$1 AND (q.status IN ('pending','hold') OR
            q.rework_quantity>COALESCE((SELECT SUM(a.quantity) FROM qa_disposition_actions a WHERE a.company_id=q.company_id AND a.qa_work_item_id=q.id AND a.action_type='rework' AND a.status IN ('completed','cancelled')),0) OR
            q.scrap_quantity>COALESCE((SELECT SUM(a.quantity) FROM qa_disposition_actions a WHERE a.company_id=q.company_id AND a.qa_work_item_id=q.id AND a.action_type='scrap_disposal' AND a.status='disposed'),0))
          ORDER BY q.created_at
        `, [companyId])).rows;
        const todayProduction = (await client.query(`
          SELECT p.plan_date,SUM(l.planned_quantity)::numeric planned_quantity,
            COALESCE(SUM(l.produced_quantity),0)::numeric actual_quantity,
            COUNT(l.id)::int line_count
          FROM ppc_plans p JOIN ppc_plan_lines l ON l.plan_id=p.id AND l.company_id=p.company_id
          WHERE p.company_id=$1 AND p.plan_date=CURRENT_DATE AND p.status NOT IN ('cancelled','superseded')
          GROUP BY p.plan_date ORDER BY p.plan_date
        `, [companyId])).rows;
        const todayDispatch = (await client.query(`
          WITH planned AS (
            SELECT plan_date,customer_id,material_id,SUM(planned_quantity)::numeric planned_quantity
            FROM dispatch_plan_lines WHERE company_id=$1 AND plan_date=CURRENT_DATE
            GROUP BY plan_date,customer_id,material_id
          ), actual AS (
            SELECT h.dispatch_date plan_date,h.customer_id,dl.material_id,SUM(dl.quantity_dispatched)::numeric actual_quantity
            FROM dispatch_headers h JOIN dispatch_lines dl ON dl.dispatch_id=h.id AND dl.company_id=h.company_id
            WHERE h.company_id=$1 AND h.status='dispatched' AND h.dispatch_date=CURRENT_DATE
            GROUP BY h.dispatch_date,h.customer_id,dl.material_id
          )
          SELECT p.plan_date,c.customer_code,c.customer_name,m.material_code,m.material_name,
            p.planned_quantity,COALESCE(a.actual_quantity,0)::numeric actual_quantity
          FROM planned p JOIN customers c ON c.id=p.customer_id AND c.company_id=$1
          JOIN materials m ON m.id=p.material_id AND m.company_id=$1
          LEFT JOIN actual a ON a.plan_date=p.plan_date AND a.customer_id=p.customer_id AND a.material_id=p.material_id
          ORDER BY c.customer_name
        `, [companyId])).rows;
        const productionPlanVsActual = (await client.query(`
          SELECT p.plan_date,SUM(l.planned_quantity)::numeric planned,
            COALESCE(SUM(l.produced_quantity),0)::numeric actual,
            COALESCE(SUM(l.ok_quantity),0)::numeric good_quantity,
            COALESCE(SUM(l.rejected_quantity),0)::numeric rejected_quantity
          FROM ppc_plans p JOIN ppc_plan_lines l ON l.plan_id=p.id AND l.company_id=p.company_id
          WHERE p.company_id=$1 AND p.plan_date>=CURRENT_DATE-29 AND p.plan_date<=CURRENT_DATE AND p.status NOT IN ('cancelled','superseded')
          GROUP BY p.plan_date ORDER BY p.plan_date
        `, [companyId])).rows;
        const monthlyProductionPlanVsActual = (await client.query(`
          SELECT to_char(p.plan_date,'YYYY-MM') month_key,SUM(l.planned_quantity)::numeric planned,
            COALESCE(SUM(l.produced_quantity),0)::numeric actual,
            COALESCE(SUM(l.ok_quantity),0)::numeric good_quantity,
            COALESCE(SUM(l.rejected_quantity),0)::numeric rejected_quantity
          FROM ppc_plans p JOIN ppc_plan_lines l ON l.plan_id=p.id AND l.company_id=p.company_id
          WHERE p.company_id=$1 AND p.plan_date>=date_trunc('month',CURRENT_DATE)-interval '11 months' AND p.status NOT IN ('cancelled','superseded')
          GROUP BY to_char(p.plan_date,'YYYY-MM') ORDER BY month_key
        `, [companyId])).rows;
        const pendingPod = (await client.query(`
          SELECT h.id,h.dispatch_number,h.dispatch_date,h.invoice_number,h.pod_status,h.invoice_amount,
            c.customer_code,c.customer_name,CURRENT_DATE-h.dispatch_date AS days_pending
          FROM dispatch_headers h JOIN customers c ON c.id=h.customer_id AND c.company_id=h.company_id
          WHERE h.company_id=$1 AND h.status='dispatched' AND h.pod_status IN ('pending','rejected')
          ORDER BY h.dispatch_date,h.dispatch_number
        `, [companyId])).rows;
        const overdueTasks = (await client.query(`
          SELECT t.id,t.task_title,t.description,t.due_date,t.priority,t.status,u.full_name assigned_user,
            CURRENT_DATE-t.due_date AS days_overdue
          FROM daily_tasks t LEFT JOIN app_users u ON u.id=t.assigned_to
          WHERE t.company_id=$1 AND t.status IN ('pending','in_progress') AND t.due_date<CURRENT_DATE
          ORDER BY t.due_date,t.priority DESC
        `, [companyId])).rows;
        const maintenanceDue = (await client.query(`
          WITH latest AS (
            SELECT DISTINCT ON (machine_id) machine_id,maintenance_date,maintenance_type,next_due_date,performed_by,cost
            FROM machine_maintenance WHERE company_id=$1
            ORDER BY machine_id,maintenance_date DESC,created_at DESC
          )
          SELECT m.id AS machine_id,m.machine_code,m.machine_name,m.location,
            latest.maintenance_date,latest.maintenance_type,latest.next_due_date,latest.performed_by,
            CURRENT_DATE-latest.next_due_date AS days_overdue
          FROM latest JOIN machines m ON m.id=latest.machine_id AND m.company_id=$1
          WHERE latest.next_due_date IS NOT NULL AND latest.next_due_date<=CURRENT_DATE+7
          ORDER BY latest.next_due_date,m.machine_code
        `, [companyId])).rows;
        const upcomingDispatch = (await client.query(`
          WITH planned AS (
            SELECT plan_date,customer_id,material_id,SUM(planned_quantity)::numeric planned_quantity
            FROM dispatch_plan_lines WHERE company_id=$1
              AND plan_date>CURRENT_DATE AND plan_date<=CURRENT_DATE+7
            GROUP BY plan_date,customer_id,material_id
          ), actual AS (
            SELECT h.dispatch_date plan_date,h.customer_id,dl.material_id,
              SUM(dl.quantity_dispatched)::numeric actual_quantity
            FROM dispatch_headers h JOIN dispatch_lines dl ON dl.dispatch_id=h.id AND dl.company_id=h.company_id
            WHERE h.company_id=$1 AND h.status='dispatched'
              AND h.dispatch_date>CURRENT_DATE AND h.dispatch_date<=CURRENT_DATE+7
            GROUP BY h.dispatch_date,h.customer_id,dl.material_id
          )
          SELECT p.plan_date,p.planned_quantity,COALESCE(a.actual_quantity,0)::numeric actual_quantity,
            GREATEST(0,p.planned_quantity-COALESCE(a.actual_quantity,0))::numeric pending_quantity,
            c.customer_code,c.customer_name,m.material_code,m.material_name,m.unit
          FROM planned p JOIN customers c ON c.id=p.customer_id AND c.company_id=$1
          JOIN materials m ON m.id=p.material_id AND m.company_id=$1
          LEFT JOIN actual a ON a.plan_date=p.plan_date AND a.customer_id=p.customer_id AND a.material_id=p.material_id
          WHERE p.planned_quantity>COALESCE(a.actual_quantity,0)
          ORDER BY p.plan_date,c.customer_name
        `, [companyId])).rows;
        const monthlyCustomerPlanVsActual = (await client.query(`
          WITH plan AS (
            SELECT date_trunc('month',plan_date)::date month_key,customer_id,
              SUM(planned_quantity)::numeric planned
            FROM dispatch_plan_lines
            WHERE company_id=$1 AND plan_date>=date_trunc('month',CURRENT_DATE)-interval '11 months'
            GROUP BY 1,2
          ), dispatch_docs AS (
            SELECT date_trunc('month',h.dispatch_date)::date month_key,h.customer_id,h.id,
              h.invoice_amount,SUM(dl.quantity_dispatched)::numeric actual
            FROM dispatch_headers h JOIN dispatch_lines dl ON dl.dispatch_id=h.id AND dl.company_id=h.company_id
            WHERE h.company_id=$1 AND h.status='dispatched'
              AND h.dispatch_date>=date_trunc('month',CURRENT_DATE)-interval '11 months'
            GROUP BY 1,2,3,4
          ), actual AS (
            SELECT d.month_key,d.customer_id,SUM(d.actual)::numeric actual,
              SUM(CASE WHEN COALESCE(NULLIF(h.invoice_number,''),'')<>'' THEN d.invoice_amount ELSE 0 END)::numeric invoice_value
            FROM dispatch_docs d JOIN dispatch_headers h ON h.id=d.id AND h.company_id=$1
            GROUP BY d.month_key,d.customer_id
          ), combined AS (
            SELECT COALESCE(p.month_key,a.month_key) month_key,COALESCE(p.customer_id,a.customer_id) customer_id,
              COALESCE(p.planned,0)::numeric planned,COALESCE(a.actual,0)::numeric actual,
              COALESCE(a.invoice_value,0)::numeric invoice_value
            FROM plan p FULL JOIN actual a ON a.month_key=p.month_key AND a.customer_id=p.customer_id
          )
          SELECT to_char(x.month_key,'YYYY-MM') month_key,c.customer_code,c.customer_name,x.planned,x.actual,
            GREATEST(0,x.planned-x.actual)::numeric pending,x.invoice_value
          FROM combined x JOIN customers c ON c.id=x.customer_id AND c.company_id=$1
          ORDER BY x.month_key DESC,c.customer_name
        `, [companyId])).rows;
        const managementAlerts = {
          materialShortage: stockByMaterial.filter(x => x.stock_status === "below_stock").length,
          reorderMaterials: stockByMaterial.filter(x => x.stock_status === "reorder").length,
          overstockMaterials: stockByMaterial.filter(x => x.stock_status === "overstock").length,
          productionDelay: productionDelay.length,
          machineDowntime: machineDowntime.length,
          maintenanceDue: maintenanceDue.length,
          qaPending: qaPending.length,
          reworkPending: reworkPending.length,
          scrapDisposalPending: qaPending.filter(x => Number(x.scrap_quantity ?? 0) > 0).length,
          pendingPod: pendingPod.length,
          overduePod: overduePod.length,
          pendingPurchase: pendingPurchase.length,
          overduePurchase: pendingPurchase.filter(x => x.is_overdue).length,
          pendingDispatch: pendingDispatch.length,
          upcomingDispatch: upcomingDispatch.length,
          pendingApprovals: pendingApprovals.length,
          overdueTasks: overdueTasks.length,
          openTasks: openTasks.length
        };
        return { stockByMaterial,pendingPurchase,pendingRequisitions,pendingDispatch,pendingApprovals,openTasks,overdueTasks,overduePod,pendingPod,qaPending,todayProduction,todayDispatch,productionPlanVsActual,monthlyProductionPlanVsActual,monthlyCustomerPlanVsActual,productionDelay,machineDowntime,maintenanceDue,upcomingDispatch,reworkPending,managementAlerts };
      });
      return res.json({ success: true, data });
    } catch (error) {
      console.error("Dashboard management failed", error);
      return res.status(500).json({ success: false, error: { code: "DASHBOARD_MANAGEMENT_FAILED", message: "Unable to load management dashboard data" } });
    }
  });
  return router;
}
