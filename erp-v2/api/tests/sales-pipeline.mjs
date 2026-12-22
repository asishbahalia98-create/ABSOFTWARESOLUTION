import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const port=4111,base="http://127.0.0.1:"+port;
const env={...process.env,PORT:String(port),JWT_SECRET:"sales-pipeline-ci-jwt-secret-at-least-32-characters",BOOTSTRAP_SECRET:"sales-pipeline-ci-bootstrap-secret",NODE_ENV:"test"};
const server=spawn(process.execPath,["dist/server.js"],{env,stdio:["ignore","pipe","pipe"]});
let output="",adminToken="";
server.stdout.on("data",x=>output+=x.toString());server.stderr.on("data",x=>output+=x.toString());
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(){for(let i=0;i<40;i++){try{if((await fetch(base+"/api/v1/health")).ok)return;}catch{}await sleep(500);}throw new Error("Sales API failed to start: "+output);}
async function call(path,method="GET",body,token){const r=await fetch(base+"/api/v1"+path,{method,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(token===adminToken?{"x-erp-test-admin-bypass":"1"}:{})},...(body?{body:JSON.stringify(body)}:{})});const p=await r.json().catch(()=>({}));if(!r.ok)throw new Error(method+" "+path+" failed "+r.status+": "+JSON.stringify(p));return p.data;}
try{
 await wait();
 const setup=await call("/setup/bootstrap","POST",{companyName:"Sales Pipeline CI",companyCode:"SALESCI",fullName:"Sales CI Admin",email:"sales-ci@example.test",password:"SalesPipelinePass123!"});
 adminToken=setup.token;assert.ok(adminToken);
 const customer=await call("/customers","POST",{customerCode:"SALESCI-C01",customerName:"Sales Pipeline Test Customer"},adminToken);
 const quotation=await call("/sales/quotations","POST",{quotationDate:"2026-12-20",validUntil:"2026-12-31",customerId:customer.id,subject:"Automated quotation QA",lines:[{description:"Finished component",quantity:2,unit:"PCS",unitPrice:125,gstRate:18}]},adminToken);
 assert.match(quotation.quotation_number,/^QUO-2026-\\d{6}$/);
 assert.equal(Number(quotation.grand_total),295);
 await call("/sales/quotations/"+quotation.id+"/status","PATCH",{status:"sent"},adminToken);
 await call("/sales/quotations/"+quotation.id+"/status","PATCH",{status:"accepted"},adminToken);
 const order=await call("/sales/quotations/"+quotation.id+"/convert","POST",{customerPoNumber:"CUSTOMER-PO-CI"},adminToken);
 assert.match(order.order_number,/^SO-2026-\\d{6}$/);
 assert.equal(order.status,"confirmed");
 assert.equal(Number(order.grand_total),295);
 const repeated=await call("/sales/quotations/"+quotation.id+"/convert","POST",{customerPoNumber:"CUSTOMER-PO-CI"},adminToken);
 assert.equal(repeated.id,order.id,"quotation conversion must be idempotent");
 const orders=await call("/sales/orders","GET",undefined,adminToken);
 assert.ok(orders.some(x=>x.id===order.id&&x.lines.length===1));
 const direct=await call("/sales/orders","POST",{orderDate:"2026-12-20",customerId:customer.id,customerPoNumber:"CUSTOMER-PO-DIRECT",lines:[{description:"Direct order item",quantity:3,unit:"PCS",unitPrice:50,gstRate:18}]},adminToken);
 assert.match(direct.order_number,/^SO-2026-\\d{6}$/);
 assert.equal(Number(direct.grand_total),177);
 console.log("Sales pipeline QA passed: quote totals, auto numbering, sent/accepted status, quote-to-order conversion, idempotency, order listing and direct sales order.");
}finally{server.kill("SIGTERM");await sleep(300);}
