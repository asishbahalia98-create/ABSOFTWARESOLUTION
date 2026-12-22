import { FormEvent, useEffect, useState } from "react";

type ModuleAccess = { module_code: string; module_name: string; can_view: boolean };
type CompanyUser = { company_user_id: string; full_name: string; email: string; status: string; role_code: string; created_at: string };
type Permission = { moduleCode: string; view: boolean; create: boolean; edit: boolean; approve: boolean; export: boolean; delete: boolean };

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
const emptyPermission = (moduleCode: string): Permission => ({ moduleCode, view: false, create: false, edit: false, approve: false, export: false, delete: false });

export default function UserManagement({ token }: { token: string }) {
  const [users, setUsers] = useState<CompanyUser[]>([]);
  const [modules, setModules] = useState<ModuleAccess[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editingUser, setEditingUser] = useState<CompanyUser | null>(null);

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [userResponse, moduleResponse] = await Promise.all([
        fetch(`${API_BASE}/api/v1/users`, { headers }),
        fetch(`${API_BASE}/api/v1/access/modules`, { headers })
      ]);
      const userData = await userResponse.json();
      const moduleData = await moduleResponse.json();
      if (!userResponse.ok) throw new Error(userData.error?.message || "User list load nahi hui.");
      if (!moduleResponse.ok) throw new Error(moduleData.error?.message || "Module list load nahi hui.");
      setUsers(userData.data || []);
      const available = (moduleData.data || []).filter((m: ModuleAccess) => m.module_code !== "user_management" && m.module_code !== "company_settings");
      setModules(available);
      setPermissions(available.map((m: ModuleAccess) => emptyPermission(m.module_code)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Server se connect nahi ho paya.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [token]);

  function changePermission(moduleCode: string, action: keyof Omit<Permission, "moduleCode">, checked: boolean) {
    setPermissions(current => current.map(item => item.moduleCode === moduleCode
      ? { ...item, [action]: action === "view" ? checked : checked ? true : false, ...(action === "view" && !checked ? { create: false, edit: false, approve: false, export: false, delete: false } : {}) }
      : item));
  }

  async function deleteUser(user:CompanyUser){if(user.role_code!=="sub_user"||!window.confirm(user.full_name+" ka company access deactivate karna hai?"))return;setError("");setMessage("");try{const response=await fetch(`${API_BASE}/api/v1/users/${user.company_user_id}`,{method:"DELETE",headers});const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"User deactivate nahi hua.");setMessage("Sub-user access deactivate ho gaya.");await load();}catch(e){setError(e instanceof Error?e.message:"User delete failed");}}
  async function editUser(user: CompanyUser) {
    setError(""); setMessage("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/users/${user.company_user_id}/permissions`, { headers });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Permissions load nahi hui.");
      setEditingUser(user);
      setName(user.full_name); setEmail(user.email); setPassword("");
      setPermissions((result.data || []).map((item: any) => ({ moduleCode: item.module_code, view: item.can_view === true, create: item.can_create === true, edit: item.can_edit === true, approve: item.can_approve === true, export: item.can_export === true, delete: item.can_delete === true })));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { setError(err instanceof Error ? err.message : "Permissions load nahi hui."); }
  }

  function cancelEdit() {
    setEditingUser(null); setName(""); setEmail(""); setPassword("");
    setPermissions(modules.map(m => emptyPermission(m.module_code)));
  }

  async function createUser(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const response = editingUser
        ? await fetch(`${API_BASE}/api/v1/users/${editingUser.company_user_id}/permissions`, { method: "PUT", headers, body: JSON.stringify({ permissions: permissions.filter(p => p.view) }) })
        : await fetch(`${API_BASE}/api/v1/users`, { method: "POST", headers, body: JSON.stringify({ fullName: name.trim(), email: email.trim(), password, permissions: permissions.filter(p => p.view) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || (editingUser ? "Permissions update nahi hui." : "Sub-user create nahi hua."));
      setMessage(editingUser ? "User permissions update ho gayi." : "Sub-user create ho gaya. User company code, email aur diye gaye password se login kar sakta hai.");
      cancelEdit(); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "User save nahi hua."); }
    finally { setSaving(false); }
  }

  async function resetPassword(user: CompanyUser) {
    if (user.role_code !== "sub_user" || user.status !== "active") return;
    const next = window.prompt(user.full_name + " ke liye naya password (minimum 10 characters):");
    if (!next) return;
    if (next.length < 10) { setError("Password kam se kam 10 characters ka hona chahiye."); return; }
    try {
      const response = await fetch(`${API_BASE}/api/v1/users/${user.company_user_id}/reset-password`, { method: "POST", headers, body: JSON.stringify({ newPassword: next }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error?.message || "Password reset nahi hua.");
      setMessage(user.full_name + " ka password reset ho gaya."); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Password reset failed"); }
  }

  async function setUserStatus(user: CompanyUser, status: "active" | "inactive") {
    if (user.role_code !== "sub_user" || !window.confirm(user.full_name + " ka access " + (status === "active" ? "activate" : "deactivate") + " karna hai?")) return;
    try {
      const response = await fetch(`${API_BASE}/api/v1/users/${user.company_user_id}/status`, { method: "PATCH", headers, body: JSON.stringify({ status }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error?.message || "User status update nahi hua.");
      setMessage(user.full_name + " ka access " + status + " ho gaya."); setError(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "User status update failed"); }
  }

  return <div className="user-management-page">
    <section className="panel" style={{ padding: 24, marginBottom: 20 }}>
      <div className="panel-head"><div><h3>{editingUser ? `Edit permissions: ${editingUser.full_name}` : "Company User Master"}</h3><p>Apni company ke sub-users create kijiye aur unke module permissions set kijiye.</p></div><button className="outline-btn" onClick={() => void load()}>Refresh</button></div>
      {error && <p role="alert" style={{ color: "#c0394b" }}>{error}</p>}
      {message && <p role="status" style={{ color: "#16836e" }}>{message}</p>}
      <form onSubmit={createUser} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 14, marginTop: 18 }}>
        {!editingUser && <><label>Full name<input value={name} onChange={e => setName(e.target.value)} required placeholder="Employee name" /></label>
        <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="employee@company.com" /></label>
        <label>Initial password<input type="password" minLength={10} value={password} onChange={e => setPassword(e.target.value)} required placeholder="At least 10 characters" /></label></>}
        <div style={{ gridColumn: "1 / -1" }}>
          <h4 style={{ marginBottom: 8 }}>Module permissions</h4>
          <p style={{ marginTop: 0, color: "#718096", fontSize: 13 }}>Har module ke liye View, Create, Edit, Approve aur Export alag select kar sakte hain. User Management access sirf Company Admin ke paas rahega.</p>
          <div style={{ overflowX: "auto" }}><table><thead><tr><th>Module</th><th>View</th><th>Create</th><th>Edit</th><th>Approve</th><th>Export</th><th>Delete</th></tr></thead><tbody>
            {modules.map(module => {
              const permission = permissions.find(p => p.moduleCode === module.module_code) || emptyPermission(module.module_code);
              return <tr key={module.module_code}><td><b>{module.module_name}</b></td>{(["view","create","edit","approve","export","delete"] as const).map(action => <td key={action}><input aria-label={`${module.module_name} ${action}`} type="checkbox" checked={permission[action]} disabled={action !== "view" && !permission.view} onChange={e => changePermission(module.module_code, action, e.target.checked)} /></td>)}</tr>;
            })}
          </tbody></table></div>
        </div>
        <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", gap: 10 }}>{editingUser && <button type="button" className="outline-btn" onClick={cancelEdit}>Cancel</button>}<button className="primary-btn" disabled={saving || loading}>{saving ? "Saving..." : editingUser ? "Save permissions" : "Create sub-user"}</button></div>
      </form>
    </section>
    <section className="panel" style={{ padding: 24 }}>
      <div className="panel-head"><div><h3>Existing company users</h3><p>Company-wise user list</p></div><span>{users.length} user(s)</span></div>
      {loading ? <p>Loading users...</p> : <div style={{ overflowX: "auto" }}><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        {users.map(user => <tr key={user.company_user_id}><td><b>{user.full_name}</b></td><td>{user.email}</td><td>{user.role_code}</td><td>{user.status}</td><td>{new Date(user.created_at).toLocaleDateString("en-IN")}</td><td>{user.role_code === "sub_user" ? <><button type="button" className="outline-btn" onClick={() => void editUser(user)}>Edit access</button> {user.status === "active" && <><button type="button" className="outline-btn" onClick={() => void resetPassword(user)}>Reset password</button><button type="button" className="outline-btn" onClick={() => void setUserStatus(user,"inactive")}>Deactivate</button></>} {user.status !== "active" && <button type="button" className="outline-btn" onClick={() => void setUserStatus(user,"active")}>Reactivate</button>}</> : <span>Admin · Protected</span>}</td></tr>)}
        {!users.length && <tr><td colSpan={6}>Abhi koi company user record nahi mila.</td></tr>}
      </tbody></table></div>}
    </section>
  </div>;
}
