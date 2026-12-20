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
 const fg=await call("/materials","POST",{materialCode:"FG-CI-01",materialName:"Test Finished Part",category:"finished_good",unit:"PCS",minimumStock:5,maximumStock:500,reorderLevel:15},token);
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
 const issue=await call("/issues","POST",{issueNumber:"ISS-CI-01",issueDate:"2026-12-20",issueTo:"Test production",lines:[{materialId:rm.id,quantity:5}]},token);
 assert.ok(issue.allocations.length);
 const production=await call("/production","POST",{productionNumber:"PROD-CI-01",productionDate:"2026-12-20",consumptions:[{materialId:rm.id,quantity:20}],outputs:[{materialId:fg.id,lotNumber:"FG-LOT-CI-01",quantity:80}]},token);
 assert.equal(production.outputs[0].lotNumber,"FG-LOT-CI-01");
 const productionList=await call("/production", "GET", undefined, token);
 const consumptionId=productionList[0].consumptions[0].consumptionId;
 const returned=await call("/production/returns","POST",{returnNumber:"PR-CI-01",returnDate:"2026-12-20",productionId:production.id,lines:[{consumptionId,quantity:2}]},token);
 assert.equal(returned.returned[0].quantity,2);
 const customer=await call("/customers","POST",{customerCode:"CUS-CI-01",customerName:"CI Customer"},token);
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
 const machine=await call("/machines","POST",{machineCode:"M-CI-01",machineName:"Test Press",status:"idle"},token);
 await call("/machines/"+machine.id+"/maintenance","POST",{maintenanceDate:"2026-12-20",maintenanceType:"Preventive",cost:250,nextDueDate:"2027-01-20"},token);
 const finance=await call("/finance/entries","POST",{entryNumber:"FIN-CI-01",entryDate:"2026-12-20",entryType:"sales_invoice",customerId:customer.id,amount:1000},token);
 const settlement=await call("/finance/entries/"+finance.id+"/settlement","PATCH",{paidAmount:250,paymentMode:"bank"},token);
 assert.equal(settlement.status,"partial");
 const dashboard=await call("/dashboard/summary","GET",undefined,token);
 assert.equal(Number(dashboard.pendingPod),0);
 assert.ok(dashboard.topSales.length);
 const report=await call("/reports/dispatch","GET",undefined,token);
 assert.ok(report.some(x=>x.dispatch_number==="DSP-CI-01"));
 const masters=await call("/masters/catalog","GET",undefined,token);
 assert.ok(masters.materials.length>=2&&masters.customers.length>=1);
 const company=await call("/company","GET",undefined,token);
 assert.equal(company.company_code,"CITEST");
 console.log("ERP integration passed: auth/bootstrap, material, supplier, GRN, FIFO issue, production, RM return, customer, dispatch plan, FIFO dispatch, POD, tasks, quality, machines, maintenance, finance, dashboard, reports, masters and company settings.");
}finally{
 server.kill("SIGTERM");
 await sleep(300);
}
