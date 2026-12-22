const languageKey = "ab_erp_v2_language";
const translations: Record<string,string> = {
"Dashboard":"Dashboard","Inventory":"Stock","Finished Goods":"Taiyar Maal","Purchase":"Kharidari","Purchase Orders":"Purchase Orders","Stock Adjustments":"Stock Sudhar","Production":"Utpadan","PPC":"Production Planning","Sales":"Bikri","Dispatch & POD":"Dispatch aur POD","Quality Control":"Quality Jaanch","Machines":"Machines","Finance & Accounts":"Finance aur Accounts","Invoicing":"Invoice","Reports":"Reports","Daily Tasks":"Roz ke Kaam","Approvals & Activity":"Approval aur Activity","User Management":"User Management","Company Settings":"Company Settings",
"Workspace":"Workspace","Operations":"Operations","Commercial":"Business","Finance":"Finance","Insights":"Analysis","Administration":"Admin","Search modules":"Module khojein","Search all company records…":"Company ke records khojein…","Company workspace":"Company Workspace","Signed-in account":"Login account","ERP workspace":"ERP Workspace","Manufacturing operations in one place.":"Manufacturing ke sabhi kaam ek jagah.","Let's get started!":"Chaliye shuru karte hain!","Please enter your account details to sign in.":"Login karne ke liye apni details bharein.","Create your admin account":"Admin account banayein","Set up your company administrator account.":"Company admin account set karein.","Company Name":"Company ka Naam","Admin Full Name":"Admin ka Pura Naam","Company Code":"Company Code","Company code":"Company Code","Username or Email":"Username ya Email","Username or email":"Username ya email","Password":"Password","Confirm Password":"Password confirm karein","Remember me":"Mujhe yaad rakhein","Forgot password?":"Password bhool gaye?","Password reset":"Password reset","Close":"Band karein","Sign In":"Login karein","Signing in...":"Login ho raha hai...","Create Admin Account":"Admin Account banayein","Creating account...":"Account ban raha hai...","Change":"Badlein","Already have an account? Sign in":"Account hai? Login karein","First-time company setup? Create admin account":"Pehli baar setup? Admin account banayein","Welcome back":"Wapas swagat hai","ONE CONNECTED WORKSPACE":"Ek connected workspace","MANUFACTURING · ERP · IT":"Manufacturing · ERP · IT","Manufacturing, managed intelligently.":"Manufacturing ko smart tareeke se manage karein.","Inventory, production, quality and dispatch — connected through one secure ERP platform.":"Inventory, production, quality aur dispatch — ek secure ERP platform par.","COMPANY ONBOARDING":"Company setup","SECURE COMPANY WORKSPACE":"Secure company workspace","Minimum 10 characters":"Kam se kam 10 characters","Enter your password":"Password dalein","Protected company-wise access · 8-hour secure session":"Company-wise suraksha · 8 ghante ka secure session","© 2026 AB Software Solution":"© 2026 AB Software Solution","Enter your email address":"Email address dalein","Your full name":"Apna poora naam","Save":"Save karein","Cancel":"Cancel karein","Delete":"Delete karein","Edit":"Edit karein","Add New":"Naya add karein","Refresh":"Refresh","Export":"Export","Download":"Download","Search":"Khojein","Submit":"Submit karein","Pending":"Pending","Completed":"Poora hua","Status":"Status","Date":"Date","Quantity":"Quantity","Amount":"Amount","Customer":"Customer","Supplier":"Supplier","Material":"Material","Machine":"Machine","Lot":"Lot","Warehouse":"Warehouse","Production Entry":"Production Entry","Dispatch Entry":"Dispatch Entry","Purchase Order":"Purchase Order","GRN Inward":"GRN Inward","Material Issue":"Material Issue","Select language":"Bhasha chunein","English":"English","Roman Hindi":"Roman Hindi"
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