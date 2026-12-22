const languageKey = "ab_erp_v2_language";
const translations: Record<string,string> = {
"Dashboard":"Dashboard","Inventory":"Stock","Finished Goods":"Taiyar Maal","Purchase":"Kharidari","Purchase Orders":"Purchase Orders","Stock Adjustments":"Stock Sudhar","Production":"Utpadan","PPC":"Production Planning","Sales":"Bikri","Dispatch & POD":"Dispatch aur POD","Quality Control":"Quality Jaanch","Machines":"Machines","Finance & Accounts":"Finance aur Accounts","Invoicing":"Invoice","Reports":"Reports","Daily Tasks":"Roz ke Kaam","Approvals & Activity":"Approval aur Activity","User Management":"User Management","Company Settings":"Company Settings",
"Workspace":"Workspace","Operations":"Operations","Commercial":"Business","Finance":"Finance","Insights":"Analysis","Administration":"Admin","Search modules":"Module khojein","Search all company records…":"Company ke records khojein…","Company workspace":"Company Workspace","Signed-in account":"Login account","ERP workspace":"ERP Workspace","Manufacturing operations in one place.":"Manufacturing ke sabhi kaam ek jagah.","Let's get started!":"Chaliye shuru karte hain!","Please enter your account details to sign in.":"Login karne ke liye apni details bharein.","Create your admin account":"Admin account banayein","Set up your company administrator account.":"Company admin account set karein.","Company Name":"Company ka Naam","Admin Full Name":"Admin ka Pura Naam","Company Code":"Company Code","Company code":"Company Code","Username or Email":"Username ya Email","Username or email":"Username ya email","Password":"Password","Confirm Password":"Password confirm karein","Remember me":"Mujhe yaad rakhein","Forgot password?":"Password bhool gaye?","Password reset":"Password reset","Close":"Band karein","Sign In":"Login karein","Signing in...":"Login ho raha hai...","Create Admin Account":"Admin Account banayein","Creating account...":"Account ban raha hai...","Change":"Badlein","Already have an account? Sign in":"Account hai? Login karein","First-time company setup? Create admin account":"Pehli baar setup? Admin account banayein","Welcome back":"Wapas swagat hai","ONE CONNECTED WORKSPACE":"Ek connected workspace","MANUFACTURING · ERP · IT":"Manufacturing · ERP · IT","Manufacturing, managed intelligently.":"Manufacturing ko smart tareeke se manage karein.","Inventory, production, quality and dispatch — connected through one secure ERP platform.":"Inventory, production, quality aur dispatch — ek secure ERP platform par.","COMPANY ONBOARDING":"Company setup","SECURE COMPANY WORKSPACE":"Secure company workspace","Minimum 10 characters":"Kam se kam 10 characters","Enter your password":"Password dalein","Protected company-wise access · 8-hour secure session":"Company-wise suraksha · 8 ghante ka secure session","© 2026 AB Software Solution":"© 2026 AB Software Solution","Enter your email address":"Email address dalein","Your full name":"Apna poora naam","Save":"Save karein","Cancel":"Cancel karein","Delete":"Delete karein","Edit":"Edit karein","Add New":"Naya add karein","Refresh":"Refresh","Export":"Export","Download":"Download","Search":"Khojein","Submit":"Submit karein","Pending":"Pending","Completed":"Poora hua","Status":"Status","Date":"Date","Quantity":"Quantity","Amount":"Amount","Customer":"Customer","Supplier":"Supplier","Material":"Material","Machine":"Machine","Lot":"Lot","Warehouse":"Warehouse","Production Entry":"Production Entry","Dispatch Entry":"Dispatch Entry","Purchase Order":"Purchase Order","GRN Inward":"GRN Inward","Material Issue":"Material Issue","Select language":"Bhasha chunein","English":"English","Roman Hindi":"Roman Hindi",
"Remove":"Hataayein",
"View details":"Details dekhein",
"Material / Lot":"Material / Lot",
"Qty":"Qty",
"Issue":"Issue",
"Select customer":"Customer chunein",
"Select material":"Material chunein",
"-- Select warehouse --":"Warehouse chunein",
"Rejected":"Reject hua",
"Available stock":"Available stock",
"Code":"Code",
"Items":"Items",
"Delete / Reverse":"Delete / Reverse",
"Approve":"Approve karein",
"Reject":"Reject karein",
"Rate ₹":"Rate ₹",
"Taxable":"Taxable",
"Category":"Category",
"Coverage":"Coverage",
"Select FG part":"FG Part chunein",
"Maximum Stock":"Maximum Stock",
"Below Stock":"Stock kam hai",
"PPC PLANNING ALERT":"PPC Planning Alert",
"Later":"Baad mein",
"Raw material":"Raw material",
"Bought-out":"Bought-out",
"Save material":"Material save karein",
"Save supplier":"Supplier save karein",
"Available":"Available",
"ACCEPT · Add Stock & Tag":"Accept · Stock aur Tag add karein",
"REJECT":"Reject",
"Received":"Receive hua",
"Email":"Email",
"Save customer":"Customer save karein",
"Select FG":"FG chunein",
"Tags":"Tags",
"Type":"Type",
"Select RM":"RM chunein",
"Audit trail":"Audit trail",
"ACCOUNT SECURITY":"Account security",
"New password":"Naya password",
"ACCESS CONTROL":"Access control",
"Sub-user module access":"Sub-user module access",
"Close preview":"Preview band karein",
"Approved":"Approve hua",
"Total requests":"Total requests",
"Submit approval request":"Approval request bhejein",
"Activity":"Activity",
"Request summary":"Request summary",
"Requested by":"Request kiya",
"Open reports":"Reports kholein",
"Loading company dashboard…":"Company dashboard load ho raha hai…",
"Total RM Stock":"Total RM Stock",
"WIP Stock":"WIP Stock",
"FG Stock":"FG Stock",
"Total Stock Value":"Total Stock Value",
"Today's Production Plan vs Actual":"Aaj ka Production Plan vs Actual",
"Today's Dispatch Plan vs Actual":"Aaj ka Dispatch Plan vs Actual",
"Pending Purchase":"Pending Purchase",
"PO lines awaiting GRN":"GRN ka intezar kar rahi PO lines",
"Material Requisitions":"Material Requisitions",
"Pending PPC requisitions":"Pending PPC requisitions",
"Daily operations command center":"Daily operations ka control center",
"Below minimum stock":"Minimum se kam stock",
"Above maximum stock level":"Maximum se zyada stock",
"2+ days pending customer confirmation":"Customer confirmation 2+ din se pending",
"Waiting for authorized approver":"Authorized approver ka intezar",
"PO quantity not yet received":"PO quantity abhi receive nahi hui",
"Pending / in-progress actions":"Pending / chal rahe kaam",
"Dispatch plan achievement · last 30 days":"Pichhle 30 din ka dispatch plan result",
"Quick actions":"Quick actions",
"Start common ERP entries without searching through menus.":"Common ERP entries yahin se shuru karein.",
"Generate Reports":"Reports banayein",
"Management alerts":"Management alerts",
"Company-scoped operational exceptions from saved ERP records.":"Company ke saved records par based operational alerts.",
"Material shortage":"Material ki kami",
"Production delay":"Production mein delay",
"Machine downtime":"Machine band",
"QA hold / inspection":"QA hold / inspection",
"Rework pending":"Rework pending",
"Scrap disposal pending":"Scrap disposal pending",
"Overdue customer POD":"Customer POD overdue",
"Purchase delivery delay":"Purchase delivery delay",
"Stock health":"Stock health",
"No stock data available.":"Stock data available nahi hai.",
"No customer plan or actual dispatch records for this month.":"Is month ka customer plan/dispatch record nahi hai.",
"No posted RM consumption records yet.":"Abhi RM consumption records nahi hain.",
"No invoiced dispatches yet.":"Abhi invoiced dispatch nahi hain.",
"Warehouse stock data is not available yet.":"Warehouse stock data abhi available nahi hai.",
"Save FG Part":"FG Part save karein",
"Remarks":"Remarks",
"FG Outward · Customer Dispatch":"FG Outward · Customer Dispatch",
"Day-wise PDF":"Day-wise PDF",
"QA OK":"QA OK",
"QA PENDING":"QA pending",
"Refresh queue":"Queue refresh karein",
"New material":"Naya material",
"New supplier":"Naya supplier",
"Required materials":"Required materials",
"Post issue & deduct stock":"Issue post karein aur stock kam karein",
"Select approved PO":"Approved PO chunein",
"Submit GRN for separate approval & QA":"GRN ko approval aur QA ke liye bhejein",
"Create sales tax invoice":"Sales tax invoice banayein",
"Invoice number":"Invoice number",
"Invoice date":"Invoice date",
"Billing address":"Billing address",
"Shipping address":"Shipping address",
"Vehicle number":"Vehicle number",
"Transporter":"Transporter",
"Invoice items":"Invoice items",
"Save Invoice":"Invoice save karein",
"Sales invoice register":"Sales invoice register",
"No sales invoices yet.":"Abhi sales invoices nahi hain.",
"Tax Invoicing":"Tax Invoicing",
"Company-wise invoice register · GST calculation · printable copies":"Company-wise invoice register · GST calculation · PDF copies",
"MANAGEMENT CONTROL ROOM":"Management Control Room",
"Daily production plan vs actual · Performance trend":"Daily production plan vs actual · Performance trend",
"Last 30 days · PPC planned quantity against recorded production.":"Pichhle 30 din · PPC plan aur actual production.",
"Monthly production plan vs actual":"Monthly production plan vs actual",
"Daily dispatch plan vs actual · Area chart":"Daily dispatch plan vs actual",
"Daily planned quantity aur actual dispatch ka 30-day trend":"Pichhle 30 din ka daily planned aur actual dispatch trend",
"Monthly dispatch plan vs actual · Trend":"Monthly dispatch plan vs actual",
"Month-wise planned aur actual dispatch performance":"Month-wise planned aur actual dispatch performance",
"Monthly customer-wise dispatch plan vs actual":"Customer-wise monthly dispatch plan vs actual",
"Choose a month to compare each customer schedule.":"Customer schedule compare karne ke liye month chunein.",
"Top 10 RM consumption · Horizontal bar chart":"Top 10 RM consumption",
"Posted production consumption ke hisaab se highest-use materials":"Production mein sabse zyada use hue materials",
"Compared with material minimum and reorder levels":"Minimum aur reorder level ke saath comparison",
"Top 10 customers by sales · Ranking bar chart":"Sales ke hisaab se Top 10 customers",
"Posted dispatch invoice value ke hisaab se customer ranking":"Dispatch invoice value ke hisaab se customer ranking",
"Warehouse-wise stock · Stacked column chart":"Warehouse-wise stock",
"Comparison of available stock by category across warehouses":"Warehouse aur category ke hisaab se available stock",
"Warehouse-wise stock is not available yet.":"Warehouse-wise stock abhi available nahi hai.",
"Category-wise stock · Donut chart":"Category-wise stock",
"Live available stock quantity ka category-wise share":"Category-wise available stock share",
"Business overview":"Business overview",
"Monitor inventory, production and dispatch performance.":"Inventory, production aur dispatch performance dekhein.",
"Export / Print PDF":"PDF Export / Print",
"Change password":"Password badlein",
"Log out":"Logout",
"Loading workspace…":"Workspace load ho raha hai…",
"No records available for this report.":"Is report ke liye records nahi hain."
};
function translateNode(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const original = node.textContent ?? "";
    const trimmed = original.trim();
    const translated = translations[trimmed];
    if (translated && translated !== trimmed) node.textContent = original.replace(trimmed, translated);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  if (element.matches("script,style,textarea,[data-no-translate]")) return;
  for (const attribute of ["placeholder","aria-label","title"]) {
    const value = element.getAttribute(attribute);
    if (value && translations[value]) element.setAttribute(attribute, translations[value]);
  }
  for (const child of Array.from(element.childNodes)) translateNode(child);
}
export function installLanguageSupport(root: HTMLElement) {
  const language = () => localStorage.getItem(languageKey) || "en";
  const applyInitial = () => {
    document.documentElement.lang = language() === "hi" ? "hi-Latn" : "en";
    if (language() === "hi") translateNode(root);
  };
  applyInitial();
  const observer = new MutationObserver(records => {
    if (language() !== "hi") return;
    for (const record of records) {
      if (record.type === "characterData") translateNode(record.target);
      else if (record.type === "attributes") translateNode(record.target);
      else for (const node of Array.from(record.addedNodes)) translateNode(node);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder","aria-label","title"] });
  return () => observer.disconnect();
}
export function toggleLanguage() {
  const current = localStorage.getItem(languageKey) || "en";
  localStorage.setItem(languageKey, current === "en" ? "hi" : "en");
  window.location.reload();
}
export function currentLanguageLabel() {
  return (localStorage.getItem(languageKey) || "en") === "en" ? "EN" : "HI";
}