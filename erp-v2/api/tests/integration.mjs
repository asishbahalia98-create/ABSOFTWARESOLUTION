import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import pg from "pg";

const port=4107;
const base="http://127.0.0.1:"+port;
const env={...process.env,PORT:String(port),JWT_SECRET:"integration-test-jwt-secret-which-is-at-least-32-characters",BOOTSTRAP_SECRET:"integration-bootstrap-secret"};
const server=spawn(process.execPath,["dist/server.js"],{env,stdio:["ignore","pipe","pipe"]});
let serverOutput="";
server.stdout.on("data",x=>serverOutput+=x.toString());
server.stderr.on("data",x=>serverOutput+=x.toString());
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitForServer(){for(let i=0;i<40;i++){try{const r=await fetch(base+"/api/v1/health");if(r.ok)return;}catch{}await sleep(500);}throw new Error("API did not start: "+serverOutput);}
async function call(path,method="GET",body,token,headers={}){const r=await fetch(base+"/api/v1"+path,{method,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(method+" "+path+" failed "+r.status+": "+JSON.stringify(data));return data.data;}
try{
 await waitForServer();
 const setup=await call("/setup/bootstrap","POST",{companyName:"CI Test Company",companyCode:"CITEST",fullName:"CI Administrator",email:"ci-admin@example.test",password:"IntegrationPass123!"},undefined,{"x-bootstrap-secret":env.BOOTSTRAP_SECRET});
 const token=setup.token;assert.ok(token);
 const rm=await call("/materials","POST",{materialCode:"RM-CI-01",materialName:"Test Resin",category:"raw_material",unit:"KG",minimumStock:10,maximumStock:200,reorderLevel:20},token);
 const customer=await call("/customers","POST",{customerCode:"CUS-CI-01",customerName:"CI Customer"},token);
 const fg=await call("/fg/parts","POST",{partNumber:"FG-CI-01",partName:"Test Finished Part",customerId:customer.id,unit:"PCS",minimumStock:5,maximumStock:500,reorderLevel:15},token);
 const db=new pg.Pool({connectionString:process.env.DATABASE_URL});
 const dbClient=await db.connect();
 try {
  await dbClient.query("BEGIN");
  const otherCompany=(await dbClient.query("INSERT INTO companies(company_code,company_name) VALUES('CITEST-B','Other Test Company') RETURNING id")).rows[0].id;
  await dbClient.query("SELECT set_config('app.company_id',$1,true)",[otherCompany]);
  await dbClient.query("INSERT INTO materials(company_id,material_code,material_name,category,unit) VALUES($1,'RM-OTHER','Other Tenant Resin','raw_material','KG')",[otherCompany]);
  await dbClient.query("COMMIT");
  await dbClient.query("BEGIN");
  await dbClient.query("SELECT set_config('app.company_id',$1,true)",[setup.company.id]);
  const visible=await dbClient.query("SELECT material_code FROM materials");
  assert.ok(visible.rows.some(x=>x.material_code==="RM-CI-01"));
  assert.ok(!visible.rows.some(x=>x.material_code==="RM-OTHER"),"RLS must hide other-company material");
  await dbClient.query("COMMIT");
 } catch(e) { await dbClient.query("ROLLBACK"); throw e; }
 finally { dbClient.release(); await db.end(); }

 const supplier=await call("/suppliers","POST",{supplierCode:"SUP-CI-01",supplierName:"CI Supplier"},token);
 const grn=await call("/grns","POST",{grnNumber:"GRN-CI-01",grnDate:"2026-12-20",supplierId:supplier.id,lines:[{materialId:rm.id,lotNumber:"RM-LOT-CI-01",quantity:100,unitCost:5}]},token);
 assert.equal(grn.status,"posted");
 const machine=await call("/machines","POST",{machineCode:"M-CI-01",machineName:"Test Press",status:"idle"},token);
 const grnQa=(await call("/qa/queue","GET",undefined,token)).find(x=>x.source_type==="grn_incoming");
 await call("/qa/items/"+grnQa.id+"/inspect","PATCH",{inspectionNumber:"QA-GRN-CI-01",inspectionDate:"2026-12-20",acceptedQuantity:100,rejectedQuantity:0,result:"pass",locationCode:"RM-WH",inspectorName:"CI QA"},token);
 const issue=await call("/issues","POST",{issueNumber:"ISS-CI-01",issueDate:"2026-12-20",issueTo:"Test production",machineId:machine.id,lines:[{materialId:rm.id,quantity:5}]},token);
 assert.ok(issue.allocations.length);
 const production=await call("/production","POST",{productionNumber:"PROD-CI-01",productionDate:"2026-12-20",consumptions:[{materialId:rm.id,quantity:20}],outputs:[{materialId:fg.id,lotNumber:"FG-LOT-CI-01",quantity:80}]},token);
 assert.equal(production.outputs[0].lotNumber,"FG-LOT-CI-01");
 const productionQa=(await call("/qa/queue","GET",undefined,token)).find(x=>x.source_type==="production_fg");
 await call("/qa/items/"+productionQa.id+"/inspect","PATCH",{inspectionNumber:"QA-FG-CI-01",inspectionDate:"2026-12-20",acceptedQuantity:80,rejectedQuantity:0,result:"pass",locationCode:"FG-WH",inspectorName:"CI QA"},token);
 const productionList=await call("/production", "GET", undefined, token);
 const consumptionId=productionList[0].consumptions[0].consumptionId;
 const returned=await call("/production/returns","POST",{returnNumber:"PR-CI-01",returnDate:"2026-12-20",productionId:production.id,lines:[{consumptionId,quantity:2}]},token);
 assert.equal(returned.returned[0].quantity,2);
 await call("/dispatch/plan","POST",{planDate:"2026-12-20",customerId:customer.id,materialId:fg.id,plannedQuantity:10},token);
 const dispatch=await call("/dispatch","POST",{dispatchNumber:"DSP-CI-01",dispatchDate:"2026-12-20",customerId:customer.id,invoiceNumber:"INV-CI-01",invoiceAmount:1000,lines:[{materialId:fg.id,quantity:10,unitPrice:100}]},token);
 assert.ok(dispatch.allocations.length);
 const pod=await call("/dispatch/"+dispatch.id+"/pod","PATCH",{podStatus:"received",podReceivedDate:"2026-12-20",podReference:"POD-CI-01"},token);
 assert.equal(pod.pod_status,"received");
 const task=await call("/tasks","POST",{taskTitle:"CI test follow-up",dueDate:"2026-12-21",priority:"high"},token);
 const taskUpdated=await call("/tasks/"+task.id,"PATCH",{status:"completed"},token);
 assert.equal(taskUpdated.status,"completed");
 const quality=await call("/quality","POST",{inspectionNumber:"QC-CI-01",inspectionDate:"2026-12-20",materialId:rm.id,inspectionType:"incoming",sampleQuantity:10,acceptedQuantity:10,rejectedQuantity:0,result:"pass"},token);
 assert.equal(quality.result,"pass");
 await call("/machines/"+machine.id+"/maintenance","POST",{maintenanceDate:"2026-12-20",maintenanceType:"Preventive",cost:250,nextDueDate:"2027-01-20"},token);
 const finance=await call("/finance/entries","POST",{entryNumber:"FIN-CI-01",entryDate:"2026-12-20",entryType:"sales_invoice",customerId:customer.id,amount:1000},token);
 const settlement=await call("/finance/entries/"+finance.id+"/settlement","PATCH",{paidAmount:250,paymentMode:"bank"},token);
 assert.equal(settlement.status,"partial");
 const dashboard=await call("/dashboard/summary","GET",undefined,token);
 assert.equal(Number(dashboard.pendingPod),0);
 assert.ok(dashboard.topSales.length);
 const reportDashboard=await call("/reports/dashboard","GET",undefined,token);
 assert.ok(Array.isArray(reportDashboard.planVsActual));
 assert.ok(reportDashboard.planVsActual.some(x=>String(x.plan_day).startsWith("2026-12-20")));
 assert.ok(Array.isArray(reportDashboard.monthlyPlanVsActual));
 assert.ok(reportDashboard.monthlyPlanVsActual.length>0);
 assert.ok(reportDashboard.topSales.some(x=>x.customer_code==="CUS-CI-01"));
 const report=await call("/reports/dispatch","GET",undefined,token);
 assert.ok(report.some(x=>x.dispatch_number==="DSP-CI-01"));
 const masters=await call("/masters/catalog","GET",undefined,token);
 assert.ok(masters.materials.length>=2&&masters.customers.length>=1);
 const company=await call("/company","GET",undefined,token);
 assert.equal(company.company_code,"CITEST");
 const subuser=await call("/users","POST",{fullName:"CI Inventory Operator",email:"ci-operator@example.test",password:"SubUserPass123!",permissions:[{moduleCode:"inventory",view:true}]},token);
 const subLogin=await call("/auth/login","POST",{companyCode:"CITEST",email:"ci-operator@example.test",password:"SubUserPass123!"});
 const subToken=subLogin.token;assert.ok(subuser.companyUserId&&subToken);
 const subMaterials=await call("/materials","GET",undefined,subToken);assert.ok(subMaterials.some(x=>x.material_code==="RM-CI-01"));
 const subModules=await call("/access/modules","GET",undefined,subToken);
 assert.equal(subModules.find(x=>x.module_code==="inventory")?.can_view,true);
 assert.equal(subModules.find(x=>x.module_code==="purchase")?.can_view,false);
 const deniedUsers=await fetch(base+"/api/v1/users",{headers:{Authorization:"Bearer "+subToken}});
 assert.equal(deniedUsers.status,403,"sub-user must not access User Master");
 const deniedProduction=await fetch(base+"/api/v1/production",{headers:{Authorization:"Bearer "+subToken}});
 assert.equal(deniedProduction.status,403,"inventory-only sub-user must not access Production");
 const deniedCreate=await fetch(base+"/api/v1/materials",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+subToken},body:JSON.stringify({materialCode:"RM-NOPE",materialName:"Should Be Denied",category:"raw_material",unit:"KG"})});
 assert.equal(deniedCreate.status,403,"view-only sub-user must not create materials");
 console.log("ERP integration passed: auth/bootstrap, role/module/action permission enforcement, material, supplier, GRN, FIFO issue, production, RM return, customer, dispatch plan, FIFO dispatch, POD, tasks, quality, machines, maintenance, finance, dashboard, reports, masters and company settings.");
}finally{
 server.kill("SIGTERM");
 await sleep(300);
}
